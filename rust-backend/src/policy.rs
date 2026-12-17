//! Ports of functions/plusEntitlements.js and functions/profileVisibilityPolicy.js.
//! Keep these in lockstep with the Node versions: they decide who may be shown.

use serde_json::{json, Value};

use crate::value::is_safe_integer;

pub const PLUS_ENTITLEMENT: &str = "campusmate_plus";
pub const PLUS_FEATURES: [&str; 11] = [
    "noAds",
    "advancedFilters",
    "incomingLikeProfiles",
    "unlimitedRewind",
    "incognito",
    "campusPassport",
    "profileBoost",
    "superLike",
    "partyVip",
    "readReceipts",
    "vipBadge",
];

pub fn default_plus_features_map() -> serde_json::Map<String, Value> {
    PLUS_FEATURES
        .iter()
        .map(|f| ((*f).to_owned(), Value::Bool(true)))
        .collect()
}

pub fn normalize_plus_features_map(config: Option<&Value>) -> serde_json::Map<String, Value> {
    let mut map = default_plus_features_map();
    let Some(cfg) = config else {
        return map;
    };
    let source = cfg
        .get("features")
        .and_then(Value::as_object)
        .or_else(|| cfg.as_object());
    if let Some(obj) = source {
        for feature in PLUS_FEATURES {
            if let Some(enabled) = obj.get(feature).and_then(Value::as_bool) {
                map.insert(feature.to_owned(), Value::Bool(enabled));
            }
        }
    }
    map
}

pub fn is_plus_feature_enabled_in_config(config: Option<&Value>, feature: &str) -> bool {
    if !PLUS_FEATURES.contains(&feature) {
        return false;
    }
    let Some(cfg) = config else {
        return true;
    };
    let source = cfg
        .get("features")
        .and_then(Value::as_object)
        .or_else(|| cfg.as_object());
    source
        .and_then(|obj| obj.get(feature))
        .and_then(Value::as_bool)
        .unwrap_or(true)
}

pub async fn load_plus_features_config(db: &sqlx::PgPool) -> Value {
    sqlx::query_scalar::<_, Value>("SELECT data FROM app_config WHERE id='plusFeatures'")
        .fetch_optional(db)
        .await
        .ok()
        .flatten()
        .unwrap_or(Value::Null)
}

pub async fn load_plus_features_config_conn(conn: &mut sqlx::PgConnection) -> Value {
    sqlx::query_scalar::<_, Value>("SELECT data FROM app_config WHERE id='plusFeatures'")
        .fetch_optional(conn)
        .await
        .ok()
        .flatten()
        .unwrap_or(Value::Null)
}

/// Set by the admin console's test revoke. It forces the free plan even when a RevenueCat, admin grant, or admin role would otherwise unlock Plus.
fn test_tier_free(record: &Value) -> bool {
    record.get("testTier").and_then(Value::as_str) == Some("free")
}

fn is_admin(record: &Value) -> bool {
    record.get("isAdmin") == Some(&Value::Bool(true))
        || record.get("isSuperAdmin") == Some(&Value::Bool(true))
        || record.get("role").and_then(Value::as_str) == Some("admin")
        || record.get("isPlus") == Some(&Value::Bool(true))
}

fn revenuecat_active(record: &Value, now_ms: i64) -> bool {
    record.get("source").and_then(Value::as_str) == Some("revenuecat")
        && record.get("entitlementId").and_then(Value::as_str) == Some(PLUS_ENTITLEMENT)
        && is_safe_integer(record.get("activeUntil")).is_some_and(|until| until > now_ms)
        && is_safe_integer(record.get("verifiedAt")).is_some_and(|at| at > 0)
}

/// Plus granted manually by an admin. It lives under `adminGrant`, which RevenueCat syncs never touch.
pub fn active_grant(record: &Value, now_ms: i64) -> Option<Value> {
    let grant = record.get("adminGrant")?;
    let until = is_safe_integer(grant.get("activeUntil")).filter(|until| *until > now_ms)?;
    let granted_at = is_safe_integer(grant.get("grantedAt")).filter(|at| *at > 0)?;
    Some(json!({"source": "admin_grant", "entitlementId": PLUS_ENTITLEMENT, "activeUntil": until, "verifiedAt": granted_at}))
}

/// Plus granted by an exclusive CampusMate promo QR or friend referral. RevenueCat syncs never touch `promoGrant`.
pub fn active_promo_grant(record: &Value, now_ms: i64) -> Option<Value> {
    let grant = record.get("promoGrant")?;
    let until = is_safe_integer(grant.get("activeUntil")).filter(|until| *until > now_ms)?;
    let granted_at = is_safe_integer(grant.get("grantedAt"))
        .or_else(|| is_safe_integer(grant.get("verifiedAt")))
        .filter(|at| *at > 0)?;
    let product_id = grant
        .get("productId")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("campusmate_promo");
    let title = grant
        .get("campaignTitle")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("โปรโมชั่น CampusMate Plus");
    Some(json!({
        "source": "promo_grant",
        "entitlementId": PLUS_ENTITLEMENT,
        "activeUntil": until,
        "verifiedAt": granted_at,
        "productId": product_id,
        "store": "campusmate_promo",
        "campaignTitle": title,
    }))
}

