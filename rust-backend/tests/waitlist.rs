use axum::{body::Body, http::{Request, StatusCode}, Router};
use campusmate_backend::{new_state, router};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sqlx::PgPool;
use tower::ServiceExt;

fn payload(email: &str) -> Value {
    json!({"email":email,"consent":true,"consentVersion":"ios-launch-2026-10","website":""})
}

async fn request(app: &Router, path: &str, data: Value, origin: Option<&str>) -> (StatusCode, Value) {
    let mut request = Request::builder().method("POST").uri(path)
        .header("content-type", "application/json").header("fly-client-ip", "192.0.2.10");
    if let Some(origin) = origin { request = request.header("origin", origin); }
    let response = app.clone().oneshot(request.body(Body::from(data.to_string())).unwrap()).await.unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

const SITE: Option<&str> = Some("https://getcampusmate.app");

#[sqlx::test(migrations = "./migrations")]
async fn registrations_are_normalized_idempotent_and_separate_from_accounts(pool: PgPool) {
    let app = router(new_state(pool.clone(), vec![81;32]).await.unwrap());
    let first = request(&app,"/v1/ios-waitlist",payload("  Student@Example.COM "),SITE).await;
    let again = request(&app,"/v1/ios-waitlist",payload("student@example.com"),SITE).await;
    assert_eq!(first,(StatusCode::OK,json!({"registered":true})));
    assert_eq!(again,first);
    let email: String = sqlx::query_scalar("SELECT email FROM ios_waitlist").fetch_one(&pool).await.unwrap();
    assert_eq!(email,"student@example.com");
    let accounts:i64=sqlx::query_scalar("SELECT count(*) FROM accounts").fetch_one(&pool).await.unwrap();
    assert_eq!(accounts,0);
}

#[sqlx::test(migrations = "./migrations")]
async fn consent_email_and_browser_origin_are_enforced(pool: PgPool) {
    let app = router(new_state(pool.clone(),vec![82;32]).await.unwrap());
    for origin in [None,Some("https://evil.example"),Some("null")] {
        assert_eq!(request(&app,"/v1/ios-waitlist",payload("student@example.com"),origin).await.0,StatusCode::FORBIDDEN);
    }
    for data in [payload("invalid"),payload("x@@example.com"),
        json!({"email":"x@example.com","consent":false,"consentVersion":"ios-launch-2026-10"}),
        json!({"email":"x@example.com","consent":true,"consentVersion":"old"})] {
        assert_eq!(request(&app,"/v1/ios-waitlist",data,SITE).await.0,StatusCode::BAD_REQUEST);
    }
    let count:i64=sqlx::query_scalar("SELECT count(*) FROM ios_waitlist").fetch_one(&pool).await.unwrap();
    assert_eq!(count,0);
}

#[sqlx::test(migrations = "./migrations")]
async fn honeypot_does_not_save_and_body_size_is_bounded(pool: PgPool) {
    let app=router(new_state(pool.clone(),vec![83;32]).await.unwrap());
    let mut bot=payload("bot@example.com");bot["website"]=json!("spam.example");
    assert_eq!(request(&app,"/v1/ios-waitlist",bot,SITE).await.0,StatusCode::OK);
    let mut huge=payload("bot@example.com");huge["email"]=json!("a".repeat(3000));
    assert_eq!(request(&app,"/v1/ios-waitlist",huge,SITE).await.0,StatusCode::PAYLOAD_TOO_LARGE);
    let count:i64=sqlx::query_scalar("SELECT count(*) FROM ios_waitlist").fetch_one(&pool).await.unwrap();assert_eq!(count,0);
}

#[sqlx::test(migrations = "./migrations")]
async fn public_registration_cannot_read_or_delete_the_waitlist_and_is_throttled(pool: PgPool) {
    let app=router(new_state(pool.clone(),vec![84;32]).await.unwrap());
    for i in 0..10 {
        assert_eq!(request(&app,"/v1/ios-waitlist",payload(&format!("student{i}@example.com")),SITE).await.0,StatusCode::OK);
    }
    assert_eq!(request(&app,"/v1/ios-waitlist",payload("next@example.com"),SITE).await.0,StatusCode::TOO_MANY_REQUESTS);
    for op in ["iosWaitlist","deleteIosWaitlist","emailLogs","resendVerificationEmail"] {
        assert_eq!(request(&app,"/v1/rpc/adminConsole",json!({"data":{"op":op,"id":"00000000-0000-0000-0000-000000000000"}}),SITE).await.0,StatusCode::UNAUTHORIZED);
    }
}
