//! Promotions (admin-created exclusive QR Plus campaigns) and peer referrals.
//!
//! Security model:
//! - Exclusive CampusMate QR payloads use `CMQR1.<base64url_json>.<base64url_hmac>`,
//!   authenticated with constant-time HMAC-SHA256 via [`crate::cursor::CursorSigner`].
//! - External/unrecognized QR strings or tampered tokens are rejected before touching
//!   entitlements.
//! - Redemptions and referral claims execute inside PostgreSQL transactions with row-level
//!   locks (`FOR UPDATE`) and primary-key/counter constraints so concurrent requests cannot
//!   double-claim.

use crate::{admin, auth, cursor::CursorSigner, error::ApiError, events, notify, policy, AppState};
use axum::http::HeaderMap;
use base64::Engine as _;
use chrono::{DateTime, Utc};
use rand::{distributions::Uniform, Rng as _};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use sha2::{Digest as _, Sha256};
use sqlx::{PgConnection, Row};

const QR_PREFIX: &str = "CMQR1";
const QR_HMAC_SCOPE: &str = "campusmate-qr-v1";
const REFERRAL_TRIAL_DAYS: i32 = 1;
const CODE_ALPHABET: &[u8] = b"23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const PROMO_VISIBILITY_CONFIG_ID: &str = "promoVisibility";

async fn load_promo_visibility_map(db: &sqlx::PgPool) -> Map<String, Value> {
    let raw: Option<Value> = sqlx::query_scalar("SELECT data FROM app_config WHERE id = $1")
        .bind(PROMO_VISIBILITY_CONFIG_ID)
        .fetch_optional(db)
        .await
        .ok()
        .flatten();
    raw.and_then(|v| v.get("campaigns").and_then(Value::as_object).cloned())
        .unwrap_or_default()
}

async fn load_promo_visibility_map_tx(
    tx: &mut PgConnection,
) -> Result<Map<String, Value>, ApiError> {
    let raw: Option<Value> =
        sqlx::query_scalar("SELECT data FROM app_config WHERE id = $1 FOR UPDATE")
            .bind(PROMO_VISIBILITY_CONFIG_ID)
            .fetch_optional(&mut *tx)
            .await?;
    Ok(raw
        .and_then(|v| v.get("campaigns").and_then(Value::as_object).cloned())
        .unwrap_or_default())
}

async fn save_promo_visibility_map_tx(
    tx: &mut PgConnection,
    campaigns: &Map<String, Value>,
) -> Result<(), ApiError> {
    let payload = json!({ "campaigns": campaigns });
    sqlx::query(
        "INSERT INTO app_config(id, data)
         VALUES ($1, $2)
         ON CONFLICT (id) DO UPDATE SET data = excluded.data, updated_at = clock_timestamp()",
    )
    .bind(PROMO_VISIBILITY_CONFIG_ID)
    .bind(payload)
    .execute(&mut *tx)
    .await?;
    Ok(())
}

async fn set_campaign_visibility_tx(
    tx: &mut PgConnection,
    campaign_id: &str,
    show_in_app: bool,
) -> Result<bool, ApiError> {
    let mut map = load_promo_visibility_map_tx(tx).await?;
    map.insert(campaign_id.to_owned(), Value::Bool(show_in_app));
    save_promo_visibility_map_tx(tx, &map).await?;
    Ok(show_in_app)
}

async fn remove_campaign_visibility_tx(
    tx: &mut PgConnection,
    campaign_id: &str,
) -> Result<(), ApiError> {
    let mut map = load_promo_visibility_map_tx(tx).await?;
    if map.remove(campaign_id).is_some() {
        save_promo_visibility_map_tx(tx, &map).await?;
    }
    Ok(())
}

fn is_shown_in_app(map: &Map<String, Value>, campaign_id: &str) -> bool {
    map.get(campaign_id)
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct QrPayload {
    v: u8,
    k: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    u: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    id: Option<String>,
    c: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ParsedQrInput {
    Signed(String),
    Code(String),
}

/// Extract either a signed `CMQR1...` payload (from raw string or CampusMate URL/deep-link)
/// or a normalized manual promo/referral code.
pub fn parse_qr_or_code_input(raw: &str) -> Result<ParsedQrInput, ApiError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(ApiError::invalid("กรุณาสแกน QR Code หรือกรอกโค้ด"));
    }
    if let Some(token) = extract_cmqr_token(trimmed) {
        return Ok(ParsedQrInput::Signed(token));
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("promptpay")
        || trimmed.contains("://")
        || trimmed.contains('\n')
        || trimmed.len() > 48
    {
        return Err(ApiError::invalid("QR Code นี้ไม่ใช่คิวอาร์โค้ดพิเศษของ CampusMate"));
    }
    let normalized = normalize_manual_code(trimmed)?;
    Ok(ParsedQrInput::Code(normalized))
}

fn extract_cmqr_token(input: &str) -> Option<String> {
    if input.starts_with("CMQR1.") {
        return Some(input.trim().to_string());
    }
    if let Some((_, query)) = input.split_once('?') {
        let before_fragment = query.split('#').next().unwrap_or(query);
        for pair in before_fragment.split('&') {
            let Some((key, val)) = pair.split_once('=') else {
                continue;
            };
            if matches!(key, "d" | "qr" | "promo" | "cmqr" | "ref") {
                let decoded = percent_decode(val);
                let clean = decoded.trim();
                if clean.starts_with("CMQR1.") {
                    return Some(clean.to_string());
                }
            }
        }
    }
    None
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex_slice = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
            if let Some(byte) = hex_slice.and_then(|s| u8::from_str_radix(s, 16).ok()) {
                out.push(byte);
                i += 3;
                continue;
            }
        }
        if bytes[i] == b'+' {
            out.push(b' ');
        } else {
            out.push(bytes[i]);
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn normalize_manual_code(raw: &str) -> Result<String, ApiError> {
    let cleaned: String = raw
        .trim()
        .to_ascii_uppercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    if cleaned.len() < 4 || cleaned.len() > 36 {
        return Err(ApiError::invalid(
            "รหัสหรือคิวอาร์โค้ดไม่ถูกต้อง (ใช้เฉพาะตัวอักษรและตัวเลข 4-36 ตัว)",
        ));
    }
    Ok(cleaned)
}

fn sign_qr_payload(cursor: &CursorSigner, payload: &QrPayload) -> Result<String, ApiError> {
    let json_bytes = serde_json::to_vec(payload).map_err(|_| ApiError::internal())?;
    let body = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(json_bytes);
    let sig = cursor.sign_scoped(QR_HMAC_SCOPE, &body);
    Ok(format!("{QR_PREFIX}.{body}.{sig}"))
}

fn verify_and_decode_qr(cursor: &CursorSigner, token: &str) -> Result<QrPayload, ApiError> {
    let mut parts = token.trim().split('.');
    let prefix = parts.next();
    let body = parts.next();
    let sig = parts.next();
    if parts.next().is_some() {
        return Err(ApiError::invalid("QR Code นี้ไม่ใช่คิวอาร์โค้ดพิเศษของ CampusMate"));
    }
    let (Some(QR_PREFIX), Some(body), Some(sig)) = (prefix, body, sig) else {
        return Err(ApiError::invalid("QR Code นี้ไม่ใช่คิวอาร์โค้ดพิเศษของ CampusMate"));
    };
    if !cursor.verify_scoped(QR_HMAC_SCOPE, body, sig) {
        return Err(ApiError::invalid(
            "QR Code นี้ไม่ถูกต้องหรือไม่ได้ออกโดย CampusMate",
        ));
    }
    let decoded = base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(body)
        .map_err(|_| ApiError::invalid("ไม่สามารถอ่านข้อมูล QR Code ได้"))?;
    let payload: QrPayload = serde_json::from_slice(&decoded)
        .map_err(|_| ApiError::invalid("รูปแบบข้อมูล QR Code ไม่ถูกต้อง"))?;
    if payload.v != 1 || (payload.k != "ref" && payload.k != "promo") {
        return Err(ApiError::invalid("เวอร์ชัน QR Code ไม่รองรับ"));
    }
    Ok(payload)
}

fn build_referral_qr(cursor: &CursorSigner, uid: &str, code: &str) -> Result<String, ApiError> {
    sign_qr_payload(
        cursor,
        &QrPayload {
            v: 1,
            k: "ref".into(),
            u: Some(uid.to_owned()),
            id: None,
            c: code.to_owned(),
        },
    )
}

fn build_campaign_qr(
    cursor: &CursorSigner,
    campaign_id: &str,
    code: &str,
) -> Result<String, ApiError> {
    sign_qr_payload(
        cursor,
        &QrPayload {
            v: 1,
            k: "promo".into(),
            u: None,
            id: Some(campaign_id.to_owned()),
            c: code.to_owned(),
        },
    )
}

fn deterministic_referral_code(uid: &str, attempt: u8) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"campusmate-ref-code-v1:");
    hasher.update(uid.as_bytes());
    hasher.update([attempt]);
    let digest = hasher.finalize();
    let mut out = String::from("CM");
    for byte in digest.iter().take(6) {
        let ch = CODE_ALPHABET[(*byte as usize) % CODE_ALPHABET.len()] as char;
        out.push(ch);
    }
    out
}

