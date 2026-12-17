//! Password/Google first factor followed by WebAuthn passkeys (discoverable
//! synced & cross-device hybrid), RFC 6238 Authenticator TOTP, or Mobile App
//! in-app/push approval. Browser callbacks carry only a one-use, PKCE-bound
//! exchange code.
use std::collections::HashSet;

use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, HeaderValue},
    response::{Html, IntoResponse, Response},
    Json,
};
use anyhow::Context as _;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use chrono::{DateTime, Utc};
use ring::{
    aead, hmac,
    rand::{SecureRandom, SystemRandom},
};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use sqlx::{PgConnection, Row};
use uuid::Uuid;
use webauthn_rs::prelude::*;

use crate::{auth, error::ApiError, events, notify, AppState};

const TOTP_SECRET_LEN: usize = 20;
const TOTP_NONCE_LEN: usize = 12;
const TOTP_SEALED_LEN: usize = TOTP_NONCE_LEN + TOTP_SECRET_LEN + 16;
const MAX_PASSKEYS_PER_ACCOUNT: i64 = 10;

/// Seals TOTP shared secrets at rest under ChaCha20-Poly1305 bound to account id.
pub struct MfaSecret {
    seal: aead::LessSafeKey,
}

impl MfaSecret {
    pub fn new(secret: &[u8]) -> anyhow::Result<Self> {
        anyhow::ensure!(
            secret.len() >= 32,
            "MFA secret must contain at least 32 random bytes"
        );
        let root = hmac::Key::new(hmac::HMAC_SHA256, secret);
        let key_bytes = hmac::sign(&root, b"campusmate:mfa-totp:seal:v1");
        let unbound = aead::UnboundKey::new(&aead::CHACHA20_POLY1305, key_bytes.as_ref())
            .map_err(|_| anyhow::anyhow!("MFA TOTP sealing key is invalid"))?;
        Ok(Self {
            seal: aead::LessSafeKey::new(unbound),
        })
    }

    pub fn from_env() -> anyhow::Result<Option<Self>> {
        match std::env::var("MFA_TOTP_SECRET") {
            Ok(value) if !value.trim().is_empty() => {
                let bytes = hex::decode(value.trim()).context("MFA_TOTP_SECRET must be hex")?;
                Self::new(&bytes).map(Some)
            }
            _ => Ok(None),
        }
    }

    pub fn seal_totp(&self, uid: &str, raw: &[u8; TOTP_SECRET_LEN]) -> Result<Vec<u8>, ApiError> {
        let mut nonce = [0_u8; TOTP_NONCE_LEN];
        SystemRandom::new()
            .fill(&mut nonce)
            .map_err(|_| ApiError::unavailable("Secure random generator unavailable"))?;
        let mut body = raw.to_vec();
        self.seal
            .seal_in_place_append_tag(
                aead::Nonce::assume_unique_for_key(nonce),
                totp_aad(uid),
                &mut body,
            )
            .map_err(|_| ApiError::internal())?;
        Ok([nonce.as_slice(), &body].concat())
    }

    pub fn open_totp(&self, uid: &str, sealed: &[u8]) -> Option<[u8; TOTP_SECRET_LEN]> {
        if sealed.len() != TOTP_SEALED_LEN {
            return None;
        }
        let (nonce, body) = sealed.split_at(TOTP_NONCE_LEN);
        let nonce = aead::Nonce::try_assume_unique_for_key(nonce).ok()?;
        let mut body = body.to_vec();
        let plain = self.seal.open_in_place(nonce, totp_aad(uid), &mut body).ok()?;
        <[u8; TOTP_SECRET_LEN]>::try_from(&*plain).ok()
    }
}

fn totp_aad(uid: &str) -> aead::Aad<Vec<u8>> {
    aead::Aad::from(format!("campusmate:mfa-totp:v1:{uid}").into_bytes())
}

fn base32_encode(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 32] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let mut out = String::with_capacity((bytes.len() * 8).div_ceil(5));
    let mut buffer: u32 = 0;
    let mut bits: u8 = 0;
    for &byte in bytes {
        buffer = (buffer << 8) | u32::from(byte);
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            out.push(ALPHABET[((buffer >> bits) & 0x1f) as usize] as char);
        }
    }
    if bits > 0 {
        out.push(ALPHABET[((buffer << (5 - bits)) & 0x1f) as usize] as char);
    }
    out
}

fn pct_encode(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

fn totp_at(secret: &[u8], step: i64) -> String {
    let counter = u64::try_from(step).unwrap_or(0).to_be_bytes();
    let key = hmac::Key::new(hmac::HMAC_SHA1_FOR_LEGACY_USE_ONLY, secret);
    let digest = hmac::sign(&key, &counter);
    let bytes = digest.as_ref();
    let offset = usize::from(bytes[19] & 0x0f);
    let binary = (u32::from(bytes[offset] & 0x7f) << 24)
        | (u32::from(bytes[offset + 1]) << 16)
        | (u32::from(bytes[offset + 2]) << 8)
        | u32::from(bytes[offset + 3]);
    format!("{:06}", binary % 1_000_000)
}

fn normalize_totp_digits(raw: &str) -> Option<String> {
    let digits: String = raw
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .collect();
    if digits.len() == 6 && digits.bytes().all(|b| b.is_ascii_digit()) {
        Some(digits)
    } else {
        None
    }
}

fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0_u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn verify_totp_code(
    secret: &[u8],
    input: &str,
    now_secs: i64,
    last_used_step: Option<i64>,
) -> Option<i64> {
    let digits = normalize_totp_digits(input)?;
    let now_step = now_secs.div_euclid(30);
    let mut matched: Option<i64> = None;
    for offset in -1_i64..=1 {
        let step = now_step + offset;
        if step < 0 {
            continue;
        }
        let expected = totp_at(secret, step);
        if ct_eq(expected.as_bytes(), digits.as_bytes()) && matched.is_none() {
            matched = Some(step);
        }
    }
    matched.filter(|step| last_used_step.is_none_or(|prev| *step > prev))
}

fn digest(value: &str) -> Vec<u8> {
    Sha256::digest(value.as_bytes()).to_vec()
}
fn denied() -> ApiError {
    ApiError::new(
        "permission-denied",
        "ยืนยันขั้นตอนที่สองไม่สำเร็จ หรือคำขอหมดอายุ กรุณาเริ่มใหม่",
    )
}
fn sanitize_label(raw: Option<&str>, max: usize) -> String {
    raw.unwrap_or_default()
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(max)
        .collect()
}
fn origin() -> Result<url::Url, ApiError> {
    let value = std::env::var("MFA_ORIGIN")
        .unwrap_or_else(|_| "https://api.getcampusmate.app".into());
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
/// will not offer it here, so the person signs in with Authenticator/App approval/backup code.
fn domain_changed() -> ApiError {
    let mut error = ApiError::new(
        "failed-precondition",
        "passkey เดิมของบัญชีนี้ผูกกับที่อยู่เดิมของ CampusMate จึงใช้ยืนยันที่นี่ไม่ได้แล้ว กรุณาใช้รหัสสำรองหรือวิธีอื่นด้านล่าง แล้วเพิ่ม passkey ใหม่ในหน้าความปลอดภัยของบัญชี",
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
async fn totp_is_enabled(db: &mut PgConnection, uid: &str) -> Result<bool, ApiError> {
    let enabled: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM mfa_totp WHERE user_id=$1 AND enabled)")
            .bind(uid)
            .fetch_one(db)
            .await?;
    Ok(enabled)
}
async fn has_other_trusted_session(
    db: &mut PgConnection,
    uid: &str,
    challenge_family: Uuid,
) -> Result<bool, ApiError> {
    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1
            FROM sessions s
            JOIN mfa_families f ON f.family_id=s.family_id AND f.user_id=s.user_id
            WHERE s.user_id=$1
              AND s.family_id<>$2
              AND s.revoked_at IS NULL
              AND s.used_at IS NULL
              AND s.refresh_expires_at>now()
        )",
    )
    .bind(uid)
    .bind(challenge_family)
    .fetch_one(db)
    .await?;
    Ok(exists)
}
async fn available_methods(
    db: &mut PgConnection,
    uid: &str,
    challenge_family: Uuid,
) -> Result<Value, ApiError> {
    let rp = rp_id().unwrap_or_default();
    let usable_passkeys: i64 =
        sqlx::query_scalar("SELECT count(*) FROM mfa_credentials WHERE user_id=$1 AND rp_id=$2")
            .bind(uid)
            .bind(&rp)
            .fetch_one(&mut *db)
            .await?;
    let totp = totp_is_enabled(&mut *db, uid).await?;
    let app_approval = has_other_trusted_session(&mut *db, uid, challenge_family).await?;
    let account = sqlx::query("SELECT email,email_verified,role FROM accounts WHERE id=$1")
        .bind(uid)
        .fetch_optional(&mut *db)
        .await?;
    let email_recovery = account.is_some_and(|row| {
        let email: String = row.get("email");
        let email_verified: bool = row.get("email_verified");
        let role: String = row.get("role");
        role == "user" && !crate::admin::is_super_admin(&email, email_verified)
    });
    Ok(json!({
        "passkey": usable_passkeys > 0,
        "usablePasskeys": usable_passkeys,
        "totp": totp,
        "appApproval": app_approval,
        "emailRecovery": email_recovery,
    }))
}
async fn ticket(
    db: &mut PgConnection,
    uid: &str,
    family: Uuid,
    kind: &str,
    label: &str,
) -> Result<Value, ApiError> {
    let token = auth::new_token()?;
    sqlx::query("DELETE FROM mfa_challenges WHERE user_id=$1 AND expires_at<=now()")
        .bind(uid)
        .execute(&mut *db)
        .await?;
    sqlx::query(
        "INSERT INTO mfa_challenges(id,user_id,family_id,kind,token_hash,new_label) VALUES($1,$2,$3,$4,$5,$6)",
    )
    .bind(Uuid::new_v4())
    .bind(uid)
    .bind(family)
    .bind(kind)
    .bind(digest(&token))
    .bind(label)
    .execute(&mut *db)
    .await?;
    let mut out = json!({
        "required": true,
        "ticket": token,
        "url": format!("{}v1/mfa/page", origin()?),
        "expiresIn": 300,
        "kind": kind,
    });
    if kind == "login" || kind == "disable" {
        out["methods"] = available_methods(db, uid, family).await?;
    }
    Ok(out)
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
    let challenge = ticket(db, uid, family, "login", "").await?;
    Ok(Some(challenge))
}

async fn require_recent_or_password(
    state: &AppState,
    headers: &HeaderMap,
    password: &str,
    missing_msg: &str,
) -> Result<auth::Principal, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    if !password.is_empty() {
        crate::account::verify_password(state, headers, json!({ "password": password })).await?;
    }
    let mut tx = state.db.begin().await?;
    sqlx::query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    auth::reauthorize_session(&mut tx, headers).await?;
    let recent: bool = sqlx::query_scalar(
        "SELECT COALESCE((SELECT min(created_at)>now()-interval '5 minutes' FROM sessions WHERE family_id=s.family_id AND user_id=s.user_id),false) FROM sessions s WHERE s.access_hash=$1",
    )
    .bind(auth::bearer_hash(headers)?)
    .fetch_one(&mut *tx)
    .await?;
    tx.rollback().await?;
    if password.is_empty() && !recent {
        return Err(ApiError::new("failed-precondition", missing_msg));
    }
    Ok(user)
}

