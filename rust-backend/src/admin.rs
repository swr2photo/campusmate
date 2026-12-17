//! Admin console (legacy `adminConsole` callable, keyed by `op`) and role
//! switching. Admin rights come from `accounts.role` set by the server; the
//! super-admin address may grant/revoke roles. Every change is audited.
use axum::http::HeaderMap;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use chrono::Utc;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use sqlx::{PgConnection, Row};
use uuid::Uuid;

use crate::{auth, error::ApiError, events, feedback, notify, service_status, AppState};

pub const SUPER_ADMIN_EMAILS: &[&str] = &["6710210317@psu.ac.th", "doralaikon.th@gmail.com"];

pub fn is_super_admin(email: &str, verified: bool) -> bool {
    verified && SUPER_ADMIN_EMAILS.contains(&email.trim().to_ascii_lowercase().as_str())
}

struct Actor {
    uid: String,
    email: String,
    is_admin: bool,
    is_super: bool,
}

async fn actor(state: &AppState, headers: &HeaderMap) -> Result<Actor, ApiError> {
    let user = auth::authenticate_session(state, headers).await?;
    let is_super = is_super_admin(&user.email, user.email_verified);
    let is_admin = user.role == "admin";
    if !user.email_verified || (!is_admin && !is_super) {
        return Err(ApiError::new("permission-denied", "บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล"));
    }
    Ok(Actor {
        uid: user.uid,
        email: user.email,
        is_admin,
        is_super,
    })
}

pub(crate) async fn require_admin(state: &AppState, headers: &HeaderMap) -> Result<(), ApiError> {
    actor(state, headers).await.map(|_| ())
}

fn id(value: &Value) -> Result<String, ApiError> {
    value
        .as_str()
        .filter(|v| crate::chat::identifier(v, 128) && !v.contains(':') && !v.contains('.'))
        .map(str::to_owned)
        .ok_or_else(|| ApiError::invalid("รหัสไม่ถูกต้อง"))
}

fn note(data: &Value) -> String {
    data["note"]
        .as_str()
        .unwrap_or_default()
        .trim()
        .chars()
        .take(2000)
        .collect()
}

pub(crate) async fn audit(
    tx: &mut PgConnection,
    actor: &str,
    action: &str,
    target: Option<&str>,
    details: Value,
) -> Result<(), ApiError> {
    sqlx::query("INSERT INTO admin_audit(actor_id,action,target_id,details) VALUES($1,$2,$3,$4)")
        .bind(actor)
        .bind(action)
        .bind(target)
        .bind(details)
        .execute(tx)
        .await?;
    Ok(())
}

async fn count(state: &AppState, sql: &str) -> Result<i64, ApiError> {
    Ok(sqlx::query_scalar(sql).fetch_one(&state.db).await?)
}

/// Legacy `switchAdminMode` (and console `switchMyRole`): only a verified
/// super admin or a current admin may toggle their own role.
pub async fn switch_mode(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let actor = actor(state, headers).await?;
    let next = data["isAdmin"].as_bool().unwrap_or(!actor.is_admin);
    if next && !actor.is_super && !actor.is_admin {
        return Err(ApiError::new(
            "permission-denied",
            "เฉพาะผู้ดูแลระบบหรือผู้ใช้ที่ได้รับอนุญาตเท่านั้น",
        ));
    }
    let mut tx = state.db.begin().await?;
    sqlx::query("UPDATE accounts SET role=$2 WHERE id=$1")
        .bind(&actor.uid)
        .bind(if next { "admin" } else { "user" })
        .execute(&mut *tx)
        .await?;
    if next {
        sqlx::query("UPDATE entitlements SET record=record-'testTier' WHERE user_id=$1")
            .bind(&actor.uid)
            .execute(&mut *tx)
            .await?;
    }
    let patch_role = if next { "admin" } else { "user" };
    sqlx::query(
        "UPDATE profiles 
         SET raw = jsonb_set(
             jsonb_set(
                 COALESCE(raw, '{}'::jsonb),
                 '{isAdmin}',
                 $2::jsonb,
                 true
             ),
             '{role}',
             $3::jsonb,
             true
         ),
         updated_at = NOW()
         WHERE user_id = $1",
    )
    .bind(&actor.uid)
    .bind(json!(next))
    .bind(json!(patch_role))
    .execute(&mut *tx)
    .await?;
    audit(
        &mut tx,
        &actor.uid,
        "switchMyRole",
        Some(&actor.uid),
        json!({"before":{"isAdmin":actor.is_admin},"after":{"isAdmin":next}}),
    )
    .await?;
    events::publish_one(&mut tx, &actor.uid, "account", None).await?;
    events::publish_one(&mut tx, &actor.uid, "profile", None).await?;
    events::publish_one(&mut tx, &actor.uid, "membership", None).await?;
    tx.commit().await?;
    Ok(json!({"success":true,"isAdmin":next}))
}

const REPORT: &str = "id::text AS id,reporter_id,reported_user_id,conversation_id,message_id,media_url,message_text,reason,details,status,resolution,reviewed_by,
    (extract(epoch FROM reviewed_at)*1000)::bigint AS reviewed_ms,(extract(epoch FROM created_at)*1000)::bigint AS created_ms,
    (extract(epoch FROM updated_at)*1000)::bigint AS updated_ms";

fn iso(ms: Option<i64>) -> Value {
    ms.and_then(chrono::DateTime::<Utc>::from_timestamp_millis)
        .map(|d| json!(d.to_rfc3339()))
        .unwrap_or(Value::Null)
}

fn report_json(row: &sqlx::postgres::PgRow) -> Value {
    let updated: i64 = row.get("updated_ms");
    json!({
        "id": row.get::<String,_>("id"), "reporterId": row.get::<String,_>("reporter_id"),
        "reportedUserId": row.get::<Option<String>,_>("reported_user_id"), "conversationId": row.get::<Option<String>,_>("conversation_id"),
        "messageId": row.get::<Option<String>,_>("message_id"), "mediaUrl": row.get::<Option<String>,_>("media_url"),
        "messageText": row.get::<Option<String>,_>("message_text"), "reason": row.get::<String,_>("reason"),
        "details": row.get::<String,_>("details"), "status": row.get::<String,_>("status"),
        "reviewNote": row.get::<Option<Value>,_>("resolution").and_then(|r| r["note"].as_str().map(str::to_owned)).unwrap_or_default(),
        "reviewedBy": row.get::<Option<String>,_>("reviewed_by"), "reviewedAt": iso(row.get("reviewed_ms")),
        "createdAt": iso(Some(row.get("created_ms"))), "updatedAt": iso(Some(updated)), "revision": updated.to_string(),
    })
}

async fn person(state: &AppState, uid: Option<String>) -> Result<Value, ApiError> {
    let Some(uid) = uid else {
        return Ok(Value::Null);
    };
    let row = sqlx::query("SELECT a.email,a.email_verified,a.suspended,a.role,a.deleted_at IS NOT NULL AS deleted,COALESCE(p.raw,'{}') AS raw,(extract(epoch FROM a.created_at)*1000)::bigint AS created_ms FROM accounts a LEFT JOIN profiles p ON p.user_id=a.id WHERE a.id=$1")
        .bind(&uid).fetch_optional(&state.db).await?;
    let Some(row) = row else {
        return Ok(json!({"uid":uid,"missing":true}));
    };
    let raw: Value = row.get("raw");
    let mut details = Map::new();
    for key in [
        "name",
        "nickname",
        "age",
        "gender",
        "faculty",
        "year",
        "studentId",
        "bio",
        "activity",
        "activityLabel",
    ] {
        if !raw[key].is_null() {
            details.insert(key.into(), raw[key].clone());
        }
    }
    details.insert("createdAt".into(), iso(Some(row.get("created_ms"))));
    Ok(
        json!({"uid":uid,"email":row.get::<String,_>("email"),"emailVerified":row.get::<bool,_>("email_verified"),
        "disabled":row.get::<bool,_>("suspended") || row.get::<bool,_>("deleted"),"isAdmin":row.get::<String,_>("role")=="admin",
        "avatarUrl":raw["avatarUri"].as_str().unwrap_or_default(),"name":raw["name"].as_str().unwrap_or_default(),"details":details}),
    )
}

fn valid_status(status: &str) -> bool {
    ["pending", "reviewing", "resolved", "dismissed"].contains(&status)
}

async fn suspend(tx: &mut PgConnection, uid: &str, suspended: bool) -> Result<(), ApiError> {
    sqlx::query("UPDATE accounts SET suspended=$2 WHERE id=$1")
        .bind(uid)
        .bind(suspended)
        .execute(&mut *tx)
        .await?;
    if suspended {
        sqlx::query("UPDATE sessions SET revoked_at=COALESCE(revoked_at,now()) WHERE user_id=$1")
            .bind(uid)
            .execute(&mut *tx)
            .await?;
        sqlx::query("UPDATE push_tokens SET enabled=false,updated_at=now() WHERE user_id=$1")
            .bind(uid)
            .execute(&mut *tx)
            .await?;
    }
    events::publish_one(tx, uid, "account", None).await
}

fn operations(config: Option<&Value>) -> Value {
    let config = config.cloned().unwrap_or(json!({}));
    let number = |key: &str, default: i64, min: i64, max: i64| {
        config[key]
            .as_i64()
            .filter(|n| (min..=max).contains(n))
            .unwrap_or(default)
    };
    json!({
        "customNotificationsEnabled": config["customNotificationsEnabled"].as_bool().unwrap_or(true),
        "maxNotificationRecipients": number("maxNotificationRecipients", 500, 1, 5000),
        "notificationCooldownSeconds": number("notificationCooldownSeconds", 60, 0, 86_400),
        "adminEmailCooldownSeconds": number("adminEmailCooldownSeconds", 60, 0, 86_400),
    })
}

async fn config(state: &AppState, id: &str) -> Result<(Option<Value>, String), ApiError> {
    let row = sqlx::query("SELECT data,(extract(epoch FROM updated_at)*1000)::bigint AS ms FROM app_config WHERE id=$1")
        .bind(id).fetch_optional(&state.db).await?;
    Ok(match row {
        Some(row) => (Some(row.get("data")), row.get::<i64, _>("ms").to_string()),
        None => (None, "missing".into()),
    })
}

async fn save_config(
    state: &AppState,
    actor: &str,
    id: &str,
    revision: &Value,
    patch: Value,
    merge: bool,
) -> Result<Value, ApiError> {
    let mut tx = state.db.begin().await?;
    let row = sqlx::query("SELECT data,(extract(epoch FROM updated_at)*1000)::bigint AS ms FROM app_config WHERE id=$1 FOR UPDATE")
        .bind(id).fetch_optional(&mut *tx).await?;
    let current = row
        .as_ref()
        .map(|r| r.get::<i64, _>("ms").to_string())
        .unwrap_or_else(|| "missing".into());
    if revision.as_str() != Some(current.as_str()) {
        return Err(ApiError::new("aborted", "การตั้งค่าเปลี่ยนแล้ว กรุณาโหลดใหม่"));
    }
    let before = row
        .as_ref()
        .map(|r| r.get::<Value, _>("data"))
        .unwrap_or(json!({}));
    let mut next = if merge { before.clone() } else { json!({}) };
    for (key, value) in patch.as_object().cloned().unwrap_or_default() {
        next[key] = value;
    }
    if id == "version" {
        mirror_android_release(&mut next);
    }
    sqlx::query("INSERT INTO app_config(id,data) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=clock_timestamp()")
        .bind(id).bind(&next).execute(&mut *tx).await?;
    audit(
        &mut tx,
        actor,
        &format!("save:{id}"),
        Some(id),
        json!({"before":before,"after":next}),
    )
    .await?;
    tx.commit().await?;
    Ok(json!({"success":true}))
}

/// The version fields the console edits, all at the top level of the config.
const VERSION_FIELDS: [&str; 12] = [
    "enabled",
    "latestVersion",
    "minVersion",
    "forceUpdate",
    "playStorePublished",
    "snoozeHours",
    "title",
    "message",
    "releaseNotes",
    "playStoreUrl",
    "playStoreWebUrl",
    "appStoreUrl",
];

/// The app reads `platforms.android` ahead of the top-level fields, so every
/// console save is copied there; otherwise an old per-platform entry silently
/// overrides whatever the console saves.
fn mirror_android_release(config: &mut Value) {
    let mut release = serde_json::Map::new();
    for key in VERSION_FIELDS {
        if let Some(value) = config.get(key) {
            release.insert(key.to_owned(), value.clone());
        }
    }
    let published = config["playStorePublished"] == Value::Bool(true);
    release.insert("storePublished".into(), json!(published));
    release.insert("playStorePublished".into(), json!(published));
    // The console has no build numbers, so versions alone decide.
    release.insert("latestBuild".into(), Value::Null);
    release.insert("minBuild".into(), Value::Null);
    if !config["platforms"].is_object() {
        config["platforms"] = json!({});
    }
    config["platforms"]["android"] = Value::Object(release);
}

