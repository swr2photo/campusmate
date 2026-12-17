//! Request activity for background jobs.
//!
//! Neon suspends an idle compute after five minutes and meters every minute it
//! stays awake (the free plan stops the database for the rest of the month once
//! the allowance is used). A job that queries on a short fixed timer keeps the
//! compute running around the clock even when nobody has the app open, so the
//! background jobs check `recently_active` first and the push worker sleeps
//! until `wake_push` instead of polling the outbox.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tokio::sync::Notify;

/// How long after the last API request the app still counts as in use.
pub const ACTIVE_WINDOW: Duration = Duration::from_secs(10 * 60);

static LAST_REQUEST: AtomicU64 = AtomicU64::new(0);

fn unix_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs())
        .unwrap_or(0)
}

fn push_signal() -> &'static Notify {
    static SIGNAL: OnceLock<Notify> = OnceLock::new();
    SIGNAL.get_or_init(Notify::new)
}

/// Records an API request. Health probes are not activity.
pub fn touch() {
    LAST_REQUEST.store(unix_seconds(), Ordering::Relaxed);
}

/// True when an API request arrived within `window`.
pub fn recently_active(window: Duration) -> bool {
    let last = LAST_REQUEST.load(Ordering::Relaxed);
    last != 0 && unix_seconds().saturating_sub(last) <= window.as_secs()
}

/// Asks the push worker to look for queued notifications now.
pub fn wake_push() {
    push_signal().notify_one();
}

/// One privacy-safe audit row; payloads are never part of it.
struct AuditRow {
    user_id: Option<String>,
    action: String,
    ok: bool,
    error_code: Option<String>,
    duration_ms: i64,
    at: chrono::DateTime<chrono::Utc>,
}

/// Rows waiting for the background writer. A full queue drops rows (counted
/// and logged) rather than slowing down the request that produced them.
const AUDIT_QUEUE: usize = 20_000;
const AUDIT_BATCH: usize = 500;
const AUDIT_FLUSH: Duration = Duration::from_secs(1);

static AUDIT: OnceLock<tokio::sync::mpsc::Sender<AuditRow>> = OnceLock::new();
static AUDIT_DROPPED: AtomicU64 = AtomicU64::new(0);

/// Moves audit writes off the request path: rows are inserted in batches of
/// up to 500, at most a second after the request. Without this (tests,
/// one-off tools) each row is written before the response, as before. Rows
/// still queued when the process stops are lost.
pub fn start_audit_writer(db: sqlx::PgPool) {
    let (sender, receiver) = tokio::sync::mpsc::channel(AUDIT_QUEUE);
    if AUDIT.set(sender).is_ok() {
        tokio::spawn(write_audit_batches(db, receiver));
    }
}

async fn write_audit_batches(
    db: sqlx::PgPool,
    mut receiver: tokio::sync::mpsc::Receiver<AuditRow>,
) {
    let mut batch = Vec::with_capacity(AUDIT_BATCH);
    while receiver.recv_many(&mut batch, AUDIT_BATCH).await > 0 {
        let deadline = tokio::time::Instant::now() + AUDIT_FLUSH;
        while batch.len() < AUDIT_BATCH {
            match tokio::time::timeout_at(deadline, receiver.recv()).await {
                Ok(Some(row)) => batch.push(row),
                Ok(None) | Err(_) => break,
            }
        }
        insert_audit(&db, &batch).await;
        batch.clear();
    }
}

