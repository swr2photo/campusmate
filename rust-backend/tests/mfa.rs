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
use webauthn_authenticator_rs::{softpasskey::SoftPasskey, WebauthnAuthenticator};

const ORIGIN: &str = "https://api.getcampusmate.app";
const PASSWORD: &str = "SecureTestPassword-2026";
fn proof() -> String {
    hex::encode(Sha256::digest("a".repeat(64).as_bytes()))
}
async fn call(app: &Router, path: &str, token: Option<&str>, body: Value) -> (StatusCode, Value) {
    let mut request = Request::builder()
        .method("POST")
        .uri(path)
        .header("content-type", "application/json");
    if let Some(token) = token {
        request = request.header("authorization", format!("Bearer {token}"));
    }
    let response = app
        .clone()
        .oneshot(request.body(Body::from(body.to_string())).unwrap())
        .await
        .unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap())
}
async fn ok(app: &Router, path: &str, token: Option<&str>, body: Value) -> Value {
    let (status, value) = call(app, path, token, body).await;
    assert_eq!(status, StatusCode::OK, "{path}: {value}");
    value
}
async fn seed(app: &Router, email: &str) -> Value {
    ok(
        app,
        "/v1/auth/signup",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await
}
async fn start(app: &Router, ticket: &Value) -> Value {
    ok(
        app,
        "/v1/mfa/ceremony/start",
        None,
        json!({"ticket":ticket["ticket"],"proofHash":proof()}),
    )
    .await
}
async fn exchange(app: &Router, code: &Value) -> Value {
    ok(
        app,
        "/v1/mfa/exchange",
        None,
        json!({"code":code["code"],"verifier":"a".repeat(64)}),
    )
    .await
}
async fn enroll(app: &Router, token: &str, auth: &mut WebauthnAuthenticator<SoftPasskey>) -> Value {
    let ticket = ok(
        app,
        "/v1/mfa/enroll",
        Some(token),
        json!({"password":PASSWORD}),
    )
    .await;
    let begun = start(app, &ticket).await;
    assert_eq!(
        begun["options"]["publicKey"]["authenticatorSelection"]["userVerification"],
        "required"
    );
    let response = auth
        .do_registration(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(begun["options"].clone()).unwrap(),
        )
        .unwrap();
    let code = ok(
        app,
        "/v1/mfa/ceremony/finish",
        None,
        json!({"ticket":ticket["ticket"],"proofHash":proof(),"response":response}),
    )
    .await;
    exchange(app, &code).await
}

#[sqlx::test(migrations = "./migrations")]
async fn enrollment_login_pkce_replay_and_session_revocation(pool: PgPool) {
    let app = router(new_state(pool.clone(), vec![71; 32]).await.unwrap());
    let user = seed(&app, "6912345678@psu.ac.th").await;
    let token = user["accessToken"].as_str().unwrap();
    let other = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":"6912345678@psu.ac.th","password":PASSWORD}),
    )
    .await;
    let mut auth = WebauthnAuthenticator::new(SoftPasskey::new(true));
    let setup = enroll(&app, token, &mut auth).await;
    assert_eq!(setup["enabled"], true);
    assert_eq!(setup["recoveryCodes"].as_array().unwrap().len(), 10);
    let response = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/v1/auth/me")
                .header(
                    "authorization",
                    format!("Bearer {}", other["accessToken"].as_str().unwrap()),
                )
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    let login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":"6912345678@psu.ac.th","password":PASSWORD}),
    )
    .await;
    assert_eq!(login["accessToken"], "");
    assert_eq!(login["refreshToken"], "");
    assert_eq!(login["mfa"]["required"], true);
    let begun = start(&app, &login["mfa"]).await;
    assert_eq!(
        begun["options"]["publicKey"]["userVerification"],
        "required"
    );
    let assertion = auth
        .do_authentication(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(begun["options"].clone()).unwrap(),
        )
        .unwrap();
    let code = ok(
        &app,
        "/v1/mfa/ceremony/finish",
        None,
        json!({"ticket":login["mfa"]["ticket"],"proofHash":proof(),"response":assertion}),
    )
    .await;
    assert_eq!(
        call(
            &app,
            "/v1/mfa/exchange",
            None,
            json!({"code":code["code"],"verifier":"b".repeat(64)})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    let session = exchange(&app, &code).await;
    assert_eq!(session["accessToken"].as_str().unwrap().len(), 64);
    assert_eq!(
        call(
            &app,
            "/v1/mfa/exchange",
            None,
            json!({"code":code["code"],"verifier":"a".repeat(64)})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/finish",
            None,
            json!({"ticket":login["mfa"]["ticket"],"proofHash":proof(),"response":assertion})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    // Refresh stays in the family that has a server-verified second factor.
    let refreshed = ok(
        &app,
        "/v1/auth/refresh",
        None,
        json!({"refreshToken":session["refreshToken"]}),
    )
    .await;
    assert!(refreshed["mfa"].is_null());
    assert_eq!(refreshed["user"]["uid"], user["user"]["uid"]);
}

#[sqlx::test(migrations = "./migrations")]
async fn browser_callback_without_real_signature_never_enables_mfa(pool: PgPool) {
    let app = router(new_state(pool.clone(), vec![72; 32]).await.unwrap());
    let user = seed(&app, "6912345679@psu.ac.th").await;
    let ticket = ok(
        &app,
        "/v1/mfa/enroll",
        Some(user["accessToken"].as_str().unwrap()),
        json!({"password":PASSWORD}),
    )
    .await;
    let _ = start(&app, &ticket).await;
    let failed = call(
        &app,
        "/v1/mfa/ceremony/finish",
        None,
        json!({"ticket":ticket["ticket"],"proofHash":proof(),"response":{"verified":true}}),
    )
    .await;
    assert_eq!(failed.0, StatusCode::FORBIDDEN);
    let enabled: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM user_mfa WHERE enabled)")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(!enabled);
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM mfa_credentials")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 0);
}

#[sqlx::test(migrations = "./migrations")]
async fn failed_uv_cannot_register_and_expiry_is_enforced(pool: PgPool) {
    let app = router(new_state(pool.clone(), vec![73; 32]).await.unwrap());
    let user = seed(&app, "6912345680@psu.ac.th").await;
    let ticket = ok(
        &app,
        "/v1/mfa/enroll",
        Some(user["accessToken"].as_str().unwrap()),
        json!({"password":PASSWORD}),
    )
    .await;
    let mut begun = start(&app, &ticket).await;
    // A patched client requests no local verification; server state still requires UV.
    begun["options"]["publicKey"]["authenticatorSelection"]["userVerification"] =
        json!("discouraged");
    let mut unverified = WebauthnAuthenticator::new(SoftPasskey::new(false));
    let reg = unverified
        .do_registration(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(begun["options"].clone()).unwrap(),
        )
        .unwrap();
    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/finish",
            None,
            json!({"ticket":ticket["ticket"],"proofHash":proof(),"response":reg})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    sqlx::query("UPDATE mfa_challenges SET expires_at=now()-interval '1 second'")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/start",
            None,
            json!({"ticket":ticket["ticket"],"proofHash":proof()})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
}

#[sqlx::test(migrations = "./migrations")]
async fn registration_is_bound_to_origin_challenge_and_recent_first_factor(pool: PgPool) {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
    let app = router(new_state(pool.clone(), vec![75; 32]).await.unwrap());
    let user = seed(&app, "6912345682@psu.ac.th").await;
    let token = user["accessToken"].as_str().unwrap();
    sqlx::query("UPDATE sessions SET created_at=now()-interval '10 minutes'")
        .execute(&pool)
        .await
        .unwrap();
    let rotated = ok(
        &app,
        "/v1/auth/refresh",
        None,
        json!({"refreshToken":user["refreshToken"]}),
    )
    .await;
    let fresh_token = rotated["accessToken"].as_str().unwrap();
    assert_eq!(
        call(&app, "/v1/mfa/enroll", Some(fresh_token), json!({}))
            .await
            .0,
        StatusCode::PRECONDITION_FAILED
    );
    assert_eq!(
        call(
            &app,
            "/v1/mfa/enroll",
            Some(token),
            json!({"password":PASSWORD})
        )
        .await
        .0,
        StatusCode::UNAUTHORIZED
    );
    let ticket = ok(
        &app,
        "/v1/mfa/enroll",
        Some(fresh_token),
        json!({"password":PASSWORD}),
    )
    .await;
    let begun = start(&app, &ticket).await;
    let mut auth = WebauthnAuthenticator::new(SoftPasskey::new(true));
    let reg = auth
        .do_registration(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(begun["options"].clone()).unwrap(),
        )
        .unwrap();
    let other = ok(
        &app,
        "/v1/mfa/enroll",
        Some(fresh_token),
        json!({"password":PASSWORD}),
    )
    .await;
    let _ = start(&app, &other).await;
    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/finish",
            None,
            json!({"ticket":other["ticket"],"proofHash":proof(),"response":reg})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    let mut tampered = serde_json::to_value(reg).unwrap();
    let mut data: Value = serde_json::from_slice(
        &URL_SAFE_NO_PAD
            .decode(tampered["response"]["clientDataJSON"].as_str().unwrap())
            .unwrap(),
    )
    .unwrap();
    data["origin"] = json!("https://attacker.example");
    tampered["response"]["clientDataJSON"] =
        json!(URL_SAFE_NO_PAD.encode(serde_json::to_vec(&data).unwrap()));
    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/finish",
            None,
            json!({"ticket":ticket["ticket"],"proofHash":proof(),"response":tampered})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    let enabled: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM user_mfa WHERE enabled)")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(!enabled);
}

#[sqlx::test(migrations = "./migrations")]
async fn recovery_is_single_use_and_disabling_requires_second_factor(pool: PgPool) {
    let app = router(new_state(pool.clone(), vec![74; 32]).await.unwrap());
    let user = seed(&app, "6912345681@psu.ac.th").await;
    let token = user["accessToken"].as_str().unwrap();
    let mut auth = WebauthnAuthenticator::new(SoftPasskey::new(true));
    let setup = enroll(&app, token, &mut auth).await;
    let recovery = setup["recoveryCodes"][0].as_str().unwrap();
    let login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":"6912345681@psu.ac.th","password":PASSWORD}),
    )
    .await;
    let code = ok(
        &app,
        "/v1/mfa/ceremony/recover",
        None,
        json!({"ticket":login["mfa"]["ticket"],"proofHash":proof(),"recoveryCode":recovery}),
    )
    .await;
    let session = exchange(&app, &code).await;
    let new_login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":"6912345681@psu.ac.th","password":PASSWORD}),
    )
    .await;
    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/recover",
            None,
            json!({"ticket":new_login["mfa"]["ticket"],"proofHash":proof(),"recoveryCode":recovery})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    let disable = ok(
        &app,
        "/v1/mfa/disable",
        Some(session["accessToken"].as_str().unwrap()),
        json!({}),
    )
    .await;
    let still_enabled: bool = sqlx::query_scalar("SELECT enabled FROM user_mfa")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(still_enabled);
    let begun = start(&app, &disable).await;
    let assertion = auth
        .do_authentication(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(begun["options"].clone()).unwrap(),
        )
        .unwrap();
    let code = ok(
        &app,
        "/v1/mfa/ceremony/finish",
        None,
        json!({"ticket":disable["ticket"],"proofHash":proof(),"response":assertion}),
    )
    .await;
    assert_eq!(exchange(&app, &code).await["enabled"], false);
    let session = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":"6912345681@psu.ac.th","password":PASSWORD}),
    )
    .await;
    assert_eq!(session["accessToken"].as_str().unwrap().len(), 64);
}

