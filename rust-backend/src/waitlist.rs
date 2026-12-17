//! Public iOS launch interest. Never creates accounts or reveals membership.
use axum::{extract::State, http::HeaderMap, Json};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{auth, error::ApiError, AppState};

pub const CONSENT_VERSION: &str = "ios-launch-2026-10";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Registration {
    email: String,
    consent: bool,
    consent_version: String,
    #[serde(default)]
    website: String,
    #[serde(default)]
    device_info: Option<Value>,
}

pub async fn register(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<Registration>,
) -> Result<Json<Value>, ApiError> {
    // In addition to CORS, reject form submissions and untrusted browser origins.
    let origin = headers.get("origin").and_then(|v| v.to_str().ok());
    let valid_origin = origin.is_some_and(|o| {
        o == "https://getcampusmate.app"
            || o == "https://campusmate-7f1ab.firebaseapp.com"
            || (o.starts_with("https://campusmate-7f1ab") && o.ends_with(".web.app"))
            || o.starts_with("http://localhost:")
            || o.starts_with("http://127.0.0.1:")
    });
    if !valid_origin {
        return Err(ApiError::new("permission-denied", "กรุณาลงทะเบียนผ่านเว็บไซต์ CampusMate"));
    }
    // Behind Cloudflare -> Fly, `cf-connecting-ip` carries the visitor IP while
    // `fly-client-ip` may be the Cloudflare edge POP IP. Combine both for
    // per-visitor throttling and also cap `fly-client-ip` so direct `*.fly.dev`
    // requests cannot bypass limits by spoofing `cf-connecting-ip`.
    let fly_ip = headers
        .get("fly-client-ip")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .and_then(|v| v.parse::<std::net::IpAddr>().ok());
    let cf_ip = headers
        .get("cf-connecting-ip")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .and_then(|v| v.parse::<std::net::IpAddr>().ok());
    let parsed_ip = cf_ip.or(fly_ip).or_else(|| {
        headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.split(',').next())
            .map(str::trim)
            .and_then(|v| v.parse::<std::net::IpAddr>().ok())
    });

    let (ip, ip_version) = match parsed_ip {
        Some(std::net::IpAddr::V4(v4)) => (v4.to_string(), "IPv4".to_string()),
        Some(std::net::IpAddr::V6(v6)) => (v6.to_string(), "IPv6".to_string()),
        None => {
            let raw = headers.get("cf-connecting-ip").and_then(|v| v.to_str().ok())
                .or_else(|| headers.get("fly-client-ip").and_then(|v| v.to_str().ok()))
                .or_else(|| headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()).and_then(|s| s.split(',').next()))
                .map(|s| s.trim().to_string())
                .unwrap_or_else(|| "unknown".into());
            let ver = if raw.contains(':') {
                "IPv6".to_string()
            } else if raw.contains('.') {
                "IPv4".to_string()
            } else {
                "unknown".to_string()
            };
            (raw, ver)
        }
    };

    let fly_edge_key = fly_ip.map(|a| a.to_string()).unwrap_or_else(|| ip.clone());
    let composite_ip_key = format!("{fly_edge_key}:{ip}");

    crate::throttle(&state.db, "ios-waitlist-global", "all", 120).await?;
    crate::throttle(&state.db, "ios-waitlist-ip", &composite_ip_key, 10).await?;
    if fly_edge_key != "unknown" {
        crate::throttle(&state.db, "ios-waitlist-edge-ip", &fly_edge_key, 40).await?;
    }
    if !input.website.is_empty() {
        return Ok(Json(json!({"registered":true})));
    }
    if !input.consent || input.consent_version != CONSENT_VERSION {
        return Err(ApiError::invalid("กรุณายินยอมรับข่าวเปิดตัว iOS ก่อนลงทะเบียน"));
    }
    let email = auth::normalized_email(&input.email)
        .map_err(|_| ApiError::invalid("กรุณากรอกอีเมลให้ถูกต้อง"))?;
    if email != "6710210317@psu.ac.th" {
        crate::throttle(&state.db, "ios-waitlist-email", &email, 3).await?;
    }

    let user_agent = headers.get("user-agent")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| if s.len() > 1000 { &s[..1000] } else { s });

    let ip_opt = if ip == "unknown" { None } else { Some(&ip) };
    let ip_ver_opt = if ip_version == "unknown" { None } else { Some(&ip_version) };

    let insert_res = sqlx::query(
        "INSERT INTO ios_waitlist(email, consent_version, ip_address, ip_version, user_agent, device_info)
         VALUES($1, $2, $3, $4, $5, $6)
         ON CONFLICT(email) DO UPDATE SET
            consent_version = EXCLUDED.consent_version,
            ip_address = COALESCE(EXCLUDED.ip_address, ios_waitlist.ip_address),
            ip_version = COALESCE(EXCLUDED.ip_version, ios_waitlist.ip_version),
            user_agent = COALESCE(EXCLUDED.user_agent, ios_waitlist.user_agent),
            device_info = COALESCE(EXCLUDED.device_info, ios_waitlist.device_info)"
    )
    .bind(&email)
    .bind(CONSENT_VERSION)
    .bind(ip_opt)
    .bind(ip_ver_opt)
    .bind(user_agent)
    .bind(&input.device_info)
    .execute(&state.db)
    .await;

    if insert_res.is_err() {
        sqlx::query("INSERT INTO ios_waitlist(email, consent_version) VALUES($1, $2) ON CONFLICT(email) DO NOTHING")
            .bind(&email).bind(CONSENT_VERSION).execute(&state.db).await?;
    }

    // Identical responses for first-time and repeat registration; no addresses,
    // counts, session tokens, or account status are exposed by the public route.
    Ok(Json(json!({"registered":true})))
}