fn validate_version(data: &Value) -> Result<Value, ApiError> {
    let raw = data
        .as_object()
        .ok_or_else(|| ApiError::invalid("การตั้งค่าไม่ถูกต้อง"))?;
    let allowed = VERSION_FIELDS;
    let semver = |v: &str| {
        v.is_empty()
            || (v.split('.').count() == 3
                && v.split('.')
                    .all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit())))
    };
    for (key, value) in raw {
        let ok = match key.as_str() {
            "enabled" | "forceUpdate" | "playStorePublished" => value.is_boolean(),
            "snoozeHours" => value.as_f64().is_some_and(|h| (1.0..=720.0).contains(&h)),
            "latestVersion" | "minVersion" => value.as_str().is_some_and(semver),
            "playStoreUrl" => value
                .as_str()
                .is_some_and(|v| v.is_empty() || v == "market://details?id=com.campusmate.app"),
            "playStoreWebUrl" => value
                .as_str()
                .is_some_and(|v| v.is_empty() || v.starts_with("https://play.google.com/")),
            "appStoreUrl" => value
                .as_str()
                .is_some_and(|v| v.is_empty() || v.starts_with("https://apps.apple.com/")),
            k if allowed.contains(&k) => value.as_str().is_some_and(|v| v.len() <= 4000),
            _ => false,
        };
        if !ok {
            return Err(ApiError::invalid(format!("การตั้งค่า {key} ไม่ถูกต้อง")));
        }
    }
    if raw.get("forceUpdate") == Some(&Value::Bool(true))
        && (raw.get("enabled") != Some(&Value::Bool(true))
            || raw.get("playStorePublished") != Some(&Value::Bool(true))
            || raw
                .get("latestVersion")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .is_empty())
    {
        return Err(ApiError::invalid(
            "บังคับอัปเดตได้เมื่อเปิดแจ้งเตือนและเผยแพร่เวอร์ชันบน Play Store แล้ว",
        ));
    }
    // The app ignores a minimum above the latest version, so refuse it here.
    let parsed = |key: &str| {
        raw.get(key)
            .and_then(Value::as_str)
            .filter(|v| !v.is_empty())
            .map(|v| {
                v.split('.')
                    .map(|p| p.parse::<u64>().unwrap_or(0))
                    .collect::<Vec<_>>()
            })
    };
    if parsed("minVersion")
        .zip(parsed("latestVersion"))
        .is_some_and(|(min, latest)| min > latest)
    {
        return Err(ApiError::invalid("เวอร์ชันขั้นต่ำต้องไม่สูงกว่าเวอร์ชันล่าสุด"));
    }
    Ok(Value::Object(raw.clone()))
}

async fn email_logs(state: &AppState, data: &Value) -> Result<Value, ApiError> {
    let limit = data["limit"].as_i64().unwrap_or(50).clamp(1, 100);
    let offset = data["offset"].as_i64().unwrap_or(0).max(0);
    let search = data["search"].as_str().map(str::trim).filter(|s| !s.is_empty());
    let kind = data["kind"].as_str().map(str::trim).filter(|s| !s.is_empty() && *s != "all");
    let status = data["status"].as_str().map(str::trim).filter(|s| !s.is_empty() && *s != "all");

    let stats_row = sqlx::query(
        "SELECT
            count(*)::bigint AS total,
            count(*) FILTER (WHERE delivered_at IS NOT NULL)::bigint AS delivered,
            count(*) FILTER (WHERE delivered_at IS NULL AND finished_at IS NOT NULL)::bigint AS failed,
            count(*) FILTER (WHERE delivered_at IS NULL AND finished_at IS NULL)::bigint AS pending
         FROM outbox"
    )
    .fetch_one(&state.db)
    .await?;

    let stats = json!({
        "total": stats_row.get::<i64, _>("total"),
        "delivered": stats_row.get::<i64, _>("delivered"),
        "failed": stats_row.get::<i64, _>("failed"),
        "pending": stats_row.get::<i64, _>("pending"),
    });

    let search_like = search.map(|s| format!("%{}%", s.to_ascii_lowercase()));

    let rows = sqlx::query(
        "SELECT
            o.id,
            o.kind,
            o.user_id,
            COALESCE(a.email, o.user_id) AS email,
            COALESCE(a.email_verified, false) AS email_verified,
            o.created_at,
            o.delivered_at,
            o.finished_at,
            o.attempts,
            o.last_error_code
         FROM outbox o
         LEFT JOIN accounts a ON a.id = o.user_id
         WHERE ($1::text IS NULL OR LOWER(COALESCE(a.email, o.user_id)) LIKE $1 OR o.user_id = $2)
           AND ($3::text IS NULL OR o.kind = $3)
           AND ($4::text IS NULL OR (
                ($4 = 'delivered' AND o.delivered_at IS NOT NULL) OR
                ($4 = 'failed' AND o.delivered_at IS NULL AND o.finished_at IS NOT NULL) OR
                ($4 = 'pending' AND o.delivered_at IS NULL AND o.finished_at IS NULL)
           ))
         ORDER BY o.created_at DESC, o.id DESC
         LIMIT $5 OFFSET $6"
    )
    .bind(search_like.as_deref())
    .bind(search)
    .bind(kind)
    .bind(status)
    .bind(limit)
    .bind(offset)
    .fetch_all(&state.db)
    .await?;

    let count_row: i64 = sqlx::query_scalar(
        "SELECT count(*)::bigint
         FROM outbox o
         LEFT JOIN accounts a ON a.id = o.user_id
         WHERE ($1::text IS NULL OR LOWER(COALESCE(a.email, o.user_id)) LIKE $1 OR o.user_id = $2)
           AND ($3::text IS NULL OR o.kind = $3)
           AND ($4::text IS NULL OR (
                ($4 = 'delivered' AND o.delivered_at IS NOT NULL) OR
                ($4 = 'failed' AND o.delivered_at IS NULL AND o.finished_at IS NOT NULL) OR
                ($4 = 'pending' AND o.delivered_at IS NULL AND o.finished_at IS NULL)
           ))"
    )
    .bind(search_like.as_deref())
    .bind(search)
    .bind(kind)
    .bind(status)
    .fetch_one(&state.db)
    .await?;

    let items: Vec<Value> = rows.iter().map(|r| {
        let id: Uuid = r.get("id");
        let kind: String = r.get("kind");
        let user_id: String = r.get("user_id");
        let email: String = r.get("email");
        let email_verified: bool = r.get("email_verified");
        let created_at: chrono::DateTime<chrono::Utc> = r.get("created_at");
        let delivered_at: Option<chrono::DateTime<chrono::Utc>> = r.get("delivered_at");
        let finished_at: Option<chrono::DateTime<chrono::Utc>> = r.get("finished_at");
        let attempts: i32 = r.get("attempts");
        let last_error_code: Option<String> = r.get("last_error_code");

        let status_str = if delivered_at.is_some() {
            "delivered"
        } else if finished_at.is_some() {
            "failed"
        } else {
            "pending"
        };

        json!({
            "id": id.to_string(),
            "kind": kind,
            "userId": user_id,
            "email": email,
            "emailVerified": email_verified,
            "createdAt": created_at.to_rfc3339(),
            "deliveredAt": delivered_at.map(|t| t.to_rfc3339()),
            "finishedAt": finished_at.map(|t| t.to_rfc3339()),
            "attempts": attempts,
            "lastErrorCode": last_error_code,
            "status": status_str,
        })
    }).collect();

    Ok(json!({
        "items": items,
        "total": count_row,
        "offset": offset,
        "limit": limit,
        "stats": stats,
    }))
}

