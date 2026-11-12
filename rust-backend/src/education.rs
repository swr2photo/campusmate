use crate::error::ApiError;
use serde_json::Value;
use std::sync::LazyLock;

static DIRECTORY: LazyLock<Vec<Value>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("education-directory.json")).expect("education directory")
});
pub fn institution(email: &str) -> Option<&'static Value> {
    let (_, domain) = email.rsplit_once('@')?;
    DIRECTORY.iter().find(|row| {
        row["domains"].as_array().is_some_and(|domains| {
            domains.iter().any(|d| {
                let s = d.as_str().unwrap_or_default();
                domain.eq_ignore_ascii_case(s)
                    || (domain.len() > s.len()
                        && domain
                            .to_ascii_lowercase()
                            .ends_with(&s.to_ascii_lowercase())
                        && domain.as_bytes()[domain.len() - s.len() - 1] == b'.')
            })
        })
    })
}
/// A university address the directory does not list yet gets a scope of its
/// own school (its registrable domain), never one shared with other schools.
fn unlisted_id(email: &str) -> Option<String> {
    if !crate::auth::is_university_email(email) {
        return None;
    }
    let domain = email.rsplit_once('@')?.1.to_ascii_lowercase();
    let labels: Vec<&str> = domain.split('.').collect();
    let keep = if domain.ends_with(".ac.th") { 3 } else { 2 };
    (labels.len() >= keep).then(|| format!("domain:{}", labels[labels.len() - keep..].join(".")))
}
pub fn id(email: &str) -> String {
    institution(email)
        .and_then(|row| row["id"].as_str())
        .map(str::to_owned)
        .or_else(|| unlisted_id(email))
        .unwrap_or_else(|| "__unresolved__".to_owned())
}
pub fn known(id: &str) -> bool {
    DIRECTORY.iter().any(|row| row["id"].as_str() == Some(id))
}
/// `staff` is an admin account, which may have no university address.
pub fn constrain(
    filters: &mut crate::filters::DiscoveryFilters,
    email: &str,
    paid: bool,
    staff: bool,
) -> Result<(), ApiError> {
    let own = id(email);
    if own == "__unresolved__" {
        // Staff without a university address browse every school; nobody else
        // gets a scope shared by addresses that belong to no school.
        if !staff {
            return Err(ApiError::invalid(
                "สถาบันนี้ยังไม่มีข้อมูลในระบบ กรุณาติดต่อทีมงานเพื่อเพิ่มสถาบัน",
            ));
        }
        if filters.universities == ["all"] {
            filters.universities.clear();
        }
        if filters.universities.iter().any(|id| !known(id)) {
            return Err(ApiError::invalid("มหาวิทยาลัยไม่ถูกต้อง"));
        }
        return Ok(());
    }
    if filters.universities.is_empty() || filters.universities == ["all"] {
        filters.universities.clear();
        return Ok(());
    }
    if !paid && filters.universities.iter().any(|id| id != &own) {
        return Err(ApiError::plus_required("campusPassport"));
    }
    if filters
        .universities
        .iter()
        .any(|id| id != &own && !known(id))
    {
        return Err(ApiError::invalid("มหาวิทยาลัยไม่ถูกต้อง"));
    }
    Ok(())
}
pub fn validate_faculty(email: &str, faculty: &str) -> Result<(), ApiError> {
    let Some(row) = institution(email) else {
        // No faculty list exists yet for an unlisted university, so any choice stands.
        if unlisted_id(email).is_some() {
            return Ok(());
        }
        return Err(ApiError::invalid("ไม่พบสถาบันของอีเมลที่ยืนยันแล้ว"));
    };
    let names = row["faculties"].as_array().expect("faculty list");
    let base = |name: &str| name.split(" (").next().unwrap_or(name).trim().to_owned();
    if !names.is_empty()
        && !names.iter().any(|name| {
            name.as_str()
                .is_some_and(|name| base(name) == base(faculty))
        })
    {
        return Err(ApiError::invalid("คณะไม่ตรงกับมหาวิทยาลัยของอีเมลที่ยืนยันแล้ว"));
    }
    Ok(())
}

