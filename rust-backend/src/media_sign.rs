//! Instagram-style Signed CDN URL & Transformation Policy (`cm-cdn-v1`) signer.
//!
//! Produces URLs verified by Cloudflare Workers (`campusmate-images-guard`,
//! `campusmate-media`, `campusmate-place-photos`):
//!   `https://<host>/v/<tier>/<object_key>?stp=<transform>&ccb=1-0&efg=<b64>&v=<rev>&oe=<HEX_EXP>&oh=<HMAC_HEX>`
//!
//! Database rows always keep canonical unsigned storage URLs. This module signs
//! outbound API JSON responses and canonicalizes inbound URLs echoed by clients.
use std::collections::HashMap;

use axum::{
    body::{to_bytes, Body},
    extract::{Request, State},
    http::{header, HeaderMap, StatusCode},
    middleware::Next,
    response::Response,
    Json,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use hmac::{Hmac, Mac};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::Sha256;
use url::Url;

use crate::{auth, error::ApiError, AppState};

pub const SIGNING_VERSION: &str = "cm-cdn-v1";
pub const DEFAULT_CCB: &str = "1-0";
pub const DEFAULT_IMAGE_TTL_SECONDS: i64 = 24 * 60 * 60;
pub const DEFAULT_CHAT_TTL_SECONDS: i64 = 6 * 60 * 60;
pub const MAX_TTL_SECONDS: i64 = 30 * 24 * 60 * 60;
const MAX_SIGN_BATCH: usize = 50;
const MAX_JSON_REWRITE_BYTES: usize = 4 * 1024 * 1024;

#[derive(Clone, Debug)]
pub struct MediaSigner {
    secret: String,
    profile_origin: String,
    profile_aliases: Vec<String>,
    chat_origin: String,
    chat_aliases: Vec<String>,
    place_origin: String,
    image_ttl_seconds: i64,
    chat_ttl_seconds: i64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MediaKind {
    Avatar,
    Gallery,
    Chat,
    Place,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformSpec {
    pub preset: Option<String>,
    pub format: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fit: Option<String>,
    pub quality: Option<u32>,
    pub dpr: Option<u32>,
}

#[derive(Clone, Debug)]
pub struct ParsedMediaRef {
    pub kind: MediaKind,
    pub canonical_origin: String,
    pub tier: &'static str,
    pub object_key: String,
    pub version: Option<String>,
}

fn clean_origin(value: &str) -> Option<String> {
    let trimmed = value.trim().trim_end_matches('/');
    let url = Url::parse(trimmed).ok()?;
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return None;
    }
    Some(format!(
        "https://{}",
        url.host_str()?.to_ascii_lowercase()
    ))
}

fn parse_alias_list(var_name: &str, fallback: &str) -> Vec<String> {
    let raw = std::env::var(var_name).unwrap_or_else(|_| fallback.to_owned());
    raw.split(',')
        .filter_map(clean_origin)
        .collect()
}

impl MediaSigner {
    pub fn from_env() -> Option<Self> {
        let secret = std::env::var("MEDIA_SIGNING_KEY")
            .ok()
            .filter(|s| s.trim().len() >= 16)
            .or_else(|| {
                std::env::var("R2_UPLOAD_SIGNING_KEY")
                    .ok()
                    .filter(|s| s.trim().len() >= 16)
            })?;
        let profile_origin = std::env::var("PROFILE_MEDIA_ORIGIN")
            .ok()
            .and_then(|v| clean_origin(&v))
            .unwrap_or_else(|| "https://images.getcampusmate.app".into());
        let chat_origin = std::env::var("R2_WORKER_ORIGIN")
            .ok()
            .or_else(|| std::env::var("CHAT_MEDIA_ORIGIN").ok())
            .and_then(|v| clean_origin(&v))
            .unwrap_or_else(|| "https://media.getcampusmate.app".into());
        let place_origin = std::env::var("PLACE_PHOTOS_ORIGIN")
            .ok()
            .and_then(|v| clean_origin(&v))
            .unwrap_or_else(|| "https://photos.getcampusmate.app".into());
        let image_ttl_seconds = std::env::var("MEDIA_URL_TTL_SECONDS")
            .ok()
            .and_then(|v| v.parse::<i64>().ok())
            .filter(|v| *v >= 60 && *v <= MAX_TTL_SECONDS)
            .unwrap_or(DEFAULT_IMAGE_TTL_SECONDS);
        let chat_ttl_seconds = std::env::var("CHAT_MEDIA_URL_TTL_SECONDS")
            .ok()
            .and_then(|v| v.parse::<i64>().ok())
            .filter(|v| *v >= 60 && *v <= MAX_TTL_SECONDS)
            .unwrap_or(DEFAULT_CHAT_TTL_SECONDS);

        Some(Self {
            secret: secret.trim().to_owned(),
            profile_origin,
            profile_aliases: parse_alias_list(
                "PROFILE_MEDIA_ALIAS_ORIGINS",
                "https://pub-73287d4af57d4e788f89d95e71d2ea70.r2.dev",
            ),
            chat_origin,
            chat_aliases: parse_alias_list(
                "CHAT_MEDIA_ALIAS_ORIGINS",
                "https://pub-50c04ae03d1b4222b7402a2b1ff02c62.r2.dev",
            ),
            place_origin,
            image_ttl_seconds,
            chat_ttl_seconds,
        })
    }

    pub fn new_for_test(secret: &str) -> Self {
        Self {
            secret: secret.trim().to_owned(),
            profile_origin: "https://images.getcampusmate.app".into(),
            profile_aliases: vec!["https://pub-73287d4af57d4e788f89d95e71d2ea70.r2.dev".into()],
            chat_origin: "https://media.getcampusmate.app".into(),
            chat_aliases: vec!["https://pub-50c04ae03d1b4222b7402a2b1ff02c62.r2.dev".into()],
            place_origin: "https://photos.getcampusmate.app".into(),
            image_ttl_seconds: DEFAULT_IMAGE_TTL_SECONDS,
            chat_ttl_seconds: DEFAULT_CHAT_TTL_SECONDS,
        }
    }

    /// Parses a known CampusMate CDN URL (canonical, alias, or already-signed) into its canonical object key.
    pub fn parse_known_url(&self, raw: &str) -> Option<ParsedMediaRef> {
        let url = Url::parse(raw.trim()).ok()?;
        if url.scheme() != "https" {
            return None;
        }
        let origin = format!("https://{}", url.host_str()?.to_ascii_lowercase());
        let object_key = strip_version_prefix(url.path())?;
        let version = url
            .query_pairs()
            .find(|(k, _)| k == "v")
            .map(|(_, v)| v.into_owned())
            .filter(|v| !v.is_empty());

        if origin == self.profile_origin || self.profile_aliases.contains(&origin) {
            if is_avatar_key(&object_key) {
                return Some(ParsedMediaRef {
                    kind: MediaKind::Avatar,
                    canonical_origin: self.profile_origin.clone(),
                    tier: "t1.avatar",
                    object_key,
                    version,
                });
            }
            if is_gallery_key(&object_key) {
                return Some(ParsedMediaRef {
                    kind: MediaKind::Gallery,
                    canonical_origin: self.profile_origin.clone(),
                    tier: "t1.gallery",
                    object_key,
                    version,
                });
            }
            return None;
        }

        if origin == self.chat_origin || self.chat_aliases.contains(&origin) {
            if is_chat_enc_key(&object_key) {
                return Some(ParsedMediaRef {
                    kind: MediaKind::Chat,
                    canonical_origin: self.chat_origin.clone(),
                    tier: "t2.chat",
                    object_key,
                    version: None,
                });
            }
            return None;
        }

        if origin == self.place_origin && is_place_photo_key(&object_key) {
            return Some(ParsedMediaRef {
                kind: MediaKind::Place,
                canonical_origin: self.place_origin.clone(),
                tier: "t3.place",
                object_key,
                version: None,
            });
        }

        None
    }

    /// Strips `/v/<tier>/` and signed query parameters so stored DB URLs remain timeless.
    pub fn canonicalize_url(&self, raw: &str) -> String {
        let Some(parsed) = self.parse_known_url(raw) else {
            return raw.to_owned();
        };
        let mut out = format!("{}/{}", parsed.canonical_origin, parsed.object_key);
        if let Some(v) = parsed.version {
            if parsed.kind == MediaKind::Avatar {
                out.push_str("?v=");
                out.push_str(&v);
            }
        }
        out
    }

    pub fn sign_parsed(
        &self,
        parsed: &ParsedMediaRef,
        stp: Option<&str>,
        efg: Option<&Value>,
        ttl_seconds: Option<i64>,
        now_seconds: i64,
    ) -> Result<String, ApiError> {
        let default_ttl = match parsed.kind {
            MediaKind::Chat => self.chat_ttl_seconds,
            _ => self.image_ttl_seconds,
        };
        let ttl = ttl_seconds
            .unwrap_or(default_ttl)
            .clamp(60, MAX_TTL_SECONDS);
        let exp = now_seconds + ttl;
        let oe = format!("{exp:08X}");

        let pathname = format!("/v/{}/{}", parsed.tier, parsed.object_key);
        let stp_val = if parsed.kind == MediaKind::Chat {
            ""
        } else {
            stp.unwrap_or("")
        };
        let ccb_val = DEFAULT_CCB;
        let efg_val = match efg {
            Some(meta) => {
                let bytes = serde_json::to_vec(meta).map_err(|_| ApiError::internal())?;
                URL_SAFE_NO_PAD.encode(bytes)
            }
            None => String::new(),
        };
        let v_val = parsed.version.as_deref().unwrap_or("");

        let signing_string = format!(
            "{SIGNING_VERSION}\n{pathname}\nstp={stp_val}\nccb={ccb_val}\nefg={efg_val}\nv={v_val}\noe={oe}"
        );
        let mut mac =
            Hmac::<Sha256>::new_from_slice(self.secret.as_bytes()).map_err(|_| ApiError::internal())?;
        mac.update(signing_string.as_bytes());
        let oh = hex::encode(mac.finalize().into_bytes());

        let mut url = Url::parse(&format!("{}{}", parsed.canonical_origin, pathname))
            .map_err(|_| ApiError::internal())?;
        {
            let mut pairs = url.query_pairs_mut();
            if !stp_val.is_empty() {
                pairs.append_pair("stp", stp_val);
            }
            pairs.append_pair("ccb", ccb_val);
            if !efg_val.is_empty() {
                pairs.append_pair("efg", &efg_val);
            }
            if !v_val.is_empty() {
                pairs.append_pair("v", v_val);
            }
            pairs.append_pair("oe", &oe);
            pairs.append_pair("oh", &oh);
        }
        Ok(url.into())
    }

    pub fn sign_url(
        &self,
        raw: &str,
        spec: Option<&TransformSpec>,
        ttl_seconds: Option<i64>,
        now_seconds: i64,
    ) -> Result<Option<String>, ApiError> {
        let Some(parsed) = self.parse_known_url(raw) else {
            return Ok(None);
        };
        let stp = match parsed.kind {
            MediaKind::Chat => None,
            _ => resolve_stp(parsed.kind, spec)?,
        };
        let efg = build_efg(parsed.kind, stp.as_deref());
        let signed = self.sign_parsed(&parsed, stp.as_deref(), Some(&efg), ttl_seconds, now_seconds)?;
        Ok(Some(signed))
    }

    /// Recursively signs all unsigned CampusMate CDN URLs inside an outbound JSON payload.
    pub fn sign_json_value(&self, value: &mut Value, now_seconds: i64) {
        self.sign_json_inner(value, None, now_seconds);
    }

    fn sign_json_inner(&self, value: &mut Value, field_hint: Option<&str>, now_seconds: i64) {
        match value {
            Value::String(s) => {
                if !s.starts_with("https://") || is_already_signed(s) {
                    return;
                }
                let Some(parsed) = self.parse_known_url(s) else {
                    return;
                };
                let preset = default_preset_for_hint(parsed.kind, field_hint);
                let stp = match parsed.kind {
                    MediaKind::Chat => None,
                    _ => preset_to_stp(preset).map(str::to_owned),
                };
                let efg = build_efg(parsed.kind, stp.as_deref());
                if let Ok(signed) = self.sign_parsed(&parsed, stp.as_deref(), Some(&efg), None, now_seconds) {
                    *s = signed;
                }
            }
            Value::Array(items) => {
                for item in items.iter_mut() {
                    self.sign_json_inner(item, field_hint, now_seconds);
                }
            }
            Value::Object(map) => {
                for (k, v) in map.iter_mut() {
                    self.sign_json_inner(v, Some(k.as_str()), now_seconds);
                }
            }
            _ => {}
        }
    }
}

/// Strips signed CDN prefix/query parameters from any URL string without needing `MediaSigner` secrets.
/// Used by ingress ownership checks and DB writes so canonical storage URLs are always persisted.
pub fn strip_signed_cdn_url(raw: &str) -> String {
    let Ok(mut url) = Url::parse(raw.trim()) else {
        return raw.to_owned();
    };
    if url.scheme() != "https" {
        return raw.to_owned();
    }
    let Some(stripped_key) = strip_version_prefix(url.path()) else {
        return raw.to_owned();
    };
    let has_sig_or_versioned = url.path().starts_with("/v/")
        || url
            .query_pairs()
            .any(|(k, _)| matches!(k.as_ref(), "oe" | "oh" | "stp" | "ccb" | "efg"));
    if !has_sig_or_versioned {
        return raw.to_owned();
    }
    let kept_v: Option<String> = url
        .query_pairs()
        .find(|(k, _)| k == "v")
        .map(|(_, v)| v.into_owned())
        .filter(|v| !v.is_empty());
    url.set_path(&format!("/{stripped_key}"));
    url.set_query(None);
    if let Some(v) = kept_v {
        url.query_pairs_mut().append_pair("v", &v);
    }
    url.into()
}

pub fn canonicalize_profile_media_fields(profile: &mut Value) {
    let Some(obj) = profile.as_object_mut() else {
        return;
    };
    if let Some(Value::String(avatar)) = obj.get_mut("avatarUri") {
        *avatar = strip_signed_cdn_url(avatar);
    }
    if let Some(Value::Array(gallery)) = obj.get_mut("gallery") {
        for item in gallery.iter_mut() {
            if let Value::String(url) = item {
                *url = strip_signed_cdn_url(url);
            }
        }
    }
}

fn is_already_signed(url: &str) -> bool {
    url.contains("oe=") && url.contains("oh=")
}

fn strip_version_prefix(path: &str) -> Option<String> {
    let trimmed = path.trim_start_matches('/');
    if trimmed.is_empty() || trimmed.contains("..") || trimmed.contains("//") {
        return None;
    }
    if let Some(rest) = trimmed.strip_prefix("v/") {
        let (tier, key) = rest.split_once('/')?;
        if tier.starts_with('t')
            && !tier.is_empty()
            && tier.len() <= 28
            && tier
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'_' || b == b'-')
            && !key.is_empty()
        {
            return Some(key.to_owned());
        }
        return None;
    }
    Some(trimmed.to_owned())
}

fn is_safe_segment(s: &str, max: usize) -> bool {
    !s.is_empty()
        && s.len() <= max
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn is_avatar_key(key: &str) -> bool {
    let Some(rest) = key.strip_prefix("users/") else {
        return false;
    };
    let Some((uid, file)) = rest.split_once('/') else {
        return false;
    };
    is_safe_segment(uid, 128)
        && matches!(
            file.to_ascii_lowercase().as_str(),
            "avatar.jpg" | "avatar.jpeg" | "avatar.png" | "avatar.webp"
        )
}

fn is_gallery_key(key: &str) -> bool {
    let Some(rest) = key.strip_prefix("profile_gallery/") else {
        return false;
    };
    let Some((uid, file)) = rest.split_once('/') else {
        return false;
    };
    if !is_safe_segment(uid, 128) {
        return false;
    }
    let Some((stem, ext)) = file.rsplit_once('.') else {
        return false;
    };
    is_safe_segment(stem, 128)
        && matches!(ext.to_ascii_lowercase().as_str(), "jpg" | "jpeg" | "png" | "webp")
}

fn is_chat_enc_key(key: &str) -> bool {
    let Some(rest) = key.strip_prefix("chat_media/") else {
        return false;
    };
    let Some((room, file)) = rest.split_once('/') else {
        return false;
    };
    let Some(stem) = file.strip_suffix(".enc") else {
        return false;
    };
    is_safe_segment(room, 256) && is_safe_segment(stem, 160)
}

fn is_place_photo_key(key: &str) -> bool {
    let Some(rest) = key.strip_prefix("places/") else {
        return false;
    };
    let Some((spot, file)) = rest.split_once('/') else {
        return false;
    };
    let Some(spot_rest) = spot.strip_prefix("spot-") else {
        return false;
    };
    if spot_rest.is_empty()
        || spot_rest.len() > 70
        || !spot_rest
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return false;
    }
    let Some(base) = file.strip_suffix(".webp") else {
        return false;
    };
    let hash = base.strip_suffix("-320").unwrap_or(base);
    hash.len() == 64 && hash.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

fn default_preset_for_hint(kind: MediaKind, hint: Option<&str>) -> &'static str {
    match kind {
        MediaKind::Avatar => "avatar_md",
        MediaKind::Gallery => "full",
        MediaKind::Place => match hint {
            Some("thumbnailUrl") => "place_thumb",
            _ => "place_full",
        },
        MediaKind::Chat => "orig",
    }
}

pub fn preset_to_stp(preset: &str) -> Option<&'static str> {
    match preset {
        "avatar_sm" => Some("dst-webp_w256_h256_fcv_q80"),
        "avatar_md" | "avatar" => Some("dst-webp_w512_q82"),
        "card" | "gallery" => Some("dst-webp_w720_q80"),
        "full" => Some("dst-webp_w1080_q85"),
        "place_thumb" => Some("dst-webp_w480_q78"),
        "place_full" => Some("dst-webp_w1080_q82"),
        "avif_card" => Some("dst-avif_w720_q75"),
        "avif_full" => Some("dst-avif_w1080_q78"),
        "jpg_full" => Some("dst-jpg_w1080_q85"),
        "auto_card" => Some("dst-auto_w720_q80"),
        "orig" => None,
        _ => None,
    }
}

