//! Moving existing CampusMate users onto native sessions without a password
//! reset: a signed-in Firebase session is exchanged once, a legacy password is
//! verified once and rehashed, and Google Sign-In maps to the same account.
use axum::{extract::State, Json};
use serde::Deserialize;
use sqlx::Row;
use uuid::Uuid;

use crate::{
    auth::{self, Principal, TokenResponse},
    error::ApiError,
    google_identity, AppState,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct IdTokenRequest {
    pub id_token: String,
}

fn migration_pending() -> ApiError {
    let mut error = ApiError::new(
        "failed-precondition",
        "บัญชีนี้ยังย้ายเข้าระบบใหม่ไม่เสร็จ กรุณาลองใหม่ภายหลัง",
    );
    error.details = Some(serde_json::json!({"reason":"MIGRATION_PENDING"}));
    error
}

/// `POST /v1/auth/firebase-exchange`. Turns a still-valid Firebase session
/// into a native one for the same imported UID. Never creates an account.
pub async fn firebase_exchange(
    State(state): State<AppState>,
    Json(input): Json<IdTokenRequest>,
) -> Result<Json<TokenResponse>, ApiError> {
    let firebase = state
        .firebase_identity
        .clone()
        .ok_or_else(|| ApiError::unavailable("ระบบย้ายบัญชีไม่พร้อม"))?;
    let (uid, email, verified) = firebase.exchange_identity(&input.id_token).await?;
    crate::throttle(&state.db, "auth-exchange", &uid, 10).await?;
    let mut tx = state.db.begin().await?;
    let row = sqlx::query(
        "SELECT id AS user_id,email,email_verified,role FROM accounts
         WHERE id=$1 AND NOT suspended AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(&uid)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(migration_pending)?;
    let mut user = auth::principal(&row)?;
    // Firebase remains authoritative for the address until cutover; a change
    // made there after the export is applied only if no other account owns it.
    if user.email != email {
        let taken: bool =
            sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM accounts WHERE email=$1 AND id<>$2)")
                .bind(&email)
                .bind(&uid)
                .fetch_one(&mut *tx)
                .await?;
        if taken {
            return Err(migration_pending());
        }
        sqlx::query("UPDATE accounts SET email=$2,email_verified=$3 WHERE id=$1")
            .bind(&uid)
            .bind(&email)
            .bind(verified)
            .execute(&mut *tx)
            .await?;
        user.email = email;
        user.email_verified = verified;
    } else if verified && !user.email_verified {
        sqlx::query("UPDATE accounts SET email_verified=true WHERE id=$1")
            .bind(&uid)
            .execute(&mut *tx)
            .await?;
        user.email_verified = true;
    }
    sqlx::query("UPDATE accounts SET last_sign_in_at=now() WHERE id=$1")
        .bind(&uid)
        .execute(&mut *tx)
        .await?;
    let response = auth::create_session(&mut tx, user, Uuid::new_v4()).await?;
    tx.commit().await?;
    Ok(Json(response))
}

/// Legacy-password half of `POST /v1/auth/login`. Called only for an imported
/// account that still has no native hash. On success the password is stored
/// as Argon2id under the account lock and the legacy flag is cleared.
pub async fn legacy_login(
    state: &AppState,
    account_id: &str,
    email: &str,
    password: String,
) -> Result<TokenResponse, ApiError> {
    let firebase = state
        .firebase_identity
        .clone()
        .ok_or_else(ApiError::unauthenticated)?;
    let verified_uid = firebase.check_legacy_password(email, &password).await?;
    if verified_uid.as_deref() != Some(account_id) {
        return Err(ApiError::unauthenticated());
    }
    let hash = auth::make_password_hash(state, password).await?;
    let mut tx = state.db.begin().await?;
    let row = sqlx::query(
        "SELECT id AS user_id,email,email_verified,role,password_hash,legacy_password FROM accounts
         WHERE id=$1 AND email=$2 AND NOT suspended AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(account_id)
    .bind(email)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(ApiError::unauthenticated)?;
    // A reset completed meanwhile wins; the old password no longer applies.
    if row.try_get::<Option<String>, _>("password_hash")?.is_some()
        || !row.try_get::<bool, _>("legacy_password")?
    {
        return Err(ApiError::unauthenticated());
    }
    sqlx::query(
        "UPDATE accounts SET password_hash=$2,legacy_password=false,last_sign_in_at=now() WHERE id=$1",
    )
    .bind(account_id)
    .bind(hash)
    .execute(&mut *tx)
    .await?;
    let response = auth::create_session(&mut tx, auth::principal(&row)?, Uuid::new_v4()).await?;
    tx.commit().await?;
    Ok(response)
}

/// `POST /v1/auth/google`. Signs in by Google subject, links an existing
/// account only when Google is authoritative for its address, and creates new
/// accounts only for campus student emails.
pub async fn google(
    State(state): State<AppState>,
    Json(input): Json<IdTokenRequest>,
) -> Result<Json<TokenResponse>, ApiError> {
    let google = state
        .google_identity
        .clone()
        .ok_or_else(|| ApiError::unavailable("ยังไม่ได้ตั้งค่าการเข้าสู่ระบบด้วย Google"))?;
    let claims = google.verify(&input.id_token).await?;
    let email = auth::normalized_email(&claims.email)?;
    crate::throttle(&state.db, "auth-google", &claims.sub, 10).await?;
    let mut tx = state.db.begin().await?;
    let by_subject = sqlx::query(
        "SELECT id AS user_id,email,email_verified,role,suspended,deleted_at IS NOT NULL AS deleted
         FROM accounts WHERE google_subject=$1 FOR UPDATE",
    )
    .bind(&claims.sub)
    .fetch_optional(&mut *tx)
    .await?;
    let row = if let Some(row) = by_subject {
        row
    } else {
        let by_email = sqlx::query(
            "SELECT id AS user_id,email,email_verified,role,suspended,deleted_at IS NOT NULL AS deleted,
             google_subject FROM accounts WHERE email=$1 FOR UPDATE",
        )
        .bind(&email)
        .fetch_optional(&mut *tx)
        .await?;
        match by_email {
            Some(row) => {
                if row
                    .try_get::<Option<String>, _>("google_subject")?
                    .is_some()
                    || !google_identity::authoritative_for_email(&claims)
                {
                    return Err(ApiError::new(
                        "permission-denied",
                        "บัญชีนี้ผูกกับวิธีเข้าสู่ระบบอื่น กรุณาเข้าสู่ระบบด้วยอีเมลและรหัสผ่าน",
                    ));
                }
                let id: String = row.try_get("user_id")?;
                sqlx::query(
                    "UPDATE accounts SET google_subject=$2,email_verified=true WHERE id=$1",
                )
                .bind(&id)
                .bind(&claims.sub)
                .execute(&mut *tx)
                .await?;
                sqlx::query(
                    "SELECT id AS user_id,email,email_verified,role,suspended,deleted_at IS NOT NULL AS deleted
                     FROM accounts WHERE id=$1",
                )
                .bind(&id)
                .fetch_one(&mut *tx)
                .await?
            }
            None => {
                auth::validate_signup_email(&email)?;
                let id = Uuid::new_v4().to_string();
                let display = claims
                    .name
                    .as_deref()
                    .unwrap_or_default()
                    .chars()
                    .filter(|c| !c.is_control())
                    .take(200)
                    .collect::<String>();
                let row = sqlx::query(
                    "INSERT INTO accounts(id,email,email_verified,google_subject,display_name)
                     VALUES($1,$2,true,$3,$4)
                     RETURNING id AS user_id,email,email_verified,role,suspended,false AS deleted",
                )
                .bind(&id)
                .bind(&email)
                .bind(&claims.sub)
                .bind(display)
                .fetch_one(&mut *tx)
                .await?;
                sqlx::query("INSERT INTO profiles(user_id,raw) VALUES($1,'{}'::jsonb)")
                    .bind(&id)
                    .execute(&mut *tx)
                    .await?;
                row
            }
        }
    };
    if row.try_get::<bool, _>("suspended")? || row.try_get::<bool, _>("deleted")? {
        return Err(ApiError::unauthenticated());
    }
    let user: Principal = auth::principal(&row)?;
    sqlx::query("UPDATE accounts SET last_sign_in_at=now() WHERE id=$1")
        .bind(&user.uid)
        .execute(&mut *tx)
        .await?;
    let response = auth::create_session(&mut tx, user, Uuid::new_v4()).await?;
    tx.commit().await?;
    Ok(Json(response))
}

pub(crate) fn otp_code() -> Result<String, ApiError> {
    use rand::RngCore;
    let mut bytes = [0_u8; 4];
    rand::rngs::OsRng
        .try_fill_bytes(&mut bytes)
        .map_err(|_| ApiError::unavailable("Secure random generator unavailable"))?;
    Ok(format!("{:06}", u32::from_be_bytes(bytes) % 1_000_000))
}

fn digest(value: &str) -> Vec<u8> {
    use sha2::{Digest, Sha256};
    Sha256::digest(value.as_bytes()).to_vec()
}

/// Legacy `sendAccountDeletionOtp`: a six-digit code to the account email.
pub async fn send_deletion_otp(
    state: &AppState,
    headers: &axum::http::HeaderMap,
) -> Result<serde_json::Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    crate::throttle(&state.db, "delete-otp", &user.uid, 3).await?;
    let code = otp_code()?;
    let mut tx = state.db.begin().await?;
    let email: String = sqlx::query_scalar(
        "SELECT email FROM accounts WHERE id=$1 AND NOT suspended AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(&user.uid)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(ApiError::unauthenticated)?;
    sqlx::query(
        "INSERT INTO account_otps(user_id,purpose,code_hash,expires_at) VALUES($1,'delete_account',$2,now()+interval '10 minutes')
         ON CONFLICT(user_id,purpose) DO UPDATE SET code_hash=excluded.code_hash,attempts=0,expires_at=excluded.expires_at,used_at=NULL,created_at=now()",
    )
    .bind(&user.uid)
    .bind(digest(&code))
    .execute(&mut *tx)
    .await?;
    sqlx::query("INSERT INTO outbox(kind,user_id,payload) VALUES('delete_account_otp',$1,$2)")
        .bind(&user.uid)
        .bind(serde_json::json!({"email":email,"code":code}))
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(serde_json::json!({"sent":true,"email":email}))
}

/// Legacy `verifyAccountDeletionOtp`. Five wrong codes void the request.
/// A verified code authorizes `deleteUserData` for ten minutes.
pub async fn verify_deletion_otp(
    state: &AppState,
    headers: &axum::http::HeaderMap,
    data: serde_json::Value,
) -> Result<serde_json::Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    let code = data["code"].as_str().unwrap_or_default().trim().to_owned();
    if code.len() != 6 || !code.bytes().all(|b| b.is_ascii_digit()) {
        return Err(ApiError::invalid("กรุณาระบุรหัสยืนยัน 6 หลัก"));
    }
    let mut tx = state.db.begin().await?;
    let row = sqlx::query(
        "SELECT code_hash,attempts,expires_at>now() AS live FROM account_otps
         WHERE user_id=$1 AND purpose='delete_account' FOR UPDATE",
    )
    .bind(&user.uid)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| {
        ApiError::new(
            "not-found",
            "ไม่พบคำขอลบบัญชี หรือรหัสยืนยันหมดอายุแล้ว กรุณากดขอรหัสใหม่",
        )
    })?;
    if !row.get::<bool, _>("live") || row.get::<i32, _>("attempts") >= 5 {
        return Err(ApiError::new(
            "deadline-exceeded",
            "รหัสยืนยันหมดอายุแล้ว กรุณากดขอรหัสใหม่",
        ));
    }
    if row.get::<Vec<u8>, _>("code_hash") != digest(&code) {
        sqlx::query("UPDATE account_otps SET attempts=attempts+1 WHERE user_id=$1 AND purpose='delete_account'")
            .bind(&user.uid)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Err(ApiError::new(
            "permission-denied",
            "รหัสยืนยันจากอีเมลไม่ถูกต้อง กรุณาตรวจสอบรหัสในอีเมลอีกครั้ง",
        ));
    }
    sqlx::query("UPDATE account_otps SET used_at=now(),expires_at=now()+interval '10 minutes' WHERE user_id=$1 AND purpose='delete_account'")
        .bind(&user.uid)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(serde_json::json!({"verified":true}))
}