fn random_promo_code() -> String {
    let mut rng = rand::thread_rng();
    let dist = Uniform::from(0..CODE_ALPHABET.len());
    let suffix: String = (0..6)
        .map(|_| CODE_ALPHABET[rng.sample(dist)] as char)
        .collect();
    format!("CMP{suffix}")
}

fn source_platform(data: &Value) -> &'static str {
    match data["platform"].as_str().unwrap_or("web") {
        "ios" => "ios",
        "android" => "android",
        "web" => "web",
        _ => "unknown",
    }
}

fn profile_photo_url(raw: &Value) -> String {
    raw.get("photos")
        .and_then(Value::as_array)
        .and_then(|arr| arr.first())
        .and_then(|item| {
            item.as_str()
                .or_else(|| item.get("url").and_then(Value::as_str))
        })
        .or_else(|| raw.get("photoURL").and_then(Value::as_str))
        .or_else(|| raw.get("avatarUrl").and_then(Value::as_str))
        .unwrap_or("")
        .to_string()
}

fn profile_display_name(raw: &Value) -> String {
    for key in ["displayName", "nickname", "name", "username"] {
        if let Some(val) = raw.get(key).and_then(Value::as_str) {
            let trimmed = val.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    "เพื่อนใน CampusMate".to_string()
}

fn profile_summary_json(
    uid: &str,
    raw: &Value,
    face_verified: bool,
    referral_code: Option<&str>,
) -> Value {
    json!({
        "uid": uid,
        "displayName": profile_display_name(raw),
        "username": raw.get("username").and_then(Value::as_str).unwrap_or(""),
        "university": raw.get("universityName")
            .or_else(|| raw.get("university"))
            .and_then(Value::as_str)
            .unwrap_or(""),
        "faculty": raw.get("faculty").and_then(Value::as_str).unwrap_or(""),
        "photoUrl": profile_photo_url(raw),
        "isFaceVerified": face_verified,
        "referralCode": referral_code.unwrap_or(""),
    })
}

async fn ensure_referral_code(tx: &mut PgConnection, uid: &str) -> Result<String, ApiError> {
    if let Some(existing) =
        sqlx::query_scalar::<_, String>("SELECT code FROM user_referral_codes WHERE user_id=$1")
            .bind(uid)
            .fetch_optional(&mut *tx)
            .await?
    {
        return Ok(existing);
    }
    for attempt in 0..8u8 {
        let candidate = deterministic_referral_code(uid, attempt);
        let inserted = sqlx::query_scalar::<_, String>(
            "INSERT INTO user_referral_codes(user_id, code)
             VALUES ($1, $2)
             ON CONFLICT DO NOTHING
             RETURNING code",
        )
        .bind(uid)
        .bind(&candidate)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some(code) = inserted {
            return Ok(code);
        }
        if let Some(existing) =
            sqlx::query_scalar::<_, String>("SELECT code FROM user_referral_codes WHERE user_id=$1")
                .bind(uid)
                .fetch_optional(&mut *tx)
                .await?
        {
            return Ok(existing);
        }
    }
    Err(ApiError::internal())
}

/// Computes `(previous_active_until_ms, next_active_until_ms)` for a grant of `plus_days`.
pub fn compute_promo_until_ms(
    record: Option<&Value>,
    plus_days: i32,
    stack_mode: &str,
    now_ms: i64,
) -> (Option<i64>, i64) {
    let mut prev_until: Option<i64> = None;
    if let Some(rec) = record {
        // Stack only onto non-refundable grants (adminGrant / promoGrant),
        // never onto refundable App Store / Play Store IAP activeUntil.
        let non_iap_until = [
            policy::active_grant(rec, now_ms),
            policy::active_promo_grant(rec, now_ms),
        ]
        .into_iter()
        .flatten()
        .filter_map(|v| v.get("activeUntil").and_then(Value::as_i64))
        .filter(|v| *v > now_ms)
        .max();
        if let Some(until) = non_iap_until {
            prev_until = Some(until);
        }
    }
    let duration_ms = (plus_days.max(1) as i64).saturating_mul(86_400_000);
    let candidate_from_now = now_ms.saturating_add(duration_ms);
    let new_until = match stack_mode {
        "max" => prev_until.unwrap_or(now_ms).max(candidate_from_now),
        _ => prev_until
            .unwrap_or(now_ms)
            .max(now_ms)
            .saturating_add(duration_ms),
    };
    (prev_until, new_until)
}

#[allow(clippy::too_many_arguments)]
async fn apply_promo_grant(
    tx: &mut PgConnection,
    user_id: &str,
    plus_days: i32,
    stack_mode: &str,
    product_id: &str,
    campaign_id: Option<&str>,
    campaign_title: &str,
    source_kind: &str,
    now_ms: i64,
) -> Result<(Option<i64>, i64), ApiError> {
    let existing_record: Option<Value> =
        sqlx::query_scalar("SELECT record FROM entitlements WHERE user_id=$1 FOR UPDATE")
            .bind(user_id)
            .fetch_optional(&mut *tx)
            .await?;

    let (prev_until, new_until) =
        compute_promo_until_ms(existing_record.as_ref(), plus_days, stack_mode, now_ms);

    let grant = json!({
        "activeUntil": new_until,
        "grantedAt": now_ms,
        "verifiedAt": now_ms,
        "productId": product_id,
        "campaignId": campaign_id,
        "campaignTitle": campaign_title,
        "sourceKind": source_kind,
        "store": "campusmate_promo",
    });

    sqlx::query(
        "INSERT INTO entitlements(user_id, record)
         VALUES ($1, jsonb_build_object('promoGrant', $2::jsonb))
         ON CONFLICT (user_id) DO UPDATE SET
           record = (COALESCE(entitlements.record, '{}'::jsonb) - 'testTier')
             || jsonb_build_object('promoGrant', $2::jsonb)",
    )
    .bind(user_id)
    .bind(&grant)
    .execute(&mut *tx)
    .await?;

    events::publish_one(tx, user_id, "membership", None).await?;
    Ok((prev_until, new_until))
}

/// Checks whether a user email domain satisfies campaign restrictions.
pub fn email_domain_allowed(email: &str, allowed_domains: &[String]) -> bool {
    if allowed_domains.is_empty() {
        return true;
    }
    let email_lower = email.trim().to_ascii_lowercase();
    let Some((_, domain)) = email_lower.rsplit_once('@') else {
        return false;
    };
    allowed_domains.iter().any(|allowed| {
        let norm = allowed.trim().trim_start_matches('@').to_ascii_lowercase();
        !norm.is_empty() && (domain == norm || domain.ends_with(&format!(".{norm}")))
    })
}

#[derive(Debug)]
struct CampaignRow {
    id: String,
    code: String,
    title: String,
    description: String,
    plus_days: i32,
    max_redemptions: Option<i32>,
    max_per_user: i32,
    used_count: i32,
    new_users_only: bool,
    require_face_verified: bool,
    allowed_domains: Vec<String>,
    stack_mode: String,
    starts_at: Option<DateTime<Utc>>,
    expires_at: Option<DateTime<Utc>>,
    active: bool,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

fn row_to_campaign(row: &sqlx::postgres::PgRow) -> CampaignRow {
    CampaignRow {
        id: row.get("id"),
        code: row.get("code"),
        title: row.get("title"),
        description: row.get("description"),
        plus_days: row.get("plus_days"),
        max_redemptions: row.get("max_redemptions"),
        max_per_user: row.get("max_per_user"),
        used_count: row.get("used_count"),
        new_users_only: row.get("new_users_only"),
        require_face_verified: row.get("require_face_verified"),
        allowed_domains: row.get::<Vec<String>, _>("allowed_domains"),
        stack_mode: row.get("stack_mode"),
        starts_at: row.get("starts_at"),
        expires_at: row.get("expires_at"),
        active: row.get("active"),
        created_at: row.get("created_at"),
        updated_at: row.get("updated_at"),
    }
}

fn campaign_lifecycle_status(c: &CampaignRow, now: DateTime<Utc>) -> &'static str {
    if !c.active {
        return "paused";
    }
    if c.expires_at.is_some_and(|exp| now > exp) {
        return "expired";
    }
    if c.max_redemptions.is_some_and(|max| c.used_count >= max) {
        return "exhausted";
    }
    if c.starts_at.is_some_and(|st| now < st) {
        return "scheduled";
    }
    "active"
}

fn campaign_to_json(
    c: &CampaignRow,
    cursor: &CursorSigner,
    show_in_app: bool,
    now: DateTime<Utc>,
) -> Result<Value, ApiError> {
    let qr_payload = build_campaign_qr(cursor, &c.id, &c.code)?;
    let status = campaign_lifecycle_status(c, now);
    Ok(json!({
        "id": c.id,
        "code": c.code,
        "title": c.title,
        "description": c.description,
        "plusDays": c.plus_days,
        "maxRedemptions": c.max_redemptions,
        "maxPerUser": c.max_per_user,
        "usedCount": c.used_count,
        "remaining": c.max_redemptions.map(|m| (m - c.used_count).max(0)),
        "newUsersOnly": c.new_users_only,
        "requireFaceVerified": c.require_face_verified,
        "allowedDomains": c.allowed_domains,
        "stackMode": c.stack_mode,
        "startsAtMs": c.starts_at.map(|t| t.timestamp_millis()),
        "expiresAtMs": c.expires_at.map(|t| t.timestamp_millis()),
        "active": c.active,
        "showInApp": show_in_app,
        "status": status,
        "qrPayload": qr_payload,
        "createdAtMs": c.created_at.timestamp_millis(),
        "updatedAtMs": c.updated_at.timestamp_millis(),
    }))
}

/// RPC: `getPromotionHub`
/// Returns user's personal referral QR payload, referral code, referral stats,
/// active `promoGrant` status, whether welcome referral is still claimable,
/// admin-featured recommended promotions, and separated active/expired claims.
pub async fn get_hub(
    state: &AppState,
    headers: &HeaderMap,
    _data: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate(state, headers).await?;
    let mut tx = state.db.begin().await?;
    let code = ensure_referral_code(&mut tx, &user.uid).await?;
    tx.commit().await?;

    let now = Utc::now();
    let now_ms = now.timestamp_millis();
    let qr_payload = build_referral_qr(&state.cursor, &user.uid, &code)?;

    let referral_count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM user_referrals WHERE referrer_user_id = $1")
            .bind(&user.uid)
            .fetch_one(&state.db)
            .await?;

    let claimed_referral_row = sqlx::query(
        "SELECT r.referrer_user_id, r.referral_code, r.granted_days, r.new_until_ms,
                (extract(epoch FROM r.created_at) * 1000)::bigint AS created_ms,
                COALESCE(p.raw, '{}'::jsonb) AS raw,
                COALESCE(p.face_verified, false) AS face_verified
         FROM user_referrals r
         LEFT JOIN profiles p ON p.user_id = r.referrer_user_id
         WHERE r.referred_user_id = $1",
    )
    .bind(&user.uid)
    .fetch_optional(&state.db)
    .await?;

    let claimed_referral = claimed_referral_row.map(|row| {
        let referrer_uid: String = row.get("referrer_user_id");
        let raw: Value = row.get("raw");
        let face_verified: bool = row.get("face_verified");
        let ref_code: String = row.get("referral_code");
        let new_until_ms: i64 = row.get("new_until_ms");
        json!({
            "referrer": profile_summary_json(&referrer_uid, &raw, face_verified, Some(&ref_code)),
            "grantedDays": row.get::<i32, _>("granted_days"),
            "newUntilMs": new_until_ms,
            "claimedAtMs": row.get::<i64, _>("created_ms"),
            "isActive": new_until_ms > now_ms,
        })
    });

    let redemption_rows = sqlx::query(
        "SELECT pr.id, pr.campaign_id, pr.granted_days, pr.new_until_ms, pr.source_platform,
                (extract(epoch FROM pr.created_at) * 1000)::bigint AS created_ms,
                pc.title, pc.code
         FROM promo_redemptions pr
         JOIN promo_campaigns pc ON pc.id = pr.campaign_id
         WHERE pr.user_id = $1
         ORDER BY pr.created_at DESC
         LIMIT 30",
    )
    .bind(&user.uid)
    .fetch_all(&state.db)
    .await?;

    let mut user_campaign_counts: std::collections::HashMap<String, i32> =
        std::collections::HashMap::new();
    let redemptions: Vec<Value> = redemption_rows
        .into_iter()
        .map(|row| {
            let cid: String = row.get("campaign_id");
            *user_campaign_counts.entry(cid.clone()).or_insert(0) += 1;
            let new_until_ms: i64 = row.get("new_until_ms");
            json!({
                "id": row.get::<String, _>("id"),
                "campaignId": cid,
                "title": row.get::<String, _>("title"),
                "code": row.get::<String, _>("code"),
                "grantedDays": row.get::<i32, _>("granted_days"),
                "newUntilMs": new_until_ms,
                "sourcePlatform": row.get::<String, _>("source_platform"),
                "createdAtMs": row.get::<i64, _>("created_ms"),
                "isActive": new_until_ms > now_ms,
            })
        })
        .collect();

    let invited_rows = sqlx::query(
        "SELECT r.referred_user_id,
                (extract(epoch FROM r.created_at) * 1000)::bigint AS created_ms,
                COALESCE(p.raw, '{}'::jsonb) AS raw,
                COALESCE(p.face_verified, false) AS face_verified
         FROM user_referrals r
         LEFT JOIN profiles p ON p.user_id = r.referred_user_id
         WHERE r.referrer_user_id = $1
         ORDER BY r.created_at DESC
         LIMIT 20",
    )
    .bind(&user.uid)
    .fetch_all(&state.db)
    .await?;

    let invited_friends: Vec<Value> = invited_rows
        .into_iter()
        .map(|row| {
            let uid: String = row.get("referred_user_id");
            let raw: Value = row.get("raw");
            let face_verified: bool = row.get("face_verified");
            let mut summary = profile_summary_json(&uid, &raw, face_verified, None);
            if let Some(obj) = summary.as_object_mut() {
                obj.insert("joinedAtMs".into(), json!(row.get::<i64, _>("created_ms")));
            }
            summary
        })
        .collect();

    let visibility_map = load_promo_visibility_map(&state.db).await;
    let active_campaign_rows = sqlx::query(
        "SELECT id, code, title, description, plus_days, max_redemptions, max_per_user,
                used_count, new_users_only, require_face_verified, allowed_domains,
                stack_mode, starts_at, expires_at, active, created_at, updated_at
         FROM promo_campaigns
         WHERE active = true
         ORDER BY created_at DESC
         LIMIT 50",
    )
    .fetch_all(&state.db)
    .await?;

    let mut recommended_promos: Vec<Value> = Vec::new();
    for row in &active_campaign_rows {
        let c = row_to_campaign(row);
        if !is_shown_in_app(&visibility_map, &c.id) {
            continue;
        }
        if campaign_lifecycle_status(&c, now) != "active" {
            continue;
        }
        if !email_domain_allowed(&user.email, &c.allowed_domains) {
            continue;
        }
        let used_by_user = user_campaign_counts.get(&c.id).copied().unwrap_or(0);
        let already_claimed = used_by_user >= c.max_per_user;
        let qr_token = build_campaign_qr(&state.cursor, &c.id, &c.code)?;
        recommended_promos.push(json!({
            "id": c.id,
            "code": c.code,
            "title": c.title,
            "description": c.description,
            "plusDays": c.plus_days,
            "remaining": c.max_redemptions.map(|m| (m - c.used_count).max(0)),
            "maxRedemptions": c.max_redemptions,
            "usedCount": c.used_count,
            "expiresAtMs": c.expires_at.map(|t| t.timestamp_millis()),
            "newUsersOnly": c.new_users_only,
            "requireFaceVerified": c.require_face_verified,
            "alreadyClaimed": already_claimed,
            "qrPayload": qr_token,
        }));
    }

    let entitlement: Option<Value> =
        sqlx::query_scalar("SELECT record FROM entitlements WHERE user_id = $1")
            .bind(&user.uid)
            .fetch_optional(&state.db)
            .await?;
    let promo_grant = entitlement
        .as_ref()
        .and_then(|rec| policy::active_promo_grant(rec, now_ms));
    let expired_promo_grant = if promo_grant.is_none() {
        entitlement.as_ref().and_then(|rec| {
            let g = rec.get("promoGrant")?;
            let until = g.get("activeUntil").and_then(Value::as_i64)?;
            if until > 0 && until <= now_ms {
                Some(json!({
                    "activeUntil": until,
                    "grantedAt": g.get("grantedAt").and_then(Value::as_i64).unwrap_or(0),
                    "campaignTitle": g.get("campaignTitle").and_then(Value::as_str).unwrap_or("CampusMate Plus พิเศษ"),
                }))
            } else {
                None
            }
        })
    } else {
        None
    };
    let is_plus = policy::is_plus_active(entitlement.as_ref(), now_ms) || user.role == "admin";

    Ok(json!({
        "referralCode": code,
        "referralQrPayload": qr_payload,
        "referralDays": REFERRAL_TRIAL_DAYS,
        "referralCount": referral_count,
        "canClaimWelcomeReferral": claimed_referral.is_none(),
        "claimedReferral": claimed_referral,
        "invitedFriends": invited_friends,
        "redemptions": redemptions,
        "recommendedPromos": recommended_promos,
        "promoGrant": promo_grant,
        "expiredPromoGrant": expired_promo_grant,
        "isPlus": is_plus,
    }))
}

/// RPC: `searchReferrers`
/// Bounded privacy-safe lookup for who referred a user during first-time signup.
pub async fn search_referrers(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate(state, headers).await?;
    crate::throttle(&state.db, "promo_search_ref", &user.uid, 30).await?;
    let raw_query = data["query"].as_str().unwrap_or("").trim();
    if raw_query.chars().count() < 2 {
        return Ok(json!({ "items": [] }));
    }
    let limit = data["limit"].as_i64().unwrap_or(8).clamp(1, 12);
    let normalized_code: String = raw_query
        .to_ascii_uppercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    let search_pattern = format!("%{}%", raw_query.replace('%', "\\%").replace('_', "\\_"));

    let rows = sqlx::query(
        "SELECT a.id,
                COALESCE(p.raw, '{}'::jsonb) AS raw,
                COALESCE(p.face_verified, false) AS face_verified,
                rc.code AS referral_code
         FROM accounts a
         JOIN profiles p ON p.user_id = a.id
         LEFT JOIN user_referral_codes rc ON rc.user_id = a.id
         WHERE a.id <> $1
           AND NOT a.suspended
           AND a.deleted_at IS NULL
           AND NOT EXISTS (
               SELECT 1 FROM blocks b
               WHERE (b.actor_id = $1 AND b.target_id = a.id)
                  OR (b.actor_id = a.id AND b.target_id = $1)
           )
           AND (
               ($2 <> '' AND rc.code = $2)
               OR (
                   p.discoverable
                   AND COALESCE(p.face_verified, false)
                   AND NOT COALESCE(p.is_new, true)
                   AND COALESCE(p.visibility, 'public') = 'public'
                   AND (
                       COALESCE(p.raw->>'username', '') ILIKE $3
                       OR COALESCE(p.raw->>'displayName', '') ILIKE $3
                       OR COALESCE(p.raw->>'nickname', '') ILIKE $3
                       OR COALESCE(p.raw->>'name', '') ILIKE $3
                   )
               )
           )
         ORDER BY
           CASE WHEN $2 <> '' AND rc.code = $2 THEN 0 ELSE 1 END,
           p.face_verified DESC,
           p.updated_at DESC
         LIMIT $4",
    )
    .bind(&user.uid)
    .bind(&normalized_code)
    .bind(&search_pattern)
    .bind(limit)
    .fetch_all(&state.db)
    .await?;

    let items: Vec<Value> = rows
        .into_iter()
        .map(|row| {
            let uid: String = row.get("id");
            let raw: Value = row.get("raw");
            let face_verified: bool = row.get("face_verified");
            let code: Option<String> = row.get("referral_code");
            profile_summary_json(&uid, &raw, face_verified, code.as_deref())
        })
        .collect();

    Ok(json!({ "items": items }))
}

enum ResolvedQrTarget {
    Referral { referrer_uid: String },
    Campaign { campaign_id: String },
}

async fn resolve_qr_target(
    tx: &mut PgConnection,
    cursor: &CursorSigner,
    input: ParsedQrInput,
) -> Result<ResolvedQrTarget, ApiError> {
    match input {
        ParsedQrInput::Signed(token) => {
            let payload = verify_and_decode_qr(cursor, &token)?;
            match payload.k.as_str() {
                "ref" => {
                    let uid = payload
                        .u
                        .filter(|s| !s.trim().is_empty())
                        .ok_or_else(|| ApiError::invalid("QR แนะนำเพื่อนไม่สมบูรณ์"))?;
                    Ok(ResolvedQrTarget::Referral { referrer_uid: uid })
                }
                "promo" => {
                    let campaign_id = payload
                        .id
                        .filter(|s| !s.trim().is_empty())
                        .ok_or_else(|| ApiError::invalid("QR โปรโมชั่นไม่สมบูรณ์"))?;
                    Ok(ResolvedQrTarget::Campaign { campaign_id })
                }
                _ => Err(ApiError::invalid("ชนิด QR Code ไม่รองรับ")),
            }
        }
        ParsedQrInput::Code(code) => {
            if let Some(campaign_id) =
                sqlx::query_scalar::<_, String>("SELECT id FROM promo_campaigns WHERE code = $1")
                    .bind(&code)
                    .fetch_optional(&mut *tx)
                    .await?
            {
                return Ok(ResolvedQrTarget::Campaign { campaign_id });
            }
            if let Some(referrer_uid) = sqlx::query_scalar::<_, String>(
                "SELECT user_id FROM user_referral_codes WHERE code = $1",
            )
            .bind(&code)
            .fetch_optional(&mut *tx)
            .await?
            {
                return Ok(ResolvedQrTarget::Referral { referrer_uid });
            }
            Err(ApiError::new("not-found", "ไม่พบรหัสโปรโมชั่นหรือโค้ดแนะนำเพื่อนนี้"))
        }
    }
}

async fn check_referrer_eligible(
    tx: &mut PgConnection,
    claimant_uid: &str,
    referrer_uid: &str,
) -> Result<(Value, bool, String), ApiError> {
    if claimant_uid == referrer_uid {
        return Err(ApiError::invalid("ไม่สามารถใช้โค้ดหรือคิวอาร์โค้ดแนะนำของตัวเองได้"));
    }
    let already_claimed: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM user_referrals WHERE referred_user_id = $1 FOR UPDATE)",
    )
    .bind(claimant_uid)
    .fetch_one(&mut *tx)
    .await?;
    if already_claimed {
        return Err(ApiError::new(
            "already-exists",
            "คุณได้ใช้สิทธิ์แนะนำเพื่อน (CampusMate Plus ฟรี 1 วัน) ไปแล้ว",
        ));
    }

    let row = sqlx::query(
        "SELECT a.suspended, a.deleted_at IS NOT NULL AS deleted,
                COALESCE(p.raw, '{}'::jsonb) AS raw,
                COALESCE(p.face_verified, false) AS face_verified
         FROM accounts a
         LEFT JOIN profiles p ON p.user_id = a.id
         WHERE a.id = $1",
    )
    .bind(referrer_uid)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::new("not-found", "ไม่พบบัญชีผู้แนะนำนี้"))?;

    let suspended: bool = row.get("suspended");
    let deleted: bool = row.get("deleted");
    if suspended || deleted {
        return Err(ApiError::new(
            "failed-precondition",
            "บัญชีผู้แนะนำไม่สามารถใช้งานได้",
        ));
    }

    let blocked: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM blocks
            WHERE (actor_id = $1 AND target_id = $2)
               OR (actor_id = $2 AND target_id = $1)
        )",
    )
    .bind(claimant_uid)
    .bind(referrer_uid)
    .fetch_one(&mut *tx)
    .await?;
    if blocked {
        return Err(ApiError::new(
            "permission-denied",
            "ไม่สามารถใช้คำเชิญจากผู้ใช้นี้ได้",
        ));
    }

    let code = ensure_referral_code(tx, referrer_uid).await?;
    let raw: Value = row.get("raw");
    let face_verified: bool = row.get("face_verified");
    Ok((raw, face_verified, code))
}

