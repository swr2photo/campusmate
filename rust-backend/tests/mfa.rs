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

const ORIGIN: &str = "https://campusmate-backend-502731779521.fly.dev";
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