pub async fn console(
    state: &AppState,
    headers: &HeaderMap,
    data: Value,
) -> Result<Value, ApiError> {
    let actor = actor(state, headers).await?;
    let op = data["op"].as_str().unwrap_or_default().to_owned();
    match op.as_str() {
        "systemHealth" => Ok(json!({"health":crate::observability::system_health(state).await,
            "runtime":crate::observability::runtime(state)})),
        "productAnalytics" => crate::observability::product_analytics(state).await,
        "crashAnalytics" => Ok(crate::observability::sentry_summary(state).await),
        // Aggregate counts for choosing automatic face thresholds; no samples.
        "faceCalibration" => crate::face_calibration::report(&state.db).await,
        "iosWaitlist" => crate::waitlist::list(state, &data).await,
        "deleteIosWaitlist" => {
            let id = data["id"].as_str().and_then(|v| Uuid::parse_str(v).ok())
                .ok_or_else(|| ApiError::invalid("รหัสรายการไม่ถูกต้อง"))?;
            let mut tx = state.db.begin().await?;
            sqlx::query("DELETE FROM ios_waitlist WHERE id=$1").bind(id).execute(&mut *tx).await?;
            audit(&mut tx, &actor.uid, "deleteIosWaitlist", Some(&id.to_string()), json!({})).await?;
            tx.commit().await?;
            Ok(json!({"success":true}))
        }
        "emailLogs" => email_logs(state, &data).await,
        "resendVerificationEmail" => {
            let user_id = data["userId"].as_str().ok_or_else(|| ApiError::invalid("ระบุรหัสผู้ใช้"))?;
            let mut tx = state.db.begin().await?;
            let row = sqlx::query("SELECT id AS user_id,email,email_verified,role FROM accounts WHERE id=$1 AND deleted_at IS NULL")
                .bind(user_id)
                .fetch_optional(&mut *tx)
                .await?
                .ok_or_else(|| ApiError::invalid("ไม่พบบัญชีผู้ใช้ หรือบัญชีถูกลบแล้ว"))?;
            let target_user = auth::principal(&row)?;
            auth::enqueue_challenge(&mut tx, &target_user, "verify_email", 24.0 * 60.0 * 60.0).await?;
            audit(&mut tx, &actor.uid, "resendVerificationEmail", Some(user_id), json!({"email": target_user.email})).await?;
            tx.commit().await?;
            Ok(json!({"success": true, "email": target_user.email}))
        }
        "overview" => {
            let mut counts = Vec::new();
            for status in ["pending", "reviewing", "resolved", "dismissed"] {
                let n: i64 = sqlx::query_scalar("SELECT count(*) FROM reports WHERE status=$1")
                    .bind(status)
                    .fetch_one(&state.db)
                    .await?;
                counts.push(json!({"status":status,"count":n}));
            }
            Ok(json!({"counts":counts,
                "userCount": count(state, "SELECT count(*) FROM accounts WHERE deleted_at IS NULL").await?,
                "spotCount": count(state, "SELECT count(*) FROM spots").await?,
                "openPartiesCount": count(state, "SELECT count(*) FROM parties WHERE status='open'").await?,
                "adminEmail": actor.email, "actorIsAdmin": actor.is_admin, "isSuperAdmin": actor.is_super}))
        }
        "metrics" => {
            let started = std::time::Instant::now();
            let users = count(
                state,
                "SELECT count(*) FROM accounts WHERE deleted_at IS NULL",
            )
            .await?;
            let verified =
                count(state, "SELECT count(*) FROM profiles WHERE face_verified").await?;
            Ok(json!({
                "users": users, "faceVerifiedUsers": verified,
                "faceVerificationRate": if users > 0 { verified * 100 / users } else { 0 },
                "spots": count(state, "SELECT count(*) FROM spots").await?,
                "parties": count(state, "SELECT count(*) FROM parties").await?,
                "openParties": count(state, "SELECT count(*) FROM parties WHERE status='open'").await?,
                "conversations": count(state, "SELECT count(*) FROM conversations").await?,
                "reports": count(state, "SELECT count(*) FROM reports").await?,
                "pendingReports": count(state, "SELECT count(*) FROM reports WHERE status='pending'").await?,
                "plusSubscribers": count(state, "SELECT count(*) FROM entitlements WHERE (record->>'activeUntil')::bigint>(extract(epoch FROM now())*1000)::bigint").await?,
                "databaseLatencyMs": started.elapsed().as_millis() as i64, "database": "postgresql",
            }))
        }
        "reports" => {
            let after = data["cursor"]
                .as_str()
                .and_then(|c| Uuid::parse_str(c).ok());
            let rows = sqlx::query(&format!("SELECT {REPORT} FROM reports WHERE ($1::uuid IS NULL OR id>$1) ORDER BY id LIMIT 30"))
                .bind(after).fetch_all(&state.db).await?;
            let cursor = (rows.len() == 30)
                .then(|| rows.last().map(|r| r.get::<String, _>("id")))
                .flatten();
            Ok(json!({"rows": rows.iter().map(report_json).collect::<Vec<_>>(), "cursor": cursor}))
        }
        "review" => {
            let report = data["id"]
                .as_str()
                .and_then(|v| Uuid::parse_str(v).ok())
                .ok_or_else(|| ApiError::invalid("รหัสไม่ถูกต้อง"))?;
            let status = data["status"]
                .as_str()
                .filter(|s| valid_status(s))
                .ok_or_else(|| ApiError::invalid("สถานะไม่ถูกต้อง"))?;
            let review = note(&data);
            if ["resolved", "dismissed"].contains(&status) && review.is_empty() {
                return Err(ApiError::invalid("กรุณาระบุผลการตรวจสอบ"));
            }
            let mut tx = state.db.begin().await?;
            let row = sqlx::query(&format!(
                "SELECT {REPORT} FROM reports WHERE id=$1 FOR UPDATE"
            ))
            .bind(report)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| ApiError::new("not-found", "ไม่พบรายงาน"))?;
            if data["revision"].as_str()
                != Some(row.get::<i64, _>("updated_ms").to_string().as_str())
            {
                return Err(ApiError::new("aborted", "รายงานเปลี่ยนแล้ว กรุณาโหลดใหม่"));
            }
            sqlx::query("UPDATE reports SET status=$2,resolution=jsonb_build_object('note',$3::text),reviewed_by=$4,reviewed_at=now(),updated_at=clock_timestamp() WHERE id=$1")
                .bind(report).bind(status).bind(&review).bind(&actor.uid).execute(&mut *tx).await?;
            audit(&mut tx, &actor.uid, "review", Some(&report.to_string()), json!({"before":{"status":row.get::<String,_>("status")},"after":{"status":status,"reviewNote":review}})).await?;
            tx.commit().await?;
            Ok(json!({"success":true}))
        }
        "reportDetail" => {
            let report = data["id"]
                .as_str()
                .and_then(|v| Uuid::parse_str(v).ok())
                .ok_or_else(|| ApiError::invalid("รหัสไม่ถูกต้อง"))?;
            let row = sqlx::query(&format!("SELECT {REPORT} FROM reports WHERE id=$1"))
                .bind(report)
                .fetch_optional(&state.db)
                .await?
                .ok_or_else(|| ApiError::new("not-found", "ไม่พบรายงาน"))?;
            let json = report_json(&row);
            let message = match (json["conversationId"].as_str(), json["messageId"].as_str()) {
                (Some(room), Some(message)) => sqlx::query("SELECT sender_id,(extract(epoch FROM created_at)*1000)::bigint AS ms FROM encrypted_messages WHERE conversation_id=$1 AND id=$2")
                    .bind(room).bind(message).fetch_optional(&state.db).await?
                    .map(|m| json!({"id":message,"senderId":m.get::<String,_>("sender_id"),"encrypted":true,
                        "text":"ข้อความเข้ารหัส — ดูได้เฉพาะข้อความที่แนบมาในรายงาน","createdAt":iso(Some(m.get("ms"))),"source":"messages"})),
                _ => None,
            };
            let can_remove = message
                .as_ref()
                .is_some_and(|m| m["senderId"] == json["reportedUserId"]);
            Ok(
                json!({"report":json,"reporter":person(state, row.get("reporter_id")).await?,"reported":person(state, row.get("reported_user_id")).await?,
                "message":message,"conversation":Value::Null,"canRemoveMessage":can_remove,"canRemoveMedia":false}),
            )
        }
        "moderateReport" => {
            let report = data["id"]
                .as_str()
                .and_then(|v| Uuid::parse_str(v).ok())
                .ok_or_else(|| ApiError::invalid("รหัสไม่ถูกต้อง"))?;
            let action = data["action"].as_str().unwrap_or_default();
            let mut tx = state.db.begin().await?;
            let row = sqlx::query("SELECT reported_user_id,conversation_id,message_id FROM reports WHERE id=$1 FOR UPDATE").bind(report).fetch_optional(&mut *tx).await?
                .ok_or_else(|| ApiError::new("not-found", "ไม่พบรายงาน"))?;
            let reported: Option<String> = row.get("reported_user_id");
            match action {
                "removeMessage" => {
                    let (Some(room), Some(message)) = (
                        row.get::<Option<String>, _>("conversation_id"),
                        row.get::<Option<String>, _>("message_id"),
                    ) else {
                        return Err(ApiError::new("failed-precondition", "รายงานนี้ไม่มีข้อความ"));
                    };
                    let removed = sqlx::query("DELETE FROM encrypted_messages WHERE conversation_id=$1 AND id=$2 AND sender_id=$3 RETURNING (SELECT array[member_a,member_b] FROM conversations WHERE id=$1)")
                        .bind(&room).bind(&message).bind(&reported).fetch_optional(&mut *tx).await?;
                    if let Some(members) = removed.and_then(|r| r.try_get::<Vec<String>, _>(0).ok())
                    {
                        let users: Vec<&str> = members.iter().map(String::as_str).collect();
                        events::publish(&mut tx, &users, "messages", Some(&room)).await?;
                    }
                }
                "suspendUser" => {
                    let target = reported.clone().ok_or_else(|| {
                        ApiError::new("failed-precondition", "รายงานนี้ไม่มีผู้ถูกรายงาน")
                    })?;
                    suspend(&mut tx, &target, true).await?;
                }
                _ => return Err(ApiError::invalid("การดำเนินการไม่รองรับ")),
            }
            sqlx::query("UPDATE reports SET status='resolved',resolution=jsonb_build_object('note',$2::text,'action',$3::text),reviewed_by=$4,reviewed_at=now(),updated_at=clock_timestamp() WHERE id=$1")
                .bind(report).bind(note(&data)).bind(action).bind(&actor.uid).execute(&mut *tx).await?;
            audit(
                &mut tx,
                &actor.uid,
                "moderateReport",
                Some(&report.to_string()),
                json!({"action":action,"target":reported}),
            )
            .await?;
            tx.commit().await?;
            Ok(json!({"success":true}))
        }
        "users" => {
            let after = data["cursor"].as_str().unwrap_or_default();
            let rows = sqlx::query("SELECT a.id,a.email,a.email_verified,a.suspended,a.role,a.deleted_at IS NOT NULL AS deleted,COALESCE(p.raw,'{}') AS raw,p.face_verified,p.user_id IS NOT NULL AS profile_exists,(extract(epoch FROM a.created_at)*1000)::bigint AS created_ms,(extract(epoch FROM a.last_sign_in_at)*1000)::bigint AS signed_ms FROM accounts a LEFT JOIN profiles p ON p.user_id=a.id WHERE a.id>$1 ORDER BY a.id LIMIT 100")
                .bind(after).fetch_all(&state.db).await?;
            let cursor = (rows.len() == 100)
                .then(|| rows.last().map(|r| r.get::<String, _>("id")))
                .flatten();
            Ok(
                json!({"rows": rows.iter().map(|r| { let raw: Value = r.get("raw"); json!({
                "uid": r.get::<String,_>("id"), "email": r.get::<String,_>("email"), "emailVerified": r.get::<bool,_>("email_verified"),
                "disabled": r.get::<bool,_>("suspended") || r.get::<bool,_>("deleted"), "isAdmin": r.get::<String,_>("role")=="admin",
                "name": raw["name"].as_str().unwrap_or_default(), "nickname": raw["nickname"].as_str().unwrap_or_default(),
                "faculty": raw["faculty"].as_str().unwrap_or_default(), "studentId": raw["studentId"].as_str().unwrap_or_default(),
                "year": raw["year"].as_str().unwrap_or_default(), "campus": raw["campus"].as_str().unwrap_or_default(),
                "avatarUrl": raw["avatarUri"].as_str().unwrap_or_default(), "profileExists": r.get::<bool,_>("profile_exists"),
                "isFaceVerified": r.get::<Option<bool>,_>("face_verified").unwrap_or(false),
                "faceMatchScore": raw["faceMatchScore"].as_i64(),
                "createdAt": iso(r.get("created_ms")), "lastSignIn": iso(r.get("signed_ms"))})}).collect::<Vec<_>>(), "cursor": cursor}),
            )
        }
        "updateUserAcademic" => {
            let uid = id(&data["uid"])?;
            let student_id = data["studentId"].as_str().unwrap_or_default().trim().to_owned();
            let faculty = data["faculty"].as_str().unwrap_or_default().trim().to_owned();
            let year = data["year"].as_str().unwrap_or_default().trim().to_owned();
            let campus = data["campus"].as_str().unwrap_or_default().trim().to_owned();
            let mut tx = state.db.begin().await?;
            let patch = json!({
                "studentId": student_id,
                "faculty": faculty,
                "year": year,
                "campus": campus,
            });
            sqlx::query(
                "INSERT INTO profiles(user_id, raw, updated_at) VALUES($1, $2, now())
                 ON CONFLICT (user_id) DO UPDATE SET raw = COALESCE(profiles.raw, '{}'::jsonb) || $2, revision = profiles.revision + 1, updated_at = now()",
            )
            .bind(&uid)
            .bind(&patch)
            .execute(&mut *tx)
            .await?;
            audit(&mut tx, &actor.uid, "updateUserAcademic", Some(&uid), patch.clone()).await?;
            events::publish_one(&mut tx, &uid, "profile", Some(&uid)).await?;
            tx.commit().await?;
            Ok(json!({"success": true, "uid": uid}))
        }
        "user" => {
            let raw_term = data["query"].as_str().unwrap_or_default().trim();
            let term = raw_term.to_ascii_lowercase();
            if raw_term.is_empty() || raw_term.len() > 254 {
                return Err(ApiError::invalid("กรุณาระบุอีเมลหรือ UID"));
            }
            let uid: String = sqlx::query_scalar(
                "SELECT id FROM accounts WHERE lower(email)=$1 OR id=$2 OR lower(id)=$1 LIMIT 1",
            )
            .bind(&term)
            .bind(raw_term)
            .fetch_optional(&state.db)
            .await?
            .ok_or_else(|| ApiError::new("not-found", "ไม่พบบัญชี"))?;
            let row = sqlx::query(
                "SELECT a.email,a.email_verified,a.suspended,a.role,a.google_subject IS NOT NULL AS google,a.password_hash IS NOT NULL OR a.legacy_password AS password,
                    (extract(epoch FROM a.created_at)*1000)::bigint AS created_ms,(extract(epoch FROM a.last_sign_in_at)*1000)::bigint AS signed_ms,
                    COALESCE(p.raw,'{}'::jsonb) AS raw,COALESCE(p.face_verified,false) AS face_verified,
                    COALESCE(v.status,'UNVERIFIED') AS photo_verification_status,
                    v.method AS photo_verification_method,v.policy_version AS photo_verification_policy,
                    (extract(epoch FROM v.verified_at)*1000)::bigint AS photo_verified_ms,
                    COALESCE(p.visibility,'public') AS visibility,p.user_id IS NOT NULL AS profile_exists,e.record
                 FROM accounts a
                 LEFT JOIN profiles p ON p.user_id=a.id
                 LEFT JOIN user_photo_verifications v ON v.user_id=a.id
                 LEFT JOIN entitlements e ON e.user_id=a.id
                 WHERE a.id=$1",
            )
            .bind(&uid)
            .fetch_one(&state.db)
            .await?;
            let raw: Value = row.get("raw");
            let profile_exists: bool = row.get("profile_exists");
            let audits = sqlx::query("SELECT id::text AS id,actor_id,action,details,(extract(epoch FROM created_at)*1000)::bigint AS ms FROM admin_audit WHERE target_id=$1 ORDER BY created_at DESC LIMIT 25")
                .bind(&uid).fetch_all(&state.db).await?;
            let face_attempts = sqlx::query(
                "SELECT id::text AS id,aws_session_id,state::text AS state,
                        (extract(epoch FROM created_at)*1000)::bigint AS created_ms,
                        (extract(epoch FROM COALESCE(finished_at, updated_at))*1000)::bigint AS updated_ms
                 FROM face_verification_attempts
                 WHERE user_id=$1
                 ORDER BY created_at DESC LIMIT 20",
            )
            .bind(&uid)
            .fetch_all(&state.db)
            .await
            .unwrap_or_default();
            let mut providers = Vec::new();
            if row.get::<bool, _>("password") {
                providers.push("password");
            }
            if row.get::<bool, _>("google") {
                providers.push("google.com");
            }
            let record: Option<Value> = row.get("record");
            let email: String = row.get("email");
            let face_sessions: Vec<Value> = face_attempts.iter().map(|f| {
                json!({
                    "id": f.get::<Option<String>, _>("aws_session_id").unwrap_or_else(|| f.get::<String, _>("id")),
                    "attemptId": f.get::<String, _>("id"),
                    "status": f.get::<String, _>("state"),
                    "createdAt": iso(f.get("created_ms")),
                    "updatedAt": iso(f.get("updated_ms")),
                })
            }).collect();
            let face_sessions_count = face_sessions.len();
            Ok(json!({
                "uid": uid, "email": email, "emailVerified": row.get::<bool,_>("email_verified"), "disabled": row.get::<bool,_>("suspended"),
                "isAdmin": row.get::<String,_>("role")=="admin", "isSuperAdmin": is_super_admin(&email, true),
                "createdAt": iso(row.get("created_ms")), "lastSignIn": iso(row.get("signed_ms")),
                "name": raw["name"], "nickname": raw["nickname"], "avatarUrl": raw["avatarUri"], "avatarRevision": raw["avatarRevision"],
                "providers": providers, "profile": raw, "profileExists": profile_exists, "publicProfileExists": profile_exists,
                "isFaceVerified": row.get::<bool,_>("face_verified"),
                "faceVerificationStatus": row.get::<String,_>("photo_verification_status"),
                "faceVerificationMethod": row.get::<Option<String>,_>("photo_verification_method"),
                "faceVerificationPolicy": row.get::<Option<String>,_>("photo_verification_policy"),
                "faceVerifiedAt": iso(row.get("photo_verified_ms")),
                "faceMatchScore": raw["faceMatchScore"].as_i64(),
                "auditLogs": audits.iter().map(|a| json!({"id":a.get::<String,_>("id"),"actor":a.get::<String,_>("actor_id"),"action":a.get::<String,_>("action"),"details":a.get::<Value,_>("details"),"createdAt":iso(a.get("ms"))})).collect::<Vec<_>>(),
                "faceSessions": face_sessions, "membership": record.unwrap_or(json!({})), "visibility": {"mode": row.get::<String,_>("visibility")},
                "stats": {
                    "reportsMade": sqlx::query_scalar::<_,i64>("SELECT count(*) FROM reports WHERE reporter_id=$1").bind(&uid).fetch_one(&state.db).await?,
                    "reportsReceived": sqlx::query_scalar::<_,i64>("SELECT count(*) FROM reports WHERE reported_user_id=$1").bind(&uid).fetch_one(&state.db).await?,
                    "conversations": sqlx::query_scalar::<_,i64>("SELECT count(*) FROM conversation_members WHERE user_id=$1").bind(&uid).fetch_one(&state.db).await?,
                    "auditLogsCount": audits.len(), "faceSessionsCount": face_sessions_count},
                "restriction": {"suspended": row.get::<bool,_>("suspended")}, "emails": {"verificationStatus": if row.get::<bool,_>("email_verified") {"verified"} else {"pending"}},
            }))
        }
        "accountStatus" => {
            let uid = id(&data["uid"])?;
            let disabled = data["disabled"]
                .as_bool()
                .ok_or_else(|| ApiError::invalid("กรุณาระบุเหตุผล"))?;
            let reason = note(&data);
            if reason.is_empty() {
                return Err(ApiError::invalid("กรุณาระบุเหตุผล"));
            }
            let mut tx = state.db.begin().await?;
            let role: String =
                sqlx::query_scalar("SELECT role FROM accounts WHERE id=$1 FOR UPDATE")
                    .bind(&uid)
                    .fetch_optional(&mut *tx)
                    .await?
                    .ok_or_else(|| ApiError::new("not-found", "ไม่พบบัญชี"))?;
            if uid == actor.uid || role == "admin" {
                return Err(ApiError::new(
                    "failed-precondition",
                    "ไม่สามารถระงับบัญชีผู้ดูแลจากหน้านี้",
                ));
            }
            suspend(&mut tx, &uid, disabled).await?;
            audit(
                &mut tx,
                &actor.uid,
                "accountStatus",
                Some(&uid),
                json!({"after":{"disabled":disabled},"note":reason}),
            )
            .await?;
            tx.commit().await?;
            Ok(json!({"success":true}))
        }
        "setAdminRole" => {
            if !actor.is_super {
                return Err(ApiError::new("permission-denied", "เฉพาะผู้ดูแลสูงสุดเท่านั้น"));
            }
            let uid = id(&data["uid"])?;
            let next = data["isAdmin"]
                .as_bool()
                .ok_or_else(|| ApiError::invalid("ต้องระบุค่าสิทธิ์แอดมิน (true/false)"))?;
            let mut tx = state.db.begin().await?;
            let before: String =
                sqlx::query_scalar("SELECT role FROM accounts WHERE id=$1 FOR UPDATE")
                    .bind(&uid)
                    .fetch_optional(&mut *tx)
                    .await?
                    .ok_or_else(|| ApiError::new("not-found", "ไม่พบบัญชี"))?;
            sqlx::query("UPDATE accounts SET role=$2 WHERE id=$1")
                .bind(&uid)
                .bind(if next { "admin" } else { "user" })
                .execute(&mut *tx)
                .await?;
            let patch_role = if next { "admin" } else { "user" };
            sqlx::query(
                "UPDATE profiles 
                 SET raw = jsonb_set(
                     jsonb_set(
                         COALESCE(raw, '{}'::jsonb),
                         '{isAdmin}',
                         $2::jsonb,
                         true
                     ),
                     '{role}',
                     $3::jsonb,
                     true
                 ),
                 face_verified = CASE WHEN $4 THEN true ELSE face_verified END,
                 updated_at = NOW()
                 WHERE user_id = $1",
            )
            .bind(&uid)
            .bind(json!(next))
            .bind(json!(patch_role))
            .bind(next)
            .execute(&mut *tx)
            .await?;
            audit(&mut tx, &actor.uid, "setAdminRole", Some(&uid), json!({"before":{"isAdmin":before=="admin"},"after":{"isAdmin":next},"note":note(&data)})).await?;
            events::publish_one(&mut tx, &uid, "account", None).await?;
            events::publish_one(&mut tx, &uid, "profile", None).await?;
            events::publish_one(&mut tx, &uid, "membership", None).await?;
            tx.commit().await?;
            Ok(json!({"success":true,"uid":uid,"isAdmin":next}))
        }
        "listPromoCampaigns" => crate::promo::admin_list(state, &actor.uid, data).await,
        "createPromoCampaign" => crate::promo::admin_create(state, &actor.uid, data).await,
        "updatePromoCampaign" => crate::promo::admin_update(state, &actor.uid, data).await,
        "togglePromoCampaign" => crate::promo::admin_toggle(state, &actor.uid, data).await,
        "deletePromoCampaign" => crate::promo::admin_delete(state, &actor.uid, data).await,
        "promoCampaignRedemptions" => {
            crate::promo::admin_redemptions(state, &actor.uid, data).await
        }
        "grantPlus" => {
            let uid = id(&data["uid"])?;
            let until = data["activeUntil"].as_i64().filter(|v| *v > Utc::now().timestamp_millis())
                .ok_or_else(|| ApiError::invalid("วันหมดอายุต้องอยู่ในอนาคต"))?;
            let now = Utc::now().timestamp_millis();
            let grant = json!({"activeUntil": until, "grantedAt": now, "grantedBy": actor.uid, "note": note(&data)});
            let mut tx = state.db.begin().await?;
            sqlx::query("INSERT INTO entitlements(user_id,record) VALUES($1,jsonb_build_object('adminGrant',$2::jsonb))
                ON CONFLICT(user_id) DO UPDATE SET record=(entitlements.record-'testTier')||jsonb_build_object('adminGrant',$2::jsonb)")
                .bind(&uid).bind(&grant).execute(&mut *tx).await?;
            audit(&mut tx, &actor.uid, "grantPlus", Some(&uid), json!({"activeUntil": until, "note": note(&data)})).await?;
            events::publish_one(&mut tx, &uid, "membership", None).await?;
            tx.commit().await?;
            Ok(json!({"success": true, "uid": uid, "activeUntil": until}))
        }
        "revokePlus" => {
            let uid = id(&data["uid"])?;
            let mut tx = state.db.begin().await?;
            sqlx::query("INSERT INTO entitlements(user_id,record) VALUES($1,jsonb_build_object('testTier','free'))
                ON CONFLICT(user_id) DO UPDATE SET record=(entitlements.record-'adminGrant')||jsonb_build_object('testTier','free')")
                .bind(&uid).execute(&mut *tx).await?;
            audit(&mut tx, &actor.uid, "revokePlus", Some(&uid), json!({"note": note(&data)})).await?;
            events::publish_one(&mut tx, &uid, "membership", None).await?;
            tx.commit().await?;
            Ok(json!({"success": true, "uid": uid}))
        }        "setFaceVerification" => {
            let uid = id(&data["uid"])?;
            let verified = data["isVerified"]
                .as_bool()
                .ok_or_else(|| ApiError::invalid("ต้องระบุค่าการยืนยันใบหน้า (true/false)"))?;
            let score = data["score"].as_i64().unwrap_or(100);
            let mut tx = state.db.begin().await?;
            if verified {
                sqlx::query(
                    "INSERT INTO profiles(user_id, raw, face_verified, discoverable, is_new, revision, updated_at)
                     VALUES ($1, jsonb_build_object('isFaceVerified', true, 'faceVerificationStatus', 'verified', 'faceMatchScore', $2), true, true, false, 1, now())
                     ON CONFLICT (user_id) DO UPDATE SET
                       face_verified = true,
                       discoverable = true,
                       is_new = false,
                       raw = COALESCE(profiles.raw, '{}'::jsonb) || jsonb_build_object('isFaceVerified', true, 'faceVerificationStatus', 'verified', 'faceMatchScore', $2),
                       revision = profiles.revision + 1,
                       updated_at = now()",
                )
                .bind(&uid)
                .bind(score)
                .execute(&mut *tx)
                .await?;

                sqlx::query(
                    "INSERT INTO user_photo_verifications(user_id, status, method, policy_version, verified_at, revoked_at, revoke_reason, updated_at)
                     VALUES ($1, 'VERIFIED', 'HUMAN_REVIEW', 'ADMIN_MANUAL', now(), NULL, NULL, now())
                     ON CONFLICT (user_id) DO UPDATE SET
                       status = 'VERIFIED',
                       method = 'HUMAN_REVIEW',
                       policy_version = 'ADMIN_MANUAL',
                       verified_at = COALESCE(user_photo_verifications.verified_at, now()),
                       revoked_at = NULL,
                       revoke_reason = NULL,
                       updated_at = now()",
                )
                .bind(&uid)
                .execute(&mut *tx)
                .await?;
            } else {
                crate::identity::revoke_in(
                    &mut tx,
                    &uid,
                    "ADMIN_REVOKED",
                    ("admin", Some(&actor.uid)),
                )
                .await?;
                sqlx::query(
                    "UPDATE profiles SET raw = COALESCE(raw, '{}'::jsonb) || jsonb_build_object('isFaceVerified', false, 'faceVerificationStatus', 'unverified', 'faceMatchScore', null), revision = revision + 1, updated_at = now() WHERE user_id = $1"
                )
                .bind(&uid)
                .execute(&mut *tx)
                .await?;
            }
            notify::sync_face_inbox(&mut tx, &uid).await?;
            audit(
                &mut tx,
                &actor.uid,
                "setFaceVerification",
                Some(&uid),
                json!({"after":{"isFaceVerified":verified, "faceMatchScore": if verified { Some(score) } else { None }},"note":note(&data)}),
            )
            .await?;
            events::publish_one(&mut tx, &uid, "profile", Some(&uid)).await?;
            tx.commit().await?;
            Ok(
                json!({"success":true,"uid":uid,"isFaceVerified":verified,"faceMatchScore": if verified { json!(score) } else { json!(null) }}),
            )
        }
        "identityReviews" => {
            let reviews = sqlx::query(
                "SELECT r.attempt_id::text AS attempt_id,r.user_id,r.note,
                   (extract(epoch FROM r.created_at)*1000)::bigint AS created_ms,
                   a.state::text AS state,a.challenge,
                   (extract(epoch FROM a.reference_purge_after)*1000)::bigint AS purge_ms,
                   (a.evidence_stored AND a.reference_deleted_at IS NULL) AS has_evidence,
                   acc.email,
                   COALESCE(p.raw->>'name', p.raw->>'displayName', '') AS name,
                   COALESCE(p.raw->>'nickname', '') AS nickname,
                   COALESCE(p.raw->>'avatarUri', '') AS avatar_url,
                   COALESCE(p.raw->>'studentId', '') AS student_id,
                   COALESCE(p.raw->>'faculty', '') AS faculty
                 FROM identity_review_requests r
                 JOIN face_verification_attempts a ON a.id=r.attempt_id
                 LEFT JOIN accounts acc ON acc.id=r.user_id
                 LEFT JOIN profiles p ON p.user_id=r.user_id
                 WHERE r.status='OPEN' AND r.user_id<>$1
                 ORDER BY r.created_at ASC LIMIT 50",
            )
            .bind(&actor.uid)
            .fetch_all(&state.db)
            .await?;

            let alternatives = sqlx::query(
                "SELECT alt.id::text AS id,alt.user_id,alt.reason,alt.note,
                   (extract(epoch FROM alt.created_at)*1000)::bigint AS created_ms,
                   acc.email,
                   COALESCE(p.raw->>'name', p.raw->>'displayName', '') AS name,
                   COALESCE(p.raw->>'nickname', '') AS nickname,
                   COALESCE(p.raw->>'studentId', '') AS student_id,
                   COALESCE(p.raw->>'faculty', '') AS faculty
                 FROM identity_alternative_requests alt
                 LEFT JOIN accounts acc ON acc.id=alt.user_id
                 LEFT JOIN profiles p ON p.user_id=alt.user_id
                 WHERE alt.status='OPEN' AND alt.user_id<>$1
                 ORDER BY alt.created_at ASC LIMIT 50",
            )
            .bind(&actor.uid)
            .fetch_all(&state.db)
            .await?;

            let reviews: Vec<Value> = reviews
                .iter()
                .map(|r| {
                    json!({
                        "attemptId": r.get::<String, _>("attempt_id"),
                        "userId": r.get::<String, _>("user_id"),
                        "name": r.get::<String, _>("name"),
                        "nickname": r.get::<String, _>("nickname"),
                        "email": r.get::<Option<String>, _>("email").unwrap_or_default(),
                        "avatarUrl": r.get::<String, _>("avatar_url"),
                        "studentId": r.get::<String, _>("student_id"),
                        "faculty": r.get::<String, _>("faculty"),
                        "status": r.get::<String, _>("state"),
                        "challenge": r.get::<String, _>("challenge"),
                        "hasEvidence": r.get::<bool, _>("has_evidence"),
                        "evidenceDeleteAfter": iso(r.get("purge_ms")),
                        "note": r.get::<Option<String>, _>("note"),
                        "createdAt": iso(r.get("created_ms")),
                    })
                })
                .collect();

            let alternatives: Vec<Value> = alternatives
                .iter()
                .map(|alt| {
                    json!({
                        "requestId": alt.get::<String, _>("id"),
                        "userId": alt.get::<String, _>("user_id"),
                        "name": alt.get::<String, _>("name"),
                        "nickname": alt.get::<String, _>("nickname"),
                        "email": alt.get::<Option<String>, _>("email").unwrap_or_default(),
                        "studentId": alt.get::<String, _>("student_id"),
                        "faculty": alt.get::<String, _>("faculty"),
                        "reason": alt.get::<String, _>("reason"),
                        "note": alt.get::<Option<String>, _>("note"),
                        "createdAt": iso(alt.get("created_ms")),
                    })
                })
                .collect();

            Ok(json!({ "reviews": reviews, "alternatives": alternatives }))
        }
        "identityReviewEvidence" => {
            let services = state.identity.as_ref().ok_or_else(|| {
                ApiError::new("unavailable", "ระบบยืนยันตัวตนยังไม่พร้อมใช้งาน")
            })?;
            let raw_id = data["attemptId"]
                .as_str()
                .or_else(|| data["id"].as_str())
                .unwrap_or_default();
            let id = Uuid::parse_str(raw_id)
                .map_err(|_| ApiError::invalid("attemptId ไม่ถูกต้อง"))?;

            let mut tx = state.db.begin().await?;
            let row = sqlx::query(
                "SELECT a.user_id,a.challenge,a.reference_key,a.reference_sha256,a.evidence_key,a.evidence_stored
                 FROM identity_review_requests r JOIN face_verification_attempts a ON a.id=r.attempt_id
                 WHERE r.attempt_id=$1 AND r.status='OPEN' AND a.state='REVIEW_REQUIRED'
                   AND a.reference_deleted_at IS NULL FOR UPDATE OF r",
            )
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| ApiError::new("not-found", "ไม่พบรายการตรวจทาน หรือหลักฐานถูกลบแล้ว"))?;

            let user_id: String = row.get("user_id");
            if user_id == actor.uid {
                return Err(ApiError::new("permission-denied", "ไม่มีสิทธิ์ตรวจทานข้อมูลตนเอง"));
            }

            sqlx::query("UPDATE identity_review_requests SET viewed_by=$2,viewed_at=now() WHERE attempt_id=$1")
                .bind(id)
                .bind(&actor.uid)
                .execute(&mut *tx)
                .await?;

            audit(
                &mut tx,
                &actor.uid,
                "reviewEvidenceViewed",
                Some(&user_id),
                json!({"attemptId": id.to_string()}),
            )
            .await?;
            tx.commit().await?;

            let unavailable = || ApiError::new("unavailable", "โหลดภาพหลักฐานไม่ได้ กรุณาลองใหม่");
            let ref_key: String = row.get("reference_key");
            let reference = services
                .store
                .read_snapshot(&ref_key)
                .await
                .map_err(|e| {
                    tracing::error!("failed to read reference snapshot {ref_key}: {e:?}");
                    unavailable()
                })?;

            if Sha256::digest(&reference).as_slice() != row.get::<Vec<u8>, _>("reference_sha256").as_slice() {
                sqlx::query("UPDATE identity_review_requests SET viewed_by=NULL WHERE attempt_id=$1")
                    .bind(id)
                    .execute(&state.db)
                    .await?;
                tracing::warn!(attempt = %id, "verification reference failed its integrity check");
                return Err(ApiError::new("failed-precondition", "ภาพอ้างอิงถูกดัดแปลง ห้ามอนุมัติ"));
            }

            let live = match row
                .get::<Option<String>, _>("evidence_key")
                .filter(|_| row.get::<bool, _>("evidence_stored"))
            {
                Some(key) => Some(services.store.read_snapshot(&key).await.map_err(|e| {
                    tracing::error!("failed to read evidence snapshot {key}: {e:?}");
                    unavailable()
                })?),
                None => None,
            };

            let image = |bytes: &[u8]| json!({ "mimeType": "image/jpeg", "base64": BASE64.encode(bytes) });
            Ok(json!({
                "attemptId": id.to_string(),
                "userId": user_id,
                "challenge": row.get::<String, _>("challenge"),
                "reference": image(&reference),
                "live": live.as_deref().map(image),
            }))
        }
        "identityReviewDecision" => {
            let raw_id = data["attemptId"]
                .as_str()
                .or_else(|| data["id"].as_str())
                .unwrap_or_default();
            let id = Uuid::parse_str(raw_id)
                .map_err(|_| ApiError::invalid("attemptId ไม่ถูกต้อง"))?;
            let dec = data["decision"].as_str().unwrap_or_default().to_uppercase();
            let approve = match dec.as_str() {
                "APPROVE" => true,
                "REJECT" => false,
                _ => return Err(ApiError::invalid("ผลการตรวจทานไม่ถูกต้อง (ต้องเป็น APPROVE หรือ REJECT)")),
            };
            let review_note = note(&data);

            let mut tx = state.db.begin().await?;
            let not_found = || ApiError::new("not-found", "ไม่พบรายการตรวจทาน");
            let user_id: String = sqlx::query_scalar("SELECT user_id FROM identity_review_requests WHERE attempt_id=$1")
                .bind(id)
                .fetch_optional(&mut *tx)
                .await?
                .ok_or_else(not_found)?;

            if user_id == actor.uid {
                return Err(ApiError::new("permission-denied", "ไม่มีสิทธิ์ตรวจทานข้อมูลตนเอง"));
            }

            let current: Value = sqlx::query_scalar("SELECT raw FROM profiles WHERE user_id=$1 FOR UPDATE")
                .bind(&user_id)
                .fetch_one(&mut *tx)
                .await?;

            let row = sqlx::query(
                "SELECT a.state::text AS state,a.reference_source,a.reference_sha256,a.policy_version,a.replacement_base,
                   (a.evidence_stored AND a.reference_deleted_at IS NULL) AS has_evidence,r.viewed_by
                 FROM identity_review_requests r JOIN face_verification_attempts a ON a.id=r.attempt_id
                 WHERE r.attempt_id=$1 AND r.status='OPEN' FOR UPDATE OF r,a",
            )
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(not_found)?;

            let reviewable = row.get::<String, _>("state") == "REVIEW_REQUIRED";
            if approve && !reviewable {
                return Err(ApiError::new("failed-precondition", "รายการนี้อนุมัติไม่ได้ ต้องยืนยันใหม่"));
            }
            if approve && !row.get::<bool, _>("has_evidence") {
                return Err(ApiError::new("failed-precondition", "ไม่มีภาพสำหรับตรวจทาน ต้องยืนยันใหม่"));
            }
            if approve && row.get::<Option<String>, _>("viewed_by").as_deref() != Some(actor.uid.as_str()) {
                return Err(ApiError::new("failed-precondition", "กรุณาเปิดดูภาพทั้งสองก่อนอนุมัติ"));
            }

            let reference_source: String = row.get("reference_source");
            let replacement_base: Option<Value> = row.get("replacement_base");
            let baseline_matches = if let Some(base) = &replacement_base {
                current["avatarUri"] == base["uri"] && current["avatarRevision"] == base["revision"]
            } else {
                current["avatarUri"].as_str() == Some(reference_source.as_str())
            };
            if approve && !baseline_matches {
                return Err(ApiError::new("failed-precondition", "รูปโปรไฟล์เปลี่ยนแล้ว ต้องยืนยันใหม่"));
            }

            if reviewable {
                sqlx::query(
                    "UPDATE face_verification_attempts SET state=$2::face_attempt_state,
                       failure_code=CASE WHEN $3 THEN NULL ELSE 'REVIEW_REJECTED' END,
                       updated_at=now(),reference_purge_after=now() WHERE id=$1",
                )
                .bind(id)
                .bind(if approve { "VERIFIED" } else { "FAILED" })
                .bind(approve)
                .execute(&mut *tx)
                .await?;
            }

            if approve {
                if replacement_base.is_some() {
                    crate::identity::publish_candidate(&mut tx, &user_id, &current, &reference_source).await?;
                }
                sqlx::query(
                    "INSERT INTO user_photo_verifications(user_id,latest_attempt_id,verified_reference_source,
                       verified_reference_sha256,status,method,policy_version,verified_at)
                     VALUES($1,$2,$3,$4,'VERIFIED','HUMAN_REVIEW',$5,now())
                     ON CONFLICT(user_id) DO UPDATE SET latest_attempt_id=excluded.latest_attempt_id,
                       verified_reference_source=excluded.verified_reference_source,
                       verified_reference_sha256=excluded.verified_reference_sha256,status='VERIFIED',
                       method=excluded.method,policy_version=excluded.policy_version,verified_at=now(),
                       revoked_at=NULL,revoke_reason=NULL,updated_at=now()",
                )
                .bind(&user_id)
                .bind(id)
                .bind(&reference_source)
                .bind(row.get::<Vec<u8>, _>("reference_sha256"))
                .bind(row.get::<String, _>("policy_version"))
                .execute(&mut *tx)
                .await?;

                sqlx::query(
                    "UPDATE profiles SET face_verified=true,
                       raw=COALESCE(raw, '{}'::jsonb) || jsonb_build_object('isFaceVerified', true, 'faceVerificationStatus', 'verified', 'faceMatchScore', 100),
                       revision=revision+1, updated_at=now() WHERE user_id=$1",
                )
                .bind(&user_id)
                .execute(&mut *tx)
                .await?;
            } else if reviewable {
                sqlx::query(
                    "UPDATE user_photo_verifications SET status='UNVERIFIED',updated_at=now()
                     WHERE user_id=$1 AND latest_attempt_id=$2 AND status='REVIEW_REQUIRED'",
                )
                .bind(&user_id)
                .bind(id)
                .execute(&mut *tx)
                .await?;
            }

            sqlx::query(
                "UPDATE identity_review_requests SET status=$2,note=COALESCE($3, note),decided_by=$4,decided_at=now() WHERE attempt_id=$1",
            )
            .bind(id)
            .bind(if approve { "APPROVED" } else { "REJECTED" })
            .bind(review_note)
            .bind(&actor.uid)
            .execute(&mut *tx)
            .await?;

            audit(
                &mut tx,
                &actor.uid,
                if approve { "identityReviewApproved" } else { "identityReviewRejected" },
                Some(&user_id),
                json!({"attemptId": id.to_string(), "decision": if approve { "APPROVED" } else { "REJECTED" }, "note": note(&data)}),
            )
            .await?;

            notify::sync_face_inbox(&mut tx, &user_id).await?;
            events::publish_one(&mut tx, &user_id, "profile", Some(&user_id)).await?;
            tx.commit().await?;

            if let Some(services) = state.identity.clone() {
                let _ = crate::identity::purge_snapshots(&state.db, services.store.as_ref(), Some(&user_id)).await;
            }

            Ok(json!({
                "attemptId": id.to_string(),
                "userId": user_id,
                "decision": if approve { "APPROVED" } else { "REJECTED" }
            }))
        }
        "identityAlternativeDecision" => {
            let raw_id = data["requestId"]
                .as_str()
                .or_else(|| data["id"].as_str())
                .unwrap_or_default();
            let id = Uuid::parse_str(raw_id)
                .map_err(|_| ApiError::invalid("requestId ไม่ถูกต้อง"))?;
            let dec_upper = data["decision"].as_str().unwrap_or_default().to_uppercase();
            let status = match dec_upper.as_str() {
                "RESOLVE" | "RESOLVED" => "RESOLVED",
                "DECLINE" | "DECLINED" => "DECLINED",
                _ => return Err(ApiError::invalid("ผลการตรวจทานไม่ถูกต้อง (ต้องเป็น RESOLVE หรือ DECLINE)")),
            };
            let alt_note = note(&data);

            let mut tx = state.db.begin().await?;
            let user_id: String = sqlx::query_scalar(
                "SELECT user_id FROM identity_alternative_requests WHERE id=$1 AND status='OPEN' FOR UPDATE",
            )
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| ApiError::new("not-found", "ไม่พบคำขอกรณีพิเศษ หรือถูกจัดการไปแล้ว"))?;

            if user_id == actor.uid {
                return Err(ApiError::new("permission-denied", "ไม่มีสิทธิ์จัดการคำขอตนเอง"));
            }

            sqlx::query(
                "UPDATE identity_alternative_requests SET status=$2,note=COALESCE($3, note),resolved_by=$4,resolved_at=now() WHERE id=$1",
            )
            .bind(id)
            .bind(status)
            .bind(alt_note)
            .bind(&actor.uid)
            .execute(&mut *tx)
            .await?;

            audit(
                &mut tx,
                &actor.uid,
                "identityAlternativeResolved",
                Some(&user_id),
                json!({"requestId": id.to_string(), "status": status, "note": note(&data)}),
            )
            .await?;
            tx.commit().await?;

            Ok(json!({"success": true, "requestId": id.to_string(), "status": status}))
        }
        "setEmailVerification" => {
            let uid = id(&data["uid"])?;
            let verified = data["isVerified"]
                .as_bool()
                .ok_or_else(|| ApiError::invalid("ต้องระบุค่าการยืนยันอีเมล (true/false)"))?;
            let mut tx = state.db.begin().await?;
            sqlx::query("UPDATE accounts SET email_verified=$2 WHERE id=$1")
                .bind(&uid)
                .bind(verified)
                .execute(&mut *tx)
                .await?;
            audit(
                &mut tx,
                &actor.uid,
                "setEmailVerification",
                Some(&uid),
                json!({"after":{"emailVerified":verified},"note":note(&data)}),
            )
            .await?;
            events::publish_one(&mut tx, &uid, "account", None).await?;
            tx.commit().await?;
            Ok(json!({"success":true,"uid":uid,"emailVerified":verified}))
        }
        "switchMyRole" => switch_mode(state, headers, data).await,
        "audit" => {
            let before = data["cursor"]
                .as_str()
                .and_then(|c| Uuid::parse_str(c).ok());
            let rows = sqlx::query("SELECT id::text AS id,actor_id,action,target_id,details,(extract(epoch FROM created_at)*1000)::bigint AS ms FROM admin_audit WHERE ($1::uuid IS NULL OR created_at<(SELECT created_at FROM admin_audit WHERE id=$1)) ORDER BY created_at DESC LIMIT 30")
                .bind(before).fetch_all(&state.db).await?;
            let cursor = (rows.len() == 30)
                .then(|| rows.last().map(|r| r.get::<String, _>("id")))
                .flatten();
            Ok(
                json!({"rows": rows.iter().map(|r| json!({"id":r.get::<String,_>("id"),"actor":r.get::<String,_>("actor_id"),"action":r.get::<String,_>("action"),
                "target":r.get::<Option<String>,_>("target_id"),"details":r.get::<Value,_>("details"),"createdAt":iso(r.get("ms"))})).collect::<Vec<_>>(), "cursor": cursor}),
            )
        }
        "spots" => {
            let spots = crate::social::all_spots(state).await?;
            Ok(json!({"rows": spots["spots"]}))
        }
        "createSpot" => {
            let spot = if let Some(s) = data["id"].as_str().filter(|s| !s.trim().is_empty()) {
                id(&json!(s.trim().to_ascii_lowercase()))?
            } else {
                format!("spot-{}", Utc::now().timestamp_millis())
            };
            let name = data["name"].as_str().unwrap_or("").trim();
            if name.is_empty() {
                return Err(ApiError::invalid("กรุณาระบุชื่อสถานที่"));
            }
            let mut spot_data = Map::new();
            spot_data.insert("name".into(), json!(name));
            for (key, max) in [
                ("description", 2000),
                ("category", 50),
                ("categoryLabel", 50),
                ("group", 100),
                ("emoji", 10),
                ("rating", 10),
                ("busyTime", 100),
                ("campusId", 80),
                ("campusName", 160),
                ("universityId", 80),
                ("universityName", 200),
                ("region", 50),
                ("province", 100),
            ] {
                let val = data[key].as_str().unwrap_or("").trim();
                let val: String = val.chars().take(max).collect();
                spot_data.insert(key.into(), json!(val));
            }
            for key in ["latitude", "longitude"] {
                let default_val = if key == "latitude" { 7.0086 } else { 100.4984 };
                let val = data[key]
                    .as_f64()
                    .or_else(|| data[key].as_str().and_then(|s| s.parse::<f64>().ok()))
                    .unwrap_or(default_val);
                spot_data.insert(key.into(), json!(val));
            }
            if let Some(photo) = data["placePhoto"].as_object() {
                let url = photo.get("url").and_then(Value::as_str).unwrap_or_default().trim();
                let thumb = photo.get("thumbnailUrl").and_then(Value::as_str).unwrap_or(url).trim();
                if url.starts_with("https://") && url.len() <= 2048 {
                    spot_data.insert("placePhoto".into(), json!({
                        "spotId": spot,
                        "url": url,
                        "thumbnailUrl": thumb,
                        "credit": photo.get("credit").and_then(Value::as_str).unwrap_or("CampusMate"),
                        "sourceUrl": photo.get("sourceUrl").and_then(Value::as_str).unwrap_or("https://getcampusmate.app"),
                        "license": photo.get("license").and_then(Value::as_str).unwrap_or("owned"),
                        "modifications": "Created via Admin Console",
                        "revision": Uuid::new_v4().simple().to_string()
                    }));
                }
            }
            let mut tx = state.db.begin().await?;
            let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM spots WHERE id=$1)")
                .bind(&spot)
                .fetch_one(&mut *tx)
                .await?;
            if exists {
                return Err(ApiError::new("already-exists", "มีสถานที่รหัสนี้อยู่ในระบบแล้ว"));
            }
            sqlx::query("INSERT INTO spots (id, data, updated_at) VALUES ($1, $2, now())")
                .bind(&spot)
                .bind(Value::Object(spot_data.clone()))
                .execute(&mut *tx)
                .await?;
            audit(
                &mut tx,
                &actor.uid,
                "createSpot",
                Some(&spot),
                json!({"after": spot_data}),
            ).await?;
            tx.commit().await?;
            let mut spot_json = Value::Object(spot_data);
            spot_json["id"] = json!(spot);
            Ok(json!({"success": true, "spot": spot_json}))
        }
        "deleteSpot" => {
            let spot = id(&data["id"])?;
            let mut tx = state.db.begin().await?;
            let before: Option<Value> = sqlx::query_scalar("SELECT data FROM spots WHERE id=$1 FOR UPDATE")
                .bind(&spot)
                .fetch_optional(&mut *tx)
                .await?;
            let before = before.ok_or_else(|| ApiError::new("not-found", "ไม่พบสถานที่ที่ต้องการลบ"))?;
            sqlx::query("DELETE FROM spots WHERE id=$1")
                .bind(&spot)
                .execute(&mut *tx)
                .await?;
            audit(
                &mut tx,
                &actor.uid,
                "deleteSpot",
                Some(&spot),
                json!({"before": before}),
            ).await?;
            tx.commit().await?;
            Ok(json!({"success": true, "deletedId": spot}))
        }
        "saveSpot" => {
            let spot = id(&data["id"])?;
            let mut patch = Map::new();
            for (key, max) in [
                ("name", 200),
                ("description", 2000),
                ("category", 50),
                ("categoryLabel", 50),
                ("group", 100),
                ("emoji", 10),
                ("rating", 10),
                ("busyTime", 100),
                ("campusId", 80),
                ("campusName", 160),
                ("universityId", 80),
                ("universityName", 200),
                ("region", 50),
                ("province", 100),
            ] {
                if let Some(value) = data[key].as_str() {
                    let value: String = value.trim().chars().take(max).collect();
                    if !value.is_empty() || key == "description" {
                        patch.insert(key.into(), json!(value));
                    }
                }
            }
            for key in ["latitude", "longitude"] {
                if let Some(value) = data[key]
                    .as_f64()
                    .filter(|v| v.is_finite())
                    .or_else(|| data[key].as_str().and_then(|s| s.parse::<f64>().ok()).filter(|v| v.is_finite()))
                {
                    patch.insert(key.into(), json!(value));
                }
            }
            let remove_photo = data["removePhoto"].as_bool().unwrap_or(false) || data["placePhoto"].is_null();
            if let Some(photo) = data["placePhoto"].as_object() {
                let url = photo
                    .get("url")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .trim();
                let thumb = photo
                    .get("thumbnailUrl")
                    .and_then(Value::as_str)
                    .unwrap_or(url)
                    .trim();
                if !url.starts_with("https://")
                    || url.len() > 2048
                    || url.contains(char::is_whitespace)
                    || !thumb.starts_with("https://")
                    || thumb.len() > 2048
                {
                    return Err(ApiError::invalid("URL ของรูปภาพต้องเป็นลิงก์ HTTPS ที่ถูกต้อง"));
                }
                patch.insert("placePhoto".into(), json!({"spotId":spot,"url":url,"thumbnailUrl":thumb,
                    "credit": photo.get("credit").and_then(Value::as_str).map(|s| s.chars().take(200).collect::<String>()).unwrap_or_else(|| "CampusMate".into()),
                    "sourceUrl": photo.get("sourceUrl").and_then(Value::as_str).unwrap_or("https://getcampusmate.app"),
                    "license": photo.get("license").and_then(Value::as_str).unwrap_or("owned"), "licenseUrl": photo.get("licenseUrl").cloned().unwrap_or(Value::Null),
                    "modifications": "Updated via Admin Console", "revision": Uuid::new_v4().simple().to_string()}));
            }
            let mut tx = state.db.begin().await?;
            let before: Value = sqlx::query_scalar("SELECT data FROM spots WHERE id=$1 FOR UPDATE")
                .bind(&spot)
                .fetch_optional(&mut *tx)
                .await?
                .unwrap_or_else(|| json!({}));
            let mut new_data = before.clone();
            if remove_photo {
                if let Some(obj) = new_data.as_object_mut() {
                    obj.remove("placePhoto");
                }
            }
            if let Some(obj) = new_data.as_object_mut() {
                for (k, v) in patch.clone() {
                    obj.insert(k, v);
                }
            }
            let updated: Value = sqlx::query_scalar(
                "INSERT INTO spots (id, data, updated_at) VALUES ($1, $2, now())
                 ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
                 RETURNING data",
            )
            .bind(&spot)
            .bind(&new_data)
            .fetch_one(&mut *tx)
            .await?;
            audit(
                &mut tx,
                &actor.uid,
                "saveSpot",
                Some(&spot),
                json!({"before":before,"after":patch,"removedPhoto":remove_photo}),
            )
            .await?;
            tx.commit().await?;
            let mut spot_json = updated;
            spot_json["id"] = json!(spot);
            Ok(json!({"success":true,"spot":spot_json}))
        }
        "parties" => {
            let status = data["status"].as_str().filter(|s| *s != "all");
            let rows = sqlx::query("SELECT id,host_id,host,location,schedule,status,max_people,(SELECT count(*) FROM party_members m WHERE m.party_id=p.id) AS members,(extract(epoch FROM created_at)*1000)::bigint AS ms FROM parties p WHERE ($1::text IS NULL OR status=$1) ORDER BY created_at DESC LIMIT 50")
                .bind(status).fetch_all(&state.db).await?;
            Ok(
                json!({"rows": rows.iter().map(|r| json!({"id":r.get::<String,_>("id"),"hostId":r.get::<String,_>("host_id"),"host":r.get::<Value,_>("host"),
                "location":r.get::<Value,_>("location"),"schedule":r.get::<Value,_>("schedule"),"status":r.get::<String,_>("status"),
                "maxPeople":r.get::<i32,_>("max_people"),"memberCount":r.get::<i64,_>("members"),"createdAt":iso(r.get("ms"))})).collect::<Vec<_>>()}),
            )
        }
        "cancelParty" => {
            let party = id(&data["id"])?;
            let reason = note(&data);
            if reason.is_empty() {
                return Err(ApiError::invalid("กรุณาระบุเหตุผลการยกเลิก"));
            }
            let mut tx = state.db.begin().await?;
            let status: String =
                sqlx::query_scalar("SELECT status FROM parties WHERE id=$1 FOR UPDATE")
                    .bind(&party)
                    .fetch_optional(&mut *tx)
                    .await?
                    .ok_or_else(|| ApiError::new("not-found", "ไม่พบข้อมูลตี้"))?;
            if status == "cancelled" {
                return Err(ApiError::new("failed-precondition", "ตี้นี้ถูกยกเลิกไปแล้ว"));
            }
            sqlx::query("UPDATE parties SET status='cancelled',cancelled_at=now(),updated_at=now() WHERE id=$1").bind(&party).execute(&mut *tx).await?;
            let members: Vec<String> =
                sqlx::query_scalar("SELECT user_id FROM party_members WHERE party_id=$1")
                    .bind(&party)
                    .fetch_all(&mut *tx)
                    .await?;
            let users: Vec<&str> = members.iter().map(String::as_str).collect();
            events::publish(&mut tx, &users, "parties", Some(&party)).await?;
            audit(
                &mut tx,
                &actor.uid,
                "cancelParty",
                Some(&party),
                json!({"before":{"status":status},"note":reason}),
            )
            .await?;
            tx.commit().await?;
            Ok(json!({"success":true}))
        }
        "serviceStatus" => {
            let (maintenance, revision) = config(state, service_status::CONFIG_ID).await?;
            let (web_system, web_system_revision) = config(state, crate::web_system::CONFIG_ID).await?;
            Ok(json!({
                "status": service_status::snapshot(state).await,
                "maintenance": maintenance.unwrap_or(json!({})),
                "revision": revision,
                "webSystem": web_system.unwrap_or(json!({})),
                "webSystemRevision": web_system_revision,
                "feedback": {
                    "new": count(state, "SELECT count(*) FROM app_feedback WHERE status='new'").await?,
                    "bugsLastHour": count(state, "SELECT count(*) FROM app_feedback WHERE kind='bug' AND created_at>now()-interval '1 hour'").await?,
                },
            }))
        }
        "saveMaintenance" => {
            let saved = save_config(
                state,
                &actor.uid,
                service_status::CONFIG_ID,
                &data["revision"],
                service_status::validate(&data["maintenance"])?,
                false,
            )
            .await?;
            // Takes effect on the next request, not after the cache expires.
            service_status::invalidate();
            Ok(saved)
        }
        "saveWebSystem" => {
            let (current, _) = config(state, crate::web_system::CONFIG_ID).await?;
            let version = current
                .as_ref()
                .and_then(|value| value["clientResetVersion"].as_i64())
                .unwrap_or(0);
            let patch = crate::web_system::validate(&data["webSystem"], version)?;
            save_config(
                state,
                &actor.uid,
                crate::web_system::CONFIG_ID,
                &data["revision"],
                patch,
                true,
            )
            .await
        }
        "resetAutoProtect" => {
            let mut tx = state.db.begin().await?;
            audit(&mut tx, &actor.uid, "resetAutoProtect", None, json!({})).await?;
            tx.commit().await?;
            service_status::reset_breaker();
            Ok(json!({"success":true}))
        }
        "feedback" => {
            let status = data["status"]
                .as_str()
                .filter(|s| feedback::STATUSES.contains(s))
                .unwrap_or("all");
            let kind = data["kind"]
                .as_str()
                .filter(|k| matches!(*k, "bug" | "feedback"))
                .unwrap_or("all");
            // Cursor: `<created ms>:<id>` of the last row already shown.
            let cursor = data["cursor"]
                .as_str()
                .and_then(|c| c.split_once(':'))
                .and_then(|(ms, id)| {
                    Some((
                        chrono::DateTime::<Utc>::from_timestamp_millis(ms.parse().ok()?)?,
                        Uuid::parse_str(id).ok()?,
                    ))
                });
            let rows = sqlx::query(
                "SELECT id,user_id,kind,message,app_version,app_build,platform,os_version,screen,status,admin_note,
                   created_at,updated_at,screenshot IS NOT NULL AS has_screenshot
                 FROM app_feedback WHERE ($1='all' OR status=$1) AND ($2='all' OR kind=$2)
                   AND ($3::timestamptz IS NULL OR (created_at,id)<($3,$4))
                 ORDER BY created_at DESC,id DESC LIMIT 31",
            )
            .bind(status)
            .bind(kind)
            .bind(cursor.map(|(at, _)| at))
            .bind(cursor.map(|(_, id)| id).unwrap_or_default())
            .fetch_all(&state.db)
            .await?;
            let next = (rows.len() > 30).then(|| {
                let last = &rows[29];
                format!(
                    "{}:{}",
                    last.get::<chrono::DateTime<Utc>, _>("created_at")
                        .timestamp_millis(),
                    last.get::<Uuid, _>("id")
                )
            });
            Ok(
                json!({"rows": rows.iter().take(30).map(|row| feedback::row_json(row, false)).collect::<Vec<_>>(), "cursor": next}),
            )
        }
        "feedbackDetail" => {
            let id = Uuid::parse_str(data["id"].as_str().unwrap_or_default())
                .map_err(|_| ApiError::invalid("รหัสไม่ถูกต้อง"))?;
            let row = sqlx::query(
                "SELECT id,user_id,kind,message,app_version,app_build,platform,os_version,screen,screenshot,status,admin_note,created_at,updated_at,screenshot IS NOT NULL AS has_screenshot FROM app_feedback WHERE id=$1",
            )
            .bind(id)
            .fetch_optional(&state.db)
            .await?
            .ok_or_else(|| ApiError::new("not-found", "ไม่พบรายงานนี้"))?;
            let reporter = person(state, Some(row.get::<String, _>("user_id"))).await?;
            Ok(json!({"feedback": feedback::row_json(&row, true), "reporter": reporter}))
        }
        "updateFeedback" => {
            let id = Uuid::parse_str(data["id"].as_str().unwrap_or_default())
                .map_err(|_| ApiError::invalid("รหัสไม่ถูกต้อง"))?;
            let status = data["status"]
                .as_str()
                .filter(|s| feedback::STATUSES.contains(s))
                .ok_or_else(|| ApiError::invalid("สถานะไม่ถูกต้อง"))?;
            let note = note(&data);
            let mut tx = state.db.begin().await?;
            let before: Option<String> =
                sqlx::query_scalar("SELECT status FROM app_feedback WHERE id=$1 FOR UPDATE")
                    .bind(id)
                    .fetch_optional(&mut *tx)
                    .await?;
            let before = before.ok_or_else(|| ApiError::new("not-found", "ไม่พบรายงานนี้"))?;
            // A closed report no longer needs its screenshot.
            sqlx::query(
                "UPDATE app_feedback SET status=$2,admin_note=$3,updated_at=now(),
                   screenshot=CASE WHEN $2 IN ('resolved','dismissed') THEN NULL ELSE screenshot END
                 WHERE id=$1",
            )
            .bind(id)
            .bind(status)
            .bind(&note)
            .execute(&mut *tx)
            .await?;
            audit(
                &mut tx,
                &actor.uid,
                "updateFeedback",
                Some(&id.to_string()),
                json!({"before":{"status":before},"after":{"status":status},"note":note}),
            )
            .await?;
            tx.commit().await?;
            Ok(json!({"success":true}))
        }
        "settings" => {
            let (version, revision) = config(state, "version").await?;
            let (remote, etag) = config(state, "remoteConfig").await?;
            let (ops, ops_revision) = config(state, "adminOperations").await?;
            let (trial, trial_revision) = config(state, "plusTrial").await?;
            let (plus_features, plus_features_revision) = config(state, "plusFeatures").await?;
            Ok(
                json!({"version":version.unwrap_or(json!({})),"revision":revision,"features":remote.clone().unwrap_or(json!({})),"etag":etag,
                "remoteParameters":remote.unwrap_or(json!({})),"remoteConditions":[],"opsConfig":operations(ops.as_ref()),"opsRevision":ops_revision,"plusTrial":trial.unwrap_or(json!({})),"plusTrialRevision":trial_revision,
                "plusFeatures": crate::policy::normalize_plus_features_map(plus_features.as_ref()),"plusFeaturesRevision":plus_features_revision,
                "systemInfo":{"projectId":"campusmate-rust","region":"sin","emailSenderConfigured":true,"mediaSigningConfigured":state.media.is_some(),
                    "notificationProvider":"Expo Push","encryption":"E2EE","configRefreshMinutes":60}}),
            )
        }
        "savePlusFeatures" => {
            let obj = data["features"]
                .as_object()
                .ok_or_else(|| ApiError::invalid("ค่าสิทธิ์ Plus ไม่ถูกต้อง"))?;
            for (k, v) in obj {
                if !crate::policy::PLUS_FEATURES.contains(&k.as_str()) || !v.is_boolean() {
                    return Err(ApiError::invalid(format!("ฟีเจอร์ Plus ไม่ถูกต้อง: {k}")));
                }
            }
            let normalized = crate::policy::normalize_plus_features_map(Some(&json!({"features": obj})));
            save_config(
                state,
                &actor.uid,
                "plusFeatures",
                &data["revision"],
                json!({ "features": normalized }),
                false,
            )
            .await
        }
        "saveVersion" => {
            save_config(
                state,
                &actor.uid,
                "version",
                &data["revision"],
                validate_version(&data["version"])?,
                true,
            )
            .await
        }
        "saveTrialWindow" => {
            let window = &data["window"];
            let enabled = window["enabled"].as_bool().ok_or_else(|| ApiError::invalid("ต้องระบุเปิด/ปิดช่วงทดลองใช้"))?;
            let starts = window["startsAt"].as_i64().unwrap_or(0);
            let ends = window["endsAt"].as_i64().unwrap_or(0);
            if enabled && (starts <= 0 || ends <= starts) {
                return Err(ApiError::invalid("ช่วงทดลองใช้ต้องมีวันเริ่มและวันสิ้นสุดที่ถูกต้อง"));
            }
            let patch = json!({"enabled": enabled, "startsAt": starts, "endsAt": ends, "trialDays": 7});
            save_config(state, &actor.uid, "plusTrial", &data["revision"], patch, false).await
        }        "saveOperations" => {
            let ops = operations(Some(&data["config"]));
            save_config(
                state,
                &actor.uid,
                "adminOperations",
                &data["revision"],
                ops,
                false,
            )
            .await
        }
        "saveFeatures" | "saveRemoteParameters" | "validateRemoteParameters" => {
            let values = if op == "saveFeatures" {
                &data["features"]
            } else {
                &data["parameters"]
            };
            let values = values
                .as_object()
                .filter(|v| v.len() <= 100)
                .ok_or_else(|| ApiError::invalid("ค่าฟีเจอร์ไม่ถูกต้อง"))?;
            if values.iter().any(|(k, v)| {
                k.len() > 100
                    || !k.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
                    || v.as_str().is_none_or(|s| s.len() > 5000)
            }) {
                return Err(ApiError::invalid("ค่าฟีเจอร์ไม่ถูกต้อง"));
            }
            if op == "validateRemoteParameters" {
                return Ok(json!({"valid":true,"changed":values.len()}));
            }
            save_config(
                state,
                &actor.uid,
                "remoteConfig",
                &data["etag"],
                Value::Object(values.clone()),
                true,
            )
            .await
        }
        "previewNotification" | "sendNotification" => announcement(state, &actor, &op, &data).await,
        "notificationHistory" => {
            let rows = sqlx::query("SELECT id::text AS id,details,(extract(epoch FROM created_at)*1000)::bigint AS ms FROM admin_audit WHERE action='sendNotification' ORDER BY created_at DESC LIMIT 50")
                .fetch_all(&state.db).await?;
            Ok(
                json!({"rows": rows.iter().map(|r| { let mut d: Value = r.get("details"); d["id"] = json!(r.get::<String,_>("id")); d["createdAt"] = iso(r.get("ms")); d }).collect::<Vec<_>>()}),
            )
        }
        "notificationReceipts" => Ok(json!({"handedOff":0,"error":0,"pending":0})),
        "previewAccountDeletion" => {
            let uid = id(&data["uid"])?;
            let p = person(state, Some(uid.clone())).await?;
            Ok(
                json!({"uid":uid,"account":p,"conversations":sqlx::query_scalar::<_,i64>("SELECT count(*) FROM conversation_members WHERE user_id=$1").bind(&uid).fetch_one(&state.db).await?}),
            )
        }
        "deleteAccount" => Err(ApiError::new(
            "failed-precondition",
            "การลบบัญชีต้องให้เจ้าของยืนยันด้วยรหัสจากอีเมล หรือระงับบัญชีแทน",
        )),
        "emailHealth" => email_health(state).await,
        "sendEmail" => send_email(state, &actor, &data).await,
        _ => Err(ApiError::invalid("คำสั่งไม่รองรับ")),
    }
}