async fn check_campaign_eligible(
    tx: &mut PgConnection,
    user_id: &str,
    user_email: &str,
    campaign: &CampaignRow,
    now: DateTime<Utc>,
) -> Result<(), ApiError> {
    if !campaign.active {
        return Err(ApiError::new("failed-precondition", "โปรโมชั่นนี้ถูกปิดใช้งานแล้ว"));
    }
    if let Some(starts) = campaign.starts_at {
        if now < starts {
            return Err(ApiError::new(
                "failed-precondition",
                "โปรโมชั่นนี้ยังไม่เปิดให้ใช้งาน",
            ));
        }
    }
    if let Some(expires) = campaign.expires_at {
        if now > expires {
            return Err(ApiError::new("failed-precondition", "โปรโมชั่นนี้หมดอายุแล้ว"));
        }
    }
    if let Some(max_total) = campaign.max_redemptions {
        if campaign.used_count >= max_total {
            return Err(ApiError::new(
                "resource-exhausted",
                "สิทธิ์โปรโมชั่นนี้ถูกใช้งานครบจำนวนแล้ว",
            ));
        }
    }
    let user_uses: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM promo_redemptions WHERE campaign_id = $1 AND user_id = $2",
    )
    .bind(&campaign.id)
    .bind(user_id)
    .fetch_one(&mut *tx)
    .await?;
    if user_uses >= i64::from(campaign.max_per_user) {
        return Err(ApiError::new(
            "already-exists",
            "คุณใช้สิทธิ์โปรโมชั่นนี้ครบจำนวนที่กำหนดแล้ว",
        ));
    }
    if campaign.new_users_only {
        let is_new_account: bool = sqlx::query_scalar(
            "SELECT created_at >= now() - interval '7 days' FROM accounts WHERE id = $1",
        )
        .bind(user_id)
        .fetch_one(&mut *tx)
        .await?;
        if !is_new_account {
            return Err(ApiError::new(
                "failed-precondition",
                "โปรโมชั่นนี้สำหรับบัญชีสมาชิกใหม่ (ภายใน 7 วันหลังสมัคร)",
            ));
        }
    }
    if campaign.require_face_verified {
        let verified: bool = sqlx::query_scalar(
            "SELECT COALESCE(face_verified, false) FROM profiles WHERE user_id = $1",
        )
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await?
        .unwrap_or(false);
        if !verified {
            return Err(ApiError::new(
                "failed-precondition",
                "โปรโมชั่นนี้ต้องยืนยันตัวตนด้วยใบหน้าก่อนรับสิทธิ์",
            ));
        }
    }
    if !email_domain_allowed(user_email, &campaign.allowed_domains) {
        return Err(ApiError::new(
            "permission-denied",
            "โดเมนอีเมลสถาบันของคุณไม่ตรงตามเงื่อนไขโปรโมชั่นนี้",
        ));
    }
    Ok(())
}

