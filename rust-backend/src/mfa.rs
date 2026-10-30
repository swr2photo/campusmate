//! Password/Google first factor followed by a UV-required WebAuthn passkey.
//! Browser callbacks carry only a one-use, PKCE-bound exchange code.
use crate::{auth, error::ApiError, AppState};
use axum::{
    extract::State,
    http::{header, HeaderMap, HeaderValue},
    response::{Html, IntoResponse, Response},
    Json,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::{PgConnection, Row};
use uuid::Uuid;
use webauthn_rs::prelude::*;

fn digest(value: &str) -> Vec<u8> {
    Sha256::digest(value.as_bytes()).to_vec()
}
fn denied() -> ApiError {
    ApiError::new(
        "permission-denied",
        "ยืนยันขั้นตอนที่สองไม่สำเร็จ หรือคำขอหมดอายุ กรุณาเริ่มใหม่",
    )
}
fn origin() -> Result<url::Url, ApiError> {
    let value = std::env::var("MFA_ORIGIN")
        .unwrap_or_else(|_| "https://campusmate-backend-502731779521.fly.dev".into());
    let url = url::Url::parse(&value).map_err(|_| ApiError::internal())?;
    if url.scheme() != "https"
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(ApiError::internal());
    }
    Ok(url)
}
/// The WebAuthn relying party ID. `MFA_RP_ID` may name a registrable parent of
/// the origin's host (getcampusmate.app for api.getcampusmate.app), so the
/// API can move between subdomains without orphaning passkeys. Defaults to the
/// origin's host.
fn rp_id() -> Result<String, ApiError> {
    let host = origin()?
        .host_str()
        .ok_or_else(ApiError::internal)?
        .to_owned();
    resolve_rp_id(&host, std::env::var("MFA_RP_ID").ok().as_deref())
}
/// The configured RP ID if it is the host or a parent domain of it (never a
/// bare suffix such as `app`); the host itself when none is configured.
fn resolve_rp_id(host: &str, configured: Option<&str>) -> Result<String, ApiError> {
    let id = configured
        .map(|value| value.trim().to_ascii_lowercase())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| host.to_owned());
    if id.contains('.') && (host == id || host.ends_with(&format!(".{id}"))) {
        Ok(id)
    } else {
        Err(ApiError::internal())
    }
}
fn webauthn() -> Result<Webauthn, ApiError> {
    let url = origin()?;
    WebauthnBuilder::new(&rp_id()?, &url)
        .and_then(|builder| builder.rp_name("CampusMate").build())
        .map_err(|_| ApiError::internal())
}
/// Every passkey on the account was registered for an earlier RP ID. A browser
/// will not offer it here, so the person signs in with a backup code and
/// creates a new passkey.
fn domain_changed() -> ApiError {
    let mut error = ApiError::new(
        "failed-precondition",
        "passkey เดิมของบัญชีนี้ผูกกับที่อยู่เดิมของ CampusMate จึงใช้ยืนยันที่นี่ไม่ได้แล้ว กรุณาใช้รหัสสำรองด้านล่าง แล้วปิดและเปิดการยืนยันสองชั้นอีกครั้งในหน้าความปลอดภัยของบัญชีเพื่อสร้าง passkey ใหม่",
    );
    error.details = Some(json!({"reason": "PASSKEY_DOMAIN_CHANGED"}));
    error
}
async fn enabled(db: &mut PgConnection, uid: &str) -> Result<bool, ApiError> {
    let enabled: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM user_mfa WHERE user_id=$1 AND enabled)")
            .bind(uid)
            .fetch_one(db)
            .await?;
    Ok(enabled)
}
async fn ticket(
    db: &mut PgConnection,
    uid: &str,
    family: Uuid,
    kind: &str,
) -> Result<Value, ApiError> {
    let token = auth::new_token()?;
    sqlx::query("DELETE FROM mfa_challenges WHERE user_id=$1 AND expires_at<=now()")
        .bind(uid)
        .execute(&mut *db)
        .await?;
    sqlx::query(
        "INSERT INTO mfa_challenges(id,user_id,family_id,kind,token_hash) VALUES($1,$2,$3,$4,$5)",
    )
    .bind(Uuid::new_v4())
    .bind(uid)
    .bind(family)
    .bind(kind)
    .bind(digest(&token))
    .execute(db)
    .await?;
    Ok(
        json!({"required":true,"ticket":token,"url":format!("{}v1/mfa/page",origin()?),"expiresIn":300,"kind":kind}),
    )
}
pub(crate) async fn login_challenge(
    db: &mut PgConnection,
    uid: &str,
    family: Uuid,
) -> Result<Option<Value>, ApiError> {
    if !enabled(db, uid).await? {
        return Ok(None);
    }
    let verified: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM mfa_families WHERE family_id=$1 AND user_id=$2)",
    )
    .bind(family)
    .bind(uid)
    .fetch_one(&mut *db)
    .await?;
    if verified {
        return Ok(None);
    }
    let challenge = ticket(db, uid, family, "login").await?;
    Ok(Some(challenge))
}

