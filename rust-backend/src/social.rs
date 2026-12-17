//! Profile, likes, blocks, reports and small read-only services that the
//! legacy app reached through Firestore documents or simple callables.
use axum::{http::HeaderMap, Json};
use chrono::Utc;
use serde_json::{json, Map, Value};
use sqlx::Row;

use crate::{auth, error::ApiError, events, policy, profiles, projection, AppState};

fn ms(row: &sqlx::postgres::PgRow, column: &str) -> Value {
    row.try_get::<Option<i64>, _>(column)
        .ok()
        .flatten()
        .map(Value::from)
        .unwrap_or(Value::Null)
}

/// The signed-in user's own record in the shape of the legacy `users/{uid}`.
pub async fn my_profile(
    state: &AppState,
    headers: &HeaderMap,
    _: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    let row = sqlx::query(
        "SELECT p.raw,p.revision,p.face_verified,p.discoverable,p.is_new,p.visibility,a.email,a.role,
            (extract(epoch FROM p.updated_at)*1000)::bigint AS updated_ms,(extract(epoch FROM a.created_at)*1000)::bigint AS created_ms
         FROM profiles p JOIN accounts a ON a.id=p.user_id WHERE p.user_id=$1",
    )
    .bind(&user.uid)
    .fetch_optional(&state.db)
    .await?;
    let Some(row) = row else {
        return Ok(json!({"profile":null}));
    };
    let mut profile: Value = row.get("raw");
    if !profile.is_object() {
        profile = json!({});
    }
    let role = row.get::<String, _>("role");
    let email = row.get::<String, _>("email");
    let is_super = crate::admin::is_super_admin(&email, true) || crate::admin::is_super_admin(&user.email, user.email_verified);
    let is_admin = role == "admin" || is_super;
    let face_verified = row.get::<bool, _>("face_verified") || is_admin;
    for (key, value) in [
        ("id", json!(user.uid)),
        ("email", json!(email)),
        ("isFaceVerified", json!(face_verified)),
        ("isDiscoverable", json!(row.get::<bool, _>("discoverable"))),
        ("isNewUser", json!(row.get::<bool, _>("is_new"))),
        ("visibilityMode", json!(row.get::<String, _>("visibility"))),
        ("role", json!(if is_admin { "admin" } else { &role })),
        ("isAdmin", json!(is_admin)),
        ("isAdminVerified", json!(is_admin)),
        ("updatedAt", ms(&row, "updated_ms")),
        ("createdAt", ms(&row, "created_ms")),
    ] {
        profile[key] = value;
    }
    Ok(json!({
        "profile": profile,
        "revision": row.get::<i64,_>("revision"),
        "role": if is_admin { "admin" } else { &role },
        "isAdmin": is_admin
    }))
}