/// Legacy `deleteUserData`. Requires a deletion code verified in the last ten
/// minutes. The account row remains as a tombstone (UID never reused); its
/// email, credentials, profile, device keys and social graph are removed.
pub async fn delete_account(
    state: &AppState,
    headers: &axum::http::HeaderMap,
) -> Result<serde_json::Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    let mut tx = state.db.begin().await?;
    sqlx::query("SELECT id FROM accounts WHERE id=$1 AND deleted_at IS NULL FOR UPDATE")
        .bind(&user.uid)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(ApiError::unauthenticated)?;
    if auth::reauthorize_session(&mut tx, headers).await?.uid != user.uid {
        return Err(ApiError::unauthenticated());
    }
    let authorized: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM account_otps WHERE user_id=$1 AND purpose='delete_account' AND used_at IS NOT NULL AND expires_at>now())",
    )
    .bind(&user.uid)
    .fetch_one(&mut *tx)
    .await?;
    if !authorized {
        return Err(ApiError::new(
            "failed-precondition",
            "กรุณายืนยันรหัสจากอีเมลก่อนลบบัญชี",
        ));
    }
    let uid = user.uid.as_str();
    // Hosted parties end; joined parties lose this member and must rekey.
    sqlx::query("UPDATE parties SET status='cancelled',cancelled_at=now(),updated_at=now() WHERE host_id=$1 AND status='open'")
        .bind(uid)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "DELETE FROM group_chats WHERE party_id IN (SELECT id FROM parties WHERE host_id=$1)",
    )
    .bind(uid)
    .execute(&mut *tx)
    .await?;
    let joined: Vec<String> =
        sqlx::query_scalar("DELETE FROM group_members WHERE user_id=$1 RETURNING party_id")
            .bind(uid)
            .fetch_all(&mut *tx)
            .await?;
    sqlx::query(
        "UPDATE group_chats SET rekey_required=true,updated_at=now() WHERE party_id=ANY($1)",
    )
    .bind(&joined)
    .execute(&mut *tx)
    .await?;
    // Direct rooms end for both people; no ciphertext of a deleted account is kept.
    let rooms: Vec<String> =
        sqlx::query_scalar("SELECT id FROM conversations WHERE member_a=$1 OR member_b=$1")
            .bind(uid)
            .fetch_all(&mut *tx)
            .await?;
    let peers: Vec<String> = sqlx::query_scalar(
        "SELECT CASE WHEN member_a=$1 THEN member_b ELSE member_a END FROM conversations WHERE member_a=$1 OR member_b=$1",
    )
    .bind(uid)
    .fetch_all(&mut *tx)
    .await?;
    sqlx::query(
        "DELETE FROM calls WHERE caller_id=$1 OR receiver_id=$1 OR conversation_id=ANY($2)",
    )
    .bind(uid)
    .bind(&rooms)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "DELETE FROM appointments WHERE conversation_id=ANY($1) OR host_id=$2 OR guest_id=$2",
    )
    .bind(&rooms)
    .bind(uid)
    .execute(&mut *tx)
    .await?;
    sqlx::query("DELETE FROM encrypted_messages WHERE conversation_id=ANY($1)")
        .bind(&rooms)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM conversations WHERE id=ANY($1)")
        .bind(&rooms)
        .execute(&mut *tx)
        .await?;
    for sql in [
        "DELETE FROM group_reads WHERE user_id=$1",
        "DELETE FROM party_members WHERE user_id=$1 AND party_id NOT IN (SELECT id FROM parties WHERE host_id=$1)",
        "DELETE FROM party_requests WHERE requester_id=$1",
        "DELETE FROM decisions WHERE actor_id=$1 OR target_id=$1",
        "DELETE FROM matching_history WHERE actor_id=$1 OR target_id=$1",
        "DELETE FROM action_receipts WHERE actor_id=$1",
        "DELETE FROM blocks WHERE actor_id=$1 OR target_id=$1",
        "DELETE FROM promo_redemptions WHERE user_id=$1",
        "DELETE FROM user_referrals WHERE referred_user_id=$1 OR referrer_user_id=$1",
        "DELETE FROM user_referral_codes WHERE user_id=$1",
        "UPDATE promo_campaigns SET created_by=NULL WHERE created_by=$1",
        "DELETE FROM notifications WHERE user_id=$1",
        "DELETE FROM push_outbox WHERE user_id=$1",
        "DELETE FROM push_tokens WHERE user_id=$1",
        "DELETE FROM encryption_devices WHERE user_id=$1",
        "DELETE FROM e2ee_key_backups WHERE user_id=$1",
        "DELETE FROM mfa_login_approvals WHERE user_id=$1",
        "DELETE FROM mfa_challenges WHERE user_id=$1",
        "DELETE FROM mfa_recovery_codes WHERE user_id=$1",
        "DELETE FROM mfa_credentials WHERE user_id=$1",
        "DELETE FROM mfa_families WHERE user_id=$1",
        "DELETE FROM mfa_totp WHERE user_id=$1",
        "DELETE FROM user_mfa WHERE user_id=$1",
        "DELETE FROM user_app_settings WHERE user_id=$1",
        "DELETE FROM user_presence WHERE user_id=$1",
        "DELETE FROM discovery_snapshots WHERE user_id=$1",
        "DELETE FROM entitlements WHERE user_id=$1",
        "DELETE FROM account_otps WHERE user_id=$1",
        "UPDATE auth_challenges SET used_at=COALESCE(used_at,now()) WHERE user_id=$1",
        "UPDATE sessions SET revoked_at=COALESCE(revoked_at,now()) WHERE user_id=$1",
        "UPDATE profiles SET raw='{}'::jsonb,discoverable=false,visibility='hidden',face_verified=false,revision=revision+1,updated_at=now() WHERE user_id=$1",
        "UPDATE accounts SET deleted_at=now(),email='deleted-'||id||'@deleted.invalid',password_hash=NULL,legacy_password=false,google_subject=NULL,display_name='' WHERE id=$1",
    ] {
        sqlx::query(sql).bind(uid).execute(&mut *tx).await?;
    }
    crate::identity::revoke_in(&mut tx, uid, "ACCOUNT_DELETED", ("user", Some(uid))).await?;
    let notify: Vec<&str> = peers.iter().map(String::as_str).collect();
    crate::events::publish(&mut tx, &notify, "conversations", None).await?;
    tx.commit().await?;
    if let Some(services) = state.identity.clone() {
        let _ =
            crate::identity::purge_snapshots(&state.db, services.store.as_ref(), Some(uid)).await;
    }
    if let Some(media) = state.media.clone() {
        media.delete_profile_objects(uid).await;
    }
    Ok(serde_json::json!({"deleted":true}))
}

