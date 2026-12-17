use crate::{auth::authenticate, error::ApiError, policy, AppState};
use axum::{
    extract::{Path, State},
    http::HeaderMap,
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::Row;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SaveProfile {
    pub revision: i64,
    pub profile: Value,
}

/// Account-derived fields `me` adds to the stored profile it returns.
/// `save` uses the same values to tell an echo of that read from a forged flag.
fn derived_profile_fields(
    principal: &crate::auth::Principal,
    role: &str,
    email: &str,
    raw_is_admin: Option<bool>,
) -> serde_json::Map<String, Value> {
    let is_super = crate::admin::is_super_admin(email, true)
        || crate::admin::is_super_admin(&principal.email, principal.email_verified);
    let explicitly_user_mode = role != "admin" && raw_is_admin == Some(false);
    let is_admin = role == "admin" || (is_super && !explicitly_user_mode);
    let mut fields = serde_json::Map::new();
    fields.insert("id".into(), json!(principal.uid));
    fields.insert("email".into(), json!(email));
    fields.insert("role".into(), json!(if is_admin { "admin" } else { role }));
    fields.insert("isAdmin".into(), json!(is_admin));
    if is_admin {
        fields.insert("isFaceVerified".into(), json!(true));
        fields.insert("faceVerificationStatus".into(), json!("verified"));
        fields.insert("faceMatchScore".into(), json!(100));
    }
    fields
}

pub async fn me(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let principal = authenticate(&state, &headers).await?;
    let row = sqlx::query(
        "SELECT p.raw,p.revision,p.face_verified,p.discoverable,p.is_new,a.role,a.email
         FROM profiles p
         JOIN accounts a ON a.id = p.user_id
         WHERE p.user_id=$1",
    )
    .bind(&principal.uid)
    .fetch_one(&state.db)
    .await?;
    let role = row.get::<String, _>("role");
    let email = row.get::<String, _>("email");
    let mut raw = row.get::<Value, _>("raw");
    if !raw.is_object() {
        raw = json!({});
    }
    let raw_is_admin = raw.get("isAdmin").and_then(Value::as_bool);
    let derived = derived_profile_fields(&principal, &role, &email, raw_is_admin);
    let is_admin = derived["isAdmin"] == true;
    if let Some(map) = raw.as_object_mut() {
        map.extend(derived);
    }
    Ok(Json(
        json!({
            "id": principal.uid,
            "profile": raw,
            "revision": row.get::<i64,_>("revision"),
            "isFaceVerified": row.get::<bool,_>("face_verified") || is_admin,
            "isDiscoverable": row.get::<bool,_>("discoverable"),
            "isNewUser": row.get::<bool,_>("is_new"),
            "role": if is_admin { "admin" } else { &role },
            "isAdmin": is_admin
        }),
    ))
}

/// Keys of the profile "Interests" cards (src/data/profileInterestCards.js).
pub const INTEREST_MEDIA_CATEGORIES: &[&str] = &["music", "artist", "anime", "movie", "game", "sports"];

/// A label, or a media card picked from the interest search. Media cards need
/// a title, a known category and an id; artwork and preview links are optional
/// and must be plain http(s) URLs.
pub fn valid_interest_item(item: &Value) -> bool {
    if let Some(label) = item.as_str() {
        return !label.trim().is_empty() && label.chars().count() <= 60;
    }
    let Some(card) = item.as_object() else {
        return false;
    };
    let text_ok = |key: &str, max: usize| {
        card.get(key).is_none_or(|v| v.as_str().is_some_and(|s| s.chars().count() <= max))
    };
    let url_ok = |key: &str| {
        card.get(key).is_none_or(|v| {
            v.is_null() || v.as_str().is_some_and(|s| s.len() <= 500 && (s.starts_with("https://") || s.starts_with("http://")))
        })
    };
    let title_ok = card
        .get("title")
        .and_then(Value::as_str)
        .is_some_and(|s| !s.trim().is_empty() && s.chars().count() <= 60);
    let id_ok = card
        .get("id")
        .and_then(Value::as_str)
        .is_some_and(|s| !s.trim().is_empty() && s.chars().count() <= 120);
    let category_ok = card
        .get("category")
        .and_then(Value::as_str)
        .is_some_and(|c| INTEREST_MEDIA_CATEGORIES.contains(&c));
    title_ok && id_ok && category_ok && text_ok("subtitle", 60) && url_ok("imageUrl") && url_ok("previewUrl")
}
pub const INTEREST_CARD_KEYS: &[&str] = &["eating", "watching", "movies", "team", "games", "artist"];

fn is_writable_profile_key(key: &str) -> bool {
    const KEYS: &[&str] = &[
        "name",
        "nickname",
        "bio",
        "faculty",
        "year",
        "age",
        "gender",
        "activities",
        "activity",
        "activityLabel",
        "interests",
        "tags",
        "skill",
        "pace",
        "activityDetails",
        "availability",
        "availabilitySlots",
        "privacy",
        "avatarUri",
        "avatar",
        "avatarColor",
        "gallery",
        "favoriteTracks",
        "meetup",
        "matchingPreferences",
        "locationEnabled",
        "latitude",
        "longitude",
        "locationUpdatedAt",
        "avatarRevision",
        "compatibility",
        "spotifyTopArtists",
        "spotifyTopGenres",
        "studentId",
        "notificationsEnabled",
        "consentAcceptedAt",
        "interestCards",
        "campusId",
        "campus",
    ];
    KEYS.contains(&key)
}

pub fn validate_profile_patch_keys(patch: &serde_json::Map<String, Value>) -> Result<(), ApiError> {
    if patch.keys().any(|key| !is_writable_profile_key(key)) {
        return Err(ApiError::invalid("มีฟิลด์ที่ไม่ได้รับอนุญาต"));
    }
    Ok(())
}

// Admin verification metadata can already exist in raw. A normal profile edit
// must preserve it, while no client patch (including null) may write it.
pub fn validate_profile_update(profile: &Value, current: &Value) -> Result<(), ApiError> {
    let merged = profile
        .as_object()
        .ok_or_else(|| ApiError::invalid("ข้อมูลโปรไฟล์ไม่ถูกต้อง"))?;
    for field in [
        "isFaceVerified",
        "faceVerificationStatus",
        "faceMatchScore",
        "role",
        "isAdmin",
        "email",
        "emailVerified",
        "boostUntil",
        "lastBoostAt",
        "campusEmail",
    ] {
        if profile.get(field) != current.get(field) {
            return Err(ApiError::invalid("มีฟิลด์ที่ไม่ได้รับอนุญาต"));
        }
    }
    if serde_json::to_vec(profile)
        .map_err(|_| ApiError::invalid("โปรไฟล์ไม่ถูกต้อง"))?
        .len()
        > 32_768
    {
        return Err(ApiError::invalid("ข้อมูลโปรไฟล์มากเกินไป"));
    }
    // Only fields this save writes are validated. Keys already stored outside the
    // writable list (legacy or server-written) must not block unrelated edits.
    let changed: serde_json::Map<String, Value> = merged
        .iter()
        .filter(|(key, value)| current.get(key.as_str()) != Some(value))
        .map(|(key, value)| (key.clone(), value.clone()))
        .collect();
    for key in changed.keys() {
        if !is_writable_profile_key(key) {
            tracing::warn!(field = %key, "profile patch rejected: field not writable");
        }
    }
    validate_profile(&Value::Object(changed))
}

pub fn validate_profile(profile: &Value) -> Result<(), ApiError> {
    let raw = profile
        .as_object()
        .ok_or_else(|| ApiError::invalid("ข้อมูลโปรไฟล์ไม่ถูกต้อง"))?;
    validate_profile_patch_keys(raw)?;
    if serde_json::to_vec(profile)
        .map_err(|_| ApiError::invalid("โปรไฟล์ไม่ถูกต้อง"))?
        .len()
        > 32_768
    {
        return Err(ApiError::invalid("ข้อมูลโปรไฟล์มากเกินไป"));
    }
    for key in [
        "name",
        "nickname",
        "faculty",
        "year",
        "gender",
        "activity",
        "activityLabel",
        "skill",
        "pace",
        "availability",
        "avatar",
        "avatarColor",
    ] {
        if raw
            .get(key)
            .is_some_and(|v| v.as_str().is_none_or(|s| s.chars().count() > 120))
        {
            return Err(ApiError::invalid("ข้อความโปรไฟล์ไม่ถูกต้อง"));
        }
    }
    if raw
        .get("bio")
        .is_some_and(|v| v.as_str().is_none_or(|s| s.chars().count() > 1000))
    {
        return Err(ApiError::invalid("ข้อความแนะนำตัวไม่ถูกต้อง"));
    }
    if raw
        .get("age")
        .is_some_and(|v| v.as_u64().is_none_or(|age| !(18..=100).contains(&age)))
    {
        return Err(ApiError::invalid("อายุต้องอยู่ระหว่าง 18 ถึง 100 ปี"));
    }
    // Lists hold strings; the app also stores small objects in activities.
    for key in ["activities", "interests", "tags", "gallery"] {
        if raw.get(key).is_some_and(|v| {
            v.as_array().is_none_or(|a| {
                a.len() > 50
                    || a.iter().any(|x| {
                        x.as_str().is_none_or(|s| s.chars().count() > 5000)
                            && (key == "gallery" || !x.is_object())
                    })
            })
        }) {
            return Err(ApiError::invalid("รายการในโปรไฟล์ไม่ถูกต้อง"));
        }
    }
    for key in ["privacy", "activityDetails", "matchingPreferences"] {
        if raw.get(key).is_some_and(|v| !v.is_object()) {
            return Err(ApiError::invalid("การตั้งค่าโปรไฟล์ไม่ถูกต้อง"));
        }
    }
    if raw
        .get("privacy")
        .and_then(Value::as_object)
        .is_some_and(|flags| flags.len() > 30 || flags.values().any(|value| !value.is_boolean()))
    {
        return Err(ApiError::invalid("ค่าความเป็นส่วนตัวต้องเป็น true หรือ false"));
    }
    if raw.get("availabilitySlots").is_some_and(|v| {
        v.as_array().is_none_or(|a| {
            a.len() > 50
                || a.iter()
                    .any(|s| !s.is_object() && s.as_str().is_none_or(|t| t.chars().count() > 200))
        })
    }) {
        return Err(ApiError::invalid("เวลาว่างไม่ถูกต้อง"));
    }
    for (key, min, max) in [("latitude", -90., 90.), ("longitude", -180., 180.)] {
        if raw
            .get(key)
            .is_some_and(|v| v.as_f64().is_none_or(|n| !(min..=max).contains(&n)))
        {
            return Err(ApiError::invalid("พิกัดไม่ถูกต้อง"));
        }
    }
    for key in ["avatarRevision", "locationUpdatedAt", "consentAcceptedAt"] {
        if raw
            .get(key)
            .is_some_and(|v| v.as_i64().is_none_or(|n| n < 0))
        {
            return Err(ApiError::invalid("ข้อมูลเวลาในโปรไฟล์ไม่ถูกต้อง"));
        }
    }
    if raw.get("studentId").is_some_and(|v| {
        v.as_str()
            .is_none_or(|s| s.len() > 10 || !s.bytes().all(|b| b.is_ascii_digit()))
    }) {
        return Err(ApiError::invalid("รหัสนักศึกษาไม่ถูกต้อง"));
    }
    for key in ["spotifyTopArtists", "spotifyTopGenres"] {
        if raw
            .get(key)
            .is_some_and(|v| v.as_array().is_none_or(|a| a.len() > 20))
        {
            return Err(ApiError::invalid("ข้อมูลเพลงในโปรไฟล์ไม่ถูกต้อง"));
        }
    }
    if raw
        .get("notificationsEnabled")
        .is_some_and(|v| !v.is_boolean())
    {
        return Err(ApiError::invalid("การตั้งค่าการแจ้งเตือนไม่ถูกต้อง"));
    }
    if raw.get("locationEnabled").is_some_and(|v| !v.is_boolean()) {
        return Err(ApiError::invalid("การตั้งค่าตำแหน่งไม่ถูกต้อง"));
    }
    // "Interests ของฉัน" cards: a few short labels per known card.
    if raw.get("interestCards").is_some_and(|v| {
        v.as_object().is_none_or(|cards| {
            cards.len() > INTEREST_CARD_KEYS.len()
                || cards.iter().any(|(key, items)| {
                    !INTEREST_CARD_KEYS.contains(&key.as_str())
                        || items.as_array().is_none_or(|list| {
                            list.len() > 5
                                || list.iter().any(|item| !valid_interest_item(item))
                        })
                })
        })
    }) {
        return Err(ApiError::invalid("ข้อมูลความสนใจไม่ถูกต้อง"));
    }
    Ok(())
}

pub async fn save(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(mut input): Json<SaveProfile>,
) -> Result<Json<Value>, ApiError> {
    let principal = authenticate(&state, &headers).await?;
    crate::throttle(&state.db, "profile", &principal.uid, 30).await?;
    // A profile read from `me` carries account-derived fields. Saving it back
    // drops those that equal what the server reports; any other value (a
    // forged role or badge) still fails validation below. Server-owned face
    // fields keep their stored values in the UPDATE.
    let (role, email, raw_is_admin): (String, String, Option<bool>) = sqlx::query_as(
        "SELECT a.role,a.email,(p.raw->>'isAdmin')::boolean
         FROM accounts a LEFT JOIN profiles p ON p.user_id=a.id WHERE a.id=$1",
    )
    .bind(&principal.uid)
    .fetch_one(&state.db)
    .await?;
    let derived = derived_profile_fields(&principal, &role, &email, raw_is_admin);
    if let Some(profile) = input.profile.as_object_mut() {
        profile.retain(|key, value| derived.get(key) != Some(value));
    }
    crate::media_sign::canonicalize_profile_media_fields(&mut input.profile);
    validate_profile(&input.profile)?;
    let mut tx = state.db.begin().await?;
    crate::auth::lock_business_session(&mut tx, &headers, &principal.uid).await?;
    if let Some(faculty) = input.profile.get("faculty").and_then(Value::as_str).filter(|s| !s.is_empty()) {
        let previous_faculty: Option<String> = sqlx::query_scalar("SELECT raw->>'faculty' FROM profiles WHERE user_id=$1").bind(&principal.uid).fetch_one(&mut *tx).await?;
        if previous_faculty.as_deref() != Some(faculty) { crate::education::validate_faculty(&principal.email, faculty)?; }
    }
    // Places are scoped to this campus, so it must be one of your own school's.
    if let Some(campus) = input.profile.get("campusId") {
        if !campus.as_str().is_some_and(|id| crate::campus::belongs(&principal.email, id)) {
            return Err(ApiError::invalid("วิทยาเขตนี้ไม่ใช่ของมหาวิทยาลัยคุณ"));
        }
    }
    if let Some(selected) = input.profile.pointer("/matchingPreferences/university").and_then(Value::as_str).filter(|s| *s != "own") {
        let previous_university: Option<String> = sqlx::query_scalar("SELECT raw#>>'{matchingPreferences,university}' FROM profiles WHERE user_id=$1").bind(&principal.uid).fetch_one(&mut *tx).await?;
        let plus_config = policy::load_plus_features_config_conn(&mut tx).await;
        let record = sqlx::query_scalar::<_,Value>("SELECT record FROM entitlements WHERE user_id=$1 FOR SHARE").bind(&principal.uid).fetch_optional(&mut *tx).await?;
        let now_ms = chrono::Utc::now().timestamp_millis();
        let has_passport = policy::has_configured_plan_feature(record.as_ref(), Some(&plus_config), "campusPassport", now_ms)
            || policy::has_configured_plan_feature(record.as_ref(), Some(&plus_config), "advancedFilters", now_ms);
        if previous_university.as_deref() != Some(selected) && selected != crate::education::id(&principal.email) && !has_passport { return Err(ApiError::plus_required("campusPassport")); }
        if selected != "all" && !crate::education::known(selected) { return Err(ApiError::invalid("มหาวิทยาลัยไม่ถูกต้อง")); }
    }
    // A photo badge covers the photo it was verified against. Replacing that
    // photo revokes the badge and ends any attempt pinned to the old one.
    let previous: Option<String> =
        sqlx::query_scalar("SELECT raw->>'avatarUri' FROM profiles WHERE user_id=$1 FOR UPDATE")
            .bind(&principal.uid)
            .fetch_one(&mut *tx)
            .await?;
    let photo_changed =
        previous.as_deref() != input.profile.get("avatarUri").and_then(Value::as_str);
    let current_revision: i64 =
        sqlx::query_scalar("SELECT revision FROM profiles WHERE user_id=$1")
            .bind(&principal.uid)
            .fetch_one(&mut *tx)
            .await?;
    if current_revision != input.revision {
        return Err(ApiError::new(
            "aborted",
            "โปรไฟล์เปลี่ยนแล้ว กรุณาโหลดใหม่ก่อนบันทึก",
        ));
    }
    if previous.is_some() && photo_changed {
        return Err(ApiError::new(
            "failed-precondition",
            "ต้องยืนยันรูปหลักใหม่ให้ผ่านก่อนเปลี่ยนรูปโปรไฟล์",
        ));
    }
    if photo_changed {
        crate::identity::revoke_in(
            &mut tx,
            &principal.uid,
            "PHOTO_CHANGED",
            ("user", Some(&principal.uid)),
        )
        .await?;
    }
    let row=sqlx::query("UPDATE profiles SET raw=$2 || jsonb_strip_nulls(jsonb_build_object('isFaceVerified',raw->'isFaceVerified',
            'faceVerificationStatus',raw->'faceVerificationStatus','faceMatchScore',raw->'faceMatchScore')),is_new=NOT($2 ? 'name' AND $2 ? 'age'),revision=revision+1,updated_at=now() WHERE user_id=$1 AND revision=$3 RETURNING revision")
        .bind(&principal.uid).bind(&input.profile).bind(input.revision).fetch_optional(&mut *tx).await?
        .ok_or_else(||ApiError::new("aborted","โปรไฟล์เปลี่ยนแล้ว กรุณาโหลดใหม่ก่อนบันทึก"))?;
    tx.commit().await?;
    if photo_changed {
        if let Some(services) = state.identity.clone() {
            if crate::identity::purge_snapshots(
                &state.db,
                services.store.as_ref(),
                Some(&principal.uid),
            )
            .await
            .is_err()
            {
                tracing::warn!("verification snapshot purge deferred");
            }
        }
    }
    Ok(Json(json!({"revision":row.get::<i64,_>("revision")})))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Visibility {
    pub mode: String,
    pub discoverable: bool,
}
pub async fn visibility(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<Visibility>,
) -> Result<Json<Value>, ApiError> {
    let principal = authenticate(&state, &headers).await?;
    if !["public", "incognito", "hidden"].contains(&input.mode.as_str()) {
        return Err(ApiError::invalid("รูปแบบการแสดงโปรไฟล์ไม่ถูกต้อง"));
    }
    let mut tx = state.db.begin().await?;
    crate::auth::lock_business_session(&mut tx, &headers, &principal.uid).await?;
    sqlx::query("SELECT user_id FROM profiles WHERE user_id=$1 FOR UPDATE")
        .bind(&principal.uid)
        .fetch_one(&mut *tx)
        .await?;
    let plus_config = policy::load_plus_features_config_conn(&mut tx).await;
    let record = sqlx::query_scalar::<_, Value>(
        "SELECT record FROM entitlements WHERE user_id=$1 FOR SHARE",
    )
    .bind(&principal.uid)
    .fetch_optional(&mut *tx)
    .await?;
    if input.mode == "incognito"
        && !policy::has_configured_plan_feature(
            record.as_ref(),
            Some(&plus_config),
            "incognito",
            chrono::Utc::now().timestamp_millis(),
        )
    {
        return Err(ApiError::plus_required("incognito"));
    }
    sqlx::query("UPDATE profiles SET visibility=$2,discoverable=$3,revision=revision+1,updated_at=now() WHERE user_id=$1")
        .bind(&principal.uid).bind(&input.mode).bind(input.discoverable).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(
        json!({"mode":input.mode,"discoverable":input.discoverable}),
    ))
}