/// Merge-patch of the caller's profile (`null` removes a field). Validation,
/// photo ownership and face-badge revocation apply to the merged result.
pub async fn save_profile(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate(state, headers).await?;
    crate::throttle(&state.db, "profile", &user.uid, 60).await?;
    let is_admin = user.role == "admin"
        || crate::admin::is_super_admin(&user.email, user.email_verified);
    let patch = data["patch"]
        .as_object()
        .ok_or_else(|| ApiError::invalid("ข้อมูลโปรไฟล์ไม่ถูกต้อง"))?
        .clone();
    profiles::validate_profile_patch_keys(&patch)?;
    let discoverable = data["isDiscoverable"].as_bool();
    let notifications_changed = patch.contains_key("notificationsEnabled");
    let mut tx = state.db.begin().await?;
    auth::lock_business_session(&mut tx, headers, &user.uid).await?;
    let profile_row = sqlx::query("SELECT raw, face_verified FROM profiles WHERE user_id=$1 FOR UPDATE")
        .bind(&user.uid)
        .fetch_one(&mut *tx)
        .await?;
    let current: Value = profile_row.get("raw");
    let mut merged = current.as_object().cloned().unwrap_or_default();
    for (key, value) in patch {
        if value.is_null() {
            merged.remove(&key);
        } else {
            merged.insert(key, value);
        }
    }
    if (merged.contains_key("latitude") || merged.contains_key("longitude"))
        && (current.get("latitude") != merged.get("latitude")
            || current.get("longitude") != merged.get("longitude"))
    {
        merged.insert(
            "locationUpdatedAt".into(),
            json!(Utc::now().timestamp_millis()),
        );
    }
    let previous_avatar = current.get("avatarUri").and_then(Value::as_str);
    // Only the main photo this save leaves in place may not repeat in the
    // gallery. Comparing with the old one deleted it on a swap, where the
    // old main photo moves into the gallery.
    let mut merged = Value::Object(merged);
    crate::media_sign::canonicalize_profile_media_fields(&mut merged);
    let kept_avatar = merged
        .get("avatarUri")
        .and_then(Value::as_str)
        .map(str::to_owned);
    if let Some(gallery) = merged.get_mut("gallery").and_then(Value::as_array_mut) {
        let mut seen: Vec<String> = Vec::with_capacity(gallery.len());
        gallery.retain(|value| {
            let Some(url) = value.as_str() else {
                return true;
            };
            if kept_avatar
                .as_deref()
                .is_some_and(|avatar| crate::media::same_profile_url(avatar, url))
                || seen
                    .iter()
                    .any(|old| crate::media::same_profile_url(old, url))
            {
                return false;
            }
            seen.push(url.to_owned());
            true
        });
    }
    profiles::validate_profile_update(&merged, &current)?;
    if let Some(faculty) = merged
        .get("faculty")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
    {
        if current.get("faculty").and_then(Value::as_str) != Some(faculty) {
            crate::education::validate_faculty(&user.email, faculty)?;
        }
    }
    if merged.get("campusId") != current.get("campusId") {
        if let Some(campus) = merged.get("campusId") {
            if !campus
                .as_str()
                .is_some_and(|id| crate::campus::belongs(&user.email, id))
            {
                return Err(ApiError::invalid("วิทยาเขตนี้ไม่ใช่ของมหาวิทยาลัยคุณ"));
            }
        }
    }
    if let Some(selected) = merged.pointer("/matchingPreferences/university").and_then(Value::as_str).filter(|s| *s != "own") {
        let previous_university: Option<&str> = current.pointer("/matchingPreferences/university").and_then(Value::as_str);
        let plus_config = policy::load_plus_features_config_conn(&mut tx).await;
        let record = sqlx::query_scalar::<_, Value>("SELECT record FROM entitlements WHERE user_id=$1 FOR SHARE")
            .bind(&user.uid)
            .fetch_optional(&mut *tx)
            .await?;
        let now_ms = Utc::now().timestamp_millis();
        let passport_enabled = policy::is_plus_feature_enabled_in_config(Some(&plus_config), "campusPassport")
            || policy::is_plus_feature_enabled_in_config(Some(&plus_config), "advancedFilters");
        let has_passport = passport_enabled && (is_admin
            || policy::has_configured_plan_feature(record.as_ref(), Some(&plus_config), "campusPassport", now_ms)
            || policy::has_configured_plan_feature(record.as_ref(), Some(&plus_config), "advancedFilters", now_ms));
        if previous_university != Some(selected) && selected != crate::education::id(&user.email) && !has_passport {
            return Err(ApiError::plus_required("campusPassport"));
        }
        if selected != "all" && !crate::education::known(selected) {
            return Err(ApiError::invalid("มหาวิทยาลัยไม่ถูกต้อง"));
        }
    }
    // New photos must be ones this server stored for the caller. Photos
    // already on the profile, main photo included, stay valid when they
    // change place: an imported avatar can move into the gallery and an
    // imported gallery photo can become the main photo.
    let on_profile: Vec<&str> = current["gallery"]
        .as_array()
        .map(|g| g.iter().filter_map(Value::as_str).collect::<Vec<_>>())
        .unwrap_or_default()
        .into_iter()
        .chain(previous_avatar)
        .collect();
    let already_saved = |url: &str| {
        on_profile
            .iter()
            .any(|old| crate::media::same_profile_url(old, url))
    };
    let next_avatar = merged.get("avatarUri").and_then(Value::as_str);
    if let Some(next) = next_avatar.filter(|next| Some(*next) != previous_avatar) {
        if !already_saved(next) && !crate::media::owned_profile_url(state, next, &user.uid) {
            return Err(ApiError::invalid("รูปโปรไฟล์นี้ไม่ตรงกับบัญชีปัจจุบัน กรุณาเลือกรูปใหม่"));
        }
    }
    if let Some(gallery) = merged["gallery"].as_array() {
        if gallery.len() > crate::media::MAX_GALLERY_PHOTOS {
            return Err(ApiError::invalid("แกลเลอรีมีรูปได้สูงสุด 8 รูป"));
        }
        for value in gallery {
            let Some(url) = value.as_str() else {
                return Err(ApiError::invalid("รูปในแกลเลอรีไม่ถูกต้อง"));
            };
            if !already_saved(url) && !crate::media::owned_profile_url(state, url, &user.uid) {
                return Err(ApiError::invalid("รูปในแกลเลอรีไม่ถูกต้อง"));
            }
        }
    }
    let photo_changed = match (previous_avatar, next_avatar) {
        (Some(previous), Some(next)) => !crate::media::same_profile_url(previous, next),
        (None, None) => false,
        _ => true,
    };
    let is_user_mode = merged.get("role").and_then(Value::as_str) == Some("user")
        || merged.get("isAdmin").and_then(Value::as_bool) == Some(false)
        || current.get("role").and_then(Value::as_str) == Some("user")
        || current.get("isAdmin").and_then(Value::as_bool) == Some(false);

    let may_change_photo = is_admin && !is_user_mode;

    if !may_change_photo
        && previous_avatar.is_some()
        && (photo_changed || current["avatarRevision"] != merged["avatarRevision"])
    {
        return Err(ApiError::new(
            "failed-precondition",
            "ต้องยืนยันรูปหลักใหม่ให้ผ่านก่อนเปลี่ยนรูปโปรไฟล์",
        ));
    }
    if photo_changed && !may_change_photo {
        crate::identity::revoke_in(
            &mut tx,
            &user.uid,
            "PHOTO_CHANGED",
            ("user", Some(&user.uid)),
        )
        .await?;
    }
    let revision: i64 = sqlx::query_scalar(
        "UPDATE profiles SET raw=$2,is_new=NOT($2 ? 'name' AND $2 ? 'age'),
         discoverable=COALESCE($3, CASE WHEN ($2 ? 'name' AND $2 ? 'age') AND is_new THEN true ELSE discoverable END),
         revision=revision+1,updated_at=now() WHERE user_id=$1 RETURNING revision",
    )
    .bind(&user.uid)
    .bind(&merged)
    .bind(discoverable)
    .fetch_one(&mut *tx)
    .await?;
    if photo_changed && may_change_photo {
        // Admin or verified gallery swap photo changes bypass liveness, remain server-authoritative,
        // and are recorded as verified rather than revoking the user badge.
        sqlx::query(
            "UPDATE profiles
             SET face_verified=true,
                 raw=COALESCE(raw, '{}'::jsonb) ||
                     jsonb_build_object('isFaceVerified', true, 'faceVerificationStatus', 'verified'),
                 updated_at=now()
             WHERE user_id=$1",
        )
        .bind(&user.uid)
        .execute(&mut *tx)
        .await?;
        sqlx::query(
            "INSERT INTO user_photo_verifications(
                user_id, verified_reference_source, status, method, policy_version,
                verified_at, revoked_at, revoke_reason, updated_at
             )
             VALUES($1,$2,'VERIFIED','HUMAN_REVIEW','ADMIN_BYPASS',now(),NULL,NULL,now())
             ON CONFLICT(user_id) DO UPDATE SET
                verified_reference_source=excluded.verified_reference_source,
                status='VERIFIED',
                method='HUMAN_REVIEW',
                policy_version='ADMIN_BYPASS',
                verified_at=now(),
                revoked_at=NULL,
                revoke_reason=NULL,
                updated_at=now()",
        )
        .bind(&user.uid)
        .bind(next_avatar)
        .execute(&mut *tx)
        .await?;
    }
    // Matched peers refresh the conversation card.
    if let Some(enabled) = merged
        .get("notificationsEnabled")
        .and_then(Value::as_bool)
        .filter(|_| notifications_changed)
    {
        sqlx::query("INSERT INTO user_app_settings(user_id,settings) VALUES($1,jsonb_build_object('notifications',jsonb_build_object('push',$2::boolean)))
            ON CONFLICT(user_id) DO UPDATE SET settings=user_app_settings.settings || jsonb_build_object('notifications',
            COALESCE(user_app_settings.settings->'notifications','{}'::jsonb) || jsonb_build_object('push',$2::boolean)),
            revision=user_app_settings.revision+1,updated_at=now()")
            .bind(&user.uid).bind(enabled).execute(&mut *tx).await?;
        events::publish_one(&mut tx, &user.uid, "preferences", Some(&user.uid)).await?;
    }
    let peers: Vec<String> = sqlx::query_scalar(
        "SELECT CASE WHEN member_a=$1 THEN member_b ELSE member_a END FROM conversations WHERE (member_a=$1 OR member_b=$1) AND active",
    )
    .bind(&user.uid)
    .fetch_all(&mut *tx)
    .await?;
    let mut users: Vec<&str> = peers.iter().map(String::as_str).collect();
    users.push(&user.uid);
    events::publish(&mut tx, &users, "profile", Some(&user.uid)).await?;
    tx.commit().await?;
    if photo_changed {
        if let Some(services) = state.identity.clone() {
            if crate::identity::purge_snapshots(&state.db, services.store.as_ref(), Some(&user.uid))
                .await
                .is_err()
            {
                tracing::warn!("verification snapshot purge deferred");
            }
        }
    }
    Ok(json!({"revision":revision}))
}