pub async fn status(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let user = auth::authenticate_session(&state, &headers).await?;
    let mut conn = state.db.acquire().await?;
    let is_enabled = enabled(&mut conn, &user.uid).await?;
    let current_rp = rp_id().unwrap_or_default();
    let rows = sqlx::query(
        "SELECT credential_id,rp_id,label,transports,created_at,last_used_at
         FROM mfa_credentials WHERE user_id=$1 ORDER BY created_at ASC LIMIT 20",
    )
    .bind(&user.uid)
    .fetch_all(&mut *conn)
    .await?;
    let count = rows.len() as i64;
    let mut usable: i64 = 0;
    let credentials_view: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            let row_rp: String = r.get("rp_id");
            let current = row_rp == current_rp;
            if current {
                usable += 1;
            }
            let created_at: DateTime<Utc> = r.get("created_at");
            let last_used_at: Option<DateTime<Utc>> = r.get("last_used_at");
            json!({
                "id": r.get::<String, _>("credential_id"),
                "label": r.get::<String, _>("label"),
                "rpId": row_rp,
                "currentRp": current,
                "transports": r.get::<Value, _>("transports"),
                "createdAt": created_at.to_rfc3339(),
                "lastUsedAt": last_used_at.map(|dt| dt.to_rfc3339()),
            })
        })
        .collect();
    let totp_enabled = totp_is_enabled(&mut conn, &user.uid).await?;
    let remaining: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM mfa_recovery_codes WHERE user_id=$1 AND used_at IS NULL",
    )
    .bind(&user.uid)
    .fetch_one(&mut *conn)
    .await?;
    let active_factors = usable + i64::from(totp_enabled);
    Ok(Json(json!({
        "enabled": is_enabled,
        "available": webauthn().is_ok(),
        "credentialCount": count,
        "usableCredentialCount": usable,
        "totpEnabled": totp_enabled,
        "activeFactorsCount": active_factors,
        "recoveryCodesRemaining": remaining,
        // Enabled with no usable passkey AND no Authenticator TOTP: needs re-enrollment.
        "needsReenrollment": is_enabled && usable == 0 && !totp_enabled,
        "passkeyNeedsReenrollment": is_enabled && count > 0 && usable == 0,
        "credentials": credentials_view,
    })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ManageInput {
    #[serde(default)]
    password: String,
    #[serde(default)]
    label: Option<String>,
    #[serde(default)]
    credential_id: Option<String>,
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
    let label = sanitize_label(input.label.as_deref(), 80);
    let value = ticket(&mut tx, &user.uid, row.get("family_id"), "enroll", &label).await?;
    tx.commit().await?;
    Ok(Json(value))
}

pub async fn add_passkey(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<ManageInput>,
) -> Result<Json<Value>, ApiError> {
    let user = auth::authenticate_session(&state, &headers).await?;
    crate::throttle(&state.db, "mfa-add-passkey", &user.uid, 8).await?;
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
            "กรุณาใส่รหัสผ่าน หรือเข้าสู่ระบบใหม่ก่อนเพิ่ม passkey",
        ));
    }
    if !enabled(&mut tx, &user.uid).await? {
        return Err(ApiError::new(
            "failed-precondition",
            "กรุณาเปิดใช้การยืนยันสองชั้นก่อนเพิ่ม passkey",
        ));
    }
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM mfa_credentials WHERE user_id=$1")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    if count >= MAX_PASSKEYS_PER_ACCOUNT {
        return Err(ApiError::new(
            "failed-precondition",
            "คุณมี passkey ครบจำนวนสูงสุดแล้ว (10 ชุด) กรุณาลบชุดที่ไม่ได้ใช้ก่อนเพิ่มใหม่",
        ));
    }
    let label = sanitize_label(input.label.as_deref(), 80);
    let value = ticket(
        &mut tx,
        &user.uid,
        row.get("family_id"),
        "add_passkey",
        &label,
    )
    .await?;
    tx.commit().await?;
    Ok(Json(value))
}

pub async fn remove_passkey(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<ManageInput>,
) -> Result<Json<Value>, ApiError> {
    let cred_id = input
        .credential_id
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty() && v.len() <= 512)
        .ok_or_else(|| ApiError::invalid("ไม่พบรหัส passkey ที่ต้องการลบ"))?
        .to_owned();
    let user = require_recent_or_password(
        &state,
        &headers,
        &input.password,
        "กรุณาใส่รหัสผ่าน หรือเข้าสู่ระบบใหม่ก่อนลบ passkey",
    )
    .await?;
    crate::throttle(&state.db, "mfa-remove-passkey", &user.uid, 5).await?;
    let mut tx = state.db.begin().await?;
    sqlx::query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    auth::reauthorize_session(&mut tx, &headers).await?;
    let rp = rp_id()?;
    let target_rp: Option<String> = sqlx::query_scalar(
        "SELECT rp_id FROM mfa_credentials WHERE credential_id=$1 AND user_id=$2 FOR UPDATE",
    )
    .bind(&cred_id)
    .bind(&user.uid)
    .fetch_optional(&mut *tx)
    .await?;
    if target_rp.is_none() {
        return Err(ApiError::new("not-found", "ไม่พบ passkey นี้ในบัญชี"));
    }
    let other_usable: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM mfa_credentials WHERE user_id=$1 AND rp_id=$2 AND credential_id<>$3",
    )
    .bind(&user.uid)
    .bind(&rp)
    .bind(&cred_id)
    .fetch_one(&mut *tx)
    .await?;
    let totp = totp_is_enabled(&mut tx, &user.uid).await?;
    if other_usable == 0 && !totp {
        return Err(ApiError::new(
            "failed-precondition",
            "ไม่สามารถลบ passkey ชุดสุดท้ายได้ หากต้องการปิด 2FA ให้ใช้เมนู ปิดการยืนยันสองชั้น หรือเพิ่ม Authenticator / Passkey อื่นก่อน",
        ));
    }
    sqlx::query("DELETE FROM mfa_credentials WHERE credential_id=$1 AND user_id=$2")
        .bind(&cred_id)
        .bind(&user.uid)
        .execute(&mut *tx)
        .await?;
    events::publish_one(&mut tx, &user.uid, "mfa", None).await?;
    tx.commit().await?;
    Ok(Json(json!({ "removed": true, "credentialId": cred_id })))
}