async fn redeem_referral_in_tx(
    tx: &mut PgConnection,
    claimant_uid: &str,
    referrer_uid: &str,
    platform: &str,
    now_ms: i64,
) -> Result<Value, ApiError> {
    let (raw, face_verified, code) =
        check_referrer_eligible(tx, claimant_uid, referrer_uid).await?;

    let (_prev_until, new_until) = apply_promo_grant(
        tx,
        claimant_uid,
        REFERRAL_TRIAL_DAYS,
        "extend",
        "campusmate_referral_1d",
        None,
        "ทดลอง CampusMate Plus จากคำเชิญเพื่อน",
        "referral",
        now_ms,
    )
    .await?;

    sqlx::query(
        "INSERT INTO user_referrals(referred_user_id, referrer_user_id, referral_code, granted_days, new_until_ms, source_platform)
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(claimant_uid)
    .bind(referrer_uid)
    .bind(&code)
    .bind(REFERRAL_TRIAL_DAYS)
    .bind(new_until)
    .bind(platform)
    .execute(&mut *tx)
    .await?;

    let referrer_name = profile_display_name(&raw);

    let mut claimant_target = Map::new();
    claimant_target.insert("route".into(), json!("/promotions"));
    let claimant_notice = notify::system(
        "promo_granted",
        "ได้รับทดลอง CampusMate Plus ฟรี 1 วัน!",
        &format!("คุณใช้คำเชิญจาก {referrer_name} สำเร็จแล้ว"),
        claimant_target,
    );
    notify::enqueue(
        tx,
        claimant_uid,
        &format!("referral-claim:{claimant_uid}"),
        &claimant_notice,
    )
    .await?;

    let mut referrer_target = Map::new();
    referrer_target.insert("route".into(), json!("/promotions"));
    let referrer_notice = notify::system(
        "referral_joined",
        "เพื่อนใช้คิวอาร์แนะนำของคุณแล้ว",
        "เพื่อนของคุณได้รับสิทธิ์ทดลอง CampusMate Plus 1 วันเรียบร้อยแล้ว",
        referrer_target,
    );
    notify::enqueue(
        tx,
        referrer_uid,
        &format!("referral-joined:{claimant_uid}"),
        &referrer_notice,
    )
    .await?;

    Ok(json!({
        "success": true,
        "kind": "referral",
        "title": "ทดลอง CampusMate Plus ฟรี 1 วัน",
        "grantedDays": REFERRAL_TRIAL_DAYS,
        "newUntilMs": new_until,
        "referrer": profile_summary_json(referrer_uid, &raw, face_verified, Some(&code)),
    }))
}

/// RPC: `previewCampusQr`
/// Inspects and validates an exclusive CampusMate QR or code without redeeming it.
pub async fn preview_qr(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate(state, headers).await?;
    crate::throttle(&state.db, "promo_preview", &user.uid, 30).await?;
    let input_str = data["qrData"]
        .as_str()
        .or_else(|| data["code"].as_str())
        .unwrap_or("");
    let parsed = parse_qr_or_code_input(input_str)?;

    let mut tx = state.db.begin().await?;
    let target = resolve_qr_target(&mut tx, &state.cursor, parsed).await?;
    match target {
        ResolvedQrTarget::Referral { referrer_uid } => {
            let (raw, face_verified, code) =
                check_referrer_eligible(&mut tx, &user.uid, &referrer_uid).await?;
            tx.commit().await?;
            Ok(json!({
                "kind": "referral",
                "title": "คำเชิญจากเพื่อนใน CampusMate",
                "plusDays": REFERRAL_TRIAL_DAYS,
                "referrer": profile_summary_json(&referrer_uid, &raw, face_verified, Some(&code)),
            }))
        }
        ResolvedQrTarget::Campaign { campaign_id } => {
            let row = sqlx::query(
                "SELECT id, code, title, description, plus_days, max_redemptions, max_per_user,
                        used_count, new_users_only, require_face_verified, allowed_domains,
                        stack_mode, starts_at, expires_at, active, created_at, updated_at
                 FROM promo_campaigns
                 WHERE id = $1",
            )
            .bind(&campaign_id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| ApiError::new("not-found", "ไม่พบแคมเปญโปรโมชั่นนี้"))?;
            let campaign = row_to_campaign(&row);
            check_campaign_eligible(&mut tx, &user.uid, &user.email, &campaign, Utc::now()).await?;
            tx.commit().await?;
            Ok(json!({
                "kind": "promo",
                "campaignId": campaign.id,
                "code": campaign.code,
                "title": campaign.title,
                "description": campaign.description,
                "plusDays": campaign.plus_days,
                "stackMode": campaign.stack_mode,
                "remaining": campaign.max_redemptions.map(|m| (m - campaign.used_count).max(0)),
            }))
        }
    }
}

/// RPC: `redeemCampusQr`
/// Atomically redeems an exclusive CampusMate QR (referral -> 1 day, admin promo -> configured days).
pub async fn redeem_qr(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate(state, headers).await?;
    crate::throttle(&state.db, "promo_redeem", &user.uid, 20).await?;

    let input_str = data["qrData"]
        .as_str()
        .or_else(|| data["code"].as_str())
        .unwrap_or("");
    let parsed = parse_qr_or_code_input(input_str)?;
    let platform = source_platform(&data);
    let now = Utc::now();
    let now_ms = now.timestamp_millis();

    let mut tx = state.db.begin().await?;
    let target = resolve_qr_target(&mut tx, &state.cursor, parsed).await?;

    let result = match target {
        ResolvedQrTarget::Referral { referrer_uid } => {
            redeem_referral_in_tx(&mut tx, &user.uid, &referrer_uid, platform, now_ms).await?
        }
        ResolvedQrTarget::Campaign { campaign_id } => {
            let row = sqlx::query(
                "SELECT id, code, title, description, plus_days, max_redemptions, max_per_user,
                        used_count, new_users_only, require_face_verified, allowed_domains,
                        stack_mode, starts_at, expires_at, active, created_at, updated_at
                 FROM promo_campaigns
                 WHERE id = $1
                 FOR UPDATE",
            )
            .bind(&campaign_id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| ApiError::new("not-found", "ไม่พบแคมเปญโปรโมชั่นนี้"))?;
            let campaign = row_to_campaign(&row);
            check_campaign_eligible(&mut tx, &user.uid, &user.email, &campaign, now).await?;

            sqlx::query(
                "UPDATE promo_campaigns SET used_count = used_count + 1, updated_at = now() WHERE id = $1",
            )
            .bind(&campaign.id)
            .execute(&mut *tx)
            .await?;

            let (prev_until, new_until) = apply_promo_grant(
                &mut tx,
                &user.uid,
                campaign.plus_days,
                &campaign.stack_mode,
                "campusmate_promo",
                Some(&campaign.id),
                &campaign.title,
                "promo",
                now_ms,
            )
            .await?;

            let redemption_id = uuid::Uuid::new_v4().simple().to_string();
            sqlx::query(
                "INSERT INTO promo_redemptions(id, campaign_id, user_id, granted_days, previous_until_ms, new_until_ms, source_platform)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)",
            )
            .bind(&redemption_id)
            .bind(&campaign.id)
            .bind(&user.uid)
            .bind(campaign.plus_days)
            .bind(prev_until)
            .bind(new_until)
            .bind(platform)
            .execute(&mut *tx)
            .await?;

            let mut target_map = Map::new();
            target_map.insert("route".into(), json!("/promotions"));
            let notice = notify::system(
                "promo_granted",
                &format!("ได้รับ CampusMate Plus {} วัน!", campaign.plus_days),
                &format!("ใช้สิทธิ์จากโปรโมชั่น \"{}\" สำเร็จ", campaign.title),
                target_map,
            );
            notify::enqueue(
                &mut tx,
                &user.uid,
                &format!("promo:{redemption_id}"),
                &notice,
            )
            .await?;

            json!({
                "success": true,
                "kind": "promo",
                "title": campaign.title,
                "code": campaign.code,
                "grantedDays": campaign.plus_days,
                "newUntilMs": new_until,
            })
        }
    };

    tx.commit().await?;
    Ok(result)
}

/// RPC: `claimReferrer`
/// Lets a first-time user pick who referred them (by `referrerUid`, `code`, or scanned `qrData`)
/// and grants them the 1-day CampusMate Plus trial.
pub async fn claim_referrer(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate(state, headers).await?;
    crate::throttle(&state.db, "promo_claim_ref", &user.uid, 15).await?;

    let platform = source_platform(&data);
    let now_ms = Utc::now().timestamp_millis();
    let mut tx = state.db.begin().await?;

    let referrer_uid = if let Some(uid) = data["referrerUid"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        uid.to_string()
    } else {
        let input_str = data["qrData"]
            .as_str()
            .or_else(|| data["code"].as_str())
            .unwrap_or("");
        let parsed = parse_qr_or_code_input(input_str)?;
        match resolve_qr_target(&mut tx, &state.cursor, parsed).await? {
            ResolvedQrTarget::Referral { referrer_uid } => referrer_uid,
            ResolvedQrTarget::Campaign { .. } => {
                return Err(ApiError::invalid(
                    "คิวอาร์นี้เป็นแคมเปญโปรโมชั่น สามารถนำไปสแกนรับสิทธิ์ได้ที่เมนู \"โปรโมชั่นพิเศษ\"",
                ));
            }
        }
    };

    let result = redeem_referral_in_tx(&mut tx, &user.uid, &referrer_uid, platform, now_ms).await?;
    tx.commit().await?;
    Ok(result)
}

struct CampaignInput {
    code: String,
    title: String,
    description: String,
    plus_days: i32,
    max_redemptions: Option<i32>,
    max_per_user: i32,
    new_users_only: bool,
    require_face_verified: bool,
    allowed_domains: Vec<String>,
    stack_mode: String,
    starts_at: Option<DateTime<Utc>>,
    expires_at: Option<DateTime<Utc>>,
    active: bool,
    show_in_app: bool,
}

fn parse_optional_ts(val: &Value, field: &str) -> Result<Option<DateTime<Utc>>, ApiError> {
    if val.is_null() {
        return Ok(None);
    }
    if let Some(ms) = val.as_i64() {
        if ms <= 0 {
            return Ok(None);
        }
        return DateTime::<Utc>::from_timestamp_millis(ms)
            .map(Some)
            .ok_or_else(|| ApiError::invalid(format!("รูปแบบเวลา {field} ไม่ถูกต้อง")));
    }
    if let Some(s) = val.as_str().map(str::trim) {
        if s.is_empty() {
            return Ok(None);
        }
        return DateTime::parse_from_rfc3339(s)
            .map(|dt| Some(dt.with_timezone(&Utc)))
            .map_err(|_| ApiError::invalid(format!("รูปแบบวันที่ {field} ไม่ถูกต้อง")));
    }
    Err(ApiError::invalid(format!("รูปแบบเวลา {field} ไม่ถูกต้อง")))
}

fn parse_campaign_input(data: &Value, allow_auto_code: bool) -> Result<CampaignInput, ApiError> {
    let title = data["title"].as_str().unwrap_or("").trim();
    if title.is_empty() || title.chars().count() > 120 {
        return Err(ApiError::invalid("กรุณาระบุชื่อโปรโมชั่น (1-120 ตัวอักษร)"));
    }
    let description: String = data["description"]
        .as_str()
        .unwrap_or("")
        .trim()
        .chars()
        .take(400)
        .collect();

    let raw_code = data["code"].as_str().unwrap_or("").trim();
    let code = if raw_code.is_empty() {
        if allow_auto_code {
            random_promo_code()
        } else {
            return Err(ApiError::invalid("ต้องระบุรหัสแคมเปญ"));
        }
    } else {
        normalize_manual_code(raw_code)?
    };

    let plus_days = data["plusDays"]
        .as_i64()
        .and_then(|v| i32::try_from(v).ok())
        .filter(|v| (1..=3650).contains(v))
        .ok_or_else(|| ApiError::invalid("จำนวนวัน Plus ต้องอยู่ระหว่าง 1 ถึง 3,650 วัน"))?;

    let max_redemptions = if data["maxRedemptions"].is_null() {
        None
    } else if let Some(v) = data["maxRedemptions"].as_i64() {
        if v <= 0 {
            None
        } else {
            Some(
                i32::try_from(v)
                    .ok()
                    .filter(|n| (1..=1_000_000).contains(n))
                    .ok_or_else(|| {
                        ApiError::invalid("จำนวนคนใช้งานสูงสุดต้องอยู่ระหว่าง 1 ถึง 1,000,000")
                    })?,
            )
        }
    } else {
        None
    };

    let max_per_user = data["maxPerUser"]
        .as_i64()
        .and_then(|v| i32::try_from(v).ok())
        .unwrap_or(1);
    if !(1..=100).contains(&max_per_user) {
        return Err(ApiError::invalid("สิทธิ์ต่อผู้ใช้ 1 คนต้องอยู่ระหว่าง 1-100 ครั้ง"));
    }

    let stack_mode = match data["stackMode"].as_str().unwrap_or("extend") {
        "max" => "max".to_string(),
        _ => "extend".to_string(),
    };

    let allowed_domains: Vec<String> = data["allowedDomains"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(Value::as_str)
                .map(|s| s.trim().trim_start_matches('@').to_ascii_lowercase())
                .filter(|s| !s.is_empty() && s.contains('.'))
                .take(30)
                .collect()
        })
        .unwrap_or_default();

    let starts_at = parse_optional_ts(&data["startsAtMs"], "startsAtMs")?;
    let expires_at = parse_optional_ts(&data["expiresAtMs"], "expiresAtMs")?;
    if let (Some(s), Some(e)) = (starts_at, expires_at) {
        if e <= s {
            return Err(ApiError::invalid("เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่มต้น"));
        }
    }

    Ok(CampaignInput {
        code,
        title: title.to_string(),
        description,
        plus_days,
        max_redemptions,
        max_per_user,
        new_users_only: data["newUsersOnly"].as_bool().unwrap_or(false),
        require_face_verified: data["requireFaceVerified"].as_bool().unwrap_or(false),
        allowed_domains,
        stack_mode,
        starts_at,
        expires_at,
        active: data["active"].as_bool().unwrap_or(true),
        show_in_app: data["showInApp"].as_bool().unwrap_or(false),
    })
}