fn campus_student_email(email: &str) -> bool {
    auth::validate_signup_email(email).is_ok()
}

/// Legacy `checkCampusEmailAvailability` (public; no Workspace directory
/// lookup is configured for the native backend).
pub async fn campus_email_availability(
    state: &AppState,
    headers: &axum::http::HeaderMap,
    data: serde_json::Value,
) -> Result<serde_json::Value, ApiError> {
    let email = auth::normalized_email(data["email"].as_str().unwrap_or_default())?;
    auth::validate_signup_email(&email)?;
    crate::throttle(&state.db, "campus-email-check", &email, 20).await?;
    let owner: Option<String> = sqlx::query_scalar("SELECT id FROM accounts WHERE email=$1")
        .bind(&email)
        .fetch_optional(&state.db)
        .await?;
    let caller = auth::authenticate_session(state, headers)
        .await
        .ok()
        .map(|p| p.uid);
    Ok(serde_json::json!({
        "email": email, "exists": owner.is_some(),
        "ownedByCurrentUser": owner.is_some() && owner == caller,
        "workspaceExists": false, "workspaceCheckConfigured": false,
    }))
}

/// Legacy `sendCampusEmailChange`: a link to the new campus address; the
/// account email changes only when that link is opened.
pub async fn send_campus_email_change(
    state: &AppState,
    headers: &axum::http::HeaderMap,
    data: serde_json::Value,
) -> Result<serde_json::Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    let email = auth::normalized_email(data["email"].as_str().unwrap_or_default())?;
    auth::validate_signup_email(&email)?;
    if campus_student_email(&user.email) || user.email == email {
        return Ok(serde_json::json!({"alreadyCampus":true,"email":user.email}));
    }
    crate::throttle(&state.db, "campus-email-change", &user.uid, 3).await?;
    let mut tx = state.db.begin().await?;
    sqlx::query(
        "SELECT id FROM accounts WHERE id=$1 AND NOT suspended AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(&user.uid)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(ApiError::unauthenticated)?;
    let taken: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM accounts WHERE email=$1 AND id<>$2)")
            .bind(&email)
            .bind(&user.uid)
            .fetch_one(&mut *tx)
            .await?;
    if taken {
        return Err(ApiError::new(
            "already-exists",
            "อีเมลนี้ถูกใช้กับบัญชีอื่นแล้ว กรุณาใช้อีเมลมหาวิทยาลัยของคุณ",
        ));
    }
    let recent: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM outbox WHERE user_id=$1 AND kind='change_email' AND created_at>now()-interval '60 seconds')")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    if recent {
        return Err(ApiError::new(
            "resource-exhausted",
            "ส่งอีเมลยืนยันบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่",
        ));
    }
    let token = auth::new_token()?;
    sqlx::query("UPDATE auth_challenges SET used_at=now() WHERE user_id=$1 AND kind='change_email' AND used_at IS NULL")
        .bind(&user.uid)
        .execute(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO auth_challenges(user_id,kind,token_hash,expires_at,new_email) VALUES($1,'change_email',$2,now()+interval '24 hours',$3)")
        .bind(&user.uid)
        .bind(auth::token_hash(&token)?)
        .bind(&email)
        .execute(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO outbox(kind,user_id,payload) VALUES('change_email',$1,$2)")
        .bind(&user.uid)
        .bind(serde_json::json!({"email":email,"token":token}))
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(serde_json::json!({"sent":true,"email":email,"sender":"noreply@getcampusmate.app"}))
}

/// Applies a campus email-change link. `Ok(false)` when the token is not an
/// email-change challenge, so `verify_email` can report the usual error.
pub async fn confirm_email_change(state: &AppState, token: &str) -> Result<bool, ApiError> {
    let Ok(digest) = auth::token_hash(token) else {
        return Ok(false);
    };
    let mut tx = state.db.begin().await?;
    let row = sqlx::query(
        "SELECT user_id,new_email FROM auth_challenges WHERE token_hash=$1 AND kind='change_email' AND used_at IS NULL AND expires_at>now()",
    )
    .bind(&digest)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(row) = row else { return Ok(false) };
    let uid: String = row.get("user_id");
    let email: Option<String> = row.get("new_email");
    let email = email.ok_or_else(ApiError::internal)?;
    sqlx::query(
        "SELECT id FROM accounts WHERE id=$1 AND NOT suspended AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(&uid)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(ApiError::unauthenticated)?;
    let consumed = sqlx::query(
        "UPDATE auth_challenges SET used_at=now() WHERE token_hash=$1 AND used_at IS NULL",
    )
    .bind(&digest)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if consumed == 0 {
        return Ok(false);
    }
    let taken: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM accounts WHERE email=$1 AND id<>$2)")
            .bind(&email)
            .bind(&uid)
            .fetch_one(&mut *tx)
            .await?;
    if taken {
        tx.commit().await?;
        return Err(ApiError::new("already-exists", "อีเมลนี้ถูกใช้กับบัญชีอื่นแล้ว"));
    }
    sqlx::query("UPDATE accounts SET email=$2,email_verified=true WHERE id=$1")
        .bind(&uid)
        .bind(&email)
        .execute(&mut *tx)
        .await?;
    crate::events::publish_one(&mut tx, &uid, "account", None).await?;
    tx.commit().await?;
    Ok(true)
}

/// Re-authentication for sensitive settings: checks the caller's own password
/// (native hash, or a not-yet-migrated legacy password via Firebase).
pub async fn verify_password(
    state: &AppState,
    headers: &axum::http::HeaderMap,
    data: serde_json::Value,
) -> Result<serde_json::Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    crate::throttle(&state.db, "verify-password", &user.uid, 10).await?;
    let password = data["password"].as_str().unwrap_or_default().to_owned();
    let wrong = || ApiError::new("permission-denied", "รหัสผ่านไม่ถูกต้อง");
    if password.is_empty() || password.len() > 512 {
        return Err(wrong());
    }
    let row = sqlx::query("SELECT email,password_hash,legacy_password FROM accounts WHERE id=$1")
        .bind(&user.uid)
        .fetch_one(&state.db)
        .await?;
    let hash: Option<String> = row.get("password_hash");
    let valid = match hash {
        Some(hash) => auth::check_password(state, password, hash).await?,
        None if row.get::<bool, _>("legacy_password") => {
            let firebase = state.firebase_identity.clone().ok_or_else(wrong)?;
            let email: String = row.get("email");
            firebase
                .check_legacy_password(&email, &password)
                .await?
                .as_deref()
                == Some(user.uid.as_str())
        }
        None => false,
    };
    if !valid {
        return Err(wrong());
    }
    Ok(serde_json::json!({"verified":true}))
}