/// Legacy `setProfileVisibility` (mode only; discoverable is unchanged).
pub async fn set_visibility(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate(state, headers).await?;
    let mode = data["mode"].as_str().unwrap_or_default().to_owned();
    let discoverable: bool =
        sqlx::query_scalar("SELECT discoverable FROM profiles WHERE user_id=$1")
            .bind(&user.uid)
            .fetch_one(&state.db)
            .await?;
    let Json(result) = profiles::visibility(
        axum::extract::State(state.clone()),
        headers.clone(),
        Json(profiles::Visibility {
            mode,
            discoverable: data["isDiscoverable"].as_bool().unwrap_or(discoverable),
        }),
    )
    .await?;
    let mut tx = state.db.begin().await?;
    events::publish_one(&mut tx, &user.uid, "profile", Some(&user.uid)).await?;
    tx.commit().await?;
    Ok(json!({"mode":result["mode"]}))
}

pub async fn activate_boost(
    state: &AppState,
    headers: &HeaderMap,
    _: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate(state, headers).await?;
    let now = Utc::now().timestamp_millis();
    let plus_config = policy::load_plus_features_config(&state.db).await;
    if !policy::is_plus_feature_enabled_in_config(Some(&plus_config), "profileBoost") {
        return Err(ApiError::new(
            "failed-precondition",
            "สิทธิ์ Boost โปรไฟล์ถูกปิดใช้งานชั่วคราวโดยผู้ดูแลระบบ",
        ));
    }
    let entitlement: Option<Value> =
        sqlx::query_scalar("SELECT record FROM entitlements WHERE user_id=$1")
            .bind(&user.uid)
            .fetch_optional(&state.db)
            .await?;
    let is_admin = user.role == "admin" || crate::admin::is_super_admin(&user.email, user.email_verified);
    if !is_admin && !policy::has_configured_plan_feature(entitlement.as_ref(), Some(&plus_config), "profileBoost", now) {
        return Err(ApiError::plus_required("profileBoost"));
    }
    let mut tx = state.db.begin().await?;
    let raw: Value = sqlx::query_scalar("SELECT raw FROM profiles WHERE user_id=$1 FOR UPDATE")
        .bind(&user.uid)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| ApiError::new("not-found", "ไม่พบโปรไฟล์"))?;

    let current_boost_until = raw.get("boostUntil").and_then(Value::as_i64).unwrap_or(0);
    if current_boost_until > now {
        let hours_left = (((current_boost_until - now) as f64) / 3_600_000.0).ceil().max(1.0) as i64;
        return Err(ApiError::invalid(format!(
            "โปรไฟล์ของคุณกำลัง Boost อยู่แล้ว (ใช้งานได้อีก {hours_left} ชั่วโมง)"
        )));
    }
    let last_boost = raw.get("lastBoostAt").and_then(Value::as_i64).unwrap_or(0);
    const WEEK_MS: i64 = 7 * 86_400_000;
    if last_boost > 0 && (now - last_boost) < WEEK_MS {
        let days_left = (((WEEK_MS - (now - last_boost)) as f64) / 86_400_000.0).ceil().max(1.0) as i64;
        return Err(ApiError::invalid(format!(
            "คุณใช้สิทธิ์ Boost สัปดาห์นี้ไปแล้ว (1 วัน/สัปดาห์) ใช้ได้อีกครั้งใน {days_left} วัน"
        )));
    }

    let boost_until = now + 24 * 3_600_000;
    let next_boost_at = now + WEEK_MS;
    let mut updated_raw = raw.clone();
    updated_raw["boostUntil"] = json!(boost_until);
    updated_raw["lastBoostAt"] = json!(now);

    sqlx::query("UPDATE profiles SET raw=$1, updated_at=now() WHERE user_id=$2")
        .bind(&updated_raw)
        .bind(&user.uid)
        .execute(&mut *tx)
        .await?;
    events::publish_one(&mut tx, &user.uid, "profile", Some(&user.uid)).await?;
    tx.commit().await?;

    Ok(json!({
        "success": true,
        "boostUntil": boost_until,
        "lastBoostAt": now,
        "nextBoostAt": next_boost_at,
        "durationHours": 24,
        "cooldownDays": 7
    }))
}