pub async fn status(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let user = auth::authenticate_session(&state, &headers).await?;
    let mut conn = state.db.acquire().await?;
    let is_enabled = enabled(&mut conn, &user.uid).await?;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM mfa_credentials WHERE user_id=$1")
        .bind(&user.uid)
        .fetch_one(&mut *conn)
        .await?;
    let usable: i64 =
        sqlx::query_scalar("SELECT count(*) FROM mfa_credentials WHERE user_id=$1 AND rp_id=$2")
            .bind(&user.uid)
            .bind(rp_id().unwrap_or_default())
            .fetch_one(&mut *conn)
            .await?;
    let remaining: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM mfa_recovery_codes WHERE user_id=$1 AND used_at IS NULL",
    )
    .bind(&user.uid)
    .fetch_one(&mut *conn)
    .await?;
    Ok(Json(json!({
        "enabled": is_enabled,
        "available": webauthn().is_ok(),
        "credentialCount": count,
        "recoveryCodesRemaining": remaining,
        // Enabled, but every passkey belongs to an earlier domain.
        "needsReenrollment": is_enabled && usable == 0,
    })))
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ManageInput {
    #[serde(default)]
    password: String,
}
pub async fn enroll(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<ManageInput>,
) -> Result<Json<Value>, ApiError> {
    let user = auth::authenticate_session(&state, &headers).await?;
    crate::throttle(&state.db, "mfa-enroll", &user.uid, 5).await?;
    if !input.password.is_empty() {
        crate::account::verify_password(&state, &headers, json!({"password":input.password}))
            .await?;
    }
    let mut tx = state.db.begin().await?;
    sqlx::query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    auth::reauthorize_session(&mut tx, &headers).await?;
    let row = sqlx::query("SELECT s.family_id,(SELECT min(created_at)>now()-interval '5 minutes' FROM sessions WHERE family_id=s.family_id AND user_id=s.user_id) AS recent FROM sessions s WHERE s.access_hash=$1")
        .bind(auth::bearer_hash(&headers)?).fetch_one(&mut *tx).await?;
    if input.password.is_empty() && !row.get::<bool, _>("recent") {
        return Err(ApiError::new(
            "failed-precondition",
            "กรุณาใส่รหัสผ่าน หรือเข้าสู่ระบบใหม่ก่อนเปิดการยืนยันสองชั้น",
        ));
    }
    if enabled(&mut tx, &user.uid).await? {
        return Err(ApiError::new("already-exists", "เปิดการยืนยันสองชั้นอยู่แล้ว"));
    }
    let value = ticket(&mut tx, &user.uid, row.get("family_id"), "enroll").await?;
    tx.commit().await?;
    Ok(Json(value))
}
pub async fn disable(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let user = auth::authenticate_session(&state, &headers).await?;
    crate::throttle(&state.db, "mfa-disable", &user.uid, 5).await?;
    let mut tx = state.db.begin().await?;
    sqlx::query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    auth::reauthorize_session(&mut tx, &headers).await?;
    if !enabled(&mut tx, &user.uid).await? {
        return Err(denied());
    }
    let family: Uuid = sqlx::query_scalar("SELECT family_id FROM sessions WHERE access_hash=$1")
        .bind(auth::bearer_hash(&headers)?)
        .fetch_one(&mut *tx)
        .await?;
    let value = ticket(&mut tx, &user.uid, family, "disable").await?;
    tx.commit().await?;
    Ok(Json(value))
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CeremonyInput {
    ticket: String,
    proof_hash: String,
    response: Option<Value>,
    recovery_code: Option<String>,
    email_code: Option<String>,
}
fn valid_hash(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}
async fn owner(state: &AppState, input: &CeremonyInput) -> Result<String, ApiError> {
    if !valid_hash(&input.ticket) || !valid_hash(&input.proof_hash) {
        return Err(denied());
    }
    let uid: Option<String> = sqlx::query_scalar("SELECT user_id FROM mfa_challenges WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() AND failures<5")
        .bind(digest(&input.ticket)).fetch_optional(&state.db).await?;
    let uid = uid.ok_or_else(denied)?;
    crate::throttle(&state.db, "mfa-ceremony", &uid, 20).await?;
    Ok(uid)
}
async fn lock_account(db: &mut PgConnection, uid: &str) -> Result<(), ApiError> {
    sqlx::query(
        "SELECT id FROM accounts WHERE id=$1 AND NOT suspended AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(uid)
    .fetch_optional(db)
    .await?
    .ok_or_else(denied)?;
    Ok(())
}
/// The account's passkeys for the current relying party; older ones cannot sign here.
async fn credentials(db: &mut PgConnection, uid: &str) -> Result<Vec<Passkey>, ApiError> {
    let rows: Vec<Value> = sqlx::query_scalar(
        "SELECT passkey FROM mfa_credentials WHERE user_id=$1 AND rp_id=$2 ORDER BY created_at LIMIT 10",
    )
    .bind(uid)
    .bind(rp_id()?)
    .fetch_all(db)
    .await?;
    rows.into_iter()
        .map(|v| serde_json::from_value(v).map_err(|_| ApiError::internal()))
        .collect()
}
async fn locked_ticket(
    db: &mut PgConnection,
    input: &CeremonyInput,
) -> Result<sqlx::postgres::PgRow, ApiError> {
    let row = sqlx::query("SELECT * FROM mfa_challenges WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() AND failures<5 FOR UPDATE")
        .bind(digest(&input.ticket)).fetch_optional(&mut *db).await?.ok_or_else(denied)?;
    if row
        .get::<Option<String>, _>("proof_hash")
        .is_some_and(|proof| proof != input.proof_hash)
    {
        return Err(denied());
    }
    if row.get::<String, _>("kind") != "login" {
        let live: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM sessions WHERE family_id=$1 AND user_id=$2 AND revoked_at IS NULL AND used_at IS NULL AND refresh_expires_at>now())")
            .bind(row.get::<Uuid,_>("family_id")).bind(row.get::<String,_>("user_id")).fetch_one(db).await?;
        if !live {
            return Err(denied());
        }
    }
    Ok(row)
}
pub async fn begin(
    State(state): State<AppState>,
    Json(input): Json<CeremonyInput>,
) -> Result<Json<Value>, ApiError> {
    let uid = owner(&state, &input).await?;
    let mut tx = state.db.begin().await?;
    lock_account(&mut tx, &uid).await?;
    let row = locked_ticket(&mut tx, &input).await?;
    if row
        .get::<Option<chrono::DateTime<chrono::Utc>>, _>("verified_at")
        .is_some()
    {
        return Err(denied());
    }
    let kind: String = row.get("kind");
    let wa = webauthn()?;
    let (options, ceremony) = if kind == "enroll" {
        if enabled(&mut tx, &uid).await? {
            return Err(denied());
        }
        let hash = digest(&uid);
        let id = Uuid::from_slice(&hash[..16]).map_err(|_| ApiError::internal())?;
        let (options, ceremony) = wa
            .start_passkey_registration(id, &uid, "CampusMate", None)
            .map_err(|_| denied())?;
        (
            serde_json::to_value(options),
            serde_json::to_value(ceremony),
        )
    } else {
        if !enabled(&mut tx, &uid).await? {
            return Err(denied());
        }
        let creds = credentials(&mut tx, &uid).await?;
        if creds.is_empty() {
            return Err(domain_changed());
        }
        let (options, ceremony) = wa
            .start_passkey_authentication(&creds)
            .map_err(|_| denied())?;
        (
            serde_json::to_value(options),
            serde_json::to_value(ceremony),
        )
    };
    let options = options.map_err(|_| ApiError::internal())?;
    sqlx::query("UPDATE mfa_challenges SET proof_hash=$2,ceremony=$3 WHERE id=$1")
        .bind(row.get::<Uuid, _>("id"))
        .bind(&input.proof_hash)
        .bind(ceremony.map_err(|_| ApiError::internal())?)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({"kind":kind,"options":options})))
}
pub async fn finish(
    State(state): State<AppState>,
    Json(input): Json<CeremonyInput>,
) -> Result<Json<Value>, ApiError> {
    let uid = owner(&state, &input).await?;
    let mut tx = state.db.begin().await?;
    lock_account(&mut tx, &uid).await?;
    let row = locked_ticket(&mut tx, &input).await?;
    if row.get::<Option<String>, _>("proof_hash").as_deref() != Some(input.proof_hash.as_str())
        || row
            .get::<Option<chrono::DateTime<chrono::Utc>>, _>("verified_at")
            .is_some()
    {
        return Err(denied());
    }
    let id: Uuid = row.get("id");
    let kind: String = row.get("kind");
    let ceremony: Option<Value> = row.get("ceremony");
    let wa = webauthn()?;
    let response = input.response.ok_or_else(denied)?;
    let verified: Result<Option<Passkey>, ApiError> = if kind == "enroll" {
        let verify = || -> Result<Passkey, ApiError> {
            let reg: RegisterPublicKeyCredential =
                serde_json::from_value(response).map_err(|_| denied())?;
            let session: PasskeyRegistration =
                serde_json::from_value(ceremony.ok_or_else(denied)?).map_err(|_| denied())?;
            wa.finish_passkey_registration(&reg, &session)
                .map_err(|_| denied())
        };
        verify().map(Some)
    } else {
        let verify = || -> Result<AuthenticationResult, ApiError> {
            let auth: PublicKeyCredential =
                serde_json::from_value(response).map_err(|_| denied())?;
            let session: PasskeyAuthentication =
                serde_json::from_value(ceremony.ok_or_else(denied)?).map_err(|_| denied())?;
            wa.finish_passkey_authentication(&auth, &session)
                .map_err(|_| denied())
        };
        match verify() {
            Ok(result) if result.user_verified() => {
                let mut matched = false;
                for mut passkey in credentials(&mut tx, &uid).await? {
                    if passkey.update_credential(&result).is_some() {
                        matched = true;
                        sqlx::query("UPDATE mfa_credentials SET passkey=$2 WHERE credential_id=$1 AND user_id=$3")
                            .bind(URL_SAFE_NO_PAD.encode(passkey.cred_id().as_ref())).bind(serde_json::to_value(passkey).map_err(|_|ApiError::internal())?).bind(&uid).execute(&mut *tx).await?;
                    }
                }
                if matched {
                    Ok(None)
                } else {
                    Err(denied())
                }
            }
            Ok(_) => Err(denied()),
            Err(error) => Err(error),
        }
    };
    let passkey = match verified {
        Ok(value) => value,
        Err(error) => {
            sqlx::query("UPDATE mfa_challenges SET failures=failures+1,ceremony=NULL WHERE id=$1")
                .bind(id)
                .execute(&mut *tx)
                .await?;
            tx.commit().await?;
            return Err(error);
        }
    };
    let code = auth::new_token()?;
    sqlx::query("UPDATE mfa_challenges SET verified_at=now(),exchange_hash=$2,new_passkey=$3,ceremony=NULL WHERE id=$1")
        .bind(id).bind(digest(&code)).bind(passkey.map(serde_json::to_value).transpose().map_err(|_|ApiError::internal())?).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"code":code})))
}
pub async fn recover(
    State(state): State<AppState>,
    Json(input): Json<CeremonyInput>,
) -> Result<Json<Value>, ApiError> {
    let uid = owner(&state, &input).await?;
    crate::throttle(&state.db, "mfa-recovery", &uid, 5).await?;
    let code = input
        .recovery_code
        .as_deref()
        .unwrap_or_default()
        .replace('-', "")
        .to_ascii_lowercase();
    if code.len() != 32 || !code.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(denied());
    }
    let mut tx = state.db.begin().await?;
    lock_account(&mut tx, &uid).await?;
    let row = locked_ticket(&mut tx, &input).await?;
    if row.get::<String, _>("kind") == "enroll"
        || row
            .get::<Option<chrono::DateTime<chrono::Utc>>, _>("verified_at")
            .is_some()
    {
        return Err(denied());
    }
    let used=sqlx::query("UPDATE mfa_recovery_codes SET used_at=now() WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL RETURNING user_id")
        .bind(&uid).bind(digest(&code)).fetch_optional(&mut *tx).await?;
    if used.is_none() {
        sqlx::query("UPDATE mfa_challenges SET failures=failures+1 WHERE id=$1")
            .bind(row.get::<Uuid, _>("id"))
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Err(denied());
    }
    let exchange = auth::new_token()?;
    sqlx::query("UPDATE mfa_challenges SET proof_hash=$2,verified_at=now(),exchange_hash=$3,ceremony=NULL WHERE id=$1")
        .bind(row.get::<Uuid,_>("id")).bind(&input.proof_hash).bind(digest(&exchange)).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"code":exchange})))
}
fn expired_email_code() -> ApiError {
    ApiError::new(
        "deadline-exceeded",
        "รหัสจากอีเมลหมดอายุหรือใช้ไปแล้ว กรุณากดส่งรหัสใหม่",
    )
}
/// `6710210317@psu.ac.th` -> `67••••17@psu.ac.th`: enough to recognise the
/// inbox without revealing the address to someone holding only the password.
fn mask_email(email: &str) -> String {
    let (local, domain) = email.split_once('@').unwrap_or((email, ""));
    let chars: Vec<char> = local.chars().collect();
    let shown = if chars.len() > 4 { 2 } else { 1 };
    let head: String = chars.iter().take(shown).collect();
    let tail: String = if chars.len() > 4 {
        chars[chars.len() - 2..].iter().collect()
    } else {
        String::new()
    };
    format!("{head}••••{tail}@{domain}")
}
/// Last resort when both the passkey and every recovery code are lost: mails
/// a six-digit code to the account address. Admin accounts must use a
/// recovery code, so a stolen password plus inbox cannot reach the console.
pub async fn email_code(
    State(state): State<AppState>,
    Json(input): Json<CeremonyInput>,
) -> Result<Json<Value>, ApiError> {
    let uid = owner(&state, &input).await?;
    crate::throttle(&state.db, "mfa-email-code", &uid, 2).await?;
    let mut tx = state.db.begin().await?;
    lock_account(&mut tx, &uid).await?;
    let row = locked_ticket(&mut tx, &input).await?;
    if row.get::<String, _>("kind") == "enroll"
        || row
            .get::<Option<chrono::DateTime<chrono::Utc>>, _>("verified_at")
            .is_some()
        || !enabled(&mut tx, &uid).await?
    {
        return Err(denied());
    }
    let account = sqlx::query("SELECT email,role FROM accounts WHERE id=$1")
        .bind(&uid)
        .fetch_one(&mut *tx)
        .await?;
    if account.get::<String, _>("role") != "user" {
        return Err(ApiError::new(
            "failed-precondition",
            "บัญชีผู้ดูแลระบบกู้คืนทางอีเมลไม่ได้ กรุณาใช้รหัสสำรอง หรือติดต่อผู้ดูแลระบบหลัก",
        ));
    }
    let email: String = account.get("email");
    let code = crate::account::otp_code()?;
    sqlx::query(
        "INSERT INTO account_otps(user_id,purpose,code_hash,expires_at) VALUES($1,'mfa_recovery',$2,now()+interval '10 minutes')
         ON CONFLICT(user_id,purpose) DO UPDATE SET code_hash=excluded.code_hash,attempts=0,expires_at=excluded.expires_at,used_at=NULL,created_at=now()",
    )
    .bind(&uid)
    .bind(digest(&code))
    .execute(&mut *tx)
    .await?;
    // Only the page that asked may use the code, and the challenge outlives
    // the code so a slow inbox cannot strand the user.
    sqlx::query("UPDATE mfa_challenges SET proof_hash=$2,expires_at=GREATEST(expires_at,now()+interval '10 minutes') WHERE id=$1")
        .bind(row.get::<Uuid, _>("id"))
        .bind(&input.proof_hash)
        .execute(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO outbox(kind,user_id,payload) VALUES('mfa_recovery_otp',$1,$2)")
        .bind(&uid)
        .bind(json!({"email":email,"code":code}))
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({"sent":true,"email":mask_email(&email)})))
}
/// Finishes a challenge with the emailed code. Five wrong codes void it. The
/// exchange that follows turns 2FA off so the owner can enrol a new passkey.
pub async fn email_recover(
    State(state): State<AppState>,
    Json(input): Json<CeremonyInput>,
) -> Result<Json<Value>, ApiError> {
    let uid = owner(&state, &input).await?;
    let code = input.email_code.as_deref().unwrap_or_default().trim();
    if code.len() != 6 || !code.bytes().all(|b| b.is_ascii_digit()) {
        return Err(ApiError::invalid("กรุณาใส่รหัส 6 หลักจากอีเมล"));
    }
    let mut tx = state.db.begin().await?;
    lock_account(&mut tx, &uid).await?;
    let row = locked_ticket(&mut tx, &input).await?;
    if row.get::<String, _>("kind") == "enroll"
        || row.get::<Option<String>, _>("proof_hash").as_deref() != Some(input.proof_hash.as_str())
        || row
            .get::<Option<chrono::DateTime<chrono::Utc>>, _>("verified_at")
            .is_some()
    {
        return Err(denied());
    }
    let otp = sqlx::query(
        "SELECT code_hash,attempts,expires_at>now() AND used_at IS NULL AS live FROM account_otps
         WHERE user_id=$1 AND purpose='mfa_recovery' FOR UPDATE",
    )
    .bind(&uid)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(expired_email_code)?;
    if !otp.get::<bool, _>("live") || otp.get::<i32, _>("attempts") >= 5 {
        return Err(expired_email_code());
    }
    if otp.get::<Vec<u8>, _>("code_hash") != digest(code) {
        sqlx::query("UPDATE account_otps SET attempts=attempts+1 WHERE user_id=$1 AND purpose='mfa_recovery'")
            .bind(&uid)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Err(ApiError::new(
            "permission-denied",
            "รหัสจากอีเมลไม่ถูกต้อง กรุณาตรวจสอบอีเมลฉบับล่าสุดอีกครั้ง",
        ));
    }
    sqlx::query("DELETE FROM account_otps WHERE user_id=$1 AND purpose='mfa_recovery'")
        .bind(&uid)
        .execute(&mut *tx)
        .await?;
    let exchange = auth::new_token()?;
    sqlx::query("UPDATE mfa_challenges SET verified_at=now(),exchange_hash=$2,reset_mfa=true,ceremony=NULL WHERE id=$1")
        .bind(row.get::<Uuid, _>("id"))
        .bind(digest(&exchange))
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(json!({"code":exchange,"mfaReset":true})))
}
/// Replaces the account's recovery codes with ten new ones. Only digests are
/// stored; the plain codes are returned once.
async fn new_recovery_codes(db: &mut PgConnection, uid: &str) -> Result<Vec<String>, ApiError> {
    sqlx::query("DELETE FROM mfa_recovery_codes WHERE user_id=$1")
        .bind(uid)
        .execute(&mut *db)
        .await?;
    let mut codes = Vec::new();
    for _ in 0..10 {
        let raw = auth::new_token()?[..32].to_owned();
        sqlx::query("INSERT INTO mfa_recovery_codes(user_id,code_hash) VALUES($1,$2)")
            .bind(uid)
            .bind(digest(&raw))
            .execute(&mut *db)
            .await?;
        codes.push(
            raw.as_bytes()
                .chunks(8)
                .map(|c| String::from_utf8_lossy(c).to_ascii_uppercase())
                .collect::<Vec<_>>()
                .join("-"),
        );
    }
    Ok(codes)
}
/// Issues a fresh set of recovery codes (the old ones stop working). Needs
/// the password, or a sign-in from the last five minutes, like enrolment.
pub async fn regenerate_recovery_codes(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<ManageInput>,
) -> Result<Json<Value>, ApiError> {
    let user = auth::authenticate_session(&state, &headers).await?;
    crate::throttle(&state.db, "mfa-recovery-codes", &user.uid, 3).await?;
    if !input.password.is_empty() {
        crate::account::verify_password(&state, &headers, json!({"password":input.password}))
            .await?;
    }
    let mut tx = state.db.begin().await?;
    sqlx::query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    auth::reauthorize_session(&mut tx, &headers).await?;
    let recent: bool = sqlx::query_scalar("SELECT COALESCE((SELECT min(created_at)>now()-interval '5 minutes' FROM sessions WHERE family_id=s.family_id AND user_id=s.user_id),false) FROM sessions s WHERE s.access_hash=$1")
        .bind(auth::bearer_hash(&headers)?).fetch_one(&mut *tx).await?;
    if input.password.is_empty() && !recent {
        return Err(ApiError::new(
            "failed-precondition",
            "กรุณาใส่รหัสผ่าน หรือเข้าสู่ระบบใหม่ก่อนสร้างรหัสสำรองชุดใหม่",
        ));
    }
    if !enabled(&mut tx, &user.uid).await? {
        return Err(ApiError::new(
            "failed-precondition",
            "ยังไม่ได้เปิดการยืนยันสองชั้น",
        ));
    }
    let codes = new_recovery_codes(&mut tx, &user.uid).await?;
    tx.commit().await?;
    Ok(Json(json!({"recoveryCodes":codes})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ExchangeInput {
    code: String,
    verifier: String,
}
pub async fn exchange(
    State(state): State<AppState>,
    Json(input): Json<ExchangeInput>,
) -> Result<Json<Value>, ApiError> {
    if !valid_hash(&input.code) || !valid_hash(&input.verifier) {
        return Err(denied());
    }
    let uid:Option<String>=sqlx::query_scalar("SELECT user_id FROM mfa_challenges WHERE exchange_hash=$1 AND used_at IS NULL AND verified_at IS NOT NULL AND expires_at>now()")
        .bind(digest(&input.code)).fetch_optional(&state.db).await?;
    let uid = uid.ok_or_else(denied)?;
    crate::throttle(&state.db, "mfa-exchange", &uid, 10).await?;
    let mut tx = state.db.begin().await?;
    lock_account(&mut tx, &uid).await?;
    let row=sqlx::query("UPDATE mfa_challenges SET used_at=now() WHERE exchange_hash=$1 AND proof_hash=$2 AND used_at IS NULL AND verified_at IS NOT NULL AND expires_at>now() RETURNING *")
        .bind(digest(&input.code)).bind(hex::encode(digest(&input.verifier))).fetch_optional(&mut *tx).await?.ok_or_else(denied)?;
    let kind: String = row.get("kind");
    let family: Uuid = row.get("family_id");
    let id: Uuid = row.get("id");
    if kind != "login" {
        let live:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM sessions WHERE family_id=$1 AND user_id=$2 AND revoked_at IS NULL AND used_at IS NULL AND refresh_expires_at>now())")
            .bind(family).bind(&uid).fetch_one(&mut *tx).await?;
        if !live {
            return Err(denied());
        }
    }
    let mut recovery = Vec::new();
    if kind == "enroll" {
        if enabled(&mut tx, &uid).await? {
            return Err(denied());
        }
        let passkey: Passkey = serde_json::from_value(
            row.get::<Option<Value>, _>("new_passkey")
                .ok_or_else(denied)?,
        )
        .map_err(|_| denied())?;
        sqlx::query(
            "INSERT INTO mfa_credentials(credential_id,user_id,passkey,rp_id) VALUES($1,$2,$3,$4)",
        )
        .bind(URL_SAFE_NO_PAD.encode(passkey.cred_id().as_ref()))
        .bind(&uid)
        .bind(serde_json::to_value(passkey).map_err(|_| ApiError::internal())?)
        .bind(rp_id()?)
        .execute(&mut *tx)
        .await?;
        sqlx::query("INSERT INTO user_mfa(user_id,enabled) VALUES($1,true) ON CONFLICT(user_id) DO UPDATE SET enabled=true,updated_at=now()")
            .bind(&uid).execute(&mut *tx).await?;
        recovery = new_recovery_codes(&mut tx, &uid).await?;
    } else if !enabled(&mut tx, &uid).await? {
        return Err(denied());
    }
    // Verified by an emailed code: 2FA goes off with this exchange, and a
    // login also signs out every other device.
    let reset: bool = row.get("reset_mfa");
    if reset && kind == "login" {
        sqlx::query("UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL")
            .bind(&uid)
            .execute(&mut *tx)
            .await?;
    }
    if kind == "disable" || reset {
        sqlx::query("UPDATE user_mfa SET enabled=false,updated_at=now() WHERE user_id=$1")
            .bind(&uid)
            .execute(&mut *tx)
            .await?;
        for table in ["mfa_credentials", "mfa_recovery_codes", "mfa_families"] {
            sqlx::query(&format!("DELETE FROM {table} WHERE user_id=$1"))
                .bind(&uid)
                .execute(&mut *tx)
                .await?;
        }
    } else {
        sqlx::query("INSERT INTO mfa_families(family_id,user_id) VALUES($1,$2) ON CONFLICT(family_id) DO NOTHING").bind(family).bind(&uid).execute(&mut *tx).await?;
    }
    let result = if kind == "login" {
        let account =
            sqlx::query("SELECT id AS user_id,email,email_verified,role FROM accounts WHERE id=$1")
                .bind(&uid)
                .fetch_one(&mut *tx)
                .await?;
        serde_json::to_value(
            auth::create_session(&mut tx, auth::principal(&account)?, family).await?,
        )
        .map_err(|_| ApiError::internal())?
    } else {
        sqlx::query("UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND family_id<>$2 AND revoked_at IS NULL").bind(&uid).bind(family).execute(&mut *tx).await?;
        sqlx::query("DELETE FROM mfa_challenges WHERE user_id=$1 AND id<>$2")
            .bind(&uid)
            .bind(id)
            .execute(&mut *tx)
            .await?;
        json!({"enabled":kind=="enroll","recoveryCodes":recovery})
    };
    sqlx::query("UPDATE mfa_challenges SET new_passkey=NULL WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(result))
}
fn web_origins(config: &str) -> Vec<String> {
    config
        .split(',')
        .filter_map(|value| {
            let url = url::Url::parse(value.trim()).ok()?;
            (url.scheme() == "https"
                && url.host_str().is_some()
                && url.username().is_empty()
                && url.password().is_none()
                && url.path() == "/"
                && url.query().is_none()
                && url.fragment().is_none())
            .then(|| url.origin().ascii_serialization())
        })
        .collect()
}

pub async fn page() -> Result<Response, ApiError> {
    let nonce = auth::new_token()?;
    let config = std::env::var("ADMIN_CONSOLE_ORIGINS").unwrap_or_else(|_| "https://getcampusmate.app,https://campusmate-7f1ab.web.app,https://campusmate-7f1ab.firebaseapp.com".into());
    let origins = serde_json::to_string(&web_origins(&config))
        .map_err(|_| ApiError::internal())?
        .replace('<', "\\u003c");
    let body = include_str!("../web/mfa.html")
        .replace("{{NONCE}}", &nonce)
        .replace("{{WEB_ORIGINS}}", &origins);
    let mut response = Html(body).into_response();
    let headers = response.headers_mut();
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    headers.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    headers.insert("content-security-policy",HeaderValue::from_str(&format!("default-src 'none'; script-src 'nonce-{nonce}'; style-src 'nonce-{nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" )).map_err(|_|ApiError::internal())?);
    Ok(response)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn masked_email_keeps_only_the_ends_of_the_local_part() {
        assert_eq!(mask_email("6710210317@psu.ac.th"), "67••••17@psu.ac.th");
        assert_eq!(mask_email("abc@example.com"), "a••••@example.com");
    }
    #[test]
    fn the_rp_id_may_be_a_parent_domain_of_the_api_but_nothing_else() {
        let host = "api.getcampusmate.app";
        assert_eq!(
            resolve_rp_id(host, Some("getcampusmate.app")).unwrap(),
            "getcampusmate.app"
        );
        assert_eq!(
            resolve_rp_id(host, Some(" GetCampusMate.app ")).unwrap(),
            "getcampusmate.app"
        );
        assert_eq!(resolve_rp_id(host, None).unwrap(), host);
        assert_eq!(resolve_rp_id(host, Some("")).unwrap(), host);
        for wrong in [
            "app",
            "campusmate.app",
            "other.example",
            "evil-getcampusmate.app",
        ] {
            assert!(resolve_rp_id(host, Some(wrong)).is_err(), "{wrong}");
        }
    }
    #[test]
    fn browser_relay_accepts_only_configured_https_origins() {
        assert_eq!(
            web_origins("https://getcampusmate.app, https://other.example/"),
            vec!["https://getcampusmate.app", "https://other.example"]
        );
        assert!(web_origins("*,http://evil.test,javascript:alert(1),https://user@evil.test,https://evil.test/path,https://evil.test?x=1,https://evil.test#x").is_empty());
    }
    #[tokio::test]
    async fn browser_page_renders_allowlist_under_nonce_csp() {
        use http_body_util::BodyExt;
        let response = page().await.unwrap();
        assert_eq!(response.headers()["cache-control"], "no-store");
        assert!(response.headers()["content-security-policy"]
            .to_str()
            .unwrap()
            .contains("frame-ancestors 'none'"));
        let body = response.into_body().collect().await.unwrap().to_bytes();
        let html = String::from_utf8(body.to_vec()).unwrap();
        assert!(!html.contains("{{WEB_ORIGINS}}"));
        assert!(!html.contains("{{NONCE}}"));
        assert!(html.contains("campusmate:mfa-result"));
    }
}