/// Wrong PINs allowed before the first lockout.
const KEY_BACKUP_MAX_ATTEMPTS: i32 = 5;
/// First lockout; each further failure doubles it, up to 64x (16 hours).
const KEY_BACKUP_LOCK_MINUTES: i32 = 15;

fn key_backup_share(data: &serde_json::Value) -> Result<Option<[u8; crate::key_backup::SHARE_LEN]>, ApiError> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    match data.get("serverShare") {
        None | Some(serde_json::Value::Null) => Ok(None),
        Some(value) => value
            .as_str()
            .and_then(|text| STANDARD.decode(text).ok())
            .and_then(|bytes| <[u8; crate::key_backup::SHARE_LEN]>::try_from(bytes.as_slice()).ok())
            .map(Some)
            .ok_or_else(|| ApiError::invalid("ข้อมูลสำรองกุญแจไม่ถูกต้อง")),
    }
}

fn key_backup_locked(minutes: i64) -> ApiError {
    let mut error = ApiError::new(
        "resource-exhausted",
        format!(
            "กรอกรหัส PIN ผิดหลายครั้ง ลองใหม่ได้ในอีก {} นาที",
            minutes.max(1)
        ),
    );
    error.details = Some(serde_json::json!({ "reason": "KEY_BACKUP_LOCKED", "retryAfterMinutes": minutes.max(1) }));
    error
}