pub async fn visibility_state(
    state: &AppState,
    headers: &HeaderMap,
    _: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    let row = sqlx::query("SELECT visibility,discoverable FROM profiles WHERE user_id=$1")
        .bind(&user.uid)
        .fetch_one(&state.db)
        .await?;
    Ok(
        json!({"mode":row.get::<String,_>("visibility"),"isDiscoverable":row.get::<bool,_>("discoverable")}),
    )
}

const PAGE: i64 = 20;

/// Pending likes whose profiles the viewer is allowed to open. A raw decision
/// count includes unverified, hidden and blocked accounts, which the app then
/// showed as a profile that never arrives.
async fn viewable_pending_count(state: &AppState, uid: &str) -> Result<i64, ApiError> {
    let now = Utc::now().timestamp_millis();
    let rows = sqlx::query(
        "SELECT p.user_id,p.discoverable,p.is_new,p.face_verified,p.visibility,e.record AS entitlement,
           EXISTS(SELECT 1 FROM blocks b WHERE (b.actor_id=$1 AND b.target_id=p.user_id) OR (b.actor_id=p.user_id AND b.target_id=$1)) AS blocked,
           ((EXISTS(SELECT 1 FROM decisions d2 WHERE ((d2.actor_id=$1 AND d2.target_id=p.user_id) OR (d2.actor_id=p.user_id AND d2.target_id=$1)) AND d2.kind='like' AND d2.status='accepted')
             OR EXISTS(SELECT 1 FROM conversations c WHERE c.active AND ((c.member_a=$1 AND c.member_b=p.user_id) OR (c.member_a=p.user_id AND c.member_b=$1))))
             AND NOT EXISTS(SELECT 1 FROM decisions d3 WHERE ((d3.actor_id=$1 AND d3.target_id=p.user_id) OR (d3.actor_id=p.user_id AND d3.target_id=$1)) AND d3.status IN ('removed','rejected'))) AS matched
         FROM decisions d
         JOIN accounts a ON a.id=d.actor_id
         JOIN profiles p ON p.user_id=d.actor_id
         LEFT JOIN entitlements e ON e.user_id=p.user_id
         WHERE d.target_id=$1 AND d.kind='like' AND d.status='pending'
           AND NOT a.suspended AND a.deleted_at IS NULL AND a.email_verified",
    )
    .bind(uid)
    .fetch_all(&state.db)
    .await?;
    let count = rows
        .iter()
        .filter(|row| {
            let owner_id: String = row.get("user_id");
            let visibility: String = row.get("visibility");
            let entitlement: Option<Value> = row.get("entitlement");
            policy::can_view_profile(
                uid,
                &owner_id,
                &policy::ViewCheck {
                    owner_exists: true,
                    owner_discoverable: row.get("discoverable"),
                    owner_is_new: row.get("is_new"),
                    owner_face_verified: row.get("face_verified"),
                    blocked: row.get("blocked"),
                    matched: row.get("matched"),
                    owner_liked_viewer: true,
                    visibility_mode: Some(visibility.as_str()),
                    owner_entitlement: entitlement.as_ref(),
                    now_ms: now,
                },
            )
        })
        .count();
    Ok(count as i64)
}