pub async fn rename_passkey(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<ManageInput>,
) -> Result<Json<Value>, ApiError> {
    let cred_id = input
        .credential_id
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty() && v.len() <= 512)
        .ok_or_else(|| ApiError::invalid("ไม่พบรหัส passkey"))?
        .to_owned();
    let label = sanitize_label(input.label.as_deref(), 80);
    if label.is_empty() {
        return Err(ApiError::invalid("กรุณาระบุชื่ออุปกรณ์สำหรับ passkey"));
    }
    let user = auth::authenticate_session(&state, &headers).await?;
    crate::throttle(&state.db, "mfa-rename-passkey", &user.uid, 10).await?;
    let mut tx = state.db.begin().await?;
    sqlx::query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    auth::reauthorize_session(&mut tx, &headers).await?;
    let updated: Option<String> = sqlx::query_scalar(
        "UPDATE mfa_credentials SET label=$3 WHERE credential_id=$1 AND user_id=$2 RETURNING credential_id",
    )
    .bind(&cred_id)
    .bind(&user.uid)
    .bind(&label)
    .fetch_optional(&mut *tx)
    .await?;
    if updated.is_none() {
        return Err(ApiError::new("not-found", "ไม่พบ passkey นี้ในบัญชี"));
    }
    events::publish_one(&mut tx, &user.uid, "mfa", None).await?;
    tx.commit().await?;
    Ok(Json(json!({ "updated": true, "credentialId": cred_id, "label": label })))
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
    let value = ticket(&mut tx, &user.uid, family, "disable", "").await?;
    tx.commit().await?;
    Ok(Json(value))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TotpCodeInput {
    code: String,
}

pub async fn totp_setup(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<ManageInput>,
) -> Result<Json<Value>, ApiError> {
    let user = require_recent_or_password(
        &state,
        &headers,
        &input.password,
        "กรุณาใส่รหัสผ่าน หรือเข้าสู่ระบบใหม่ก่อนตั้งค่าแอป Authenticator",
    )
    .await?;
    crate::throttle(&state.db, "mfa-totp-setup", &user.uid, 5).await?;
    let mut tx = state.db.begin().await?;
    let email: String = sqlx::query_scalar("SELECT email FROM accounts WHERE id=$1 FOR UPDATE")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    auth::reauthorize_session(&mut tx, &headers).await?;
    if totp_is_enabled(&mut tx, &user.uid).await? {
        return Err(ApiError::new(
            "already-exists",
            "บัญชีนี้เปิดใช้แอป Authenticator อยู่แล้ว",
        ));
    }
    let mut raw = [0_u8; TOTP_SECRET_LEN];
    SystemRandom::new()
        .fill(&mut raw)
        .map_err(|_| ApiError::unavailable("Secure random generator unavailable"))?;
    let sealed = state.mfa_secret.seal_totp(&user.uid, &raw)?;
    let secret_b32 = base32_encode(&raw);
    sqlx::query(
        "INSERT INTO mfa_totp(user_id,pending_secret_sealed,pending_expires_at,enabled,failures,locked_until,updated_at)
         VALUES($1,$2,now()+interval '15 minutes',false,0,NULL,now())
         ON CONFLICT(user_id) DO UPDATE
         SET pending_secret_sealed=excluded.pending_secret_sealed,
             pending_expires_at=excluded.pending_expires_at,
             failures=0,
             locked_until=NULL,
             updated_at=now()
         WHERE NOT mfa_totp.enabled",
    )
    .bind(&user.uid)
    .bind(sealed)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    let otpauth_url = format!(
        "otpauth://totp/CampusMate:{}?secret={secret_b32}&issuer=CampusMate&algorithm=SHA1&digits=6&period=30",
        pct_encode(&email)
    );
    Ok(Json(json!({
        "otpauthUrl": otpauth_url,
        "secretBase32": secret_b32,
        "issuer": "CampusMate",
        "account": email,
        "expiresIn": 900,
    })))
}

pub async fn totp_confirm(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<TotpCodeInput>,
) -> Result<Json<Value>, ApiError> {
    let user = auth::authenticate_session(&state, &headers).await?;
    crate::throttle(&state.db, "mfa-totp-confirm", &user.uid, 10).await?;
    let mut tx = state.db.begin().await?;
    sqlx::query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    auth::reauthorize_session(&mut tx, &headers).await?;
    let family: Uuid = sqlx::query_scalar("SELECT family_id FROM sessions WHERE access_hash=$1")
        .bind(auth::bearer_hash(&headers)?)
        .fetch_one(&mut *tx)
        .await?;
    let row = sqlx::query(
        "SELECT enabled,pending_secret_sealed,pending_expires_at>now() AS pending_live,failures
         FROM mfa_totp WHERE user_id=$1 FOR UPDATE",
    )
    .bind(&user.uid)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| {
        ApiError::new(
            "failed-precondition",
            "ยังไม่ได้เริ่มตั้งค่าแอป Authenticator กรุณาสร้างรหัสตั้งค่าใหม่",
        )
    })?;
    if row.get::<bool, _>("enabled") {
        return Err(ApiError::new(
            "already-exists",
            "บัญชีนี้เปิดใช้แอป Authenticator อยู่แล้ว",
        ));
    }
    let pending_live: Option<bool> = row.get("pending_live");
    let pending_sealed: Option<Vec<u8>> = row.get("pending_secret_sealed");
    let Some(pending_sealed) = pending_sealed.filter(|_| pending_live == Some(true)) else {
        return Err(ApiError::new(
            "deadline-exceeded",
            "รหัสตั้งค่า Authenticator หมดอายุแล้ว กรุณาสร้าง QR ใหม่",
        ));
    };
    let secret = state
        .mfa_secret
        .open_totp(&user.uid, &pending_sealed)
        .ok_or_else(ApiError::internal)?;
    let now_secs = Utc::now().timestamp();
    let Some(matched_step) = verify_totp_code(&secret, &input.code, now_secs, None) else {
        let next_failures = row.get::<i32, _>("failures") + 1;
        if next_failures >= 5 {
            sqlx::query(
                "UPDATE mfa_totp
                 SET pending_secret_sealed=NULL,pending_expires_at=NULL,failures=0,updated_at=now()
                 WHERE user_id=$1 AND NOT enabled",
            )
            .bind(&user.uid)
            .execute(&mut *tx)
            .await?;
            tx.commit().await?;
            return Err(ApiError::new(
                "failed-precondition",
                "กรอกรหัส 6 หลักผิดหลายครั้ง กรุณาสร้าง QR ตั้งค่าใหม่",
            ));
        }
        sqlx::query("UPDATE mfa_totp SET failures=$2,updated_at=now() WHERE user_id=$1 AND NOT enabled")
            .bind(&user.uid)
            .bind(next_failures)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Err(ApiError::new(
            "permission-denied",
            "รหัส 6 หลักไม่ถูกต้อง กรุณาตรวจสอบเวลาบนอุปกรณ์หรือลองรหัสล่าสุด",
        ));
    };
    sqlx::query(
        "UPDATE mfa_totp
         SET secret_sealed=$2,pending_secret_sealed=NULL,pending_expires_at=NULL,
             enabled=true,last_used_step=$3,failures=0,locked_until=NULL,updated_at=now()
         WHERE user_id=$1",
    )
    .bind(&user.uid)
    .bind(pending_sealed)
    .bind(matched_step)
    .execute(&mut *tx)
    .await?;
    let was_enabled = enabled(&mut tx, &user.uid).await?;
    let mut recovery = Vec::new();
    sqlx::query(
        "INSERT INTO mfa_families(family_id,user_id) VALUES($1,$2) ON CONFLICT(family_id) DO NOTHING",
    )
    .bind(family)
    .bind(&user.uid)
    .execute(&mut *tx)
    .await?;
    if !was_enabled {
        sqlx::query(
            "INSERT INTO user_mfa(user_id,enabled) VALUES($1,true) ON CONFLICT(user_id) DO UPDATE SET enabled=true,updated_at=now()",
        )
        .bind(&user.uid)
        .execute(&mut *tx)
        .await?;
        recovery = new_recovery_codes(&mut tx, &user.uid).await?;
        sqlx::query(
            "UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND family_id<>$2 AND revoked_at IS NULL",
        )
        .bind(&user.uid)
        .bind(family)
        .execute(&mut *tx)
        .await?;
    }
    events::publish_one(&mut tx, &user.uid, "mfa", None).await?;
    tx.commit().await?;
    Ok(Json(json!({
        "enabled": true,
        "totpEnabled": true,
        "recoveryCodes": recovery,
    })))
}