fn key_backup_secret_missing() -> ApiError {
    ApiError::unavailable("ระบบกู้คืนกุญแจยังไม่พร้อม กรุณาลองใหม่ภายหลัง")
}

/// Stores or replaces the caller's client-encrypted E2EE key bundle. The
/// server never sees the PIN or the bundle key: it keeps an Argon2id hash of
/// the app's PIN proof (keyed with `KEY_BACKUP_SECRET` when configured) and,
/// for v3 bundles, the random server share sealed under that secret.
pub async fn set_key_backup(
    state: &AppState,
    headers: &axum::http::HeaderMap,
    data: serde_json::Value,
) -> Result<serde_json::Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    crate::throttle(&state.db, "set-key-backup", &user.uid, 5).await?;

    let pin_hash = data["pinHash"].as_str().unwrap_or_default().trim().to_owned();
    let bundle = data["encryptedBundle"].as_str().unwrap_or_default().trim().to_owned();

    if pin_hash.is_empty() || pin_hash.len() > 256 || bundle.is_empty() || bundle.len() > 16384 {
        return Err(ApiError::invalid("ข้อมูลสำรองกุญแจไม่ถูกต้อง"));
    }
    let share = key_backup_share(&data)?;
    let secret = state.key_backup.clone();
    // A v3 bundle cannot be opened without its share: refuse rather than
    // store a backup that could never be recovered.
    if share.is_some() && secret.is_none() {
        return Err(key_backup_secret_missing());
    }
    let sealed = match (&secret, &share) {
        (Some(secret), Some(share)) => Some(secret.seal(&user.uid, share)?),
        _ => None,
    };
    let verifier = match &secret {
        Some(secret) => secret.verifier_input(&user.uid, &pin_hash),
        None => pin_hash,
    };
    let argon_hash = auth::make_password_hash(state, verifier).await?;

    sqlx::query(
        "INSERT INTO e2ee_key_backups(user_id, pin_hash, encrypted_key_bundle, failed_attempts, locked_until,
            verifier_keyed, sealed_server_share, updated_at)
         VALUES($1, $2, $3, 0, NULL, $4, $5, now())
         ON CONFLICT(user_id) DO UPDATE SET
            pin_hash = EXCLUDED.pin_hash,
            encrypted_key_bundle = EXCLUDED.encrypted_key_bundle,
            verifier_keyed = EXCLUDED.verifier_keyed,
            sealed_server_share = EXCLUDED.sealed_server_share,
            failed_attempts = 0,
            locked_until = NULL,
            updated_at = now()",
    )
    .bind(&user.uid)
    .bind(argon_hash)
    .bind(bundle)
    .bind(secret.is_some())
    .bind(sealed)
    .execute(&state.db)
    .await?;

    Ok(serde_json::json!({
        "success": true,
        "backedUpAt": chrono::Utc::now().timestamp_millis()
    }))
}