/// Legacy `getIncomingLikeSummary`: free plans see a count only.
pub async fn incoming_likes(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate(state, headers).await?;
    let now = Utc::now().timestamp_millis();
    let pending: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM decisions d JOIN accounts a ON a.id=d.actor_id WHERE d.target_id=$1 AND d.kind IN ('like', 'super_like') AND d.status='pending'
           AND NOT a.suspended AND a.deleted_at IS NULL",
    )
    .bind(&user.uid)
    .fetch_one(&state.db)
    .await?;
    let plus_config = policy::load_plus_features_config(&state.db).await;
    let entitlement: Option<Value> =
        sqlx::query_scalar("SELECT record FROM entitlements WHERE user_id=$1")
            .bind(&user.uid)
            .fetch_optional(&state.db)
            .await?;
    let none = json!({"pendingCount":pending,"pendingLikes":[],"identitiesAvailable":false,"hasMore":false,"nextCursor":null});
    if !policy::has_configured_plan_feature(
        entitlement.as_ref(),
        Some(&plus_config),
        "incomingLikeProfiles",
        now,
    ) {
        return Ok(none);
    }
    let before: Option<i64> = match data["cursor"].as_str() {
        Some(cursor) => Some(
            cursor
                .strip_prefix("s")
                .and_then(|n| n.parse().ok())
                .filter(|n: &i64| *n > 0)
                .ok_or_else(|| ApiError::invalid("หน้ารายการไม่ถูกต้อง"))?,
        ),
        None => None,
    };
    let rows = sqlx::query(
        "SELECT actor_id,kind,message,sequence,(extract(epoch FROM created_at)*1000)::bigint AS created_ms FROM decisions
         WHERE target_id=$1 AND kind IN ('like', 'super_like') AND status='pending' AND ($2::bigint IS NULL OR sequence<$2)
         ORDER BY sequence DESC LIMIT $3",
    )
    .bind(&user.uid)
    .bind(before)
    .bind(PAGE)
    .fetch_all(&state.db)
    .await?;
    let ids: Vec<String> = rows.iter().map(|r| r.get("actor_id")).collect();
    let profiles = crate::discovery::resolve_visible_profiles(state, &user.uid, ids).await?;
    let by_id: Map<String, Value> = profiles
        .into_iter()
        .filter_map(|p| Some((p["id"].as_str()?.to_owned(), p)))
        .collect();
    let latest: Option<Value> =
        sqlx::query_scalar("SELECT record FROM entitlements WHERE user_id=$1")
            .bind(&user.uid)
            .fetch_optional(&state.db)
            .await?;
    if !policy::has_configured_plan_feature(
        latest.as_ref(),
        Some(&plus_config),
        "incomingLikeProfiles",
        Utc::now().timestamp_millis(),
    ) {
        return Ok(none);
    }
    let likes: Vec<Value> = rows
        .iter()
        .filter_map(|row| {
            let actor: String = row.get("actor_id");
            let profile = by_id.get(&actor)?.clone();
            Some(json!({"decisionId":format!("{actor}_{}", user.uid),"profile":profile,
                "isSuperLike": row.get::<String,_>("kind") == "super_like",
                "likeMessage":row.get::<String,_>("message"),"createdAt":row.get::<i64,_>("created_ms")}))
        })
        .collect();
    let has_more = rows.len() as i64 == PAGE;
    let next = if has_more {
        rows.last()
            .map(|r| format!("s{}", r.get::<i64, _>("sequence")))
    } else {
        None
    };
    // A short first page already contains every pending like, after the
    // visibility filter. Longer lists need the same filter over the whole set.
    let pending_count = if before.is_none() && !has_more {
        likes.len() as i64
    } else {
        viewable_pending_count(state, &user.uid).await?
    };
    Ok(
        json!({"pendingCount":pending_count,"identitiesAvailable":true,"pendingLikes":likes,"hasMore":has_more,"nextCursor":next}),
    )
}