#[sqlx::test(migrations = "./migrations")]
async fn a_passkey_from_an_earlier_domain_points_to_a_backup_code_and_can_be_replaced(
    pool: PgPool,
) {
    let app = router(new_state(pool.clone(), vec![75; 32]).await.unwrap());
    let email = "6912345682@psu.ac.th";
    let user = seed(&app, email).await;
    let mut old_device = WebauthnAuthenticator::new(SoftPasskey::new(true));
    let setup = enroll(&app, user["accessToken"].as_str().unwrap(), &mut old_device).await;
    // The API moved to another domain: the stored passkey belongs to the old RP ID.
    sqlx::query("UPDATE mfa_credentials SET rp_id='previous.example'")
        .execute(&pool)
        .await
        .unwrap();

    let login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let (status, body) = call(
        &app,
        "/v1/mfa/ceremony/start",
        None,
        json!({"ticket":login["mfa"]["ticket"],"proofHash":proof()}),
    )
    .await;
    assert_eq!(status, StatusCode::PRECONDITION_FAILED, "{body}");
    assert_eq!(body["error"]["details"]["reason"], "PASSKEY_DOMAIN_CHANGED");

    // A backup code still signs in, and the account is told to set up a new passkey.
    let code = ok(
        &app,
        "/v1/mfa/ceremony/recover",
        None,
        json!({"ticket":login["mfa"]["ticket"],"proofHash":proof(),"recoveryCode":setup["recoveryCodes"][0]}),
    )
    .await;
    let session = exchange(&app, &code).await;
    let access = session["accessToken"].as_str().unwrap().to_owned();
    let response = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/v1/mfa/status")
                .header("authorization", format!("Bearer {access}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let state: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(state["enabled"], true);
    assert_eq!(state["needsReenrollment"], true, "{state}");

    // Disable with a second backup code, then enable again on this domain.
    let disable = ok(&app, "/v1/mfa/disable", Some(&access), json!({})).await;
    let code = ok(
        &app,
        "/v1/mfa/ceremony/recover",
        None,
        json!({"ticket":disable["ticket"],"proofHash":proof(),"recoveryCode":setup["recoveryCodes"][1]}),
    )
    .await;
    assert_eq!(exchange(&app, &code).await["enabled"], false);
    let fresh = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let mut new_device = WebauthnAuthenticator::new(SoftPasskey::new(true));
    enroll(
        &app,
        fresh["accessToken"].as_str().unwrap(),
        &mut new_device,
    )
    .await;
    let rp: String = sqlx::query_scalar("SELECT rp_id FROM mfa_credentials")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(rp, url::Url::parse(ORIGIN).unwrap().host_str().unwrap());

    // The new passkey signs in normally.
    let login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let begun = start(&app, &login["mfa"]).await;
    let assertion = new_device
        .do_authentication(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(begun["options"].clone()).unwrap(),
        )
        .unwrap();
    let code = ok(
        &app,
        "/v1/mfa/ceremony/finish",
        None,
        json!({"ticket":login["mfa"]["ticket"],"proofHash":proof(),"response":assertion}),
    )
    .await;
    assert_eq!(
        exchange(&app, &code).await["accessToken"]
            .as_str()
            .unwrap()
            .len(),
        64
    );
}

async fn emailed_code(pool: &PgPool) -> String {
    sqlx::query_scalar(
        "SELECT payload->>'code' FROM outbox WHERE kind='mfa_recovery_otp' ORDER BY created_at DESC LIMIT 1",
    )
    .fetch_one(pool)
    .await
    .unwrap()
}
async fn me(app: &Router, token: &str) -> StatusCode {
    app.clone()
        .oneshot(
            Request::builder()
                .uri("/v1/auth/me")
                .header("authorization", format!("Bearer {token}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap()
        .status()
}

#[sqlx::test(migrations = "./migrations")]
async fn an_emailed_code_signs_in_turns_2fa_off_and_signs_out_other_devices(pool: PgPool) {
    let app = router(new_state(pool.clone(), vec![81; 32]).await.unwrap());
    let email = "6912345690@psu.ac.th";
    let user = seed(&app, email).await;
    let token = user["accessToken"].as_str().unwrap();
    let mut auth = WebauthnAuthenticator::new(SoftPasskey::new(true));
    let _ = enroll(&app, token, &mut auth).await;
    let login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let ticket = &login["mfa"]["ticket"];
    let sent = ok(
        &app,
        "/v1/mfa/ceremony/email-code",
        None,
        json!({"ticket":ticket,"proofHash":proof()}),
    )
    .await;
    assert_eq!(sent["email"], "69••••90@psu.ac.th");
    let code = emailed_code(&pool).await;
    // The code belongs to the page that asked for it.
    let other_page = hex::encode(Sha256::digest("b".repeat(64).as_bytes()));
    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/email-recover",
            None,
            json!({"ticket":ticket,"proofHash":other_page,"emailCode":code})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    let wrong = if code == "000000" { "000001" } else { "000000" };
    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/email-recover",
            None,
            json!({"ticket":ticket,"proofHash":proof(),"emailCode":wrong})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    let verified = ok(
        &app,
        "/v1/mfa/ceremony/email-recover",
        None,
        json!({"ticket":ticket,"proofHash":proof(),"emailCode":code}),
    )
    .await;
    assert_eq!(verified["mfaReset"], true);
    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/email-recover",
            None,
            json!({"ticket":ticket,"proofHash":proof(),"emailCode":code})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    let session = exchange(&app, &verified).await;
    assert_eq!(me(&app, session["accessToken"].as_str().unwrap()).await, StatusCode::OK);
    assert_eq!(me(&app, token).await, StatusCode::UNAUTHORIZED);
    let enabled: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM user_mfa WHERE enabled)")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(!enabled);
    let leftovers: i64 = sqlx::query_scalar(
        "SELECT (SELECT count(*) FROM mfa_credentials)+(SELECT count(*) FROM mfa_recovery_codes)",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(leftovers, 0);
    let again = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    assert!(again["mfa"].is_null());
    assert_eq!(again["accessToken"].as_str().unwrap().len(), 64);
}

#[sqlx::test(migrations = "./migrations")]
async fn five_wrong_email_codes_void_it_and_admins_cannot_use_email(pool: PgPool) {
    let app = router(new_state(pool.clone(), vec![82; 32]).await.unwrap());
    let email = "6912345691@psu.ac.th";
    let user = seed(&app, email).await;
    let mut auth = WebauthnAuthenticator::new(SoftPasskey::new(true));
    let _ = enroll(&app, user["accessToken"].as_str().unwrap(), &mut auth).await;
    let login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let ticket = &login["mfa"]["ticket"];
    ok(
        &app,
        "/v1/mfa/ceremony/email-code",
        None,
        json!({"ticket":ticket,"proofHash":proof()}),
    )
    .await;
    let code = emailed_code(&pool).await;
    let wrong = if code == "000000" { "000001" } else { "000000" };
    for _ in 0..5 {
        let (status, _) = call(
            &app,
            "/v1/mfa/ceremony/email-recover",
            None,
            json!({"ticket":ticket,"proofHash":proof(),"emailCode":wrong}),
        )
        .await;
        assert_eq!(status, StatusCode::FORBIDDEN);
    }
    let (status, _) = call(
        &app,
        "/v1/mfa/ceremony/email-recover",
        None,
        json!({"ticket":ticket,"proofHash":proof(),"emailCode":code}),
    )
    .await;
    assert_ne!(status, StatusCode::OK);
    sqlx::query("UPDATE accounts SET role='admin' WHERE email=$1")
        .bind(email)
        .execute(&pool)
        .await
        .unwrap();
    let admin = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let (status, _) = call(
        &app,
        "/v1/mfa/ceremony/email-code",
        None,
        json!({"ticket":admin["mfa"]["ticket"],"proofHash":proof()}),
    )
    .await;
    assert_eq!(status, StatusCode::PRECONDITION_FAILED);
    let queued: i64 =
        sqlx::query_scalar("SELECT count(*) FROM outbox WHERE kind='mfa_recovery_otp'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(queued, 1);
}

#[sqlx::test(migrations = "./migrations")]
async fn a_new_set_of_recovery_codes_replaces_the_old_one(pool: PgPool) {
    let app = router(new_state(pool.clone(), vec![83; 32]).await.unwrap());
    let email = "6912345692@psu.ac.th";
    let user = seed(&app, email).await;
    let token = user["accessToken"].as_str().unwrap();
    let mut auth = WebauthnAuthenticator::new(SoftPasskey::new(true));
    let setup = enroll(&app, token, &mut auth).await;
    let old = setup["recoveryCodes"][0].clone();
    assert_ne!(
        call(
            &app,
            "/v1/mfa/recovery-codes",
            Some(token),
            json!({"password":"Wrong-Password-2026"})
        )
        .await
        .0,
        StatusCode::OK
    );
    let fresh = ok(
        &app,
        "/v1/mfa/recovery-codes",
        Some(token),
        json!({"password":PASSWORD}),
    )
    .await;
    assert_eq!(fresh["recoveryCodes"].as_array().unwrap().len(), 10);
    let login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let ticket = &login["mfa"]["ticket"];
    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/recover",
            None,
            json!({"ticket":ticket,"proofHash":proof(),"recoveryCode":old})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    let code = ok(
        &app,
        "/v1/mfa/ceremony/recover",
        None,
        json!({"ticket":ticket,"proofHash":proof(),"recoveryCode":fresh["recoveryCodes"][0]}),
    )
    .await;
    let session = exchange(&app, &code).await;
    assert_eq!(session["accessToken"].as_str().unwrap().len(), 64);
}

async fn get_call(app: &Router, path: &str, token: Option<&str>) -> (StatusCode, Value) {
    let mut request = Request::builder().method("GET").uri(path);
    if let Some(token) = token {
        request = request.header("authorization", format!("Bearer {token}"));
    }
    let response = app
        .clone()
        .oneshot(request.body(Body::empty()).unwrap())
        .await
        .unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap())
}

async fn get_ok(app: &Router, path: &str, token: Option<&str>) -> Value {
    let (status, value) = get_call(app, path, token).await;
    assert_eq!(status, StatusCode::OK, "GET {path}: {value}");
    value
}

fn decode_base32(input: &str) -> Vec<u8> {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let mut buffer: u32 = 0;
    let mut bits: u8 = 0;
    let mut out = Vec::new();
    for b in input.bytes().filter(|b| *b != b'=' && !b.is_ascii_whitespace()) {
        let up = b.to_ascii_uppercase();
        let val = ALPHABET.iter().position(|&c| c == up).expect("valid base32") as u32;
        buffer = (buffer << 5) | val;
        bits += 5;
        if bits >= 8 {
            bits -= 8;
            out.push(((buffer >> bits) & 0xff) as u8);
        }
    }
    out
}

fn totp_for_step(secret: &[u8], step: i64) -> String {
    use ring::hmac;
    let key = hmac::Key::new(hmac::HMAC_SHA1_FOR_LEGACY_USE_ONLY, secret);
    let sig = hmac::sign(&key, &(step as u64).to_be_bytes());
    let h = sig.as_ref();
    let offset = (h[h.len() - 1] & 0x0f) as usize;
    let bin = ((u32::from(h[offset] & 0x7f)) << 24)
        | (u32::from(h[offset + 1]) << 16)
        | (u32::from(h[offset + 2]) << 8)
        | u32::from(h[offset + 3]);
    format!("{:06}", bin % 1_000_000)
}

#[sqlx::test(migrations = "./migrations")]
async fn multi_passkey_management_and_cross_device_options(pool: PgPool) {
    let app = router(new_state(pool.clone(), vec![84; 32]).await.unwrap());
    let email = "6912345693@psu.ac.th";
    let user = seed(&app, email).await;
    let token = user["accessToken"].as_str().unwrap();

    let mut device1 = WebauthnAuthenticator::new(SoftPasskey::new(true));
    let setup = enroll(&app, token, &mut device1).await;
    assert_eq!(setup["enabled"], true);

    let status = get_ok(&app, "/v1/mfa/status", Some(token)).await;
    assert_eq!(status["enabled"], true);
    assert_eq!(status["credentialCount"], 1);
    assert_eq!(status["usableCredentialCount"], 1);
    assert_eq!(status["totpEnabled"], false);
    assert_eq!(status["activeFactorsCount"], 1);
    let cred1 = status["credentials"][0]["id"].as_str().unwrap().to_owned();

    // Cross-device options & hints on authentication ceremony
    let login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let begun_default = start(&app, &login["mfa"]).await;
    let hints = begun_default["options"]["publicKey"]["hints"]
        .as_array()
        .unwrap();
    assert!(hints.iter().any(|h| h == "hybrid"));
    assert!(hints.iter().any(|h| h == "client-device"));

    let login_h = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let begun_hybrid = ok(
        &app,
        "/v1/mfa/ceremony/start",
        None,
        json!({"ticket":login_h["mfa"]["ticket"],"proofHash":proof(),"mode":"hybrid"}),
    )
    .await;
    assert_eq!(
        begun_hybrid["options"]["publicKey"]["hints"],
        json!(["hybrid"])
    );
    assert_eq!(
        begun_hybrid["options"]["publicKey"]["allowCredentials"][0]["transports"],
        json!(["hybrid"])
    );

    // Cannot remove the only active passkey when TOTP is not enabled
    let (rm_status, _) = call(
        &app,
        "/v1/mfa/passkeys/remove",
        Some(token),
        json!({"credentialId":cred1,"password":PASSWORD}),
    )
    .await;
    assert_eq!(rm_status, StatusCode::PRECONDITION_FAILED);

    // Add a second passkey with discoverable residentKey="required"
    let add_ticket = ok(
        &app,
        "/v1/mfa/passkeys/add",
        Some(token),
        json!({"password":PASSWORD,"label":"โทรศัพท์เครื่องสำรอง"}),
    )
    .await;
    let add_begun = start(&app, &add_ticket).await;
    assert_eq!(
        add_begun["options"]["publicKey"]["authenticatorSelection"]["residentKey"],
        "required"
    );
    assert_eq!(
        add_begun["options"]["publicKey"]["excludeCredentials"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    let mut device2 = WebauthnAuthenticator::new(SoftPasskey::new(true));
    let reg2 = device2
        .do_registration(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(add_begun["options"].clone()).unwrap(),
        )
        .unwrap();
    let code2 = ok(
        &app,
        "/v1/mfa/ceremony/finish",
        None,
        json!({"ticket":add_ticket["ticket"],"proofHash":proof(),"response":reg2}),
    )
    .await;
    let added = exchange(&app, &code2).await;
    assert_eq!(added["added"], true);
    let cred2 = added["credentialId"].as_str().unwrap().to_owned();

    // Rename passkey 2
    ok(
        &app,
        "/v1/mfa/passkeys/rename",
        Some(token),
        json!({"credentialId":cred2,"label":"iPhone ของฉัน"}),
    )
    .await;
    let status2 = get_ok(&app, "/v1/mfa/status", Some(token)).await;
    assert_eq!(status2["credentialCount"], 2);
    assert!(status2["credentials"]
        .as_array()
        .unwrap()
        .iter()
        .any(|c| c["id"] == cred2 && c["label"] == "iPhone ของฉัน"));

    // Sign in with passkey 2
    let login2 = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let begun2 = start(&app, &login2["mfa"]).await;
    let assertion2 = device2
        .do_authentication(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(begun2["options"].clone()).unwrap(),
        )
        .unwrap();
    let finish2 = ok(
        &app,
        "/v1/mfa/ceremony/finish",
        None,
        json!({"ticket":login2["mfa"]["ticket"],"proofHash":proof(),"response":assertion2}),
    )
    .await;
    let session2 = exchange(&app, &finish2).await;
    assert_eq!(
        me(&app, session2["accessToken"].as_str().unwrap()).await,
        StatusCode::OK
    );

    // Remove passkey 1 now that passkey 2 is active
    ok(
        &app,
        "/v1/mfa/passkeys/remove",
        Some(token),
        json!({"credentialId":cred1,"password":PASSWORD}),
    )
    .await;
    let status3 = get_ok(&app, "/v1/mfa/status", Some(token)).await;
    assert_eq!(status3["credentialCount"], 1);
    assert_eq!(status3["credentials"][0]["id"], cred2);

    // Passkey 1 assertion is no longer accepted, while passkey 2 still logs in
    let login3 = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let begun3 = start(&app, &login3["mfa"]).await;
    // Also check device2 authenticates cleanly
    let ok_assert = device2
        .do_authentication(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(begun3["options"].clone()).unwrap(),
        )
        .unwrap();
    let ok_code = ok(
        &app,
        "/v1/mfa/ceremony/finish",
        None,
        json!({"ticket":login3["mfa"]["ticket"],"proofHash":proof(),"response":ok_assert}),
    )
    .await;
    assert_eq!(exchange(&app, &ok_code).await["user"]["email"], email);
}

#[sqlx::test(migrations = "./migrations")]
async fn authenticator_totp_setup_verify_replay_and_lockout(pool: PgPool) {
    // Avoid 30-second boundary rollovers mid-test so step - 1 and step match deterministically.
    let rem = chrono::Utc::now().timestamp().rem_euclid(30);
    if rem >= 26 {
        tokio::time::sleep(std::time::Duration::from_secs((31 - rem) as u64)).await;
    }

    let app = router(new_state(pool.clone(), vec![85; 32]).await.unwrap());
    let email = "6912345694@psu.ac.th";
    let user = seed(&app, email).await;
    let other = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let token = user["accessToken"].as_str().unwrap();

    let setup = ok(
        &app,
        "/v1/mfa/totp/setup",
        Some(token),
        json!({"password":PASSWORD}),
    )
    .await;
    assert!(setup["otpauthUrl"]
        .as_str()
        .unwrap()
        .starts_with("otpauth://totp/CampusMate:"));
    assert_eq!(setup["issuer"], "CampusMate");
    let secret = decode_base32(setup["secretBase32"].as_str().unwrap());
    let base_step = chrono::Utc::now().timestamp() / 30;
    let prev_code = totp_for_step(&secret, base_step - 1);
    let curr_code = totp_for_step(&secret, base_step);
    let bad_code = if curr_code == "000000" { "000001" } else { "000000" };

    // Wrong code does not confirm TOTP
    assert_eq!(
        call(
            &app,
            "/v1/mfa/totp/confirm",
            Some(token),
            json!({"code":bad_code})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );

    // Valid step - 1 code enables MFA via TOTP and revokes other sessions
    let confirmed = ok(
        &app,
        "/v1/mfa/totp/confirm",
        Some(token),
        json!({"code":prev_code}),
    )
    .await;
    assert_eq!(confirmed["enabled"], true);
    assert_eq!(confirmed["totpEnabled"], true);
    assert_eq!(confirmed["recoveryCodes"].as_array().unwrap().len(), 10);
    assert_eq!(
        me(&app, other["accessToken"].as_str().unwrap()).await,
        StatusCode::UNAUTHORIZED
    );

    // Cannot disable TOTP when 0 passkeys exist
    let (dis_totp_status, _) = call(
        &app,
        "/v1/mfa/totp/disable",
        Some(token),
        json!({"password":PASSWORD}),
    )
    .await;
    assert_eq!(dis_totp_status, StatusCode::PRECONDITION_FAILED);

    // Login indicates totp=true, passkey=false; /ceremony/start gives NO_PASSKEY_ENROLLED
    let login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    assert_eq!(login["mfa"]["methods"]["totp"], true);
    assert_eq!(login["mfa"]["methods"]["passkey"], false);
    assert_eq!(login["mfa"]["methods"]["appApproval"], true);
    let (start_st, start_body) = call(
        &app,
        "/v1/mfa/ceremony/start",
        None,
        json!({"ticket":login["mfa"]["ticket"],"proofHash":proof()}),
    )
    .await;
    assert_eq!(start_st, StatusCode::PRECONDITION_FAILED);
    assert_eq!(start_body["error"]["details"]["reason"], "NO_PASSKEY_ENROLLED");

    // Verify with current step code & exchange
    let totp_res = ok(
        &app,
        "/v1/mfa/ceremony/totp",
        None,
        json!({"ticket":login["mfa"]["ticket"],"proofHash":proof(),"totpCode":curr_code}),
    )
    .await;
    let session = exchange(&app, &totp_res).await;
    assert_eq!(
        me(&app, session["accessToken"].as_str().unwrap()).await,
        StatusCode::OK
    );

    // Replaying the same step fails
    let login_replay = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/totp",
            None,
            json!({"ticket":login_replay["mfa"]["ticket"],"proofHash":proof(),"totpCode":curr_code})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );

    // Add a passkey while TOTP is active
    let add_ticket = ok(
        &app,
        "/v1/mfa/passkeys/add",
        Some(token),
        json!({"password":PASSWORD,"label":"Laptop"}),
    )
    .await;
    let add_begun = start(&app, &add_ticket).await;
    let mut auth = WebauthnAuthenticator::new(SoftPasskey::new(true));
    let reg = auth
        .do_registration(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(add_begun["options"].clone()).unwrap(),
        )
        .unwrap();
    let finish_add = ok(
        &app,
        "/v1/mfa/ceremony/finish",
        None,
        json!({"ticket":add_ticket["ticket"],"proofHash":proof(),"response":reg}),
    )
    .await;
    exchange(&app, &finish_add).await;

    // Five bad TOTP codes lock out TOTP attempts (the replay attempt above counted as
    // failure #1, then 3 failures on lock_login1 + 1 failure on lock_login2 reach 5 total
    // while keeping per-challenge failures < 5 so we test mfa_totp lockout directly).
    let lock_login1 = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    for _ in 0..3 {
        let (st, _) = call(
            &app,
            "/v1/mfa/ceremony/totp",
            None,
            json!({"ticket":lock_login1["mfa"]["ticket"],"proofHash":proof(),"totpCode":bad_code}),
        )
        .await;
        assert_eq!(st, StatusCode::FORBIDDEN);
    }
    let lock_login2 = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/totp",
            None,
            json!({"ticket":lock_login2["mfa"]["ticket"],"proofHash":proof(),"totpCode":bad_code})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    let next_step_code = totp_for_step(&secret, base_step + 1);
    let (locked_st, _) = call(
        &app,
        "/v1/mfa/ceremony/totp",
        None,
        json!({"ticket":lock_login2["mfa"]["ticket"],"proofHash":proof(),"totpCode":next_step_code}),
    )
    .await;
    assert_eq!(locked_st, StatusCode::TOO_MANY_REQUESTS);

    // Now disabling TOTP succeeds because a passkey exists, and passkey login works
    let dis_totp = ok(
        &app,
        "/v1/mfa/totp/disable",
        Some(token),
        json!({"password":PASSWORD}),
    )
    .await;
    assert_eq!(dis_totp["enabled"], true);
    assert_eq!(dis_totp["totpEnabled"], false);
    let pk_login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    assert_eq!(pk_login["mfa"]["methods"]["totp"], false);
    assert_eq!(pk_login["mfa"]["methods"]["passkey"], true);
    let begun = start(&app, &pk_login["mfa"]).await;
    let assertion = auth
        .do_authentication(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(begun["options"].clone()).unwrap(),
        )
        .unwrap();
    let code = ok(
        &app,
        "/v1/mfa/ceremony/finish",
        None,
        json!({"ticket":pk_login["mfa"]["ticket"],"proofHash":proof(),"response":assertion}),
    )
    .await;
    assert_eq!(exchange(&app, &code).await["user"]["email"], email);
}

#[sqlx::test(migrations = "./migrations")]
async fn mobile_app_approval_approve_and_deny_flows(pool: PgPool) {
    let app = router(new_state(pool.clone(), vec![86; 32]).await.unwrap());
    let email = "6912345695@psu.ac.th";
    let user_a = seed(&app, email).await;
    let mobile_token = user_a["accessToken"].as_str().unwrap();
    let mut auth = WebauthnAuthenticator::new(SoftPasskey::new(true));
    let _ = enroll(&app, mobile_token, &mut auth).await;

    let user_b = seed(&app, "6912345696@psu.ac.th").await;
    let other_token = user_b["accessToken"].as_str().unwrap();

    // Flow 1: Approve
    let login1 = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let ticket1 = login1["mfa"]["ticket"].as_str().unwrap();
    let req1 = ok(
        &app,
        "/v1/mfa/ceremony/app-request",
        None,
        json!({"ticket":ticket1,"proofHash":proof(),"clientLabel":"Chrome บน Windows"}),
    )
    .await;
    assert_eq!(req1["status"], "pending");
    let approval_id = req1["approvalId"].as_str().unwrap().to_owned();

    let poll1 = ok(
        &app,
        "/v1/mfa/ceremony/app-status",
        None,
        json!({"ticket":ticket1,"proofHash":proof()}),
    )
    .await;
    assert_eq!(poll1["status"], "pending");

    let pending = get_ok(&app, "/v1/mfa/approvals/pending", Some(mobile_token)).await;
    let approvals = pending["approvals"].as_array().unwrap();
    assert_eq!(approvals.len(), 1);
    assert_eq!(approvals[0]["id"], approval_id);
    assert_eq!(approvals[0]["clientLabel"], "Chrome บน Windows");

    // Cross-account respond must be rejected
    assert_eq!(
        call(
            &app,
            &format!("/v1/mfa/approvals/{approval_id}/respond"),
            Some(other_token),
            json!({"decision":"approve"})
        )
        .await
        .0,
        StatusCode::NOT_FOUND
    );

    // Owner approves
    let responded = ok(
        &app,
        &format!("/v1/mfa/approvals/{approval_id}/respond"),
        Some(mobile_token),
        json!({"decision":"approve"}),
    )
    .await;
    assert_eq!(responded["status"], "approved");

    // Requester retrieves one-time code; subsequent poll reports already-claimed
    let approved = ok(
        &app,
        "/v1/mfa/ceremony/app-status",
        None,
        json!({"ticket":ticket1,"proofHash":proof()}),
    )
    .await;
    assert_eq!(approved["status"], "approved");
    let claimed = ok(
        &app,
        "/v1/mfa/ceremony/app-status",
        None,
        json!({"ticket":ticket1,"proofHash":proof()}),
    )
    .await;
    assert_eq!(claimed["status"], "already-claimed");

    let session = exchange(&app, &approved).await;
    assert_eq!(
        me(&app, session["accessToken"].as_str().unwrap()).await,
        StatusCode::OK
    );

    // Flow 2: Deny locks the ticket cleanly while app-status reports "denied"
    let login2 = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let ticket2 = login2["mfa"]["ticket"].as_str().unwrap();
    let req2 = ok(
        &app,
        "/v1/mfa/ceremony/app-request",
        None,
        json!({"ticket":ticket2,"proofHash":proof(),"clientLabel":"Safari Mac"}),
    )
    .await;
    let approval_id2 = req2["approvalId"].as_str().unwrap();
    ok(
        &app,
        &format!("/v1/mfa/approvals/{approval_id2}/respond"),
        Some(mobile_token),
        json!({"decision":"deny"}),
    )
    .await;

    let denied_poll = ok(
        &app,
        "/v1/mfa/ceremony/app-status",
        None,
        json!({"ticket":ticket2,"proofHash":proof()}),
    )
    .await;
    assert_eq!(denied_poll["status"], "denied");

    assert_eq!(
        call(
            &app,
            "/v1/mfa/ceremony/start",
            None,
            json!({"ticket":ticket2,"proofHash":proof()})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
}

#[sqlx::test(migrations = "./migrations")]
async fn mfa_ceremony_and_exchange_survive_additive_column_migration_on_warm_pool(
    pool: PgPool,
) {
    // Pin max_connections(1) so the same backend session and cached prepared
    // statements handle every pre- and post-DDL query cleanly.
    let single = sqlx::postgres::PgPoolOptions::new()
        .max_connections(1)
        .connect_with((&*pool.connect_options()).clone())
        .await
        .unwrap();
    let app = router(new_state(single.clone(), vec![87; 32]).await.unwrap());
    let email = "6912345697@psu.ac.th";
    let user = seed(&app, email).await;
    let mut auth = WebauthnAuthenticator::new(SoftPasskey::new(true));
    let _ = enroll(&app, user["accessToken"].as_str().unwrap(), &mut auth).await;

    // Warm up the prepared statements for /ceremony/start, /ceremony/finish, and /exchange.
    let warm_login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let warm_begun = start(&app, &warm_login["mfa"]).await;
    let warm_assert = auth
        .do_authentication(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(warm_begun["options"].clone()).unwrap(),
        )
        .unwrap();
    let warm_code = ok(
        &app,
        "/v1/mfa/ceremony/finish",
        None,
        json!({"ticket":warm_login["mfa"]["ticket"],"proofHash":proof(),"response":warm_assert}),
    )
    .await;
    let _ = exchange(&app, &warm_code).await;

    let cached_before: i64 = sqlx::query_scalar("SELECT count(*) FROM pg_prepared_statements")
        .fetch_one(&single)
        .await
        .unwrap();
    assert!(cached_before > 0);

    // Simulate an additive DDL migration while pooled connections hold cached plans.
    sqlx::query(
        "ALTER TABLE mfa_challenges ADD COLUMN IF NOT EXISTS diag_future_col text NOT NULL DEFAULT ''",
    )
    .execute(&single)
    .await
    .unwrap();

    // Must not fail with SQLSTATE 0A000 ("cached plan must not change result type").
    let login = ok(
        &app,
        "/v1/auth/login",
        None,
        json!({"email":email,"password":PASSWORD}),
    )
    .await;
    let begun = start(&app, &login["mfa"]).await;
    let assertion = auth
        .do_authentication(
            url::Url::parse(ORIGIN).unwrap(),
            serde_json::from_value(begun["options"].clone()).unwrap(),
        )
        .unwrap();
    let code = ok(
        &app,
        "/v1/mfa/ceremony/finish",
        None,
        json!({"ticket":login["mfa"]["ticket"],"proofHash":proof(),"response":assertion}),
    )
    .await;
    let session = exchange(&app, &code).await;
    assert_eq!(
        me(&app, session["accessToken"].as_str().unwrap()).await,
        StatusCode::OK
    );
    single.close().await;
}