pub async fn admin_list(
    state: &AppState,
    _actor_uid: &str,
    _data: Value,
) -> Result<Value, ApiError> {
    let rows = sqlx::query(
        "SELECT id, code, title, description, plus_days, max_redemptions, max_per_user,
                used_count, new_users_only, require_face_verified, allowed_domains,
                stack_mode, starts_at, expires_at, active, created_at, updated_at
         FROM promo_campaigns
         ORDER BY created_at DESC
         LIMIT 200",
    )
    .fetch_all(&state.db)
    .await?;

    let visibility_map = load_promo_visibility_map(&state.db).await;
    let now = Utc::now();
    let mut items = Vec::with_capacity(rows.len());
    let mut active_count = 0usize;
    let mut expired_count = 0usize;
    let mut recommended_count = 0usize;
    for row in &rows {
        let campaign = row_to_campaign(row);
        let show_in_app = is_shown_in_app(&visibility_map, &campaign.id);
        let status = campaign_lifecycle_status(&campaign, now);
        if status == "active" || status == "scheduled" {
            active_count += 1;
        } else {
            expired_count += 1;
        }
        if show_in_app && status == "active" {
            recommended_count += 1;
        }
        items.push(campaign_to_json(
            &campaign,
            &state.cursor,
            show_in_app,
            now,
        )?);
    }

    let total_redemptions: i64 = sqlx::query_scalar("SELECT count(*) FROM promo_redemptions")
        .fetch_one(&state.db)
        .await?;
    let total_referrals: i64 = sqlx::query_scalar("SELECT count(*) FROM user_referrals")
        .fetch_one(&state.db)
        .await?;

    Ok(json!({
        "items": items,
        "stats": {
            "totalCampaigns": items.len(),
            "activeCampaigns": active_count,
            "expiredCampaigns": expired_count,
            "recommendedCampaigns": recommended_count,
            "totalRedemptions": total_redemptions,
            "totalReferrals": total_referrals,
        }
    }))
}