fn decision_json(row: &sqlx::postgres::PgRow) -> Value {
    let from: String = row.get("actor_id");
    let to: String = row.get("target_id");
    json!({
        "id": format!("{from}_{to}"), "decisionId": format!("{from}_{to}"), "fromUserId": from, "toUserId": to,
        "type": row.get::<String,_>("kind"), "status": row.get::<String,_>("status"),
        "likeMessage": row.get::<String,_>("message"), "lastActionId": row.get::<Option<uuid::Uuid>,_>("last_action_id").map(|u| u.to_string()),
        "createdAt": row.get::<i64,_>("created_ms"), "updatedAt": row.get::<i64,_>("updated_ms"),
    })
}
const DECISION: &str = "actor_id,target_id,kind,status,message,last_action_id,(extract(epoch FROM created_at)*1000)::bigint AS created_ms,(extract(epoch FROM updated_at)*1000)::bigint AS updated_ms";

/// Legacy `getMyDecisionState`.
pub async fn decision_state(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate(state, headers).await?;
    let outgoing = sqlx::query(&format!(
        "SELECT {DECISION} FROM decisions WHERE actor_id=$1 ORDER BY sequence DESC LIMIT 300"
    ))
    .bind(&user.uid)
    .fetch_all(&state.db)
    .await?;
    let accepted = sqlx::query(&format!("SELECT {DECISION} FROM decisions WHERE target_id=$1 AND kind='like' AND status='accepted' ORDER BY sequence DESC LIMIT 300"))
        .bind(&user.uid).fetch_all(&state.db).await?;
    let summary = incoming_likes(state, headers, data).await?;
    let mut incoming: Vec<Value> = accepted.iter().map(decision_json).collect();
    for like in summary["pendingLikes"]
        .as_array()
        .cloned()
        .unwrap_or_default()
    {
        incoming.push(json!({"id":like["decisionId"],"decisionId":like["decisionId"],"fromUserId":like["profile"]["id"],
            "toUserId":user.uid,"type":"like","status":"pending","likeMessage":like["likeMessage"],"createdAt":like["createdAt"],
            "profile":like["profile"]}));
    }
    let pending_profiles: Vec<Value> = summary["pendingLikes"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|l| l.get("profile").cloned())
                .collect()
        })
        .unwrap_or_default();
    let actions: i64 = sqlx::query_scalar(
        "SELECT COALESCE(max(sequence),0) FROM matching_history WHERE actor_id=$1",
    )
    .bind(&user.uid)
    .fetch_one(&state.db)
    .await?;
    let mut connection = state.db.acquire().await?;
    let skipped_profiles = crate::matching::skipped_profiles(&mut connection, &user.uid).await?;
    let rewound_profiles = crate::matching::restored_profiles(&mut connection, &user.uid).await?;
    let can_rewind: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM matching_history h JOIN decisions d ON d.actor_id=h.actor_id AND d.target_id=h.target_id AND d.last_action_id=h.action_id WHERE h.actor_id=$1 AND h.undoable AND d.kind='skip' AND d.status='pending')")
        .bind(&user.uid).fetch_one(&mut *connection).await?;
    Ok(json!({
        "incomingDecisions": incoming, "outgoingDecisions": outgoing.iter().map(decision_json).collect::<Vec<_>>(),
        "pendingCount": summary["pendingCount"], "pendingProfiles": pending_profiles, "discoveryActionCount": actions,
        "hasMorePending": summary["hasMore"], "nextPendingCursor": summary["nextCursor"],
        "rewoundProfiles": rewound_profiles,
        "skippedProfiles": skipped_profiles,
        "canRewind": can_rewind,
    }))
}

/// Legacy `getVisibleProfiles`.
pub async fn visible_profiles(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let ids: Vec<String> = data["userIds"]
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|v| v.as_str().map(str::to_owned))
        .collect();
    let mut unique = Vec::new();
    for id in ids {
        if !unique.contains(&id) {
            unique.push(id);
        }
    }
    let Json(result) = crate::discovery::visible(
        axum::extract::State(state.clone()),
        headers.clone(),
        Json(crate::discovery::VisibleRequest::new(unique)),
    )
    .await?;
    Ok(result)
}

pub async fn blocked(state: &AppState, headers: &HeaderMap, _: Value) -> Result<Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    let ids: Vec<String> = sqlx::query_scalar(
        "SELECT target_id FROM blocks WHERE actor_id=$1 ORDER BY created_at DESC",
    )
    .bind(&user.uid)
    .fetch_all(&state.db)
    .await?;
    Ok(json!({"userIds":ids}))
}