pub async fn totp_disable(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<ManageInput>,
) -> Result<Json<Value>, ApiError> {
    let user = require_recent_or_password(
        &state,
        &headers,
        &input.password,
        "กรุณาใส่รหัสผ่าน หรือเข้าสู่ระบบใหม่ก่อนปิดแอป Authenticator",
    )
    .await?;
    crate::throttle(&state.db, "mfa-totp-disable", &user.uid, 5).await?;
    let mut tx = state.db.begin().await?;
    sqlx::query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    auth::reauthorize_session(&mut tx, &headers).await?;
    if !totp_is_enabled(&mut tx, &user.uid).await? {
        return Err(ApiError::new(
            "failed-precondition",
            "ยังไม่ได้เปิดใช้แอป Authenticator",
        ));
    }
    let usable_passkeys: i64 =
        sqlx::query_scalar("SELECT count(*) FROM mfa_credentials WHERE user_id=$1 AND rp_id=$2")
            .bind(&user.uid)
            .bind(rp_id()?)
            .fetch_one(&mut *tx)
            .await?;
    if usable_passkeys == 0 {
        return Err(ApiError::new(
            "failed-precondition",
            "ไม่สามารถปิด Authenticator ได้เนื่องจากไม่มี passkey ที่ใช้งานได้เหลืออยู่ หากต้องการปิดการยืนยันสองชั้นทั้งหมด ให้ใช้เมนู ปิดการยืนยันสองชั้น",
        ));
    }
    sqlx::query(
        "UPDATE mfa_totp
         SET enabled=false,secret_sealed=NULL,pending_secret_sealed=NULL,pending_expires_at=NULL,
             last_used_step=NULL,failures=0,locked_until=NULL,updated_at=now()
         WHERE user_id=$1",
    )
    .bind(&user.uid)
    .execute(&mut *tx)
    .await?;
    events::publish_one(&mut tx, &user.uid, "mfa", None).await?;
    tx.commit().await?;
    Ok(Json(json!({ "enabled": true, "totpEnabled": false })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CeremonyInput {
    ticket: String,
    proof_hash: String,
    response: Option<Value>,
    recovery_code: Option<String>,
    email_code: Option<String>,
    #[serde(default)]
    totp_code: Option<String>,
    #[serde(default)]
    mode: Option<String>,
    #[serde(default)]
    client_label: Option<String>,
}
fn valid_hash(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}
async fn owner_with_limit(
    state: &AppState,
    input: &CeremonyInput,
    bucket: &str,
    limit: i32,
) -> Result<String, ApiError> {
    if !valid_hash(&input.ticket) || !valid_hash(&input.proof_hash) {
        return Err(denied());
    }
    let uid: Option<String> = sqlx::query_scalar(
        "SELECT user_id FROM mfa_challenges WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() AND failures<5",
    )
    .bind(digest(&input.ticket))
    .fetch_optional(&state.db)
    .await?;
    let uid = uid.ok_or_else(denied)?;
    crate::throttle(&state.db, bucket, &uid, limit).await?;
    Ok(uid)
}
async fn owner(state: &AppState, input: &CeremonyInput) -> Result<String, ApiError> {
    owner_with_limit(state, input, "mfa-ceremony", 20).await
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
    // List columns explicitly instead of `SELECT *`: under transaction poolers
    // (PgBouncer), pre-migration cached plans for `SELECT *` reject queries with
    // SQLSTATE 0A000 (`cached plan must not change result type`) after ADD COLUMN.
    let row = sqlx::query(
        "SELECT id,user_id,family_id,kind,proof_hash,ceremony,verified_at,expires_at
         FROM mfa_challenges
         WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() AND failures<5 FOR UPDATE",
    )
    .bind(digest(&input.ticket))
    .fetch_optional(&mut *db)
    .await?
    .ok_or_else(denied)?;
    if row
        .get::<Option<String>, _>("proof_hash")
        .is_some_and(|proof| proof != input.proof_hash)
    {
        return Err(denied());
    }
    if row.get::<String, _>("kind") != "login" {
        let live: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM sessions WHERE family_id=$1 AND user_id=$2 AND revoked_at IS NULL AND used_at IS NULL AND refresh_expires_at>now())",
        )
        .bind(row.get::<Uuid, _>("family_id"))
        .bind(row.get::<String, _>("user_id"))
        .fetch_one(db)
        .await?;
        if !live {
            return Err(denied());
        }
    }
    Ok(row)
}

fn patch_registration_options(options: &mut Value, mode: Option<&str>) {
    // Enable synced discoverable credentials (Google Password Manager, iCloud Keychain,
    // Windows Hello) so a passkey registered on one device syncs and works cross-device.
    let Some(pk) = options
        .pointer_mut("/publicKey")
        .and_then(Value::as_object_mut)
    else {
        return;
    };
    let sel = pk
        .entry("authenticatorSelection")
        .or_insert_with(|| json!({}));
    if let Some(sel_obj) = sel.as_object_mut() {
        sel_obj.insert("residentKey".into(), json!("required"));
        sel_obj.insert("requireResidentKey".into(), json!(true));
        sel_obj.insert("userVerification".into(), json!("required"));
        match mode {
            Some("hybrid") => {
                sel_obj.insert("authenticatorAttachment".into(), json!("cross-platform"));
            }
            Some("platform") => {
                sel_obj.insert("authenticatorAttachment".into(), json!("platform"));
            }
            _ => {}
        }
    }
    let hints = match mode {
        Some("hybrid") => json!(["hybrid"]),
        Some("platform") => json!(["client-device"]),
        _ => json!(["client-device", "hybrid"]),
    };
    pk.insert("hints".into(), hints);
}

fn patch_authentication_options(options: &mut Value, mode: Option<&str>) {
    let Some(pk) = options
        .pointer_mut("/publicKey")
        .and_then(Value::as_object_mut)
    else {
        return;
    };
    pk.insert("userVerification".into(), json!("required"));
    let force_hybrid = mode == Some("hybrid");
    pk.insert(
        "hints".into(),
        if force_hybrid {
            json!(["hybrid"])
        } else {
            json!(["hybrid", "client-device", "security-key"])
        },
    );
    if let Some(list) = pk.get_mut("allowCredentials").and_then(Value::as_array_mut) {
        for item in list {
            let Some(obj) = item.as_object_mut() else {
                continue;
            };
            if force_hybrid {
                obj.insert("transports".into(), json!(["hybrid"]));
                continue;
            }
            match obj.get_mut("transports").and_then(Value::as_array_mut) {
                Some(transports) if transports.is_empty() => {
                    obj.remove("transports");
                }
                Some(transports)
                    if !transports.iter().any(|t| t.as_str() == Some("hybrid")) =>
                {
                    transports.push(json!("hybrid"));
                }
                _ => {}
            }
        }
    }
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
        .get::<Option<DateTime<Utc>>, _>("verified_at")
        .is_some()
    {
        return Err(denied());
    }
    let kind: String = row.get("kind");
    let wa = webauthn()?;
    let (options, ceremony) = if kind == "enroll" || kind == "add_passkey" {
        let is_enabled = enabled(&mut tx, &uid).await?;
        if (kind == "enroll" && is_enabled) || (kind == "add_passkey" && !is_enabled) {
            return Err(denied());
        }
        let email: String = sqlx::query_scalar("SELECT email FROM accounts WHERE id=$1")
            .bind(&uid)
            .fetch_one(&mut *tx)
            .await?;
        let existing = credentials(&mut tx, &uid).await?;
        let exclude: Option<Vec<CredentialID>> = if existing.is_empty() {
            None
        } else {
            Some(existing.into_iter().map(|c| c.cred_id().clone()).collect())
        };
        let hash = digest(&uid);
        let id = Uuid::from_slice(&hash[..16]).map_err(|_| ApiError::internal())?;
        let user_name = if email.trim().is_empty() {
            uid.as_str()
        } else {
            email.trim()
        };
        let display_name = if email.trim().is_empty() {
            "CampusMate".to_owned()
        } else {
            format!("CampusMate ({})", email.trim())
        };
        let (options, ceremony) = wa
            .start_passkey_registration(id, user_name, &display_name, exclude)
            .map_err(|_| denied())?;
        let mut options_val = serde_json::to_value(options).map_err(|_| ApiError::internal())?;
        patch_registration_options(&mut options_val, input.mode.as_deref());
        (
            options_val,
            serde_json::to_value(ceremony).map_err(|_| ApiError::internal())?,
        )
    } else {
        if !enabled(&mut tx, &uid).await? {
            return Err(denied());
        }
        let creds = credentials(&mut tx, &uid).await?;
        if creds.is_empty() {
            let legacy: i64 =
                sqlx::query_scalar("SELECT count(*) FROM mfa_credentials WHERE user_id=$1")
                    .bind(&uid)
                    .fetch_one(&mut *tx)
                    .await?;
            if legacy > 0 {
                return Err(domain_changed());
            }
            let mut err = ApiError::new(
                "failed-precondition",
                "บัญชีนี้ยังไม่ได้เพิ่ม passkey กรุณายืนยันด้วยแอป Authenticator หรืออนุมัติผ่านแอป CampusMate",
            );
            err.details = Some(json!({ "reason": "NO_PASSKEY_ENROLLED" }));
            return Err(err);
        }
        let (options, ceremony) = wa
            .start_passkey_authentication(&creds)
            .map_err(|_| denied())?;
        let mut options_val = serde_json::to_value(options).map_err(|_| ApiError::internal())?;
        patch_authentication_options(&mut options_val, input.mode.as_deref());
        (
            options_val,
            serde_json::to_value(ceremony).map_err(|_| ApiError::internal())?,
        )
    };
    sqlx::query("UPDATE mfa_challenges SET proof_hash=$2,ceremony=$3 WHERE id=$1")
        .bind(row.get::<Uuid, _>("id"))
        .bind(&input.proof_hash)
        .bind(ceremony)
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
            .get::<Option<DateTime<Utc>>, _>("verified_at")
            .is_some()
    {
        return Err(denied());
    }
    let id: Uuid = row.get("id");
    let kind: String = row.get("kind");
    let ceremony: Option<Value> = row.get("ceremony");
    let wa = webauthn()?;
    let response = input.response.ok_or_else(denied)?;
    let (verified, reg_transports): (Result<Option<Passkey>, ApiError>, Vec<String>) =
        if kind == "enroll" || kind == "add_passkey" {
            let reg_res: Result<(Passkey, Vec<String>), ApiError> = (|| {
                let reg: RegisterPublicKeyCredential =
                    serde_json::from_value(response).map_err(|_| denied())?;
                let transports = reg
                    .response
                    .transports
                    .as_ref()
                    .map(|list| list.iter().map(|t| t.as_ref().to_owned()).collect())
                    .unwrap_or_default();
                let session: PasskeyRegistration =
                    serde_json::from_value(ceremony.ok_or_else(denied)?).map_err(|_| denied())?;
                let passkey = wa
                    .finish_passkey_registration(&reg, &session)
                    .map_err(|_| denied())?;
                Ok((passkey, transports))
            })();
            match reg_res {
                Ok((pk, tr)) => (Ok(Some(pk)), tr),
                Err(err) => (Err(err), Vec::new()),
            }
        } else {
            let verify = || -> Result<AuthenticationResult, ApiError> {
                let auth: PublicKeyCredential =
                    serde_json::from_value(response).map_err(|_| denied())?;
                let session: PasskeyAuthentication =
                    serde_json::from_value(ceremony.ok_or_else(denied)?).map_err(|_| denied())?;
                wa.finish_passkey_authentication(&auth, &session)
                    .map_err(|_| denied())
            };
            let res = match verify() {
                Ok(result) if result.user_verified() => {
                    let mut matched = false;
                    for mut passkey in credentials(&mut tx, &uid).await? {
                        if passkey.update_credential(&result).is_some() {
                            matched = true;
                            sqlx::query(
                                "UPDATE mfa_credentials SET passkey=$2,last_used_at=now() WHERE credential_id=$1 AND user_id=$3",
                            )
                            .bind(URL_SAFE_NO_PAD.encode(passkey.cred_id().as_ref()))
                            .bind(serde_json::to_value(passkey).map_err(|_| ApiError::internal())?)
                            .bind(&uid)
                            .execute(&mut *tx)
                            .await?;
                        }
                    }
                    if matched {
                        Ok(None)
                    } else {
                        Err(denied())
                    }
                }
                Ok(_) => Err(ApiError::new(
                    "permission-denied",
                    "อุปกรณ์ไม่ได้ยืนยันตัวตนผู้ใช้ (PIN / Face ID / ลายนิ้วมือ) กรุณาลองใหม่หรือใช้วิธีอื่น",
                )),
                Err(error) => Err(error),
            };
            (res, Vec::new())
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
    sqlx::query(
        "UPDATE mfa_challenges SET verified_at=now(),exchange_hash=$2,new_passkey=$3,new_transports=$4,ceremony=NULL WHERE id=$1",
    )
    .bind(id)
    .bind(digest(&code))
    .bind(
        passkey
            .map(serde_json::to_value)
            .transpose()
            .map_err(|_| ApiError::internal())?,
    )
    .bind(json!(reg_transports))
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({"code":code})))
}