pub async fn admin_create(
    state: &AppState,
    actor_uid: &str,
    data: Value,
) -> Result<Value, ApiError> {
    let input = parse_campaign_input(&data, true)?;
    let id = format!("cmp_{}", uuid::Uuid::new_v4().simple());

    let mut tx = state.db.begin().await?;
    let code_exists: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM promo_campaigns WHERE code = $1)
             OR EXISTS(SELECT 1 FROM user_referral_codes WHERE code = $1)",
    )
    .bind(&input.code)
    .fetch_one(&mut *tx)
    .await?;
    if code_exists {
        return Err(ApiError::new(
            "already-exists",
            format!("รหัสโปรโมชั่น {} มีผู้ใช้งานแล้ว", input.code),
        ));
    }

    let row = sqlx::query(
        "INSERT INTO promo_campaigns(
            id, code, title, description, plus_days, max_redemptions, max_per_user,
            new_users_only, require_face_verified, allowed_domains, stack_mode,
            starts_at, expires_at, active, created_by
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING id, code, title, description, plus_days, max_redemptions, max_per_user,
                   used_count, new_users_only, require_face_verified, allowed_domains,
                   stack_mode, starts_at, expires_at, active, created_at, updated_at",
    )
    .bind(&id)
    .bind(&input.code)
    .bind(&input.title)
    .bind(&input.description)
    .bind(input.plus_days)
    .bind(input.max_redemptions)
    .bind(input.max_per_user)
    .bind(input.new_users_only)
    .bind(input.require_face_verified)
    .bind(&input.allowed_domains)
    .bind(&input.stack_mode)
    .bind(input.starts_at)
    .bind(input.expires_at)
    .bind(input.active)
    .bind(actor_uid)
    .fetch_one(&mut *tx)
    .await?;

    let campaign = row_to_campaign(&row);
    let show_in_app = set_campaign_visibility_tx(&mut tx, &campaign.id, input.show_in_app).await?;
    let campaign_json = campaign_to_json(&campaign, &state.cursor, show_in_app, Utc::now())?;

    admin::audit(
        &mut tx,
        actor_uid,
        "createPromoCampaign",
        None,
        json!({
            "campaignId": campaign.id,
            "code": campaign.code,
            "plusDays": campaign.plus_days,
            "maxRedemptions": campaign.max_redemptions,
            "showInApp": show_in_app,
        }),
    )
    .await?;

    tx.commit().await?;
    Ok(json!({ "success": true, "campaign": campaign_json }))
}

