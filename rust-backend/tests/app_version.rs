//! The admin console's version form is what the Android app's update prompt
//! follows, even when an older per-platform entry is still stored.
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

async fn seed_admin(pool: &PgPool, id: &str) -> String {
    sqlx::query("INSERT INTO accounts(id,email,email_verified,role) VALUES($1,$2,true,'admin')")
        .bind(id)
        .bind(format!("{id}@psu.ac.th"))
        .execute(pool)
        .await
        .unwrap();
    let access = hex::encode(Sha256::digest(format!("version-access:{id}")));
    sqlx::query("INSERT INTO sessions(user_id,family_id,access_hash,refresh_hash,expires_at,refresh_expires_at) VALUES($1,$2,$3,$4,now()+interval '15 minutes',now()+interval '30 days')")
        .bind(id)
        .bind(Uuid::new_v4())
        .bind(Sha256::digest(access.as_bytes()).to_vec())
        .bind(Sha256::digest(format!("version-refresh:{id}").as_bytes()).to_vec())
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
    (status, value["result"].clone())
}

async fn stored(pool: &PgPool) -> Value {
    sqlx::query_scalar("SELECT data FROM app_config WHERE id='version'")
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test(migrations = "./migrations")]
async fn console_saves_reach_the_android_release(pool: PgPool) {
    let app = router(new_state(pool.clone(), vec![92; 32]).await.unwrap());
    let staff = seed_admin(&pool, "versionadmin").await;
    // What production held: the form said 3.1.18, Android still read an
    // unpublished 3.1.4 entry and never prompted.
    sqlx::query("INSERT INTO app_config(id,data) VALUES('version',$1)")
        .bind(json!({
            "latestVersion": "3.1.18", "forceUpdate": true, "playStorePublished": true,
            "platforms": {
                "android": {"latestVersion": "3.1.4", "storePublished": false, "latestBuild": null},
                "ios": {"latestVersion": "3.1.0", "appStorePublished": false},
            },
        }))
        .execute(&pool)
        .await
        .unwrap();

    let (status, settings) = admin(&app, &staff, json!({"op":"settings"})).await;
    assert_eq!(status, StatusCode::OK, "{settings}");
    let form = json!({
        "enabled": true, "latestVersion": "3.1.20", "minVersion": "3.1.17",
        "forceUpdate": false, "playStorePublished": true, "snoozeHours": 24,
        "message": "CampusMate เวอร์ชัน 3.1.20 พร้อมให้อัปเดตแล้ว",
    });

    // A minimum above the latest version would be ignored by the app.
    let too_high = json!({"op":"saveVersion","revision":settings["revision"],
        "version": {"latestVersion": "3.1.20", "minVersion": "3.2.0"}});
    assert_eq!(
        admin(&app, &staff, too_high).await.0,
        StatusCode::BAD_REQUEST
    );

    let save = json!({"op":"saveVersion","revision":settings["revision"],"version":form});
    let (status, saved) = admin(&app, &staff, save).await;
    assert_eq!(status, StatusCode::OK, "{saved}");

    let config = stored(&pool).await;
    let android = &config["platforms"]["android"];
    assert_eq!(config["latestVersion"], "3.1.20");
    assert_eq!(android["latestVersion"], "3.1.20");
    assert_eq!(android["minVersion"], "3.1.17");
    assert_eq!(android["storePublished"], true);
    assert_eq!(android["forceUpdate"], false);
    assert_eq!(android["latestBuild"], Value::Null);
    assert_eq!(android["message"], form["message"]);
    // Other platforms keep their own entries.
    assert_eq!(config["platforms"]["ios"]["latestVersion"], "3.1.0");

    // Unticking "published" stops the prompt on Android as well.
    let (_, settings) = admin(&app, &staff, json!({"op":"settings"})).await;
    let mut unpublished = form.clone();
    unpublished["playStorePublished"] = json!(false);
    let save = json!({"op":"saveVersion","revision":settings["revision"],"version":unpublished});
    assert_eq!(admin(&app, &staff, save).await.0, StatusCode::OK);
    assert_eq!(
        stored(&pool).await["platforms"]["android"]["storePublished"],
        false
    );
}