const MAIL_SENDER: &str = "noreply@getcampusmate.app";

/// Health of the mail queue. The API holds no SMTP secrets: the separate mail
/// worker sends, so a queued email that waits too long means it has stopped.
async fn email_health(state: &AppState) -> Result<Value, ApiError> {
    let row = sqlx::query(
        "SELECT count(*) FILTER (WHERE finished_at IS NULL) AS pending,
                coalesce(extract(epoch FROM now()-min(created_at) FILTER (WHERE finished_at IS NULL)),0)::bigint AS oldest,
                count(*) FILTER (WHERE delivered_at > now()-interval '24 hours') AS delivered,
                count(*) FILTER (WHERE finished_at > now()-interval '24 hours' AND delivered_at IS NULL) AS failed,
                (extract(epoch FROM max(delivered_at))*1000)::bigint AS last_ms
         FROM outbox WHERE created_at > now()-interval '7 days'",
    )
    .fetch_one(&state.db)
    .await?;
    let pending: i64 = row.get("pending");
    let oldest: i64 = row.get("oldest");
    if pending > 0 && oldest > 15 * 60 {
        return Err(ApiError::new(
            "unavailable",
            format!("ระบบส่งอีเมลค้าง: มี {pending} ฉบับรอส่งนานกว่า {} นาที", oldest / 60),
        ));
    }
    Ok(json!({
        "sender": MAIL_SENDER,
        "pending": pending,
        "deliveredLast24h": row.get::<i64, _>("delivered"),
        "failedLast24h": row.get::<i64, _>("failed"),
        "lastDeliveredAt": iso(row.get("last_ms")),
    }))
}

