use axum::{body::Body, http::{Request, StatusCode}, Router};
use campusmate_backend::{new_state, router};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sha2::{Digest,Sha256};
use sqlx::PgPool;
use tower::ServiceExt;
use uuid::Uuid;

async fn seed(pool:&PgPool,id:&str,role:&str)->String{
    sqlx::query("INSERT INTO accounts(id,email,email_verified,role) VALUES($1,$2,true,$3)")
        .bind(id).bind(format!("{id}@psu.ac.th")).bind(role).execute(pool).await.unwrap();
    // Session tokens are 64-char lowercase hex; anything else is rejected before lookup.
    let token=hex::encode(Sha256::digest(format!("obs-access:{id}")));
    sqlx::query("INSERT INTO sessions(user_id,family_id,access_hash,refresh_hash,expires_at,refresh_expires_at) VALUES($1,$2,$3,$4,now()+interval '15 minutes',now()+interval '30 days')")
        .bind(id).bind(Uuid::new_v4()).bind(Sha256::digest(token.as_bytes()).to_vec()).bind(Sha256::digest(format!("refresh-{id}").as_bytes()).to_vec()).execute(pool).await.unwrap();
    token
}

async fn request(app:&Router,token:&str,path:&str,op:Option<&str>)->(StatusCode,Value){
    let mut req=Request::builder().method(if op.is_some(){"POST"}else{"GET"}).uri(path).header("authorization",format!("Bearer {token}"));
    let body=if let Some(op)=op{req=req.header("content-type","application/json");Body::from(json!({"data":{"op":op}}).to_string())}else{Body::empty()};
    let response=app.clone().oneshot(req.body(body).unwrap()).await.unwrap();let status=response.status();
    assert_eq!(response.headers()["cache-control"],"no-store");
    let bytes=response.into_body().collect().await.unwrap().to_bytes();
    let value:Value=serde_json::from_slice(&bytes).unwrap();
    (status,if op.is_some()&&status==StatusCode::OK{value["result"].clone()}else{value})
}

#[sqlx::test(migrations="./migrations")]
async fn only_verified_admin_sessions_can_read_diagnostics(pool:PgPool){
    let member=seed(&pool,"obs-member","user").await;
    let staff=seed(&pool,"obs-admin","admin").await;
    let app=router(new_state(pool.clone(),vec![97;32]).await.unwrap());
    for path in ["/admin/system-health","/v1/admin/system-health"]{
        assert_eq!(request(&app,"invalid",path,None).await.0,StatusCode::UNAUTHORIZED);
        assert_eq!(request(&app,&member,path,None).await.0,StatusCode::FORBIDDEN);
        let (status,value)=request(&app,&staff,path,None).await;
        assert_eq!(status,StatusCode::OK,"{value}");
        assert_eq!(value["services"][1]["status"],"healthy");
        assert_eq!(value["overall"],"partial");
        assert_eq!(value["services"][2]["status"],"unconfigured");
        assert!(!value.to_string().contains("obs-member"));
    }
    for op in ["systemHealth","productAnalytics","crashAnalytics"]{
        assert_eq!(request(&app,&member,"/v1/rpc/adminConsole",Some(op)).await.0,StatusCode::FORBIDDEN);
    }
    assert_eq!(request(&app,&member,"/v1/admin/metrics",None).await.0,StatusCode::FORBIDDEN);
    let _=request(&app,&member,"/v1/conversations/private-room-marker",None).await;
    let before=request(&app,&staff,"/v1/rpc/adminConsole",Some("systemHealth")).await.1;
    let after=request(&app,&staff,"/v1/rpc/adminConsole",Some("systemHealth")).await.1;
    assert_eq!(before["runtime"]["total"],after["runtime"]["total"],"admin polling is not app traffic");
    assert!(!after["runtime"].to_string().contains("private-room-marker"));
    let metrics=app.clone().oneshot(Request::builder().uri("/v1/admin/metrics").header("authorization",format!("Bearer {staff}")).body(Body::empty()).unwrap()).await.unwrap();
    assert_eq!(metrics.status(),StatusCode::OK);
    let metrics=String::from_utf8(metrics.into_body().collect().await.unwrap().to_bytes().to_vec()).unwrap();
    assert!(metrics.contains("# TYPE campusmate_http_window_requests gauge"));
    assert!(!metrics.contains("private-room-marker"));
    sqlx::query("UPDATE accounts SET email_verified=false WHERE id='obs-admin'").execute(&pool).await.unwrap();
    assert_ne!(request(&app,&staff,"/admin/system-health",None).await.0,StatusCode::OK);
}

#[sqlx::test(migrations="./migrations")]
async fn aggregates_use_actual_counts_without_payloads_or_admin_poll_inflation(pool:PgPool){
    let staff=seed(&pool,"obs-staff","admin").await;
    seed(&pool,"obs-active","user").await;
    seed(&pool,"obs-deleted","user").await;
    sqlx::query("UPDATE accounts SET deleted_at=now() WHERE id='obs-deleted'").execute(&pool).await.unwrap();
    for (user,action,success,code,ms) in [
        ("obs-active","getMyProfile",true,None,10_i64),
        ("obs-active","getMyProfile",false,Some("internal"),100),
        ("obs-staff","adminConsole",true,None,10),
        ("obs-deleted","getMyProfile",true,None,10),
    ]{
        sqlx::query("INSERT INTO app_action_audit(user_id,action,success,error_code,duration_ms) VALUES($1,$2,$3,$4,$5)").bind(user).bind(action).bind(success).bind(code).bind(ms).execute(&pool).await.unwrap();
    }
    // Imported malformed records must not break a dashboard with a bigint cast.
    sqlx::query("INSERT INTO entitlements(user_id,record) VALUES('obs-active','{\"isPlus\":true}'),('obs-staff','{\"activeUntil\":\"invalid\"}')").execute(&pool).await.unwrap();
    let app=router(new_state(pool.clone(),vec![96;32]).await.unwrap());
    let (status,value)=request(&app,&staff,"/v1/rpc/adminConsole",Some("productAnalytics")).await;
    assert_eq!(status,StatusCode::OK,"{value}");
    assert_eq!(value["summary"]["users"],2);
    assert_eq!(value["summary"]["dau"],1);
    assert_eq!(value["summary"]["mau"],1);
    assert_eq!(value["summary"]["plus"],1);
    assert_eq!(value["days"].as_array().unwrap().len(),14);
    assert_eq!(value["features"][0]["action"],"getMyProfile");
    assert_eq!(value["features"][0]["server_errors"],1);
    let serialized=value.to_string();
    for private in ["obs-active","obs-deleted","@psu.ac.th","ciphertext","access_hash"]{assert!(!serialized.contains(private));}
    let again=request(&app,&staff,"/v1/rpc/adminConsole",Some("productAnalytics")).await.1;
    assert_eq!(value["generatedAt"],again["generatedAt"]);
    assert_eq!(again["summary"]["dau"],1);
}