pub async fn admin_update(
    state: &AppState,
    actor_uid: &str,
    data: Value,
) -> Result<Value, ApiError> {
    let id = data["id"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| ApiError::invalid("ต้องระบุ ID ของแคมเปญ"))?;
    let input = parse_campaign_input(&data, false)?;

    let mut tx = state.db.begin().await?;
    let code_exists: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM promo_campaigns WHERE code = $1 AND id <> $2)
             OR EXISTS(SELECT 1 FROM user_referral_codes WHERE code = $1)",
    )
    .bind(&input.code)
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    if code_exists {
        return Err(ApiError::new(
            "already-exists",
            format!("รหัสโปรโมชั่น {} ซ้ำกับแคมเปญอื่น", input.code),
        ));
    }

    let row = sqlx::query(
        "UPDATE promo_campaigns
         SET code = $2,
             title = $3,
             description = $4,
             plus_days = $5,
             max_redemptions = $6,
             max_per_user = $7,
             new_users_only = $8,
             require_face_verified = $9,
             allowed_domains = $10,
             stack_mode = $11,
             starts_at = $12,
             expires_at = $13,
             active = $14,
             updated_at = now()
         WHERE id = $1
         RETURNING id, code, title, description, plus_days, max_redemptions, max_per_user,
                   used_count, new_users_only, require_face_verified, allowed_domains,
                   stack_mode, starts_at, expires_at, active, created_at, updated_at",
    )
    .bind(id)
    .bind(&input.code)
    .bind(&input.title)
    .bind(&input.description)
    .bind(input.plus_days)
    .bind(input.max_redemptions)
    .bind(input.max_per_user)
    .bind(input.new_users_only)
    .bind(input.require_face_verified)
    .bind(&input.allowed_domains)
    .bind(&input.stack_mode)
    .bind(input.starts_at)
    .bind(input.expires_at)
    .bind(input.active)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::new("not-found", "ไม่พบแคมเปญโปรโมชั่นนี้"))?;

    let campaign = row_to_campaign(&row);
    let show_in_app = set_campaign_visibility_tx(&mut tx, &campaign.id, input.show_in_app).await?;
    let campaign_json = campaign_to_json(&campaign, &state.cursor, show_in_app, Utc::now())?;

    admin::audit(
        &mut tx,
        actor_uid,
        "updatePromoCampaign",
        None,
        json!({
            "campaignId": campaign.id,
            "code": campaign.code,
            "plusDays": campaign.plus_days,
            "maxRedemptions": campaign.max_redemptions,
            "active": campaign.active,
            "showInApp": show_in_app,
        }),
    )
    .await?;

    tx.commit().await?;
    Ok(json!({ "success": true, "campaign": campaign_json }))
}

pub async fn admin_toggle(
    state: &AppState,
    actor_uid: &str,
    data: Value,
) -> Result<Value, ApiError> {
    let id = data["id"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| ApiError::invalid("ต้องระบุ ID ของแคมเปญ"))?;
    let next_active = data["active"].as_bool();
    let next_show_in_app = data["showInApp"].as_bool();
    if next_active.is_none() && next_show_in_app.is_none() {
        return Err(ApiError::invalid(
            "ต้องระบุสถานะเปิด/ปิด (active หรือ showInApp)",
        ));
    }

    let mut tx = state.db.begin().await?;
    let row = if let Some(active) = next_active {
        sqlx::query(
            "UPDATE promo_campaigns
             SET active = $2, updated_at = now()
             WHERE id = $1
             RETURNING id, code, title, description, plus_days, max_redemptions, max_per_user,
                       used_count, new_users_only, require_face_verified, allowed_domains,
                       stack_mode, starts_at, expires_at, active, created_at, updated_at",
        )
        .bind(id)
        .bind(active)
        .fetch_optional(&mut *tx)
        .await?
    } else {
        sqlx::query(
            "SELECT id, code, title, description, plus_days, max_redemptions, max_per_user,
                    used_count, new_users_only, require_face_verified, allowed_domains,
                    stack_mode, starts_at, expires_at, active, created_at, updated_at
             FROM promo_campaigns
             WHERE id = $1",
        )
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
    }
    .ok_or_else(|| ApiError::new("not-found", "ไม่พบแคมเปญโปรโมชั่นนี้"))?;

    let campaign = row_to_campaign(&row);
    let show_in_app = if let Some(flag) = next_show_in_app {
        set_campaign_visibility_tx(&mut tx, id, flag).await?
    } else {
        let map = load_promo_visibility_map_tx(&mut tx).await?;
        is_shown_in_app(&map, id)
    };
    let campaign_json = campaign_to_json(&campaign, &state.cursor, show_in_app, Utc::now())?;

    admin::audit(
        &mut tx,
        actor_uid,
        "togglePromoCampaign",
        None,
        json!({ "campaignId": id, "active": campaign.active, "showInApp": show_in_app }),
    )
    .await?;

    tx.commit().await?;
    Ok(json!({ "success": true, "campaign": campaign_json }))
}