/// Checks if caller has an active key backup and whether attempts are locked.
/// `serverShare` tells the app it may create a v3 backup.
pub async fn get_key_backup_status(
    state: &AppState,
    headers: &axum::http::HeaderMap,
) -> Result<serde_json::Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    let server_share = state.key_backup.is_some();

    let row = sqlx::query(
        "SELECT failed_attempts,
                (extract(epoch FROM locked_until)*1000)::bigint AS locked_until_ms,
                (extract(epoch FROM updated_at)*1000)::bigint AS updated_at_ms,
                COALESCE(locked_until > now(), false) AS is_locked
         FROM e2ee_key_backups WHERE user_id=$1",
    )
    .bind(&user.uid)
    .fetch_optional(&state.db)
    .await?;

    match row {
        Some(r) => {
            let failed: i32 = r.try_get("failed_attempts").unwrap_or(0);
            let is_locked: bool = r.try_get("is_locked").unwrap_or(false);
            let locked_until: Option<i64> = r.try_get("locked_until_ms").ok().flatten();
            let updated_at: Option<i64> = r.try_get("updated_at_ms").ok().flatten();
            Ok(serde_json::json!({
                "hasBackup": true,
                "isLocked": is_locked,
                "remainingAttempts": (KEY_BACKUP_MAX_ATTEMPTS - failed).max(0),
                "lockedUntil": if is_locked { locked_until.map(serde_json::Value::from) } else { None },
                "updatedAt": updated_at,
                "serverShare": server_share
            }))
        }
        None => Ok(serde_json::json!({
            "hasBackup": false,
            "isLocked": false,
            "remainingAttempts": KEY_BACKUP_MAX_ATTEMPTS,
            "lockedUntil": serde_json::Value::Null,
            "updatedAt": serde_json::Value::Null,
            "serverShare": server_share
        })),
    }
}

/// Returns the encrypted bundle (and its server share) for a correct PIN.
///
/// Every guess is charged before it is checked, in one row-locked UPDATE, so
/// parallel requests cannot run more guesses than the counter allows; the
/// lock for the attempt that reaches the limit is set by that same UPDATE
/// and lifted only if the PIN is right. Lockouts double while failures
/// continue: a million-PIN search takes decades instead of minutes.
pub async fn recover_key_backup(
    state: &AppState,
    headers: &axum::http::HeaderMap,
    data: serde_json::Value,
) -> Result<serde_json::Value, ApiError> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let user = auth::authenticate_session(state, headers).await?;
    crate::throttle(&state.db, "recover-key-backup", &user.uid, 10).await?;

    let pin_hash = data["pinHash"].as_str().unwrap_or_default().trim().to_owned();
    if pin_hash.is_empty() || pin_hash.len() > 256 {
        return Err(ApiError::invalid("กรุณาระบุรหัส PIN"));
    }
    let secret = state.key_backup.clone();

    let charged = sqlx::query(
        "UPDATE e2ee_key_backups SET
            failed_attempts = failed_attempts + 1,
            locked_until = CASE WHEN failed_attempts + 1 >= $2
                THEN now() + make_interval(mins => $3 * power(2, LEAST(failed_attempts + 1 - $2, 6))::int)
                ELSE locked_until END,
            updated_at = now()
         WHERE user_id = $1
           AND (locked_until IS NULL OR locked_until <= now())
           AND (NOT verifier_keyed OR $4)
         RETURNING pin_hash, encrypted_key_bundle, failed_attempts, verifier_keyed, sealed_server_share,
            CEIL(EXTRACT(epoch FROM locked_until - now()) / 60)::bigint AS lock_minutes",
    )
    .bind(&user.uid)
    .bind(KEY_BACKUP_MAX_ATTEMPTS)
    .bind(KEY_BACKUP_LOCK_MINUTES)
    .bind(secret.is_some())
    .fetch_optional(&state.db)
    .await?;

    let Some(row) = charged else {
        // Nothing was charged: say why without touching the counter.
        let state_row = sqlx::query(
            "SELECT verifier_keyed,
                    CEIL(EXTRACT(epoch FROM locked_until - now()) / 60)::bigint AS lock_minutes,
                    COALESCE(locked_until > now(), false) AS is_locked
             FROM e2ee_key_backups WHERE user_id=$1",
        )
        .bind(&user.uid)
        .fetch_optional(&state.db)
        .await?;
        return Err(match state_row {
            None => ApiError::new("not-found", "ไม่พบข้อมูลสำรองกุญแจสำหรับบัญชีนี้"),
            Some(r) if r.get::<bool, _>("is_locked") => {
                key_backup_locked(r.get::<Option<i64>, _>("lock_minutes").unwrap_or(1))
            }
            Some(_) => key_backup_secret_missing(),
        });
    };

    let attempts: i32 = row.get("failed_attempts");
    let keyed: bool = row.get("verifier_keyed");
    let stored: String = row.get("pin_hash");
    let verifier = match (&secret, keyed) {
        (Some(secret), true) => secret.verifier_input(&user.uid, &pin_hash),
        _ => pin_hash.clone(),
    };
    let checked = auth::check_password(state, verifier, stored).await;
    let valid = match checked {
        Ok(valid) => valid,
        Err(error) => {
            // Busy or internal: no PIN was tested, so give the attempt back.
            // The pre-set lock only exists because of this attempt.
            sqlx::query(
                "UPDATE e2ee_key_backups SET failed_attempts=GREATEST(failed_attempts-1,0),
                    locked_until=NULL, updated_at=now() WHERE user_id=$1",
            )
            .bind(&user.uid)
            .execute(&state.db)
            .await?;
            return Err(error);
        }
    };

    if !valid {
        if attempts >= KEY_BACKUP_MAX_ATTEMPTS {
            return Err(key_backup_locked(
                row.get::<Option<i64>, _>("lock_minutes").unwrap_or(KEY_BACKUP_LOCK_MINUTES as i64),
            ));
        }
        let remaining = KEY_BACKUP_MAX_ATTEMPTS - attempts;
        return Err(ApiError::new(
            "permission-denied",
            format!("รหัส PIN ไม่ถูกต้อง (เหลือโอกาสลองอีก {remaining} ครั้ง)"),
        ));
    }

    let share = match row.get::<Option<Vec<u8>>, _>("sealed_server_share") {
        None => None,
        Some(sealed) => {
            let secret = secret.as_ref().ok_or_else(key_backup_secret_missing)?;
            let Some(share) = secret.open(&user.uid, &sealed) else {
                tracing::error!("key backup share could not be unsealed");
                return Err(ApiError::internal());
            };
            Some(STANDARD.encode(share))
        }
    };

    // Correct PIN: clear the counter and the pre-set lock. A v2 verifier is
    // re-keyed now that the PIN proof is known to be right.
    let rekeyed = match (&secret, keyed) {
        (Some(secret), false) => auth::make_password_hash(state, secret.verifier_input(&user.uid, &pin_hash))
            .await
            .ok(),
        _ => None,
    };
    sqlx::query(
        "UPDATE e2ee_key_backups
         SET failed_attempts=0, locked_until=NULL, updated_at=now(),
             pin_hash=COALESCE($2, pin_hash), verifier_keyed=verifier_keyed OR $2 IS NOT NULL
         WHERE user_id=$1",
    )
    .bind(&user.uid)
    .bind(rekeyed)
    .execute(&state.db)
    .await?;

    let bundle: String = row.get("encrypted_key_bundle");
    Ok(serde_json::json!({
        "encryptedBundle": bundle,
        "serverShare": share
    }))
}

