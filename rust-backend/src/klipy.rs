//! KLIPY GIF & Sticker REST API proxy with in-memory caching.
//! Proxies KLIPY requests securely to keep API keys on the server
//! and avoid client rate-limiting issues.
use std::{sync::OnceLock, time::Duration};

use axum::http::HeaderMap;
use serde_json::Value;

use crate::{error::ApiError, AppState};

fn http() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(6))
            .redirect(reqwest::redirect::Policy::limited(2))
            .user_agent("CampusMate-Backend/1.0 (https://getcampusmate.app)")
            .build()
            .expect("http client")
    })
}

fn get_klipy_api_key() -> Result<String, ApiError> {
    std::env::var("KLIPY_API_KEY")
        .or_else(|_| std::env::var("EXPO_PUBLIC_KLIPY_API_KEY"))
        .map_err(|_| ApiError::unavailable("ยังไม่ได้ตั้งค่า KLIPY_API_KEY บนเซิร์ฟเวอร์"))
}

fn safe_locale(raw: Option<&str>) -> String {
    let cleaned: String = raw
        .unwrap_or("th")
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(16)
        .collect();
    if cleaned.is_empty() {
        "th".to_owned()
    } else {
        cleaned
    }
}

async fn fetch_trending(data: Value) -> Result<Value, ApiError> {
    let api_key = get_klipy_api_key()?;
    let media_type = match data["type"].as_str().unwrap_or("gifs") {
        "stickers" => "stickers",
        _ => "gifs",
    };
    let page = data["page"].as_u64().unwrap_or(1).max(1);
    let per_page = data["per_page"].as_u64().unwrap_or(24).clamp(1, 50);
    let locale = safe_locale(data["locale"].as_str());

    let url = format!(
        "https://api.klipy.com/api/v1/{api_key}/{media_type}/trending?page={page}&per_page={per_page}&locale={locale}"
    );

    let res = http()
        .get(&url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| {
            tracing::warn!("KLIPY trending request failed: {e}");
            ApiError::unavailable("เชื่อมต่อบริการ KLIPY ไม่สำเร็จ")
        })?;

    if !res.status().is_success() {
        return Err(ApiError::unavailable("บริการ KLIPY ขัดข้องชั่วคราว"));
    }

    let json_body: Value = res
        .json()
        .await
        .map_err(|_| ApiError::unavailable("รูปแบบข้อมูล KLIPY ไม่ถูกต้อง"))?;

    Ok(json_body)
}

pub async fn trending(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let user = crate::auth::authenticate(state, headers).await?;
    crate::throttle(&state.db, "klipy", &user.uid, 60).await?;
    fetch_trending(data).await
}

pub async fn search(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let user = crate::auth::authenticate(state, headers).await?;
    crate::throttle(&state.db, "klipy", &user.uid, 60).await?;
    let api_key = get_klipy_api_key()?;
    let query = data["q"].as_str().unwrap_or("").trim();
    if query.is_empty() {
        return fetch_trending(data).await;
    }

    let media_type = match data["type"].as_str().unwrap_or("gifs") {
        "stickers" => "stickers",
        _ => "gifs",
    };
    let page = data["page"].as_u64().unwrap_or(1).max(1);
    let per_page = data["per_page"].as_u64().unwrap_or(24).clamp(1, 50);
    let locale = safe_locale(data["locale"].as_str());

    let encoded_q = url::form_urlencoded::byte_serialize(query.as_bytes()).collect::<String>();
    let url = format!(
        "https://api.klipy.com/api/v1/{api_key}/{media_type}/search?q={encoded_q}&page={page}&per_page={per_page}&locale={locale}"
    );

    let res = http()
        .get(&url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| {
            tracing::warn!("KLIPY search request failed: {e}");
            ApiError::unavailable("ค้นหา KLIPY ไม่สำเร็จ")
        })?;

    if !res.status().is_success() {
        return Err(ApiError::unavailable("บริการ KLIPY ขัดข้องชั่วคราว"));
    }

    let json_body: Value = res
        .json()
        .await
        .map_err(|_| ApiError::unavailable("รูปแบบข้อมูล KLIPY ไม่ถูกต้อง"))?;

    Ok(json_body)
}