pub async fn admin_delete(
    state: &AppState,
    actor_uid: &str,
    data: Value,
) -> Result<Value, ApiError> {
    let id = data["id"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| ApiError::invalid("ต้องระบุ ID ของแคมเปญ"))?;

    let mut tx = state.db.begin().await?;
    let deleted: Option<String> =
        sqlx::query_scalar("DELETE FROM promo_campaigns WHERE id = $1 RETURNING id")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
    if deleted.is_none() {
        return Err(ApiError::new("not-found", "ไม่พบแคมเปญโปรโมชั่นนี้"));
    }
    remove_campaign_visibility_tx(&mut tx, id).await?;

    admin::audit(
        &mut tx,
        actor_uid,
        "deletePromoCampaign",
        None,
        json!({ "campaignId": id }),
    )
    .await?;

    tx.commit().await?;
    Ok(json!({ "success": true, "id": id }))
}

pub async fn admin_redemptions(
    state: &AppState,
    _actor_uid: &str,
    data: Value,
) -> Result<Value, ApiError> {
    let campaign_id = data["campaignId"]
        .as_str()
        .or_else(|| data["id"].as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| ApiError::invalid("ต้องระบุ campaignId"))?;

    let rows = sqlx::query(
        "SELECT pr.id, pr.user_id, pr.granted_days, pr.previous_until_ms, pr.new_until_ms,
                pr.source_platform,
                (extract(epoch FROM pr.created_at) * 1000)::bigint AS created_ms,
                COALESCE(a.email, '') AS email,
                COALESCE(p.raw, '{}'::jsonb) AS raw,
                COALESCE(p.face_verified, false) AS face_verified
         FROM promo_redemptions pr
         LEFT JOIN accounts a ON a.id = pr.user_id
         LEFT JOIN profiles p ON p.user_id = pr.user_id
         WHERE pr.campaign_id = $1
         ORDER BY pr.created_at DESC
         LIMIT 100",
    )
    .bind(campaign_id)
    .fetch_all(&state.db)
    .await?;

    let items: Vec<Value> = rows
        .into_iter()
        .map(|row| {
            let uid: String = row.get("user_id");
            let raw: Value = row.get("raw");
            let face_verified: bool = row.get("face_verified");
            let email: String = row.get("email");
            let mut summary = profile_summary_json(&uid, &raw, face_verified, None);
            if let Some(obj) = summary.as_object_mut() {
                obj.insert("email".into(), json!(email));
            }
            json!({
                "id": row.get::<String, _>("id"),
                "user": summary,
                "grantedDays": row.get::<i32, _>("granted_days"),
                "previousUntilMs": row.get::<Option<i64>, _>("previous_until_ms"),
                "newUntilMs": row.get::<i64, _>("new_until_ms"),
                "sourcePlatform": row.get::<String, _>("source_platform"),
                "createdAtMs": row.get::<i64, _>("created_ms"),
            })
        })
        .collect();

    Ok(json!({ "items": items }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_signer() -> CursorSigner {
        CursorSigner::new(b"campusmate-test-secret-0123456789abcdef".to_vec())
    }

    #[test]
    fn qr_sign_verify_round_trip_for_referral_and_promo() {
        let signer = test_signer();
        let ref_qr = build_referral_qr(&signer, "uid_alice", "CM8K3M9P").unwrap();
        assert!(ref_qr.starts_with("CMQR1."));
        let decoded_ref = verify_and_decode_qr(&signer, &ref_qr).unwrap();
        assert_eq!(decoded_ref.k, "ref");
        assert_eq!(decoded_ref.u.as_deref(), Some("uid_alice"));
        assert_eq!(decoded_ref.c, "CM8K3M9P");

        let promo_qr = build_campaign_qr(&signer, "cmp_openhouse", "OPEN7").unwrap();
        let decoded_promo = verify_and_decode_qr(&signer, &promo_qr).unwrap();
        assert_eq!(decoded_promo.k, "promo");
        assert_eq!(decoded_promo.id.as_deref(), Some("cmp_openhouse"));
        assert_eq!(decoded_promo.c, "OPEN7");
    }

    #[test]
    fn qr_rejects_external_or_tampered_payloads() {
        let signer = test_signer();
        let promo_qr = build_campaign_qr(&signer, "cmp_1", "CMP111").unwrap();

        let mut tampered = promo_qr.clone();
        tampered.pop();
        tampered.push(if promo_qr.ends_with('A') { 'B' } else { 'A' });
        assert!(verify_and_decode_qr(&signer, &tampered).is_err());

        // Different secret signer rejects token.
        let other_signer = CursorSigner::new(b"other-secret-key-0123456789abcdef".to_vec());
        assert!(verify_and_decode_qr(&other_signer, &promo_qr).is_err());

        // Unrelated external QR strings rejected by parse_qr_or_code_input.
        assert!(parse_qr_or_code_input("https://example.com/pay").is_err());
        assert!(parse_qr_or_code_input("promptpay://0812345678").is_err());
        assert!(parse_qr_or_code_input("   ").is_err());
    }

    #[test]
    fn parse_qr_extracts_deep_link_and_query_params() {
        let signer = test_signer();
        let qr = build_referral_qr(&signer, "uid_bob", "CMABCD23").unwrap();
        let deep_link = format!("campusmate://qr?d={qr}");
        assert_eq!(
            parse_qr_or_code_input(&deep_link).unwrap(),
            ParsedQrInput::Signed(qr.clone())
        );
        let web_link = format!("https://campusmate-7f1ab.web.app/?promo={qr}#section");
        assert_eq!(
            parse_qr_or_code_input(&web_link).unwrap(),
            ParsedQrInput::Signed(qr)
        );
        assert_eq!(
            parse_qr_or_code_input("  cm-abcd ").unwrap(),
            ParsedQrInput::Code("CM-ABCD".into())
        );
    }

    #[test]
    fn compute_promo_until_stacks_correctly_for_extend_and_max() {
        const NOW: i64 = 1_700_000_000_000;
        const DAY: i64 = 86_400_000;

        let (prev, until) = compute_promo_until_ms(None, 3, "extend", NOW);
        assert_eq!(prev, None);
        assert_eq!(until, NOW + 3 * DAY);

        // Extend stacks on top of existing active Plus.
        let active_record = json!({
            "promoGrant": { "activeUntil": NOW + 2 * DAY, "grantedAt": NOW - 1_000 }
        });
        let (prev2, until2) = compute_promo_until_ms(Some(&active_record), 5, "extend", NOW);
        assert_eq!(prev2, Some(NOW + 2 * DAY));
        assert_eq!(until2, NOW + 7 * DAY);

        // Max keeps longer expiry rather than shrinking.
        let longer_record = json!({
            "promoGrant": { "activeUntil": NOW + 10 * DAY, "grantedAt": NOW - 1_000 }
        });
        let (_, until_max) = compute_promo_until_ms(Some(&longer_record), 5, "max", NOW);
        assert_eq!(until_max, NOW + 10 * DAY);
    }

    #[test]
    fn email_domain_filter_supports_exact_and_subdomain_matching() {
        let domains = vec!["psu.ac.th".to_string(), "chula.ac.th".to_string()];
        assert!(email_domain_allowed("6510110001@psu.ac.th", &domains));
        assert!(email_domain_allowed("student@email.psu.ac.th", &domains));
        assert!(email_domain_allowed("USER@Chula.AC.TH", &domains));
        assert!(!email_domain_allowed("user@evilpsu.ac.th", &domains));
        assert!(!email_domain_allowed("user@gmail.com", &domains));
        assert!(email_domain_allowed("anyone@gmail.com", &[]));
    }
}