/// Queues an account email for the mail worker on an admin's behalf, the
/// same way the app does. `requestId` makes a repeated click queue one email.
async fn send_email(state: &AppState, actor: &Actor, data: &Value) -> Result<Value, ApiError> {
    let uid = id(&data["uid"])?;
    let kind = data["kind"].as_str().unwrap_or_default();
    let request_id = data["requestId"].as_str().filter(|v| !v.is_empty() && v.len() <= 100);
    let mut tx = state.db.begin().await?;
    let row = sqlx::query("SELECT id AS user_id,email,email_verified,role FROM accounts WHERE id=$1 AND NOT suspended AND deleted_at IS NULL FOR UPDATE")
        .bind(&uid)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| ApiError::invalid("ไม่พบบัญชีที่ใช้งานได้ หรือบัญชีถูกระงับ"))?;
    let user = auth::principal(&row)?;
    if let Some(request_id) = request_id {
        let earlier: Option<String> = sqlx::query_scalar("SELECT details->>'to' FROM admin_audit WHERE action='sendEmail' AND target_id=$1 AND details->>'requestId'=$2 LIMIT 1")
            .bind(&uid)
            .bind(request_id)
            .fetch_optional(&mut *tx)
            .await?;
        if let Some(to) = earlier {
            return Ok(json!({"to": to, "kind": kind, "queued": true, "sender": MAIL_SENDER}));
        }
    }
    let outbox_kind = match kind {
        "verification" => "verify_email",
        "passwordReset" => "reset_password",
        "campusChange" => "change_email",
        "googleNotice" => {
            return Err(ApiError::new(
                "failed-precondition",
                "ยังไม่มีอีเมลแนะนำการเข้าสู่ระบบด้วย Google ส่งลิงก์รีเซ็ตรหัสผ่านแทนเพื่อให้ตั้งรหัสผ่านได้",
            ))
        }
        _ => return Err(ApiError::invalid("ประเภทอีเมลไม่ถูกต้อง")),
    };
    if kind == "verification" && user.email_verified {
        return Err(ApiError::new("failed-precondition", "บัญชีนี้ยืนยันอีเมลแล้ว"));
    }
    let recent: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM outbox WHERE user_id=$1 AND kind=$2 AND created_at>now()-interval '60 seconds')")
        .bind(&uid)
        .bind(outbox_kind)
        .fetch_one(&mut *tx)
        .await?;
    if recent {
        return Err(ApiError::new("resource-exhausted", "เพิ่งส่งอีเมลประเภทนี้ไป กรุณารอ 1 นาทีแล้วลองใหม่"));
    }
    let to = match kind {
        "verification" => {
            auth::enqueue_challenge(&mut tx, &user, "verify_email", 24.0 * 60.0 * 60.0).await?;
            user.email.clone()
        }
        "passwordReset" => {
            auth::enqueue_challenge(&mut tx, &user, "reset_password", 60.0 * 60.0).await?;
            user.email.clone()
        }
        _ => {
            // Resends the pending university-address change with a fresh link.
            let new_email: String = sqlx::query_scalar("SELECT new_email FROM auth_challenges WHERE user_id=$1 AND kind='change_email' AND new_email IS NOT NULL ORDER BY expires_at DESC LIMIT 1")
                .bind(&uid)
                .fetch_optional(&mut *tx)
                .await?
                .ok_or_else(|| ApiError::new("failed-precondition", "บัญชีนี้ไม่มีคำขอเปลี่ยนอีเมลมหาวิทยาลัย"))?;
            let taken: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM accounts WHERE email=$1 AND id<>$2)")
                .bind(&new_email)
                .bind(&uid)
                .fetch_one(&mut *tx)
                .await?;
            if taken {
                return Err(ApiError::new("already-exists", "อีเมลใหม่นี้ถูกใช้กับบัญชีอื่นแล้ว"));
            }
            let token = auth::new_token()?;
            sqlx::query("UPDATE auth_challenges SET used_at=now() WHERE user_id=$1 AND kind='change_email' AND used_at IS NULL")
                .bind(&uid)
                .execute(&mut *tx)
                .await?;
            sqlx::query("INSERT INTO auth_challenges(user_id,kind,token_hash,expires_at,new_email) VALUES($1,'change_email',$2,now()+interval '24 hours',$3)")
                .bind(&uid)
                .bind(auth::token_hash(&token)?)
                .bind(&new_email)
                .execute(&mut *tx)
                .await?;
            sqlx::query("INSERT INTO outbox(kind,user_id,payload) VALUES('change_email',$1,$2)")
                .bind(&uid)
                .bind(json!({"email": new_email, "token": token}))
                .execute(&mut *tx)
                .await?;
            new_email
        }
    };
    audit(&mut tx, &actor.uid, "sendEmail", Some(uid.as_str()), json!({"kind": kind, "to": to, "requestId": request_id})).await?;
    tx.commit().await?;
    Ok(json!({"to": to, "kind": kind, "queued": true, "sender": MAIL_SENDER}))
}