pub async fn block(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let principal = authenticate(&state, &headers).await?;
    if id == principal.uid
        || id.is_empty()
        || id.chars().count() > 128
        || id.chars().any(char::is_control)
    {
        return Err(ApiError::invalid("ผู้ใช้ไม่ถูกต้อง"));
    }
    crate::throttle(&state.db, "blocks", &principal.uid, 30).await?;
    let mut tx = state.db.begin().await?;
    crate::matching::lock_pair(&mut tx, &principal.uid, &id).await?;
    crate::auth::lock_business_session(&mut tx, &headers, &principal.uid).await?;
    let exists = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM accounts WHERE id=$1 AND deleted_at IS NULL)",
    )
    .bind(&id)
    .fetch_one(&mut *tx)
    .await?;
    if !exists {
        return Err(ApiError::new("not-found", "ไม่พบผู้ใช้"));
    }
    sqlx::query("INSERT INTO blocks(actor_id,target_id) VALUES($1,$2) ON CONFLICT DO NOTHING")
        .bind(&principal.uid)
        .bind(&id)
        .execute(&mut *tx)
        .await?;
    // Same transaction as the block row, so both carry the same now().
    crate::matching::close_for_block(&mut tx, &principal.uid, &id).await?;
    tx.commit().await?;
    Ok(Json(json!({"blocked":true})))
}
pub async fn unblock(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let principal = authenticate(&state, &headers).await?;
    if id == principal.uid
        || id.is_empty()
        || id.chars().count() > 128
        || id.chars().any(char::is_control)
    {
        return Err(ApiError::invalid("ผู้ใช้ไม่ถูกต้อง"));
    }
    crate::throttle(&state.db, "blocks", &principal.uid, 30).await?;
    let mut tx = state.db.begin().await?;
    crate::matching::lock_pair(&mut tx, &principal.uid, &id).await?;
    crate::auth::lock_business_session(&mut tx, &headers, &principal.uid).await?;
    let blocked_at: Option<chrono::DateTime<chrono::Utc>> = sqlx::query_scalar(
        "DELETE FROM blocks WHERE actor_id=$1 AND target_id=$2 RETURNING created_at",
    )
    .bind(&principal.uid)
    .bind(&id)
    .fetch_optional(&mut *tx)
    .await?;
    let reopened = match blocked_at {
        Some(at) => crate::matching::reopen_after_unblock(&mut tx, &principal.uid, &id, at).await?,
        None => {
            sqlx::query("DELETE FROM decisions WHERE status='removed' AND ((actor_id=$1 AND target_id=$2) OR (actor_id=$2 AND target_id=$1))")
                .bind(&principal.uid)
                .bind(&id)
                .execute(&mut *tx)
                .await?;
            false
        }
    };
    tx.commit().await?;
    Ok(Json(json!({"blocked":false,"chatRestored":reopened})))
}
pub async fn membership(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let principal = authenticate(&state, &headers).await?;
    let record = sqlx::query_scalar::<_, Value>("SELECT record FROM entitlements WHERE user_id=$1")
        .bind(&principal.uid)
        .fetch_optional(&state.db)
        .await?;
    let plus_config = policy::load_plus_features_config(&state.db).await;
    let now = chrono::Utc::now().timestamp_millis();
    Ok(Json(
        json!({"plan":if policy::is_plus_active(record.as_ref(),now){"plus"}else{"free"},"features":{
        "advancedFilters":policy::has_configured_plan_feature(record.as_ref(),Some(&plus_config),"advancedFilters",now),
        "incognito":policy::has_configured_plan_feature(record.as_ref(),Some(&plus_config),"incognito",now)}}),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn existing_admin_metadata_does_not_block_profile_edits() {
        let current = json!({"name":"Before","age":21,"isFaceVerified":true,
            "faceVerificationStatus":"verified","faceMatchScore":99});
        let mut edited = current.clone();
        edited["name"] = json!("After");
        edited["interests"] = json!(["reading"]);
        assert!(validate_profile(&edited).is_err());
        assert!(validate_profile_update(&edited, &current).is_ok());
        assert!(validate_profile_patch_keys(json!({"name":"After"}).as_object().unwrap()).is_ok());
        for field in ["isFaceVerified", "faceVerificationStatus", "faceMatchScore", "role", "unknown"] {
            for value in [Value::Null, json!(true), json!(false)] {
                assert!(validate_profile_patch_keys(json!({field:value}).as_object().unwrap()).is_err());
            }
        }
        edited["isFaceVerified"] = json!(false);
        assert!(validate_profile_update(&edited, &current).is_err());
        assert!(validate_profile_update(&json!({"age":17}), &json!({})).is_err());
    }
    #[test]
    fn legacy_stored_keys_do_not_block_unrelated_edits() {
        let current = json!({"name":"Before","age":21,"photoURL":"https://x/y.jpg",
            "updatedAt":123,"isDiscoverable":true,"lastActiveAt":456,"avatarUri":"https://x/a.jpg"});
        let mut gallery_edit = current.clone();
        gallery_edit["gallery"] = json!(["https://x/g.jpg"]);
        assert!(validate_profile(&gallery_edit).is_err());
        assert!(validate_profile_update(&gallery_edit, &current).is_ok());
        let mut name_edit = current.clone();
        name_edit["name"] = json!("After");
        assert!(validate_profile_update(&name_edit, &current).is_ok());
        let mut unknown_edit = current.clone();
        unknown_edit["unknown"] = json!(true);
        assert!(validate_profile_update(&unknown_edit, &current).is_err());
    }
    #[test]
    fn server_flags_cannot_be_written() {
        for field in [
            "isFaceVerified",
            "role",
            "isAdmin",
            "emailVerified",
            "entitlements",
            "encryptionDevices",
        ] {
            assert!(validate_profile(&json!({field:true})).is_err());
        }
        assert!(
            validate_profile(&json!({"name":"A","age":21,"privacy":{"showLocation":false}}))
                .is_ok()
        );
        assert!(validate_profile(&json!({"age":17})).is_err());
        assert!(validate_profile(&json!({"privacy":{"showAge":"false"}})).is_err());
        assert!(validate_profile(&json!({"privacy":{"showLocation":{"hidden":true}}})).is_err());
    }
    #[test]
    fn interest_cards_are_bounded() {
        assert!(validate_profile(&json!({"interestCards":{"eating":["หมูกระทะ"],"games":[]}})).is_ok());
        assert!(validate_profile(&json!({"interestCards":{"unknown":["x"]}})).is_err());
        assert!(validate_profile(&json!({"interestCards":{"eating":"หมูกระทะ"}})).is_err());
        assert!(validate_profile(&json!({"interestCards":{"eating":["a","b","c","d","e","f"]}})).is_err());
        assert!(validate_profile(&json!({"interestCards":{"eating":["   "]}})).is_err());
        let media = json!({"id":"music:1","category":"music","title":"Dance","subtitle":"Bodyslam","imageUrl":"https://img.example/a.jpg","previewUrl":"https://a.example/p.m4a"});
        assert!(validate_profile(&json!({"interestCards":{"artist":[media.clone(), "Billkin"]}})).is_ok());
        assert!(validate_profile(&json!({"interestCards":{"artist":[{"id":"x","category":"unknown","title":"A"}]}})).is_err());
        assert!(validate_profile(&json!({"interestCards":{"artist":[{"id":"x","category":"music","title":"A","imageUrl":"javascript:alert(1)"}]}})).is_err());
        assert!(validate_profile(&json!({"interestCards":{"artist":[{"category":"music","title":"A"}]}})).is_err());
        assert!(validate_profile(&json!({"interestCards":["eating"]})).is_err());
    }
}