async fn insert_audit(db: &sqlx::PgPool, rows: &[AuditRow]) {
    let result = sqlx::query(
        "INSERT INTO app_action_audit(user_id,action,success,error_code,duration_ms,created_at)
         SELECT * FROM UNNEST($1::text[],$2::text[],$3::bool[],$4::text[],$5::int8[],$6::timestamptz[])",
    )
    .bind(rows.iter().map(|row| row.user_id.clone()).collect::<Vec<_>>())
    .bind(rows.iter().map(|row| row.action.clone()).collect::<Vec<_>>())
    .bind(rows.iter().map(|row| row.ok).collect::<Vec<_>>())
    .bind(rows.iter().map(|row| row.error_code.clone()).collect::<Vec<_>>())
    .bind(rows.iter().map(|row| row.duration_ms).collect::<Vec<_>>())
    .bind(rows.iter().map(|row| row.at).collect::<Vec<_>>())
    .execute(db)
    .await;
    if let Err(error) = result {
        tracing::warn!(rows = rows.len(), error_kind = ?error, "app action audit write failed");
    }
}

/// Record a privacy-safe audit row for an authenticated application action.
/// Payloads are intentionally excluded: chat, tokens, images and profile data
/// must not become an audit log.
pub async fn audit_rpc(
    db: &sqlx::PgPool,
    user_id: Option<&str>,
    action: &str,
    ok: bool,
    error_code: Option<&str>,
    duration_ms: u64,
) {
    let row = AuditRow {
        user_id: user_id.map(str::to_owned),
        action: action.to_owned(),
        ok,
        error_code: error_code.map(str::to_owned),
        duration_ms: duration_ms.min(i64::MAX as u64) as i64,
        at: chrono::Utc::now(),
    };
    let Some(sender) = AUDIT.get() else {
        insert_audit(db, std::slice::from_ref(&row)).await;
        return;
    };
    if sender.try_send(row).is_err() {
        let dropped = AUDIT_DROPPED.fetch_add(1, Ordering::Relaxed) + 1;
        if dropped.is_power_of_two() {
            tracing::warn!(dropped, "app action audit queue full; rows dropped");
        }
    }
}

/// Resolves after the next `wake_push`, or at once if one is already pending.
pub async fn push_woken() {
    push_signal().notified().await;
}

/// True for requests that can queue an account email (verification, reset,
/// email change, deletion or 2FA recovery code) for the separate mail worker.
pub fn may_queue_mail(path: &str) -> bool {
    path.starts_with("/v1/auth/")
        || matches!(
            path,
            "/v1/rpc/sendBrandedEmailVerification"
                | "/v1/rpc/sendBrandedPasswordReset"
                | "/v1/rpc/sendCampusEmailChange"
                | "/v1/rpc/sendAccountDeletionOtp"
                | "/v1/rpc/adminConsole"
                | "/v1/mfa/ceremony/email-code"
        )
}

/// Tells the mail worker (another Fly app, reached over the private network
/// at `MAIL_WORKER_WAKE_URL`) to send queued account email now, so it can
/// sleep instead of polling the database. Best effort: the worker also
/// rechecks on its own.
pub fn wake_mail() {
    static URL: OnceLock<Option<String>> = OnceLock::new();
    let Some(url) = URL
        .get_or_init(|| {
            std::env::var("MAIL_WORKER_WAKE_URL")
                .ok()
                .filter(|url| url.starts_with("http://") || url.starts_with("https://"))
        })
        .clone()
    else {
        return;
    };
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    let client = CLIENT
        .get_or_init(|| {
            reqwest::Client::builder()
                .timeout(Duration::from_secs(3))
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .unwrap_or_default()
        })
        .clone();
    tokio::spawn(async move {
        let _ = client.get(url).send().await;
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn activity_window_follows_the_last_request() {
        touch();
        assert!(recently_active(ACTIVE_WINDOW));
        LAST_REQUEST.store(unix_seconds() - 3600, Ordering::Relaxed);
        assert!(!recently_active(ACTIVE_WINDOW));
        assert!(recently_active(Duration::from_secs(2 * 3600)));
    }

    #[tokio::test]
    async fn a_wake_before_the_wait_is_not_lost() {
        wake_push();
        tokio::time::timeout(Duration::from_secs(1), push_woken())
            .await
            .expect("pending wake resolves immediately");
    }
}