/// Admin announcements: preview counts recipients; send enqueues one inbox
/// row and push job per active recipient (respecting notification switches).
async fn announcement(
    state: &AppState,
    actor: &Actor,
    op: &str,
    data: &Value,
) -> Result<Value, ApiError> {
    let (ops, _) = config(state, "adminOperations").await?;
    let policy = operations(ops.as_ref());
    if policy["customNotificationsEnabled"] != true {
        return Err(ApiError::new(
            "failed-precondition",
            "การส่งแจ้งเตือนถูกปิดในหน้าตั้งค่า",
        ));
    }
    let max = policy["maxNotificationRecipients"].as_i64().unwrap_or(500);
    if op == "sendNotification" {
        let preview = data["id"]
            .as_str()
            .and_then(|v| Uuid::parse_str(v).ok())
            .ok_or_else(|| ApiError::invalid("คำขอส่งไม่ถูกต้อง"))?;
        let mut tx = state.db.begin().await?;
        let details: Value = sqlx::query_scalar("SELECT details FROM admin_audit WHERE id=$1 AND actor_id=$2 AND action='previewNotification' AND created_at>now()-interval '5 minutes' FOR UPDATE")
            .bind(preview).bind(&actor.uid).fetch_optional(&mut *tx).await?
            .ok_or_else(|| ApiError::new("failed-precondition", "ตัวอย่างหมดอายุ กรุณาตรวจผู้รับใหม่"))?;
        let already: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM admin_audit WHERE action='sendNotification' AND target_id=$1)")
            .bind(preview.to_string()).fetch_one(&mut *tx).await?;
        if already {
            return Err(ApiError::new("failed-precondition", "คำขอนี้ส่งแล้ว"));
        }
        let uids: Vec<String> = serde_json::from_value(details["uids"].clone()).unwrap_or_default();
        let mut target = Map::new();
        if let Some(route) = details["route"].as_str() {
            target.insert("route".into(), json!(route));
        }
        let notice = notify::system(
            "admin_announcement",
            details["title"].as_str().unwrap_or("CampusMate"),
            details["body"].as_str().unwrap_or_default(),
            target,
        );
        let mut sent = 0;
        for uid in &uids {
            let active: bool = sqlx::query_scalar(
                "SELECT NOT suspended AND deleted_at IS NULL FROM accounts WHERE id=$1",
            )
            .bind(uid)
            .fetch_optional(&mut *tx)
            .await?
            .unwrap_or(false);
            if active {
                notify::enqueue(&mut tx, uid, &format!("announcement:{preview}"), &notice).await?;
                sent += 1;
            }
        }
        let result = json!({"persisted":sent,"accepted":sent,"failed":0,"devices":Value::Null,"skipped":uids.len()-sent,"state":"accepted",
            "title":details["title"],"body":details["body"],"audience":details["audience"],"recipients":uids.len()});
        audit(
            &mut tx,
            &actor.uid,
            "sendNotification",
            Some(&preview.to_string()),
            result.clone(),
        )
        .await?;
        tx.commit().await?;
        return Ok(result);
    }
    let title: String = data["title"]
        .as_str()
        .unwrap_or_default()
        .trim()
        .chars()
        .take(120)
        .collect();
    let body: String = data["body"]
        .as_str()
        .unwrap_or_default()
        .trim()
        .chars()
        .take(500)
        .collect();
    if title.is_empty() || body.is_empty() {
        return Err(ApiError::invalid("กรุณาระบุหัวข้อและข้อความ"));
    }
    let route = data["route"]
        .as_str()
        .filter(|r| r.starts_with('/') && r.len() <= 200 && !r.contains("//"));
    let uids: Vec<String> = if data["audience"] == "all" {
        sqlx::query_scalar("SELECT id FROM accounts WHERE NOT suspended AND deleted_at IS NULL ORDER BY id LIMIT $1").bind(max + 1).fetch_all(&state.db).await?
    } else {
        let wanted: Vec<String> = data["uids"]
            .as_array()
            .cloned()
            .unwrap_or_default()
            .iter()
            .filter_map(|v| v.as_str().map(str::to_owned))
            .collect();
        sqlx::query_scalar(
            "SELECT id FROM accounts WHERE id=ANY($1) AND NOT suspended AND deleted_at IS NULL",
        )
        .bind(&wanted)
        .fetch_all(&state.db)
        .await?
    };
    if uids.len() as i64 > max {
        return Err(ApiError::new("resource-exhausted", "จำนวนผู้รับเกินเพดานต่อครั้ง"));
    }
    if uids.is_empty() {
        return Err(ApiError::new("failed-precondition", "ไม่มีบัญชีที่รับแจ้งเตือนได้"));
    }
    let mut tx = state.db.begin().await?;
    let preview: Uuid = sqlx::query_scalar("INSERT INTO admin_audit(actor_id,action,details) VALUES($1,'previewNotification',$2) RETURNING id")
        .bind(&actor.uid).bind(json!({"title":title,"body":body,"route":route,"audience":data["audience"],"uids":uids})).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(
        json!({"id":preview,"title":title,"body":body,"route":route,"audience":data["audience"],"recipients":uids.len(),"devices":Value::Null,"excluded":0,
        "expiresAt":(Utc::now()+chrono::Duration::minutes(5)).to_rfc3339()}),
    )
}