pub async fn totp_verify(
    State(state): State<AppState>,
    Json(input): Json<CeremonyInput>,
) -> Result<Json<Value>, ApiError> {
    let uid = owner_with_limit(&state, &input, "mfa-totp-ceremony", 10).await?;
    let mut tx = state.db.begin().await?;
    lock_account(&mut tx, &uid).await?;
    let row = locked_ticket(&mut tx, &input).await?;
    let kind: String = row.get("kind");
    if (kind != "login" && kind != "disable")
        || row
            .get::<Option<DateTime<Utc>>, _>("verified_at")
            .is_some()
        || !enabled(&mut tx, &uid).await?
    {
        return Err(denied());
    }
    let challenge_id: Uuid = row.get("id");
    let totp = sqlx::query(
        "SELECT secret_sealed,enabled,last_used_step,failures,
                locked_until>now() AS is_locked,
                (locked_until IS NOT NULL AND locked_until<=now()) AS lock_expired
         FROM mfa_totp WHERE user_id=$1 FOR UPDATE",
    )
    .bind(&uid)
    .fetch_optional(&mut *tx)
    .await?
    .filter(|r| r.get::<bool, _>("enabled"))
    .ok_or_else(|| {
        ApiError::new(
            "failed-precondition",
            "บัญชีนี้ยังไม่ได้ตั้งค่าแอป Authenticator",
        )
    })?;
    if totp.get::<Option<bool>, _>("is_locked") == Some(true) {
        return Err(ApiError::new(
            "resource-exhausted",
            "กรอกรหัสจากแอป Authenticator ผิดหลายครั้ง กรุณารอ 5 นาทีหรือใช้วิธีอื่น",
        ));
    }
    let sealed: Option<Vec<u8>> = totp.get("secret_sealed");
    let last_used_step: Option<i64> = totp.get("last_used_step");
    let secret = sealed
        .and_then(|bytes| state.mfa_secret.open_totp(&uid, &bytes))
        .ok_or_else(ApiError::internal)?;
    let supplied = input.totp_code.as_deref().unwrap_or_default();
    let Some(matched_step) = verify_totp_code(&secret, supplied, Utc::now().timestamp(), last_used_step) else {
        let prev_failures: i32 = if totp.get::<Option<bool>, _>("lock_expired") == Some(true) {
            0
        } else {
            totp.get("failures")
        };
        let next_failures = prev_failures + 1;
        sqlx::query(
            "UPDATE mfa_totp SET failures=$2,locked_until=CASE WHEN $2>=5 THEN now()+interval '5 minutes' ELSE NULL END,updated_at=now() WHERE user_id=$1",
        )
        .bind(&uid)
        .bind(next_failures)
        .execute(&mut *tx)
        .await?;
        sqlx::query("UPDATE mfa_challenges SET failures=failures+1 WHERE id=$1")
            .bind(challenge_id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Err(ApiError::new(
            "permission-denied",
            "รหัส 6 หลักไม่ถูกต้องหรือถูกใช้ไปแล้ว กรุณารอรหัสชุดถัดไปจากแอป Authenticator",
        ));
    };
    sqlx::query(
        "UPDATE mfa_totp SET last_used_step=$2,failures=0,locked_until=NULL,updated_at=now() WHERE user_id=$1",
    )
    .bind(&uid)
    .bind(matched_step)
    .execute(&mut *tx)
    .await?;
    let exchange = auth::new_token()?;
    sqlx::query(
        "UPDATE mfa_challenges SET proof_hash=$2,verified_at=now(),exchange_hash=$3,ceremony=NULL WHERE id=$1",
    )
    .bind(challenge_id)
    .bind(&input.proof_hash)
    .bind(digest(&exchange))
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "code": exchange })))
}