#[cfg(test)]
mod key_backup_tests {
    use super::*;
    use serde_json::{json, Value};
    use sqlx::PgPool;

    fn headers(token: &str) -> axum::http::HeaderMap {
        let mut headers = axum::http::HeaderMap::new();
        headers.insert("authorization", format!("Bearer {token}").parse().unwrap());
        headers
    }

    async fn state(pool: PgPool) -> AppState {
        crate::new_state(pool, vec![73; 32]).await.unwrap()
    }

    async fn signed_in(state: &AppState, email: &str) -> (String, String) {
        let response = auth::signup(
            State(state.clone()),
            Json(auth::Credentials {
                email: email.into(),
                password: "long enough unique test password".into(),
            }),
        )
        .await
        .unwrap()
        .0;
        let body = serde_json::to_value(&response).unwrap();
        (body["accessToken"].as_str().unwrap().to_owned(), body["user"]["uid"].as_str().unwrap().to_owned())
    }

    async fn set_backup(state: &AppState, token: &str, pin_hash: &str, bundle: &str) -> Result<Value, ApiError> {
        set_key_backup(state, &headers(token), json!({ "pinHash": pin_hash, "encryptedBundle": bundle })).await
    }

    #[sqlx::test(migrations = "./migrations")]
    async fn set_then_recover_returns_bundle_and_rejects_wrong_pin(pool: PgPool) {
        let state = state(pool).await;
        let (token, _) = signed_in(&state, "6912345701@psu.ac.th").await;
        let bundle = json!({ "v": 2, "ciphertext": "AAAA" }).to_string();

        let saved = set_backup(&state, &token, "auth-proof-correct", &bundle).await.unwrap();
        assert_eq!(saved["success"], json!(true));

        let status = get_key_backup_status(&state, &headers(&token)).await.unwrap();
        assert_eq!(status["hasBackup"], json!(true));
        assert_eq!(status["remainingAttempts"], json!(5));

        let recovered = recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-correct" }))
            .await
            .unwrap();
        assert_eq!(recovered["encryptedBundle"], json!(bundle));

        let wrong = recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-wrong" }))
            .await
            .unwrap_err();
        assert_eq!(wrong.code, "permission-denied");
    }

    #[sqlx::test(migrations = "./migrations")]
    async fn five_wrong_pins_lock_recovery_even_with_correct_pin(pool: PgPool) {
        let state = state(pool).await;
        let (token, _) = signed_in(&state, "6912345702@psu.ac.th").await;
        set_backup(&state, &token, "auth-proof-correct", &json!({ "v": 2 }).to_string()).await.unwrap();

        for _ in 0..4 {
            let error = recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-wrong" }))
                .await
                .unwrap_err();
            assert_eq!(error.code, "permission-denied");
        }
        let fifth = recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-wrong" }))
            .await
            .unwrap_err();
        assert_eq!(fifth.code, "resource-exhausted");

        let locked = recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-correct" }))
            .await
            .unwrap_err();
        assert_eq!(locked.code, "resource-exhausted");

        let status = get_key_backup_status(&state, &headers(&token)).await.unwrap();
        assert_eq!(status["isLocked"], json!(true));
        assert_eq!(status["remainingAttempts"], json!(0));
    }

    #[sqlx::test(migrations = "./migrations")]
    async fn recover_without_backup_returns_not_found(pool: PgPool) {
        let state = state(pool).await;
        let (token, _) = signed_in(&state, "6912345703@psu.ac.th").await;

        let error = recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-correct" }))
            .await
            .unwrap_err();
        assert_eq!(error.code, "not-found");

        let status = get_key_backup_status(&state, &headers(&token)).await.unwrap();
        assert_eq!(status["hasBackup"], json!(false));
    }

    fn with_secret(mut state: AppState, byte: u8) -> AppState {
        state.key_backup = Some(std::sync::Arc::new(
            crate::key_backup::KeyBackupSecret::new(&[byte; 32]).unwrap(),
        ));
        state
    }

    async fn attempts(state: &AppState, uid: &str) -> i32 {
        sqlx::query_scalar("SELECT failed_attempts FROM e2ee_key_backups WHERE user_id=$1")
            .bind(uid)
            .fetch_one(&state.db)
            .await
            .unwrap()
    }

    #[sqlx::test(migrations = "./migrations")]
    async fn parallel_wrong_pins_cannot_outrun_the_attempt_limit(pool: PgPool) {
        let state = state(pool).await;
        let (token, uid) = signed_in(&state, "6912345704@psu.ac.th").await;
        set_backup(&state, &token, "auth-proof-correct", "{\"v\":2}").await.unwrap();
        // The old read-then-write counter let every one of these be checked.
        let guesses = (0..9).map(|_| {
            let state = state.clone();
            let token = token.clone();
            async move {
                recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-wrong" }))
                    .await
                    .unwrap_err()
                    .code
            }
        });
        let codes = futures_util::future::join_all(guesses).await;
        let checked = codes.iter().filter(|code| **code == "permission-denied").count();
        assert!(checked <= 4, "{codes:?}");
        assert!(attempts(&state, &uid).await <= KEY_BACKUP_MAX_ATTEMPTS, "{codes:?}");
        // Whatever ran, the correct PIN is now behind the lock or still allowed
        // only if fewer than five guesses were really tested.
        let status = get_key_backup_status(&state, &headers(&token)).await.unwrap();
        assert_eq!(
            status["isLocked"],
            json!(attempts(&state, &uid).await >= KEY_BACKUP_MAX_ATTEMPTS)
        );
    }

