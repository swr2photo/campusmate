//! University campuses: centre and radius from OpenStreetMap (2026-10-30),
//! radius = farthest corner of the campus bounding box plus 500 m, clamped to
//! 1.5-3 km. Places are scoped to the caller's campus: the one picked in the
//! profile (`campusId`) when it belongs to their institution, else the
//! institution's first listed campus. Institutions without a campus here get
//! no places rather than another school's.
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::PgPool;
use std::sync::LazyLock;

use crate::error::ApiError;

/// Public venues within this distance of the campus centre can be chosen for
/// meeting outside the university.
pub const OFF_CAMPUS_RADIUS_METERS: f64 = 10_000.0;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Campus {
    pub institution: String,
    pub id: String,
    pub name: String,
    pub latitude: f64,
    pub longitude: f64,
    pub radius_meters: f64,
}

static CAMPUSES: LazyLock<Vec<Campus>> =
    LazyLock::new(|| serde_json::from_str(include_str!("campuses.json")).expect("campus list"));

pub fn meters((lat1, lon1): (f64, f64), (lat2, lon2): (f64, f64)) -> f64 {
    crate::distance::haversine_km((lat1, lon1), (lat2, lon2)) * 1000.0
}

impl Campus {
    fn distance(&self, latitude: f64, longitude: f64) -> f64 {
        if !latitude.is_finite() || !longitude.is_finite()
            || !(-90.0..=90.0).contains(&latitude) || !(-180.0..=180.0).contains(&longitude) {
            return f64::INFINITY;
        }
        meters((self.latitude, self.longitude), (latitude, longitude))
    }
    pub fn contains(&self, latitude: f64, longitude: f64) -> bool {
        self.distance(latitude, longitude) <= self.radius_meters
    }
    pub fn near(&self, latitude: f64, longitude: f64) -> bool {
        self.distance(latitude, longitude) <= OFF_CAMPUS_RADIUS_METERS
    }
    /// A place belongs to the campus it names, else the one around its
    /// coordinates. Unattributed legacy places are excluded until reviewed.
    pub fn holds(&self, spot: &Value) -> bool {
        let tagged = spot.get("campusId");
        if tagged.is_some_and(|id| id.as_str() != Some(&self.id)) {
            return false;
        }
        let has_coordinates = ["latitude", "longitude", "lat", "lng"].iter().any(|key| spot.get(*key).is_some());
        match coordinates(spot) {
            Some((latitude, longitude)) => self.contains(latitude, longitude),
            None if has_coordinates => false,
            None => tagged.is_some(),
        }
    }
    pub fn summary(&self) -> Value {
        json!({
            "id": self.id,
            "name": self.name,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "radiusMeters": self.radius_meters,
            "offCampusRadiusMeters": OFF_CAMPUS_RADIUS_METERS,
        })
    }
}

/// Canonical fields take precedence over aliases; malformed partial data never
/// becomes an unlocated campus tag or a made-up campus-centre coordinate.
pub fn coordinates(spot: &Value) -> Option<(f64, f64)> {
    let lat = spot.get("latitude").or_else(|| spot.get("lat"))?.as_f64()?;
    let lng = spot.get("longitude").or_else(|| spot.get("lng"))?.as_f64()?;
    (lat.is_finite() && lng.is_finite() && (-90.0..=90.0).contains(&lat) && (-180.0..=180.0).contains(&lng)).then_some((lat, lng))
}

pub fn of_institution(institution: &str) -> Vec<&'static Campus> {
    CAMPUSES.iter().filter(|c| c.institution == institution).collect()
}

/// The campus for an email address and an optional profile pick.
pub fn resolve(email: &str, chosen: Option<&str>) -> Option<&'static Campus> {
    let campuses = of_institution(&crate::education::id(email));
    chosen
        .and_then(|id| campuses.iter().copied().find(|c| c.id == id))
        .or_else(|| campuses.first().copied())
}

/// True when `id` is a campus of the institution behind `email`.
pub fn belongs(email: &str, id: &str) -> bool {
    of_institution(&crate::education::id(email))
        .iter()
        .any(|c| c.id == id)
}

/// The signed-in user's campus, read from their saved profile pick.
pub async fn for_user(
    db: &PgPool,
    uid: &str,
    email: &str,
) -> Result<Option<&'static Campus>, ApiError> {
    let chosen: Option<String> =
        sqlx::query_scalar("SELECT raw->>'campusId' FROM profiles WHERE user_id=$1")
            .bind(uid)
            .fetch_optional(db)
            .await?
            .flatten();
    Ok(resolve(email, chosen.as_deref()))
}

/// Every campus of the user's institution, for the profile picker.
pub fn choices(email: &str) -> Vec<Value> {
    of_institution(&crate::education::id(email))
        .into_iter()
        .map(Campus::summary)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_campus_belongs_to_a_known_institution_and_has_a_sane_radius() {
        assert!(!CAMPUSES.is_empty());
        for campus in CAMPUSES.iter() {
            assert!(crate::education::known(&campus.institution), "{}", campus.id);
            assert!(campus.id.starts_with(&format!("{}-", campus.institution)));
            assert!((1000.0..=3000.0).contains(&campus.radius_meters), "{}", campus.id);
            assert!((5.5..=20.6).contains(&campus.latitude), "{}", campus.id);
            assert!((97.3..=105.7).contains(&campus.longitude), "{}", campus.id);
        }
    }

    #[test]
    fn a_pick_from_another_institution_falls_back_to_your_own_campus() {
        let own = resolve("6710210317@psu.ac.th", Some("cu-samyan")).unwrap();
        assert_eq!(own.id, "psu-hatyai");
        let picked = resolve("6710210317@psu.ac.th", Some("psu-phuket")).unwrap();
        assert_eq!(picked.id, "psu-phuket");
        assert!(belongs("6710210317@psu.ac.th", "psu-trang"));
        assert!(!belongs("6710210317@psu.ac.th", "cu-samyan"));
        assert!(resolve("someone@example.com", None).is_none());
    }

    #[test]
    fn songkhla_rajabhat_students_get_the_khao_rup_chang_campus() {
        let campus = resolve("someone@parichat.skru.ac.th", None).unwrap();
        assert_eq!(campus.id, "skru-songkhla");
        assert!(campus.contains(7.165529, 100.610990));
        assert!(belongs("someone@parichat.skru.ac.th", "skru-satun"));
    }

    #[test]
    fn hat_yai_contains_its_own_gym_but_not_bangkok() {
        let campus = resolve("6710210317@psu.ac.th", None).unwrap();
        assert!(campus.contains(7.010716, 100.501053));
        assert!(!campus.contains(13.743089, 100.532873));
        assert!(campus.near(7.0, 100.47));
        assert!(!campus.near(f64::NAN, 100.5));
        assert!(!campus.holds(&json!({"name":"legacy, no coordinates"})));
        assert!(campus.holds(&json!({"campusId":"psu-hatyai","name":"reviewed campus place"})));
        assert!(!campus.holds(&json!({"campusId":"psu-hatyai","latitude":13.743089,"longitude":100.532873})));
        assert!(!campus.holds(&json!({"campusId":"psu-hatyai","latitude":null,"longitude":100.5})));
        assert!(!campus.contains(367.008453,100.497914));
        assert!(!campus.holds(&json!({"campusId":"psu-phuket","latitude":7.0107,"longitude":100.5010})));
        let chula = resolve("someone@chula.ac.th", None).unwrap();
        assert!(!chula.holds(&json!({"name":"legacy, no coordinates"})));
        assert!(chula.holds(&json!({"lat":13.7406,"lng":100.5310})));
    }
}