pub async fn app_approval_request(
    State(state): State<AppState>,
    Json(input): Json<CeremonyInput>,
) -> Result<Json<Value>, ApiError> {
    let uid = owner_with_limit(&state, &input, "mfa-app-request", 6).await?;
    let mut tx = state.db.begin().await?;
    lock_account(&mut tx, &uid).await?;
    let row = locked_ticket(&mut tx, &input).await?;
    let kind: String = row.get("kind");
    if (kind != "login" && kind != "disable")
        || row
            .get::<Option<DateTime<Utc>>, _>("verified_at")
            .is_some()
        || !enabled(&mut tx, &uid).await?
    {
        return Err(denied());
    }
    let challenge_id: Uuid = row.get("id");
    let challenge_family: Uuid = row.get("family_id");
    let expires_at: DateTime<Utc> = row.get("expires_at");
    if row.get::<Option<String>, _>("proof_hash").is_none() {
        sqlx::query("UPDATE mfa_challenges SET proof_hash=$2 WHERE id=$1 AND proof_hash IS NULL")
            .bind(challenge_id)
            .bind(&input.proof_hash)
            .execute(&mut *tx)
            .await?;
    }
    let client_label = sanitize_label(input.client_label.as_deref(), 80);
    let existing = sqlx::query(
        "SELECT id,status,created_at,now()-created_at < interval '8 seconds' AS cool
         FROM mfa_login_approvals WHERE challenge_id=$1 FOR UPDATE",
    )
    .bind(challenge_id)
    .fetch_optional(&mut *tx)
    .await?;
    let (approval_id, status, should_notify) = if let Some(prev) = existing {
        let prev_status: String = prev.get("status");
        let prev_id: Uuid = prev.get("id");
        if prev_status == "denied" {
            return Err(denied());
        }
        if prev_status == "approved" {
            return Ok(Json(json!({
                "approvalId": prev_id.to_string(),
                "status": "approved",
                "expiresAt": expires_at.to_rfc3339(),
            })));
        }
        if !has_other_trusted_session(&mut tx, &uid, challenge_family).await? {
            return Err(ApiError::new(
                "failed-precondition",
                "ไม่พบอุปกรณ์อื่นที่เข้าสู่ระบบ CampusMate ค้างไว้ กรุณาใช้วิธีอื่น",
            ));
        }
        let cool: bool = prev.get("cool");
        if !cool {
            sqlx::query(
                "UPDATE mfa_login_approvals SET client_label=CASE WHEN $2='' THEN client_label ELSE $2 END, created_at=now() WHERE id=$1",
            )
            .bind(prev_id)
            .bind(&client_label)
            .execute(&mut *tx)
            .await?;
        }
        (prev_id, prev_status, !cool)
    } else {
        if !has_other_trusted_session(&mut tx, &uid, challenge_family).await? {
            return Err(ApiError::new(
                "failed-precondition",
                "ไม่พบอุปกรณ์อื่นที่เข้าสู่ระบบ CampusMate ค้างไว้ กรุณาใช้วิธีอื่น",
            ));
        }
        let id = Uuid::new_v4();
        sqlx::query(
            "INSERT INTO mfa_login_approvals(id,challenge_id,user_id,status,client_label,kind,expires_at)
             VALUES($1,$2,$3,'pending',$4,$5,$6)",
        )
        .bind(id)
        .bind(challenge_id)
        .bind(&uid)
        .bind(&client_label)
        .bind(&kind)
        .bind(expires_at)
        .execute(&mut *tx)
        .await?;
        (id, "pending".to_owned(), true)
    };
    if should_notify {
        let mut data = Map::new();
        data.insert("approvalId".into(), json!(approval_id.to_string()));
        data.insert("clientLabel".into(), json!(client_label));
        data.insert("kind".into(), json!(kind));
        let body = if client_label.is_empty() {
            "มีคำขอยืนยันการเข้าสู่ระบบ แตะเพื่อตรวจสอบและอนุญาตบนแอป CampusMate".to_owned()
        } else {
            format!("คำขอจาก {client_label} — แตะเพื่ออนุญาตหรือปฏิเสธในแอป CampusMate")
        };
        let notice = notify::system(
            "mfa_login_approval",
            "ยืนยันการเข้าสู่ระบบ CampusMate",
            &body,
            data,
        );
        let dedupe = format!("mfa-app:{approval_id}:{}", Utc::now().timestamp() / 8);
        notify::enqueue(&mut tx, &uid, &dedupe, &notice).await?;
        events::publish_one(&mut tx, &uid, "mfa", Some(&approval_id.to_string())).await?;
    }
    tx.commit().await?;
    Ok(Json(json!({
        "approvalId": approval_id.to_string(),
        "status": status,
        "expiresAt": expires_at.to_rfc3339(),
    })))
}

pub async fn app_approval_status(
    State(state): State<AppState>,
    Json(input): Json<CeremonyInput>,
) -> Result<Json<Value>, ApiError> {
    if !valid_hash(&input.ticket) || !valid_hash(&input.proof_hash) {
        return Err(denied());
    }
    let owner_uid: Option<String> = sqlx::query_scalar(
        "SELECT c.user_id FROM mfa_challenges c
         WHERE c.token_hash=$1 AND c.used_at IS NULL AND c.expires_at>now()
           AND (c.failures<5 OR EXISTS(SELECT 1 FROM mfa_login_approvals a WHERE a.challenge_id=c.id AND a.status='denied'))",
    )
    .bind(digest(&input.ticket))
    .fetch_optional(&state.db)
    .await?;
    let uid = owner_uid.ok_or_else(denied)?;
    crate::throttle(&state.db, "mfa-app-status", &uid, 60).await?;
    let mut tx = state.db.begin().await?;
    lock_account(&mut tx, &uid).await?;
    let row = sqlx::query(
        "SELECT id,kind,family_id,user_id,proof_hash,verified_at,failures,
                (verified_at IS NOT NULL AND now()-verified_at >= interval '6 seconds') AS can_reissue
         FROM mfa_challenges
         WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() FOR UPDATE",
    )
    .bind(digest(&input.ticket))
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(denied)?;
    if row
        .get::<Option<String>, _>("proof_hash")
        .as_deref()
        != Some(input.proof_hash.as_str())
    {
        return Err(denied());
    }
    let challenge_id: Uuid = row.get("id");
    let already_verified = row
        .get::<Option<DateTime<Utc>>, _>("verified_at")
        .is_some();
    let can_reissue = row.get::<Option<bool>, _>("can_reissue") == Some(true);
    let failures: i32 = row.get("failures");
    let approval = sqlx::query(
        "SELECT id,status,expires_at FROM mfa_login_approvals WHERE challenge_id=$1 FOR UPDATE",
    )
    .bind(challenge_id)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(approval) = approval else {
        if failures >= 5 {
            return Err(denied());
        }
        tx.commit().await?;
        return Ok(Json(json!({ "status": "none" })));
    };
    let approval_id: Uuid = approval.get("id");
    let status: String = approval.get("status");
    let expires_at: DateTime<Utc> = approval.get("expires_at");
    if status == "denied" {
        tx.commit().await?;
        return Ok(Json(json!({
            "approvalId": approval_id.to_string(),
            "status": "denied",
            "expiresAt": expires_at.to_rfc3339(),
        })));
    }
    if failures >= 5 {
        return Err(denied());
    }
    if status == "approved" {
        if already_verified && !can_reissue {
            tx.commit().await?;
            return Ok(Json(json!({
                "approvalId": approval_id.to_string(),
                "status": "already-claimed",
            })));
        }
        let code = auth::new_token()?;
        sqlx::query(
            "UPDATE mfa_challenges SET verified_at=now(),exchange_hash=$2,ceremony=NULL WHERE id=$1 AND used_at IS NULL",
        )
        .bind(challenge_id)
        .bind(digest(&code))
        .execute(&mut *tx)
        .await?;
        tx.commit().await?;
        return Ok(Json(json!({
            "approvalId": approval_id.to_string(),
            "status": "approved",
            "code": code,
        })));
    }
    tx.commit().await?;
    Ok(Json(json!({
        "approvalId": approval_id.to_string(),
        "status": status,
        "expiresAt": expires_at.to_rfc3339(),
    })))
}