    async fn lock_minutes(state: &AppState, uid: &str) -> f64 {
        sqlx::query_scalar(
            "SELECT EXTRACT(epoch FROM locked_until - now())::float8 / 60 FROM e2ee_key_backups WHERE user_id=$1",
        )
        .bind(uid)
        .fetch_one(&state.db)
        .await
        .unwrap()
    }

    async fn expire_lock(state: &AppState, uid: &str) {
        sqlx::query("UPDATE e2ee_key_backups SET locked_until=now()-interval '1 second' WHERE user_id=$1")
            .bind(uid)
            .execute(&state.db)
            .await
            .unwrap();
    }

    #[sqlx::test(migrations = "./migrations")]
    async fn lockouts_double_while_wrong_pins_continue(pool: PgPool) {
        let state = state(pool).await;
        let (token, uid) = signed_in(&state, "6912345705@psu.ac.th").await;
        set_backup(&state, &token, "auth-proof-correct", "{\"v\":2}").await.unwrap();
        for _ in 0..5 {
            let _ = recover_key_backup(&state, &headers(&token), json!({ "pinHash": "wrong" })).await;
        }
        assert!((14.0..=15.0).contains(&lock_minutes(&state, &uid).await));
        expire_lock(&state, &uid).await;
        let error = recover_key_backup(&state, &headers(&token), json!({ "pinHash": "wrong" }))
            .await
            .unwrap_err();
        assert_eq!(error.details.unwrap()["reason"], "KEY_BACKUP_LOCKED");
        assert!((29.0..=30.0).contains(&lock_minutes(&state, &uid).await));
        // A locked request is refused without being counted.
        let before = attempts(&state, &uid).await;
        let _ = recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-correct" })).await;
        assert_eq!(attempts(&state, &uid).await, before);
        expire_lock(&state, &uid).await;
        // The right PIN after a lockout clears everything.
        recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-correct" }))
            .await
            .unwrap();
        assert_eq!(attempts(&state, &uid).await, 0);
    }

    #[sqlx::test(migrations = "./migrations")]
    async fn a_database_copy_alone_cannot_test_pins_or_open_v3_backups(pool: PgPool) {
        use base64::{engine::general_purpose::STANDARD, Engine};
        let state = with_secret(state(pool).await, 7);
        let (token, uid) = signed_in(&state, "6912345706@psu.ac.th").await;
        let share = STANDARD.encode([5_u8; 32]);
        let status = get_key_backup_status(&state, &headers(&token)).await.unwrap();
        assert_eq!(status["serverShare"], true);
        set_key_backup(&state, &headers(&token), json!({
            "pinHash": "auth-proof-correct", "encryptedBundle": "{\"v\":3}", "serverShare": share,
        }))
        .await
        .unwrap();
        let row = sqlx::query("SELECT pin_hash, sealed_server_share, verifier_keyed FROM e2ee_key_backups WHERE user_id=$1")
            .bind(&uid)
            .fetch_one(&state.db)
            .await
            .unwrap();
        // The stored verifier does not accept the PIN proof itself, and the
        // stored share is sealed, not the share.
        let stored: String = row.get("pin_hash");
        assert!(!auth::check_password(&state, "auth-proof-correct".into(), stored).await.unwrap());
        let sealed: Vec<u8> = row.get("sealed_server_share");
        assert!(!sealed.windows(32).any(|window| window == [5_u8; 32]));
        assert!(row.get::<bool, _>("verifier_keyed"));

        let recovered = recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-correct" }))
            .await
            .unwrap();
        assert_eq!(recovered["serverShare"], json!(share));
        assert_eq!(recovered["encryptedBundle"], "{\"v\":3}");

        // A server without the secret cannot check a keyed verifier and does
        // not burn an attempt trying.
        let mut bare = state.clone();
        bare.key_backup = None;
        let error = recover_key_backup(&bare, &headers(&token), json!({ "pinHash": "auth-proof-correct" }))
            .await
            .unwrap_err();
        assert_eq!(error.code, "unavailable");
        assert_eq!(attempts(&state, &uid).await, 0);
        let error = set_key_backup(&bare, &headers(&token), json!({
            "pinHash": "auth-proof-correct", "encryptedBundle": "{\"v\":3}", "serverShare": share,
        }))
        .await
        .unwrap_err();
        assert_eq!(error.code, "unavailable");
        // A different secret opens nothing.
        let wrong_secret = with_secret(state.clone(), 8);
        assert!(recover_key_backup(&wrong_secret, &headers(&token), json!({ "pinHash": "auth-proof-correct" }))
            .await
            .is_err());
    }

    #[sqlx::test(migrations = "./migrations")]
    async fn v2_verifiers_are_rekeyed_after_a_correct_pin(pool: PgPool) {
        let bare = state(pool).await;
        let (token, uid) = signed_in(&bare, "6912345707@psu.ac.th").await;
        set_backup(&bare, &token, "auth-proof-correct", "{\"v\":2}").await.unwrap();
        let state = with_secret(bare.clone(), 7);
        let recovered = recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-correct" }))
            .await
            .unwrap();
        assert_eq!(recovered["serverShare"], serde_json::Value::Null);
        let keyed: bool = sqlx::query_scalar("SELECT verifier_keyed FROM e2ee_key_backups WHERE user_id=$1")
            .bind(&uid)
            .fetch_one(&state.db)
            .await
            .unwrap();
        assert!(keyed);
        recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-correct" }))
            .await
            .unwrap();
        assert!(recover_key_backup(&state, &headers(&token), json!({ "pinHash": "auth-proof-wrong" }))
            .await
            .is_err());
    }
}