pub fn build_stp_from_spec(spec: &TransformSpec) -> Result<Option<String>, ApiError> {
    if let Some(preset) = spec.preset.as_deref() {
        if preset == "orig" {
            return Ok(None);
        }
        if let Some(mapped) = preset_to_stp(preset) {
            return Ok(Some(mapped.to_owned()));
        }
        return Err(ApiError::invalid("รูปแบบ preset ภาพไม่ถูกต้อง"));
    }

    let has_custom = spec.format.is_some()
        || spec.width.is_some()
        || spec.height.is_some()
        || spec.fit.is_some()
        || spec.quality.is_some()
        || spec.dpr.is_some();
    if !has_custom {
        return Ok(None);
    }

    let fmt = match spec
        .format
        .as_deref()
        .unwrap_or("webp")
        .to_ascii_lowercase()
        .as_str()
    {
        "webp" => "webp",
        "avif" => "avif",
        "jpg" | "jpeg" => "jpg",
        "auto" => "auto",
        "orig" => return Ok(None),
        _ => return Err(ApiError::invalid("รองรับเฉพาะรูปแบบ webp, avif, jpg หรือ auto")),
    };

    let mut parts = vec![format!("dst-{fmt}")];
    if let Some(w) = spec.width {
        if !(32..=2048).contains(&w) {
            return Err(ApiError::invalid("ความกว้างภาพต้องอยู่ระหว่าง 32 ถึง 2048"));
        }
        parts.push(format!("w{w}"));
    }
    if let Some(h) = spec.height {
        if !(32..=2048).contains(&h) {
            return Err(ApiError::invalid("ความสูงภาพต้องอยู่ระหว่าง 32 ถึง 2048"));
        }
        parts.push(format!("h{h}"));
    }
    if let Some(fit) = spec.fit.as_deref() {
        let code = match fit {
            "sd" | "scale-down" => "sd",
            "cv" | "cover" => "cv",
            "ct" | "contain" => "ct",
            "cr" | "crop" => "cr",
            "pd" | "pad" => "pd",
            _ => return Err(ApiError::invalid("โหมดปรับขนาด fit ไม่ถูกต้อง")),
        };
        if code != "sd" {
            parts.push(format!("f{code}"));
        }
    }
    if let Some(q) = spec.quality {
        if !(35..=95).contains(&q) {
            return Err(ApiError::invalid("คุณภาพภาพต้องอยู่ระหว่าง 35 ถึง 95"));
        }
        parts.push(format!("q{q}"));
    }
    if let Some(dpr) = spec.dpr {
        if !(1..=3).contains(&dpr) {
            return Err(ApiError::invalid("ค่า dpr ต้องอยู่ระหว่าง 1 ถึง 3"));
        }
        if dpr > 1 {
            parts.push(format!("dpr{dpr}"));
        }
    }
    Ok(Some(parts.join("_")))
}