fn record_active_until(record: &Value) -> i64 {
    is_safe_integer(record.get("activeUntil")).unwrap_or(0)
}

/// The record clients should display: the active RevenueCat, admin grant, or promo grant with the latest expiry.
pub fn effective_record(record: &Value, now_ms: i64) -> Value {
    let mut best: Option<(i64, Value)> = if revenuecat_active(record, now_ms) {
        Some((record_active_until(record), record.clone()))
    } else {
        None
    };
    for candidate in [active_grant(record, now_ms), active_promo_grant(record, now_ms)]
        .into_iter()
        .flatten()
    {
        let until = record_active_until(&candidate);
        if best.as_ref().is_none_or(|(best_until, _)| until > *best_until) {
            best = Some((until, candidate));
        }
    }
    best.map(|(_, value)| value).unwrap_or_else(|| record.clone())
}

pub fn is_plus_active(record: Option<&Value>, now_ms: i64) -> bool {
    let Some(record) = record else { return false };
    if test_tier_free(record) {
        return false;
    }
    if is_admin(record) {
        return true;
    }
    revenuecat_active(record, now_ms)
        || active_grant(record, now_ms).is_some()
        || active_promo_grant(record, now_ms).is_some()
}

/// Free plan unlocks nothing; unknown features or globally disabled features never unlock.
pub fn has_configured_plan_feature(
    record: Option<&Value>,
    config: Option<&Value>,
    feature: &str,
    now_ms: i64,
) -> bool {
    if record.is_some_and(test_tier_free) {
        return false;
    }
    if !is_plus_feature_enabled_in_config(config, feature) {
        return false;
    }
    if record.is_some_and(is_admin) {
        return true;
    }
    is_plus_active(record, now_ms)
}

/// Free plan unlocks nothing; unknown features never unlock.
pub fn has_plan_feature(record: Option<&Value>, feature: &str, now_ms: i64) -> bool {
    has_configured_plan_feature(record, None, feature, now_ms)
}

pub struct ViewCheck<'a> {
    pub owner_exists: bool,
    pub owner_discoverable: bool,
    pub owner_is_new: bool,
    pub owner_face_verified: bool,
    pub blocked: bool,
    pub matched: bool,
    pub owner_liked_viewer: bool,
    /// `None` when there is no profileVisibility document (treated as public).
    pub visibility_mode: Option<&'a str>,
    pub owner_entitlement: Option<&'a Value>,
    pub now_ms: i64,
}