pub async fn pending_approvals(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let user = auth::authenticate_session(&state, &headers).await?;
    let current_family: Option<Uuid> =
        sqlx::query_scalar("SELECT family_id FROM sessions WHERE access_hash=$1")
            .bind(auth::bearer_hash(&headers)?)
            .fetch_optional(&state.db)
            .await?;
    let rows = sqlx::query(
        "SELECT a.id,a.client_label,a.kind,a.created_at,a.expires_at
         FROM mfa_login_approvals a
         JOIN mfa_challenges c ON c.id=a.challenge_id
         WHERE a.user_id=$1 AND a.status='pending' AND a.expires_at>now()
           AND c.used_at IS NULL AND c.expires_at>now() AND c.failures<5
           AND ($2::uuid IS NULL OR c.family_id<>$2)
         ORDER BY a.created_at DESC LIMIT 10",
    )
    .bind(&user.uid)
    .bind(current_family)
    .fetch_all(&state.db)
    .await?;
    let items: Vec<Value> = rows
        .into_iter()
        .map(|r| {
            json!({
                "id": r.get::<Uuid, _>("id").to_string(),
                "clientLabel": r.get::<String, _>("client_label"),
                "kind": r.get::<String, _>("kind"),
                "createdAt": r.get::<DateTime<Utc>, _>("created_at").to_rfc3339(),
                "expiresAt": r.get::<DateTime<Utc>, _>("expires_at").to_rfc3339(),
            })
        })
        .collect();
    Ok(Json(json!({ "approvals": items })))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ApprovalRespondInput {
    decision: String,
}

pub async fn respond_approval(
    State(state): State<AppState>,
    Path(approval_id): Path<Uuid>,
    headers: HeaderMap,
    Json(input): Json<ApprovalRespondInput>,
) -> Result<Json<Value>, ApiError> {
    let next_status = match input.decision.as_str() {
        "approve" => "approved",
        "deny" => "denied",
        _ => return Err(ApiError::invalid("คำตอบต้องเป็น approve หรือ deny")),
    };
    let user = auth::authenticate_session(&state, &headers).await?;
    crate::throttle(&state.db, "mfa-app-respond", &user.uid, 15).await?;
    let mut tx = state.db.begin().await?;
    sqlx::query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    auth::reauthorize_session(&mut tx, &headers).await?;
    let approval = sqlx::query(
        "SELECT challenge_id,status,expires_at>now() AS live FROM mfa_login_approvals WHERE id=$1 AND user_id=$2 FOR UPDATE",
    )
    .bind(approval_id)
    .bind(&user.uid)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::new("not-found", "ไม่พบคำขอยืนยันนี้"))?;
    if !enabled(&mut tx, &user.uid).await? {
        return Err(denied());
    }
    let prev_status: String = approval.get("status");
    let live: bool = approval.get("live");
    if prev_status != "pending" || !live {
        return Err(ApiError::new(
            "failed-precondition",
            "คำขอนี้ถูกตอบไปแล้วหรือหมดอายุแล้ว",
        ));
    }
    let challenge_id: Uuid = approval.get("challenge_id");
    let responder_family: Uuid =
        sqlx::query_scalar("SELECT family_id FROM sessions WHERE access_hash=$1")
            .bind(auth::bearer_hash(&headers)?)
            .fetch_one(&mut *tx)
            .await?;
    let challenge = sqlx::query(
        "SELECT kind, family_id FROM mfa_challenges
         WHERE id=$1 AND user_id=$2 AND used_at IS NULL AND expires_at>now() AND failures<5
         FOR UPDATE",
    )
    .bind(challenge_id)
    .bind(&user.uid)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::new("deadline-exceeded", "คำขอเข้าสู่ระบบนี้หมดอายุแล้ว"))?;
    let challenge_kind: String = challenge.get("kind");
    let challenge_family: Uuid = challenge.get("family_id");
    if next_status == "approved" {
        if responder_family == challenge_family {
            return Err(ApiError::new(
                "failed-precondition",
                "ไม่สามารถอนุมัติคำขอจากอุปกรณ์เดียวกับที่ร้องขอได้",
            ));
        }
        if challenge_kind == "disable" {
            let trusted_responder: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM mfa_families WHERE family_id=$1 AND user_id=$2)",
            )
            .bind(responder_family)
            .bind(&user.uid)
            .fetch_one(&mut *tx)
            .await?;
            if !trusted_responder {
                return Err(denied());
            }
        }
    }
    sqlx::query("UPDATE mfa_login_approvals SET status=$2,decided_at=now() WHERE id=$1")
        .bind(approval_id)
        .bind(next_status)
        .execute(&mut *tx)
        .await?;
    if next_status == "denied" {
        sqlx::query("UPDATE mfa_challenges SET failures=5 WHERE id=$1")
            .bind(challenge_id)
            .execute(&mut *tx)
            .await?;
    }
    events::publish_one(&mut tx, &user.uid, "mfa", Some(&approval_id.to_string())).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "status": next_status })))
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
    let kind: String = row.get("kind");
    if kind == "enroll"
        || kind == "add_passkey"
        || row
            .get::<Option<DateTime<Utc>>, _>("verified_at")
            .is_some()
    {
        return Err(denied());
    }
    let used = sqlx::query(
        "UPDATE mfa_recovery_codes SET used_at=now() WHERE user_id=$1 AND code_hash=$2 AND used_at IS NULL RETURNING user_id",
    )
    .bind(&uid)
    .bind(digest(&code))
    .fetch_optional(&mut *tx)
    .await?;
    if used.is_none() {
        sqlx::query("UPDATE mfa_challenges SET failures=failures+1 WHERE id=$1")
            .bind(row.get::<Uuid, _>("id"))
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Err(denied());
    }
    let exchange = auth::new_token()?;
    sqlx::query(
        "UPDATE mfa_challenges SET proof_hash=$2,verified_at=now(),exchange_hash=$3,ceremony=NULL WHERE id=$1",
    )
    .bind(row.get::<Uuid, _>("id"))
    .bind(&input.proof_hash)
    .bind(digest(&exchange))
    .execute(&mut *tx)
    .await?;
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
/// Last resort when every other second factor is lost: mails
/// a six-digit code to the account address. Admin accounts must use another
/// factor or recovery code, so a stolen password plus inbox cannot reach the console.
pub async fn email_code(
    State(state): State<AppState>,
    Json(input): Json<CeremonyInput>,
) -> Result<Json<Value>, ApiError> {
    let uid = owner(&state, &input).await?;
    crate::throttle(&state.db, "mfa-email-code", &uid, 2).await?;
    let mut tx = state.db.begin().await?;
    lock_account(&mut tx, &uid).await?;
    let row = locked_ticket(&mut tx, &input).await?;
    let kind: String = row.get("kind");
    if kind == "enroll"
        || kind == "add_passkey"
        || row
            .get::<Option<DateTime<Utc>>, _>("verified_at")
            .is_some()
        || !enabled(&mut tx, &uid).await?
    {
        return Err(denied());
    }
    let account = sqlx::query("SELECT email,email_verified,role FROM accounts WHERE id=$1")
        .bind(&uid)
        .fetch_one(&mut *tx)
        .await?;
    let email: String = account.get("email");
    let email_verified: bool = account.get("email_verified");
    if account.get::<String, _>("role") != "user"
        || crate::admin::is_super_admin(&email, email_verified)
    {
        return Err(ApiError::new(
            "failed-precondition",
            "บัญชีผู้ดูแลระบบกู้คืนทางอีเมลไม่ได้ กรุณาใช้รหัสสำรอง หรือติดต่อผู้ดูแลระบบหลัก",
        ));
    }
    let code = crate::account::otp_code()?;
    sqlx::query(
        "INSERT INTO account_otps(user_id,purpose,code_hash,expires_at) VALUES($1,'mfa_recovery',$2,now()+interval '10 minutes')
         ON CONFLICT(user_id,purpose) DO UPDATE SET code_hash=excluded.code_hash,attempts=0,expires_at=excluded.expires_at,used_at=NULL,created_at=now()",
    )
    .bind(&uid)
    .bind(digest(&code))
    .execute(&mut *tx)
    .await?;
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
/// exchange that follows turns 2FA off so the owner can enrol again.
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
    let kind: String = row.get("kind");
    if kind == "enroll"
        || kind == "add_passkey"
        || row.get::<Option<String>, _>("proof_hash").as_deref() != Some(input.proof_hash.as_str())
        || row
            .get::<Option<DateTime<Utc>>, _>("verified_at")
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
    let uid: Option<String> = sqlx::query_scalar(
        "SELECT user_id FROM mfa_challenges WHERE exchange_hash=$1 AND used_at IS NULL AND verified_at IS NOT NULL AND expires_at>now()",
    )
    .bind(digest(&input.code))
    .fetch_optional(&state.db)
    .await?;
    let uid = uid.ok_or_else(denied)?;
    crate::throttle(&state.db, "mfa-exchange", &uid, 10).await?;
    let mut tx = state.db.begin().await?;
    lock_account(&mut tx, &uid).await?;
    let row = sqlx::query(
        "UPDATE mfa_challenges SET used_at=now()
         WHERE exchange_hash=$1 AND proof_hash=$2 AND used_at IS NULL AND verified_at IS NOT NULL AND expires_at>now()
         RETURNING id,family_id,kind,new_passkey,new_label,new_transports,reset_mfa",
    )
    .bind(digest(&input.code))
    .bind(hex::encode(digest(&input.verifier)))
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(denied)?;
    let kind: String = row.get("kind");
    let family: Uuid = row.get("family_id");
    let id: Uuid = row.get("id");
    if kind != "login" {
        let live: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM sessions WHERE family_id=$1 AND user_id=$2 AND revoked_at IS NULL AND used_at IS NULL AND refresh_expires_at>now())",
        )
        .bind(family)
        .bind(&uid)
        .fetch_one(&mut *tx)
        .await?;
        if !live {
            return Err(denied());
        }
    }
    let mut recovery = Vec::new();
    let mut added_credential_id: Option<String> = None;
    if kind == "enroll" || kind == "add_passkey" {
        let is_enabled = enabled(&mut tx, &uid).await?;
        if (kind == "enroll" && is_enabled) || (kind == "add_passkey" && !is_enabled) {
            return Err(denied());
        }
        if kind == "add_passkey" {
            let count: i64 =
                sqlx::query_scalar("SELECT count(*) FROM mfa_credentials WHERE user_id=$1")
                    .bind(&uid)
                    .fetch_one(&mut *tx)
                    .await?;
            if count >= MAX_PASSKEYS_PER_ACCOUNT {
                return Err(ApiError::new(
                    "failed-precondition",
                    "คุณมี passkey ครบจำนวนสูงสุดแล้ว (10 ชุด) กรุณาลบชุดที่ไม่ได้ใช้ก่อนเพิ่มใหม่",
                ));
            }
        }
        let passkey: Passkey = serde_json::from_value(
            row.get::<Option<Value>, _>("new_passkey")
                .ok_or_else(denied)?,
        )
        .map_err(|_| denied())?;
        let cred_id = URL_SAFE_NO_PAD.encode(passkey.cred_id().as_ref());
        let label: String = row.get("new_label");
        let transports: Value = row.get("new_transports");
        let inserted: Option<String> = sqlx::query_scalar(
            "INSERT INTO mfa_credentials(credential_id,user_id,passkey,rp_id,label,transports)
             VALUES($1,$2,$3,$4,$5,$6)
             ON CONFLICT(credential_id) DO NOTHING
             RETURNING credential_id",
        )
        .bind(&cred_id)
        .bind(&uid)
        .bind(serde_json::to_value(passkey).map_err(|_| ApiError::internal())?)
        .bind(rp_id()?)
        .bind(label)
        .bind(transports)
        .fetch_optional(&mut *tx)
        .await?;
        if inserted.is_none() {
            return Err(ApiError::new(
                "already-exists",
                "Passkey นี้ถูกเพิ่มไว้ในบัญชีแล้ว กรุณาใช้อุปกรณ์หรือ passkey อื่น",
            ));
        }
        added_credential_id = Some(cred_id);
        if kind == "enroll" {
            sqlx::query(
                "INSERT INTO user_mfa(user_id,enabled) VALUES($1,true) ON CONFLICT(user_id) DO UPDATE SET enabled=true,updated_at=now()",
            )
            .bind(&uid)
            .execute(&mut *tx)
            .await?;
            recovery = new_recovery_codes(&mut tx, &uid).await?;
        }
    } else if !enabled(&mut tx, &uid).await? {
        return Err(denied());
    }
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
        for table in [
            "mfa_credentials",
            "mfa_totp",
            "mfa_login_approvals",
            "mfa_recovery_codes",
            "mfa_families",
        ] {
            sqlx::query(&format!("DELETE FROM {table} WHERE user_id=$1"))
                .bind(&uid)
                .execute(&mut *tx)
                .await?;
        }
    } else {
        sqlx::query(
            "INSERT INTO mfa_families(family_id,user_id) VALUES($1,$2) ON CONFLICT(family_id) DO NOTHING",
        )
        .bind(family)
        .bind(&uid)
        .execute(&mut *tx)
        .await?;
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
    } else if kind == "add_passkey" {
        events::publish_one(&mut tx, &uid, "mfa", None).await?;
        json!({
            "enabled": true,
            "added": true,
            "credentialId": added_credential_id,
        })
    } else {
        sqlx::query("UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND family_id<>$2 AND revoked_at IS NULL")
            .bind(&uid)
            .bind(family)
            .execute(&mut *tx)
            .await?;
        sqlx::query("DELETE FROM mfa_challenges WHERE user_id=$1 AND id<>$2")
            .bind(&uid)
            .bind(id)
            .execute(&mut *tx)
            .await?;
        events::publish_one(&mut tx, &uid, "mfa", None).await?;
        json!({"enabled": kind == "enroll", "recoveryCodes": recovery})
    };
    sqlx::query(
        "UPDATE mfa_challenges SET new_passkey=NULL,new_label='',new_transports='[]'::jsonb WHERE id=$1",
    )
    .bind(id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(result))
}

