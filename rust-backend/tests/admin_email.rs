//! The admin console's account email tools queue mail for the separate mail
//! worker exactly like the app does, once per request and never for the wrong
//! account state.
use axum::{
    body::Body,
    http::{Request, StatusCode},
    Router,
};
use campusmate_backend::{new_state, router};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use tower::ServiceExt;
use uuid::Uuid;

async fn seed(pool: &PgPool, id: &str, role: &str, verified: bool) -> String {
    sqlx::query("INSERT INTO accounts(id,email,email_verified,role) VALUES($1,$2,$3,$4)")
        .bind(id)
        .bind(format!("{id}@psu.ac.th"))
        .bind(verified)
        .bind(role)
        .execute(pool)
        .await
        .unwrap();
    let access = hex::encode(Sha256::digest(format!("mail-access:{id}")));
    sqlx::query("INSERT INTO sessions(user_id,family_id,access_hash,refresh_hash,expires_at,refresh_expires_at) VALUES($1,$2,$3,$4,now()+interval '15 minutes',now()+interval '30 days')")
        .bind(id)
        .bind(Uuid::new_v4())
        .bind(Sha256::digest(access.as_bytes()).to_vec())
        .bind(Sha256::digest(format!("mail-refresh:{id}").as_bytes()).to_vec())
        .execute(pool)
        .await
        .unwrap();
    access
}

async fn admin(app: &Router, token: &str, data: Value) -> (StatusCode, Value) {
    let request = Request::builder()
        .method("POST")
        .uri("/v1/rpc/adminConsole")
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {token}"))
        .body(Body::from(json!({ "data": data }).to_string()))
        .unwrap();
    let response = app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let value: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (
        status,
        if status == StatusCode::OK {
            value["result"].clone()
        } else {
            value
        },
    )
}

async fn queued(pool: &PgPool, user: &str, kind: &str) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM outbox WHERE user_id=$1 AND kind=$2")
        .bind(user)
        .bind(kind)
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test(migrations = "./migrations")]
async fn admins_queue_account_email_once_per_request(pool: PgPool) {
    let app = router(new_state(pool.clone(), vec![91; 32]).await.unwrap());
    let staff = seed(&pool, "mailadmin", "admin", true).await;
    let member = seed(&pool, "mailmember", "user", true).await;
    seed(&pool, "pending", "user", false).await;
    seed(&pool, "verified", "user", true).await;

    let (status, health) = admin(&app, &staff, json!({"op":"emailHealth"})).await;
    assert_eq!(status, StatusCode::OK, "{health}");
    assert_eq!(health["sender"], "noreply@getcampusmate.app");
    assert_eq!(health["pending"], 0);
    assert_eq!(
        admin(&app, &member, json!({"op":"emailHealth"})).await.0,
        StatusCode::FORBIDDEN
    );

    let send = json!({"op":"sendEmail","uid":"pending","kind":"verification","requestId":"r1"});
    let (status, sent) = admin(&app, &staff, send.clone()).await;
    assert_eq!(status, StatusCode::OK, "{sent}");
    assert_eq!(sent["to"], "pending@psu.ac.th");
    // A repeated click with the same request id queues nothing more.
    assert_eq!(admin(&app, &staff, send).await.0, StatusCode::OK);
    assert_eq!(queued(&pool, "pending", "verify_email").await, 1);
    // A new request within a minute is refused instead of spamming the inbox.
    let again = json!({"op":"sendEmail","uid":"pending","kind":"verification","requestId":"r2"});
    assert_eq!(
        admin(&app, &staff, again).await.0,
        StatusCode::TOO_MANY_REQUESTS
    );

    let verified =
        json!({"op":"sendEmail","uid":"verified","kind":"verification","requestId":"r3"});
    assert_eq!(
        admin(&app, &staff, verified).await.0,
        StatusCode::PRECONDITION_FAILED
    );
    let reset = json!({"op":"sendEmail","uid":"verified","kind":"passwordReset","requestId":"r4"});
    assert_eq!(admin(&app, &staff, reset).await.0, StatusCode::OK);
    assert_eq!(queued(&pool, "verified", "reset_password").await, 1);

    let change = json!({"op":"sendEmail","uid":"verified","kind":"campusChange","requestId":"r5"});
    assert_eq!(
        admin(&app, &staff, change.clone()).await.0,
        StatusCode::PRECONDITION_FAILED
    );
    sqlx::query("INSERT INTO auth_challenges(user_id,kind,token_hash,expires_at,new_email) VALUES('verified','change_email',$1,now()+interval '1 hour','6610110001@psu.ac.th')")
        .bind(Sha256::digest(b"old-change-link").to_vec())
        .execute(&pool)
        .await
        .unwrap();
    let (status, changed) = admin(&app, &staff, change).await;
    assert_eq!(status, StatusCode::OK, "{changed}");
    assert_eq!(changed["to"], "6610110001@psu.ac.th");
    let open: i64 = sqlx::query_scalar("SELECT count(*) FROM auth_challenges WHERE user_id='verified' AND kind='change_email' AND used_at IS NULL")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(open, 1, "the old link is retired when a fresh one is sent");

    let google = json!({"op":"sendEmail","uid":"verified","kind":"googleNotice","requestId":"r6"});
    assert_eq!(
        admin(&app, &staff, google).await.0,
        StatusCode::PRECONDITION_FAILED
    );
    let audited: i64 =
        sqlx::query_scalar("SELECT count(*) FROM admin_audit WHERE action='sendEmail'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(audited, 3);
}
