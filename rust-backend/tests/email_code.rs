//! Email verification from inside the app: a sign-in reuses a recent email
//! instead of voiding it, and the six-digit code in that email verifies the
//! account without opening the link. Runs as the restricted API role.
use axum::{
    body::Body,
    http::{Request, StatusCode},
    Router,
};
use campusmate_backend::{auth::verification_code_from_hash, new_state, router};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::{postgres::PgPoolOptions, PgPool};
use tower::ServiceExt;
use uuid::Uuid;

async fn unverified(pool: &PgPool, id: &str) -> String {
    sqlx::query("INSERT INTO accounts(id,email,email_verified) VALUES($1,$2,false)")
        .bind(id)
        .bind(format!("{id}@psu.ac.th"))
        .execute(pool)
        .await
        .unwrap();
    let access = hex::encode(Sha256::digest(format!("email-code-access:{id}")));
    sqlx::query("INSERT INTO sessions(user_id,family_id,access_hash,refresh_hash,expires_at,refresh_expires_at) VALUES($1,$2,$3,$4,now()+interval '15 minutes',now()+interval '30 days')")
        .bind(id)
        .bind(Uuid::new_v4())
        .bind(Sha256::digest(access.as_bytes()).to_vec())
        .bind(Sha256::digest(format!("email-code-refresh:{id}").as_bytes()).to_vec())
        .execute(pool)
        .await
        .unwrap();
    access
}

async fn rpc(app: &Router, token: &str, name: &str, data: Value) -> (StatusCode, Value) {
    let response = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri(format!("/v1/rpc/{name}"))
                .header("content-type", "application/json")
                .header("authorization", format!("Bearer {token}"))
                .body(Body::from(json!({ "data": data }).to_string()))
                .unwrap(),
        )
        .await
        .unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let value: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    if status == StatusCode::OK {
        (status, value["result"].clone())
    } else {
        (status, value)
    }
}

async fn api_app(pool: &PgPool) -> Router {
    sqlx::raw_sql(include_str!("../operations/runtime-grants.sql"))
        .execute(pool)
        .await
        .unwrap();
    let login = format!("email_code_{}", Uuid::new_v4().simple());
    sqlx::raw_sql(&format!(
        "CREATE ROLE {login} LOGIN PASSWORD 'disposable-email-code-test' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; GRANT campusmate_api TO {login};"
    ))
    .execute(pool)
    .await
    .unwrap();
    let api = PgPoolOptions::new()
        .max_connections(4)
        .connect_with(
            pool.connect_options()
                .as_ref()
                .clone()
                .username(&login)
                .password("disposable-email-code-test"),
        )
        .await
        .unwrap();
    router(new_state(api, vec![77; 32]).await.unwrap())
}

async fn current_code(pool: &PgPool, id: &str) -> String {
    let hash: Vec<u8> = sqlx::query_scalar(
        "SELECT token_hash FROM auth_challenges WHERE user_id=$1 AND kind='verify_email' AND used_at IS NULL",
    )
    .bind(id)
    .fetch_one(pool)
    .await
    .unwrap();
    verification_code_from_hash(&hash)
}

async fn emails(pool: &PgPool, id: &str) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM outbox WHERE user_id=$1 AND kind='verify_email'")
        .bind(id)
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test(migrations = "./migrations")]
async fn signing_in_reuses_the_email_and_its_code_verifies_the_account(pool: PgPool) {
    let token = unverified(&pool, "student").await;
    let app = api_app(&pool).await;

    let (status, first) = rpc(&app, &token, "sendBrandedEmailVerification", json!({})).await;
    assert_eq!(status, StatusCode::OK, "{first}");
    assert_eq!(first["sent"], true);
    assert!(first["sentAt"].as_i64().is_some());
    // A second sign-in and an early "send again" keep the first email valid.
    let (_, again) = rpc(&app, &token, "sendBrandedEmailVerification", json!({})).await;
    assert_eq!(again["sent"], false);
    assert_eq!(again["sentAt"], first["sentAt"]);
    let (_, forced) = rpc(
        &app,
        &token,
        "sendBrandedEmailVerification",
        json!({"force":true}),
    )
    .await;
    assert_eq!(forced["sent"], false);
    assert_eq!(emails(&pool, "student").await, 1);

    let code = current_code(&pool, "student").await;
    let wrong = if code == "000000" { "111111" } else { "000000" };
    let (status, body) = rpc(&app, &token, "verifyEmailCode", json!({"code":wrong})).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["details"]["reason"], "INVALID_CODE");
    let (status, _) = rpc(&app, &token, "verifyEmailCode", json!({"code":"12ab"})).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let (status, body) = rpc(&app, &token, "verifyEmailCode", json!({"code":code})).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["verified"], true);
    let verified: bool =
        sqlx::query_scalar("SELECT email_verified FROM accounts WHERE id='student'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert!(verified);
    let open: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM auth_challenges WHERE user_id='student' AND used_at IS NULL",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(open, 0, "the link in the same email is used up too");
    let (_, done) = rpc(&app, &token, "sendBrandedEmailVerification", json!({})).await;
    assert_eq!(done["alreadyVerified"], true);
}

#[sqlx::test(migrations = "./migrations")]
async fn five_wrong_codes_void_the_email(pool: PgPool) {
    let token = unverified(&pool, "guesser").await;
    let app = api_app(&pool).await;
    let (status, _) = rpc(&app, &token, "sendBrandedEmailVerification", json!({})).await;
    assert_eq!(status, StatusCode::OK);
    let code = current_code(&pool, "guesser").await;
    let wrong: Vec<String> = (0..1_000_000)
        .map(|n| format!("{n:06}"))
        .filter(|candidate| *candidate != code)
        .take(5)
        .collect();
    for candidate in &wrong[..4] {
        let (status, _) = rpc(&app, &token, "verifyEmailCode", json!({"code":candidate})).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
    }
    let (status, body) = rpc(&app, &token, "verifyEmailCode", json!({"code":wrong[4]})).await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(body["error"]["details"]["reason"], "CODE_LOCKED");
    // The right code no longer works once the email is void.
    sqlx::query("DELETE FROM rate_limits")
        .execute(&pool)
        .await
        .unwrap();
    let (status, body) = rpc(&app, &token, "verifyEmailCode", json!({"code":code})).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["details"]["reason"], "CODE_EXPIRED");
}