fn web_origins(config: &str) -> Vec<String> {
    let mut seen = HashSet::new();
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
        .filter(|origin| seen.insert(origin.clone()))
        .collect()
}

pub async fn page() -> Result<Response, ApiError> {
    let nonce = auth::new_token()?;
    let config = std::env::var("ADMIN_CONSOLE_ORIGINS").unwrap_or_else(|_| {
        "https://getcampusmate.app,https://campusmate-7f1ab.web.app,https://campusmate-7f1ab.firebaseapp.com".into()
    });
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
    headers.insert(
        "content-security-policy",
        HeaderValue::from_str(&format!(
            "default-src 'none'; script-src 'nonce-{nonce}'; style-src 'nonce-{nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
        ))
        .map_err(|_| ApiError::internal())?,
    );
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

    #[test]
    fn totp_matches_rfc_6238_sha1_vector_and_rejects_replay() {
        let secret = b"12345678901234567890";
        assert_eq!(totp_at(secret, 59 / 30), "287082");
        assert_eq!(base32_encode(secret), "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
        let step = verify_totp_code(secret, "287 082", 59, None);
        assert_eq!(step, Some(1));
        assert_eq!(verify_totp_code(secret, "287082", 59, Some(1)), None);
        assert_eq!(verify_totp_code(secret, "287082", 89, Some(1)), None);
        let next_code = totp_at(secret, 89 / 30);
        assert_eq!(verify_totp_code(secret, &next_code, 89, Some(1)), Some(2));
    }

    #[test]
    fn passkey_options_enable_resident_keys_and_hybrid_transports() {
        let mut reg = json!({
            "publicKey": {
                "authenticatorSelection": { "residentKey": "discouraged", "requireResidentKey": false, "userVerification": "required" }
            }
        });
        patch_registration_options(&mut reg, None);
        assert_eq!(
            reg["publicKey"]["authenticatorSelection"]["residentKey"],
            "required"
        );
        assert_eq!(
            reg["publicKey"]["authenticatorSelection"]["requireResidentKey"],
            true
        );
        assert_eq!(
            reg["publicKey"]["authenticatorSelection"]["userVerification"],
            "required"
        );
        assert_eq!(reg["publicKey"]["hints"], json!(["client-device", "hybrid"]));

        let mut reg_hybrid = json!({ "publicKey": {} });
        patch_registration_options(&mut reg_hybrid, Some("hybrid"));
        assert_eq!(
            reg_hybrid["publicKey"]["authenticatorSelection"]["authenticatorAttachment"],
            "cross-platform"
        );
        assert_eq!(reg_hybrid["publicKey"]["hints"], json!(["hybrid"]));

        let mut auth = json!({
            "publicKey": {
                "allowCredentials": [
                    { "type": "public-key", "id": "abc", "transports": ["internal"] },
                    { "type": "public-key", "id": "def" },
                    { "type": "public-key", "id": "ghi", "transports": [] }
                ]
            }
        });
        patch_authentication_options(&mut auth, None);
        assert_eq!(auth["publicKey"]["userVerification"], "required");
        assert_eq!(
            auth["publicKey"]["hints"],
            json!(["hybrid", "client-device", "security-key"])
        );
        assert_eq!(
            auth["publicKey"]["allowCredentials"][0]["transports"],
            json!(["internal", "hybrid"])
        );
        assert!(auth["publicKey"]["allowCredentials"][1]
            .get("transports")
            .is_none());
        assert!(auth["publicKey"]["allowCredentials"][2]
            .get("transports")
            .is_none());

        let mut hybrid_only = auth.clone();
        patch_authentication_options(&mut hybrid_only, Some("hybrid"));
        assert_eq!(hybrid_only["publicKey"]["hints"], json!(["hybrid"]));
        assert_eq!(
            hybrid_only["publicKey"]["allowCredentials"][0]["transports"],
            json!(["hybrid"])
        );
        assert_eq!(
            hybrid_only["publicKey"]["allowCredentials"][1]["transports"],
            json!(["hybrid"])
        );
        assert_eq!(
            hybrid_only["publicKey"]["allowCredentials"][2]["transports"],
            json!(["hybrid"])
        );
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