fn resolve_stp(kind: MediaKind, spec: Option<&TransformSpec>) -> Result<Option<String>, ApiError> {
    if let Some(spec) = spec {
        if let Some(stp) = build_stp_from_spec(spec)? {
            return Ok(Some(stp));
        }
        if spec.preset.as_deref() == Some("orig") || spec.format.as_deref() == Some("orig") {
            return Ok(None);
        }
    }
    Ok(preset_to_stp(default_preset_for_hint(kind, None)).map(str::to_owned))
}

fn build_efg(kind: MediaKind, stp: Option<&str>) -> Value {
    let k = match kind {
        MediaKind::Avatar => "avatar",
        MediaKind::Gallery => "gallery",
        MediaKind::Chat => "chat",
        MediaKind::Place => "place",
    };
    match stp {
        Some(policy) if !policy.is_empty() => json!({ "k": k, "p": policy }),
        _ => json!({ "k": k }),
    }
}

/// Axum middleware that automatically signs canonical CampusMate CDN URLs in outbound JSON responses.
pub async fn sign_media_responses(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Response {
    let path = request.uri().path().to_owned();
    let skip = path == "/healthz"
        || path == "/livez"
        || path == "/v1/events"
        || path == "/v1/media/sign"
        || path == "/v1/rpc/signMediaUrls"
        || path == "/v1/rpc/getR2ChatUploadUrl"
        || path.starts_with("/auth/");
    let response = next.run(request).await;
    if skip || !response.status().is_success() {
        return response;
    }
    let Some(signer) = state.media_signer.as_ref() else {
        return response;
    };
    let is_json = response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.to_ascii_lowercase().starts_with("application/json"));
    if !is_json {
        return response;
    }

    let (mut parts, body) = response.into_parts();
    let Ok(bytes) = to_bytes(body, MAX_JSON_REWRITE_BYTES).await else {
        return Response::builder()
            .status(StatusCode::INTERNAL_SERVER_ERROR)
            .body(Body::empty())
            .unwrap_or_else(|_| Response::new(Body::empty()));
    };
    let Ok(mut json_val) = serde_json::from_slice::<Value>(&bytes) else {
        return Response::from_parts(parts, Body::from(bytes));
    };
    signer.sign_json_value(&mut json_val, chrono::Utc::now().timestamp());
    let Ok(rewritten) = serde_json::to_vec(&json_val) else {
        return Response::from_parts(parts, Body::from(bytes));
    };
    parts.headers.remove(header::CONTENT_LENGTH);
    Response::from_parts(parts, Body::from(rewritten))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignMediaRequest {
    pub urls: Vec<String>,
    #[serde(flatten)]
    pub transform: TransformSpec,
    pub ttl_seconds: Option<i64>,
}

/// `POST /v1/media/sign` and RPC `signMediaUrls`:
/// Re-signs expired media URLs or requests a specific on-the-fly transform (WebP/AVIF/JPG + resize).
/// Chat `.enc` URLs require active membership in the target room/party.
pub async fn sign_urls_rpc(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    crate::throttle(&state.db, "media-sign", &user.uid, 120).await?;
    let signer = state
        .media_signer
        .as_ref()
        .ok_or_else(|| ApiError::unavailable("ระบบเซ็นลิงก์สื่อยังไม่พร้อม"))?;
    let req: SignMediaRequest =
        serde_json::from_value(data).map_err(|_| ApiError::invalid("ข้อมูลคำขอเซ็นลิงก์ไม่ถูกต้อง"))?;
    if req.urls.is_empty() || req.urls.len() > MAX_SIGN_BATCH {
        return Err(ApiError::invalid("จำนวนลิงก์ต้องอยู่ระหว่าง 1 ถึง 50 รายการ"));
    }

    // Validate transform spec once up-front.
    let _ = build_stp_from_spec(&req.transform)?;

    let now = chrono::Utc::now().timestamp();
    let mut signed_map: HashMap<String, Value> = HashMap::with_capacity(req.urls.len());
    let mut authorized_rooms: HashMap<String, bool> = HashMap::new();

    for raw in req.urls {
        let Some(parsed) = signer.parse_known_url(&raw) else {
            signed_map.insert(raw, Value::Null);
            continue;
        };

        // Chat media requires active room or party membership!
        if parsed.kind == MediaKind::Chat {
            let room = parsed
                .object_key
                .strip_prefix("chat_media/")
                .and_then(|rest| rest.split_once('/'))
                .map(|(r, _)| r.to_owned())
                .unwrap_or_default();
            let allowed = if let Some(&cached) = authorized_rooms.get(&room) {
                cached
            } else {
                let ok = check_chat_room_access(state, headers, &user.uid, &room).await;
                authorized_rooms.insert(room.clone(), ok);
                ok
            };
            if !allowed {
                signed_map.insert(raw, Value::Null);
                continue;
            }
        }

        let signed = signer.sign_url(&raw, Some(&req.transform), req.ttl_seconds, now)?;
        signed_map.insert(raw, signed.map(Value::String).unwrap_or(Value::Null));
    }

    let ttl = req
        .ttl_seconds
        .unwrap_or(signer.image_ttl_seconds)
        .clamp(60, MAX_TTL_SECONDS);
    Ok(json!({
        "urls": signed_map,
        "expiresAt": now + ttl,
    }))
}

pub async fn sign_urls_http(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(data): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    Ok(Json(sign_urls_rpc(&state, &headers, data).await?))
}

async fn check_chat_room_access(
    state: &AppState,
    headers: &HeaderMap,
    uid: &str,
    room: &str,
) -> bool {
    if let Some(party_id) = room.strip_prefix("group-") {
        return crate::parties::require_group_member(state, headers, uid, party_id, false)
            .await
            .is_ok();
    }
    let Ok(mut tx) = state.db.begin().await else {
        return false;
    };
    let ok = crate::chat::member_room(&mut tx, uid, headers, room, false)
        .await
        .is_ok();
    let _ = tx.commit().await;
    ok
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signs_profile_gallery_chat_and_place_urls_matching_worker_spec() {
        let signer = MediaSigner::new_for_test("campusmate-test-signing-key-at-least-32-chars-long");
        let now = 1_766_000_000_i64;

        let avatar = signer
            .sign_url(
                "https://images.getcampusmate.app/users/alice_01/avatar.jpg?v=12345",
                Some(&TransformSpec {
                    preset: Some("avatar_sm".into()),
                    ..Default::default()
                }),
                Some(3600),
                now,
            )
            .unwrap()
            .unwrap();
        let parsed = Url::parse(&avatar).unwrap();
        assert_eq!(parsed.path(), "/v/t1.avatar/users/alice_01/avatar.jpg");
        let qp: HashMap<_, _> = parsed.query_pairs().into_owned().collect();
        assert_eq!(qp.get("stp").map(String::as_str), Some("dst-webp_w256_h256_fcv_q80"));
        assert_eq!(qp.get("ccb").map(String::as_str), Some("1-0"));
        assert_eq!(qp.get("v").map(String::as_str), Some("12345"));
        let expected_oe = format!("{:08X}", now + 3600);
        assert_eq!(qp.get("oe").map(String::as_str), Some(expected_oe.as_str()));
        assert_eq!(qp.get("oh").map(|s| s.len()), Some(64));

        // Canonicalizing strips /v/t1.avatar/ and signing params while preserving ?v=12345
        assert_eq!(
            strip_signed_cdn_url(&avatar),
            "https://images.getcampusmate.app/users/alice_01/avatar.jpg?v=12345"
        );

        // Chat media never receives stp transform even when requested
        let chat = signer
            .sign_url(
                "https://media.getcampusmate.app/chat_media/room_1/1700_abc.enc",
                Some(&TransformSpec {
                    format: Some("avif".into()),
                    width: Some(400),
                    ..Default::default()
                }),
                Some(3600),
                now,
            )
            .unwrap()
            .unwrap();
        let chat_url = Url::parse(&chat).unwrap();
        assert_eq!(chat_url.path(), "/v/t2.chat/chat_media/room_1/1700_abc.enc");
        assert!(!chat.contains("stp="));
        assert_eq!(
            strip_signed_cdn_url(&chat),
            "https://media.getcampusmate.app/chat_media/room_1/1700_abc.enc"
        );
    }

    #[test]
    fn rewrites_nested_json_payloads_and_legacy_r2_dev_hosts() {
        let signer = MediaSigner::new_for_test("campusmate-test-signing-key-at-least-32-chars-long");
        let mut payload = json!({
            "profile": {
                "avatarUri": "https://pub-73287d4af57d4e788f89d95e71d2ea70.r2.dev/users/alice/avatar.jpg?v=99",
                "gallery": [
                    "https://images.getcampusmate.app/profile_gallery/alice/123e4567-e89b-12d3-a456-426614174000.jpg"
                ]
            },
            "spot": {
                "placePhoto": {
                    "thumbnailUrl": format!("https://photos.getcampusmate.app/places/spot-cafe/{}.webp", "a".repeat(64)),
                    "url": format!("https://photos.getcampusmate.app/places/spot-cafe/{}.webp", "a".repeat(64))
                }
            }
        });
        signer.sign_json_value(&mut payload, 1_766_000_000);
        assert!(payload["profile"]["avatarUri"]
            .as_str()
            .unwrap()
            .starts_with("https://images.getcampusmate.app/v/t1.avatar/users/alice/avatar.jpg?"));
        assert!(payload["profile"]["gallery"][0]
            .as_str()
            .unwrap()
            .contains("stp=dst-webp_w1080_q85"));
        assert!(payload["spot"]["placePhoto"]["thumbnailUrl"]
            .as_str()
            .unwrap()
            .contains("stp=dst-webp_w480_q78"));
        assert!(payload["spot"]["placePhoto"]["url"]
            .as_str()
            .unwrap()
            .contains("stp=dst-webp_w1080_q82"));
    }

    #[test]
    fn deterministic_hmac_vector_for_cross_language_parity() {
        let signer = MediaSigner::new_for_test("campusmate-cross-lang-test-secret-0123456789");
        let parsed = signer
            .parse_known_url("https://images.getcampusmate.app/users/alice/avatar.jpg?v=42")
            .unwrap();
        let signed = signer
            .sign_parsed(&parsed, Some("dst-avif_w400_q75"), None, Some(3600), 1_700_000_000)
            .unwrap();
        // Exact byte-for-byte match with functions/mediaSigner.js and images-worker/src/cdn-signer.js!
        assert_eq!(
            signed,
            "https://images.getcampusmate.app/v/t1.avatar/users/alice/avatar.jpg?stp=dst-avif_w400_q75&ccb=1-0&v=42&oe=6553FF10&oh=fb37147a7e54ca48d4552b3fb7861652bc4b630f77a0d4fba261d4856967a9a4"
        );
    }
}
