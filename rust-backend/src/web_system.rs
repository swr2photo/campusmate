//! Web-only system settings: the countdown banner target and the client
//! cache reset version. Stored in `app_config` id `web_system`.
use chrono::DateTime;
use serde_json::{json, Value};

use crate::{error::ApiError, AppState};

pub const CONFIG_ID: &str = "web_system";
pub const DEFAULT_COUNTDOWN_TARGET: &str = "2026-11-20T23:59:59Z";

pub async fn snapshot(state: &AppState) -> Value {
    let stored: Option<Value> = sqlx::query_scalar("SELECT data FROM app_config WHERE id=$1")
        .bind(CONFIG_ID)
        .fetch_optional(&state.db)
        .await
        .ok()
        .flatten();
    let stored = stored.unwrap_or_else(|| json!({}));
    json!({
        "countdownTargetIso": stored["countdownTargetIso"]
            .as_str()
            .filter(|v| !v.is_empty())
            .unwrap_or(DEFAULT_COUNTDOWN_TARGET),
        "clientResetVersion": stored["clientResetVersion"].as_i64().unwrap_or(0),
    })
}

/// Validates an admin patch into the keys to merge. `bumpClientReset` becomes
/// the next `clientResetVersion`, so every save only moves the version forward.
pub fn validate(data: &Value, current_version: i64) -> Result<Value, ApiError> {
    let raw = data
        .as_object()
        .ok_or_else(|| ApiError::invalid("การตั้งค่าไม่ถูกต้อง"))?;
    let mut patch = serde_json::Map::new();
    for (key, value) in raw {
        match key.as_str() {
            "countdownTargetIso" => {
                let iso = value
                    .as_str()
                    .filter(|v| DateTime::parse_from_rfc3339(v).is_ok())
                    .ok_or_else(|| ApiError::invalid("เวลาเป้าหมายไม่ถูกต้อง"))?;
                patch.insert(key.clone(), json!(iso));
            }
            "bumpClientReset" => {
                if value.as_bool() != Some(true) {
                    return Err(ApiError::invalid("การตั้งค่า bumpClientReset ไม่ถูกต้อง"));
                }
                patch.insert("clientResetVersion".into(), json!(current_version + 1));
            }
            _ => return Err(ApiError::invalid(format!("การตั้งค่า {key} ไม่ถูกต้อง"))),
        }
    }
    Ok(Value::Object(patch))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bump_moves_the_version_forward_only() {
        let patch = validate(&json!({"bumpClientReset": true}), 4).unwrap();
        assert_eq!(patch["clientResetVersion"], 5);
    }

    #[test]
    fn countdown_target_must_be_rfc3339() {
        assert!(validate(&json!({"countdownTargetIso": "2026-11-20T23:59:59Z"}), 0).is_ok());
        assert!(validate(&json!({"countdownTargetIso": "tomorrow"}), 0).is_err());
        assert!(validate(&json!({"unknown": 1}), 0).is_err());
    }
}