/// Display-only profile fields for accounts the caller has blocked. Blocked
/// accounts are excluded from discovery and chat lists, so the settings list
/// needs its own lookup; it returns an allowlist and never the raw record.
pub async fn blocked_profiles(state: &AppState, headers: &HeaderMap, _: Value) -> Result<Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    let rows = sqlx::query(
        "SELECT b.target_id, p.raw FROM blocks b
         LEFT JOIN profiles p ON p.user_id=b.target_id
         WHERE b.actor_id=$1 ORDER BY b.created_at DESC LIMIT 200",
    )
    .bind(&user.uid)
    .fetch_all(&state.db)
    .await?;
    let profiles: Vec<Value> = rows
        .iter()
        .map(|row| {
            let raw = row.get::<Option<Value>, _>("raw").unwrap_or_else(|| json!({}));
            let pick = |key: &str| raw.get(key).filter(|v| v.is_string()).cloned().unwrap_or(Value::Null);
            json!({
                "id": row.get::<String, _>("target_id"),
                "name": pick("name"),
                "nickname": pick("nickname"),
                "faculty": pick("faculty"),
                "avatarUri": pick("avatarUri"),
                "photoURL": pick("photoURL"),
                "avatarUrl": pick("avatarUrl"),
            })
        })
        .collect();
    Ok(json!({"profiles": profiles}))
}
/// Block; the block itself closes any match and hides the chat
/// (`matching::close_for_block`), and unblocking brings that chat back.
pub async fn block(state: &AppState, headers: &HeaderMap, data: Value) -> Result<Value, ApiError> {
    let target = data["targetUserId"].as_str().unwrap_or_default().to_owned();
    let _ = profiles::block(
        axum::extract::State(state.clone()),
        headers.clone(),
        axum::extract::Path(target.clone()),
    )
    .await?;
    let user = auth::authenticate_session(state, headers).await?;
    let mut tx = state.db.begin().await?;
    events::publish(&mut tx, &[&user.uid, &target], "blocks", None).await?;
    tx.commit().await?;
    Ok(json!({"blocked":true}))
}

pub async fn unblock(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let target = data["targetUserId"].as_str().unwrap_or_default().to_owned();
    let Json(result) = profiles::unblock(
        axum::extract::State(state.clone()),
        headers.clone(),
        axum::extract::Path(target.clone()),
    )
    .await?;
    let user = auth::authenticate_session(state, headers).await?;
    let mut tx = state.db.begin().await?;
    events::publish_one(&mut tx, &user.uid, "blocks", None).await?;
    tx.commit().await?;
    Ok(json!({"blocked":false,"chatRestored":result["chatRestored"].as_bool().unwrap_or(false)}))
}

fn short(data: &Value, key: &str, max: usize) -> Option<String> {
    data[key]
        .as_str()
        .map(|s| s.trim().chars().take(max).collect::<String>())
        .filter(|s| !s.is_empty())
}

pub async fn report(state: &AppState, headers: &HeaderMap, data: Value) -> Result<Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    crate::throttle(&state.db, "report", &user.uid, 10).await?;
    let reason = short(&data, "reason", 100)
        .ok_or_else(|| ApiError::invalid("กรุณาระบุข้อมูลการรายงานให้ครบถ้วน"))?;
    let reported =
        short(&data, "reportedUserId", 128).filter(|id| crate::chat::identifier(id, 128));
    let conversation =
        short(&data, "conversationId", 259).filter(|id| crate::chat::identifier(id, 259));
    let message = short(&data, "messageId", 128).filter(|id| crate::chat::identifier(id, 128));
    let mut tx = state.db.begin().await?;
    let reported = match reported {
        Some(id) => {
            sqlx::query_scalar::<_, String>("SELECT id FROM accounts WHERE id=$1")
                .bind(&id)
                .fetch_optional(&mut *tx)
                .await?
        }
        None => None,
    };
    let id: uuid::Uuid = sqlx::query_scalar(
        "INSERT INTO reports(reporter_id,reported_user_id,conversation_id,message_id,media_url,message_text,reason,details) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
    )
    .bind(&user.uid)
    .bind(reported)
    .bind(&conversation)
    .bind(&message)
    .bind(short(&data, "mediaUrl", 2048))
    .bind(short(&data, "messageText", 2000))
    .bind(reason)
    .bind(short(&data, "details", 2000).unwrap_or_default())
    .fetch_one(&mut *tx)
    .await?;
    if let (Some(conversation), Some(message)) = (&conversation, &message) {
        let member: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND user_id=$2)")
            .bind(conversation).bind(&user.uid).fetch_one(&mut *tx).await?;
        if member {
            sqlx::query("UPDATE encrypted_messages SET hidden_for=array_append(hidden_for,$3) WHERE conversation_id=$1 AND id=$2 AND NOT ($3=ANY(hidden_for))")
                .bind(conversation).bind(message).bind(&user.uid).execute(&mut *tx).await?;
            events::publish_one(&mut tx, &user.uid, "messages", Some(conversation)).await?;
        }
    }
    tx.commit().await?;
    Ok(json!({"success":true,"reportId":id}))
}