pub fn can_view_profile(viewer_id: &str, owner_id: &str, check: &ViewCheck) -> bool {
    if viewer_id.is_empty() || owner_id.is_empty() || !check.owner_exists {
        return false;
    }
    if viewer_id == owner_id {
        return true;
    }
    if check.blocked || !check.owner_face_verified {
        return false;
    }
    if check.matched {
        return true;
    }
    if (!check.owner_discoverable || check.owner_is_new) && !check.owner_liked_viewer {
        return false;
    }
    match check.visibility_mode.unwrap_or("public") {
        // An expired incognito member stays private until explicitly choosing public.
        "incognito" => {
            has_plan_feature(check.owner_entitlement, "incognito", check.now_ms)
                && check.owner_liked_viewer
        }
        "public" => true,
        _ => false, // unknown/corrupt modes fail closed
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const NOW: i64 = 1_800_000_000_000;

    fn base() -> ViewCheck<'static> {
        ViewCheck {
            owner_exists: true,
            owner_discoverable: true,
            owner_is_new: false,
            owner_face_verified: true,
            blocked: false,
            matched: false,
            owner_liked_viewer: false,
            visibility_mode: None,
            owner_entitlement: None,
            now_ms: NOW,
        }
    }

    #[test]
    fn plus_requires_verified_revenuecat_record() {
        let active = json!({ "source": "revenuecat", "entitlementId": PLUS_ENTITLEMENT, "activeUntil": NOW + 1, "verifiedAt": 1 });
        assert!(has_plan_feature(Some(&active), "incognito", NOW));
        assert!(!has_plan_feature(Some(&active), "unknownFeature", NOW));
        let expired = json!({ "source": "revenuecat", "entitlementId": PLUS_ENTITLEMENT, "activeUntil": NOW, "verifiedAt": 1 });
        assert!(!has_plan_feature(Some(&expired), "incognito", NOW));
        assert!(!has_plan_feature(None, "advancedFilters", NOW));
        assert!(has_plan_feature(
            Some(&json!({ "role": "admin" })),
            "incognito",
            NOW
        ));
        assert!(!has_plan_feature(
            Some(&json!({ "role": "admin" })),
            "anything",
            NOW
        ));
    }

    #[test]
    fn test_tier_free_overrides_admin_and_active_plus() {
        let forced_free = json!({ "testTier": "free", "role": "admin", "isPlus": true, "adminGrant": { "activeUntil": NOW + 1, "grantedAt": 1 } });
        assert!(!is_plus_active(Some(&forced_free), NOW));
        assert!(!has_plan_feature(Some(&forced_free), "incognito", NOW));
    }

    #[test]
    fn admin_grant_is_plus_until_expiry_and_stays_separate_from_revenuecat() {
        let grant = json!({ "adminGrant": { "activeUntil": NOW + 1, "grantedAt": 1 } });
        assert!(is_plus_active(Some(&grant), NOW));
        assert!(has_plan_feature(Some(&grant), "incognito", NOW));
        let expired = json!({ "adminGrant": { "activeUntil": NOW, "grantedAt": 1 } });
        assert!(!is_plus_active(Some(&expired), NOW));
        let effective = effective_record(&grant, NOW);
        assert_eq!(effective["source"], "admin_grant");
    }

    #[test]
    fn promo_grant_is_plus_until_expiry_and_prefers_latest_active_until() {
        let promo = json!({
            "promoGrant": {
                "activeUntil": NOW + 86_400_000,
                "grantedAt": 100,
                "productId": "campusmate_promo",
                "campaignTitle": "เพื่อนแนะนำเพื่อน"
            }
        });
        assert!(is_plus_active(Some(&promo), NOW));
        assert!(has_plan_feature(Some(&promo), "superLike", NOW));
        let effective = effective_record(&promo, NOW);
        assert_eq!(effective["source"], "promo_grant");
        assert_eq!(effective["store"], "campusmate_promo");

        // Admin feature config disables specific Plus perks even for active Plus grants and admins.
        let disabled_cfg = json!({"features": {"superLike": false, "profileBoost": false}});
        assert!(!has_configured_plan_feature(Some(&promo), Some(&disabled_cfg), "superLike", NOW));
        assert!(!has_configured_plan_feature(Some(&promo), Some(&disabled_cfg), "profileBoost", NOW));
        assert!(has_configured_plan_feature(Some(&promo), Some(&disabled_cfg), "advancedFilters", NOW));
        let admin_rec = json!({"role": "admin"});
        assert!(!has_configured_plan_feature(Some(&admin_rec), Some(&disabled_cfg), "profileBoost", NOW));
        assert!(has_configured_plan_feature(Some(&admin_rec), Some(&disabled_cfg), "incognito", NOW));
        let norm = normalize_plus_features_map(Some(&disabled_cfg));
        assert_eq!(norm["superLike"], json!(false));
        assert_eq!(norm["noAds"], json!(true));

        // Longer promoGrant wins over shorter RevenueCat window.
        let combined = json!({
            "source": "revenuecat",
            "entitlementId": PLUS_ENTITLEMENT,
            "activeUntil": NOW + 3_600_000,
            "verifiedAt": 100,
            "promoGrant": {
                "activeUntil": NOW + 86_400_000,
                "grantedAt": 100,
                "campaignTitle": "Open House 7 วัน"
            }
        });
        let winning = effective_record(&combined, NOW);
        assert_eq!(winning["source"], "promo_grant");
        assert_eq!(winning["activeUntil"], NOW + 86_400_000);

        let forced_free = json!({
            "testTier": "free",
            "promoGrant": { "activeUntil": NOW + 86_400_000, "grantedAt": 100 }
        });
        assert!(!is_plus_active(Some(&forced_free), NOW));
    }
    #[test]
    fn visibility_fails_closed() {
        assert!(can_view_profile("a", "b", &base()));
        assert!(!can_view_profile(
            "a",
            "b",
            &ViewCheck {
                owner_face_verified: false,
                ..base()
            }
        ));
        assert!(!can_view_profile(
            "a",
            "b",
            &ViewCheck {
                blocked: true,
                matched: true,
                ..base()
            }
        ));
        assert!(!can_view_profile(
            "a",
            "b",
            &ViewCheck {
                visibility_mode: Some("invalid"),
                ..base()
            }
        ));
        assert!(!can_view_profile(
            "a",
            "b",
            &ViewCheck {
                visibility_mode: Some("incognito"),
                owner_liked_viewer: true,
                ..base()
            }
        ));
        let plus = json!({ "source": "revenuecat", "entitlementId": PLUS_ENTITLEMENT, "activeUntil": NOW + 1, "verifiedAt": 1 });
        assert!(can_view_profile(
            "a",
            "b",
            &ViewCheck {
                visibility_mode: Some("incognito"),
                owner_liked_viewer: true,
                owner_entitlement: Some(&plus),
                ..base()
            }
        ));
        assert!(can_view_profile(
            "a",
            "b",
            &ViewCheck {
                matched: true,
                owner_discoverable: false,
                ..base()
            }
        ));
    }
}