/// Legacy `uploadPlacePhoto` is replaced by `saveSpot` with an HTTPS photo URL.
pub async fn upload_place_photo(
    state: &AppState,
    headers: &HeaderMap,
    _: Value,
) -> Result<Value, ApiError> {
    actor(state, headers).await?;
    Err(ApiError::new(
        "unimplemented",
        "ใช้ saveSpot พร้อมลิงก์รูปภาพ HTTPS แทน",
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn super_admin_requires_verified_exact_email() {
        assert!(is_super_admin("6710210317@psu.ac.th", true));
        assert!(is_super_admin(" 6710210317@PSU.AC.TH", true));
        assert!(!is_super_admin("6710210317@psu.ac.th", false));
        assert!(!is_super_admin("6710210318@psu.ac.th", true));
    }

    #[test]
    fn version_settings_are_validated() {
        assert!(validate_version(&json!({"enabled":true,"latestVersion":"1.2.3"})).is_ok());
        assert!(validate_version(&json!({"latestVersion":"1.2"})).is_err());
        assert!(validate_version(&json!({"appStoreUrl":"https://evil.example"})).is_err());
        assert!(validate_version(&json!({"forceUpdate":true})).is_err());
        assert!(validate_version(&json!({"unknown":true})).is_err());
    }
}