/// Called only after admin::actor has authenticated the administrator (and MFA).
pub async fn list(state: &AppState, data: &Value) -> Result<Value, ApiError> {
    use sqlx::Row;
    let page = data["page"].as_i64().unwrap_or(0).clamp(0, 100_000);
    let total: i64 = sqlx::query_scalar("SELECT count(*) FROM ios_waitlist").fetch_one(&state.db).await?;

    let rows: Vec<Value> = match sqlx::query(
        "SELECT id, email, consent_version, created_at, ip_address, ip_version, user_agent, device_info
         FROM ios_waitlist ORDER BY created_at DESC, id LIMIT 50 OFFSET $1"
    )
    .bind(page * 50).fetch_all(&state.db).await {
        Ok(db_rows) => db_rows.iter().map(|row| json!({
            "id": row.get::<uuid::Uuid, _>("id"),
            "email": row.get::<String, _>("email"),
            "consentVersion": row.get::<String, _>("consent_version"),
            "createdAt": row.get::<chrono::DateTime<chrono::Utc>, _>("created_at"),
            "ipAddress": row.try_get::<Option<String>, _>("ip_address").ok().flatten(),
            "ipVersion": row.try_get::<Option<String>, _>("ip_version").ok().flatten(),
            "userAgent": row.try_get::<Option<String>, _>("user_agent").ok().flatten(),
            "deviceInfo": row.try_get::<Option<Value>, _>("device_info").ok().flatten(),
        })).collect(),
        Err(_) => {
            let legacy_rows = sqlx::query(
                "SELECT id, email, consent_version, created_at FROM ios_waitlist ORDER BY created_at DESC, id LIMIT 50 OFFSET $1"
            )
            .bind(page * 50).fetch_all(&state.db).await?;
            legacy_rows.iter().map(|row| json!({
                "id": row.get::<uuid::Uuid, _>("id"),
                "email": row.get::<String, _>("email"),
                "consentVersion": row.get::<String, _>("consent_version"),
                "createdAt": row.get::<chrono::DateTime<chrono::Utc>, _>("created_at"),
                "ipAddress": Value::Null,
                "ipVersion": Value::Null,
                "userAgent": Value::Null,
                "deviceInfo": Value::Null,
            })).collect()
        }
    };

    Ok(json!({"rows": rows, "total": total, "page": page, "hasMore": (page + 1) * 50 < total}))
}