pub async fn directory(
    axum::extract::State(state): axum::extract::State<crate::AppState>,
    headers: axum::http::HeaderMap,
) -> Result<axum::Json<Value>, ApiError> {
    crate::auth::authenticate(&state, &headers).await?;
    let rows: Value = sqlx::query_scalar("SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'domains',i.domains,'faculties',(SELECT coalesce(jsonb_agg(f.name ORDER BY f.name),'[]'::jsonb) FROM education_faculties f WHERE f.institution_id=i.id)) ORDER BY i.name),'[]'::jsonb) FROM education_institutions i").fetch_one(&state.db).await?;
    Ok(axum::Json(rows))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn university_scope_is_enforced_for_free_and_paid_accounts() {
        let mut filters = crate::filters::validate(&json!({}), None, 0).unwrap();
        constrain(&mut filters, "student@psu.ac.th", false, false).unwrap();
        assert!(filters.universities.is_empty());
        filters.universities = vec!["cu".into()];
        assert!(constrain(&mut filters, "student@psu.ac.th", false, false).is_err());
        constrain(&mut filters, "student@psu.ac.th", true, false).unwrap();
        filters.universities = vec!["all".into()];
        constrain(&mut filters, "student@psu.ac.th", false, false).unwrap();
        assert!(filters.universities.is_empty());
        constrain(&mut filters, "student@psu.ac.th", true, false).unwrap();
        assert!(filters.universities.is_empty());
        assert_eq!(id("student@psu.ac.th.evil.test"), "__unresolved__");
    }
    #[test]
    fn an_unlisted_university_keeps_a_scope_of_its_own() {
        assert_eq!(id("someone@std.ubru.ac.th"), "domain:ubru.ac.th");
        assert_eq!(id("someone@ubru.ac.th"), "domain:ubru.ac.th");
        assert_ne!(id("a@mail.ubru.ac.th"), id("b@mail.pkru.ac.th"));
        let mut filters = crate::filters::validate(&json!({}), None, 0).unwrap();
        constrain(&mut filters, "someone@std.ubru.ac.th", false, false).unwrap();
        assert!(filters.universities.is_empty());
        filters.universities = vec!["domain:ubru.ac.th".into()];
        constrain(&mut filters, "someone@std.ubru.ac.th", false, false).unwrap();
        assert_eq!(filters.universities, ["domain:ubru.ac.th"]);
        assert!(validate_faculty("someone@std.ubru.ac.th", "คณะครุศาสตร์").is_ok());
    }
    #[test]
    fn songkhla_rajabhat_is_listed_with_its_own_faculties() {
        assert_eq!(id("someone@parichat.skru.ac.th"), "skru");
        assert!(validate_faculty("someone@parichat.skru.ac.th", "คณะครุศาสตร์").is_ok());
        assert!(validate_faculty("someone@parichat.skru.ac.th", "คณะแพทยศาสตร์").is_err());
    }
    #[test]
    fn only_staff_without_a_university_address_reach_discovery() {
        assert_eq!(id("someone@gmail.com"), "__unresolved__");
        let mut filters = crate::filters::validate(&json!({}), None, 0).unwrap();
        assert!(constrain(&mut filters, "someone@gmail.com", false, false).is_err());
        constrain(&mut filters, "admin@gmail.com", false, true).unwrap();
        assert!(filters.universities.is_empty());
        filters.universities = vec!["all".into()];
        constrain(&mut filters, "admin@gmail.com", false, true).unwrap();
        assert!(filters.universities.is_empty());
        assert!(validate_faculty("someone@gmail.com", "คณะครุศาสตร์").is_err());
    }
    #[test]
    fn faculty_belongs_to_the_verified_institution() {
        assert!(validate_faculty("student@chula.ac.th", "คณะอักษรศาสตร์").is_ok());
        assert!(validate_faculty("student@psu.ac.th", "คณะอักษรศาสตร์").is_err());
        assert!(validate_faculty("student@chula.ac.th", "คณะวิศวกรรมศาสตร์").is_ok());
        assert!(validate_faculty("student@psu.ac.th", "คณะวิทยาการอิสลาม").is_ok());
        assert!(validate_faculty("student@psu.ac.th", "คณะพยาบาลศาสตร์ (วิทยาเขตปัตตานี)").is_ok());
    }
}