/// Places on the caller's own campus only (see `campus`), with that campus
/// and the other campuses of their institution for the picker.
pub async fn spots(state: &AppState, headers: &HeaderMap, _: Value) -> Result<Value, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    let campus = crate::campus::for_user(&state.db, &user.uid, &user.email).await?;
    let mut all = all_spots(state).await?;
    let spots: Vec<Value> = match campus {
        Some(campus) => all["spots"]
            .as_array_mut()
            .map(std::mem::take)
            .unwrap_or_default()
            .into_iter()
            .filter(|spot| campus.holds(spot))
            .collect(),
        None => Vec::new(),
    };
    Ok(json!({
        "spots": spots,
        "campus": campus.map(crate::campus::Campus::summary),
        "campuses": crate::campus::choices(&user.email),
    }))
}

/// Every place, for the admin console.
pub async fn all_spots(state: &AppState) -> Result<Value, ApiError> {
    // Count persisted uses, not client taps or hand-picked ratings. Cancelled
    // plans are excluded; identities and private schedules never leave the API.
    let rows = sqlx::query(
        "WITH uses AS (
            SELECT location->>'spotId' AS spot_id FROM parties
            WHERE location->>'kind'='campus' AND status<>'cancelled'
              AND created_at >= now()-interval '30 days'
            UNION ALL
            SELECT meetup->>'id' AS spot_id FROM appointments
            WHERE status='active' AND created_at >= now()-interval '30 days'
        ), counts AS (
            SELECT spot_id,count(*)::bigint AS uses FROM uses GROUP BY spot_id
        )
        SELECT s.id,s.data,coalesce(c.uses,0)::bigint AS usage_count
        FROM spots s LEFT JOIN counts c ON c.spot_id=s.id ORDER BY s.id LIMIT 1000",
    )
    .fetch_all(&state.db)
    .await?;
    Ok(json!({"spots": rows.iter().map(|r| {
        let mut spot: Value = r.get("data");
        spot["id"] = json!(r.get::<String,_>("id"));
        spot["usageCount30d"] = json!(r.get::<i64,_>("usage_count"));
        spot
    }).collect::<Vec<_>>()}))
}

/// Public remote configuration (legacy `app_config/{id}`).
pub async fn app_config(state: &AppState, _: &HeaderMap, data: Value) -> Result<Value, ApiError> {
    let id = data["id"]
        .as_str()
        .filter(|id| !id.is_empty() && id.len() <= 100)
        .unwrap_or("default");
    let config: Option<Value> = sqlx::query_scalar("SELECT data FROM app_config WHERE id=$1")
        .bind(id)
        .fetch_optional(&state.db)
        .await?;
    Ok(json!({"config":config}))
}

/// Legacy `getPeerDistances`: visible peers only, 1 km privacy floor.
pub async fn peer_distances(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let user = auth::authenticate(state, headers).await?;
    crate::throttle(&state.db, "peer-distances", &user.uid, 240).await?;
    let input_ids: Vec<String> = data["userIds"]
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|v| v.as_str().map(str::to_owned))
        .collect();
    let mut unique_ids = Vec::new();
    for id in input_ids {
        if !unique_ids.contains(&id) && id != user.uid {
            unique_ids.push(id);
        }
    }
    if unique_ids.is_empty() {
        return Ok(json!({"distances":{}}));
    }
    let profiles = crate::discovery::resolve_visible_profiles(state, &user.uid, unique_ids).await?;
    let ids: Vec<String> = profiles
        .iter()
        .filter_map(|p| p["id"].as_str().map(str::to_owned))
        .filter(|id| *id != user.uid)
        .collect();
    if ids.is_empty() {
        return Ok(json!({"distances":{}}));
    }
    let me: Value = sqlx::query_scalar("SELECT raw FROM profiles WHERE user_id=$1")
        .bind(&user.uid)
        .fetch_one(&state.db)
        .await?;
    let me = projection::visible_match_record(&me);
    let rows = sqlx::query("SELECT user_id,raw FROM profiles WHERE user_id=ANY($1)")
        .bind(&ids)
        .fetch_all(&state.db)
        .await?;
    let mut distances = Map::new();
    for row in rows {
        let peer = projection::visible_match_record(&row.get::<Value, _>("raw"));
        if let Some(km) = crate::distance::visible_distance_km(&me, &peer) {
            distances.insert(row.get("user_id"), json!(km));
        }
    }
    Ok(json!({"distances":distances}))
}

/// Legacy `reportAppVersion` answered "manual release required"; keep that
/// answer and record which versions are still in use.
pub async fn report_app_version(
    state: &AppState,
    _: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    if let (Some(platform), Some(version)) = (data["platform"].as_str(), data["version"].as_str()) {
        if ["android", "ios", "web"].contains(&platform)
            && version.len() <= 50
            && version
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
        {
            let _ = sqlx::query("INSERT INTO app_versions(platform,version) VALUES($1,$2) ON CONFLICT(platform,version) DO UPDATE SET reported_at=now()")
                .bind(platform).bind(version).execute(&state.db).await;
        }
    }
    Ok(json!({"success":false,"updated":false,"reason":"manual_release_required"}))
}
