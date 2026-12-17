//! Optional Redis for short-lived state that every API machine must share but
//! that does not need PostgreSQL durability, starting with rate-limit counters.
//!
//! `REDIS_URL` unset keeps everything on PostgreSQL, so local development and
//! the integration tests need no Redis. When Redis is configured but failing,
//! callers fall back to PostgreSQL for a cool-down period instead of waiting
//! on a dead connection for every request.
use std::{
    sync::{
        atomic::{AtomicU64, Ordering},
        OnceLock,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use redis::aio::{ConnectionManager, ConnectionManagerConfig};

static REDIS: OnceLock<ConnectionManager> = OnceLock::new();
/// Unix second until which Redis is skipped after a failure.
static BYPASS_UNTIL: AtomicU64 = AtomicU64::new(0);
/// Unix second of the last failure warning, so an outage logs once per cool-down.
static LAST_WARNING: AtomicU64 = AtomicU64::new(0);
const COOL_DOWN_SECONDS: u64 = 15;

fn unix_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs())
        .unwrap_or(0)
}

/// Plain `redis://` is accepted only where the network itself is private or
/// local: Fly's 6PN (`.internal`, `.flycast`) is WireGuard-encrypted.
fn plaintext_allowed(url: &url::Url) -> bool {
    let host = url.host_str().unwrap_or_default();
    host == "localhost"
        || host == "127.0.0.1"
        || host == "[::1]"
        || host.ends_with(".internal")
        || host.ends_with(".flycast")
}

/// Connects lazily from `REDIS_URL`; returns whether Redis is enabled. Startup
/// never waits on Redis, so an unreachable server cannot block a deploy.
pub fn init_from_env() -> anyhow::Result<bool> {
    let Some(raw) = std::env::var("REDIS_URL")
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
    else {
        return Ok(false);
    };
    // Errors never echo the URL: it carries the Redis password.
    let parsed =
        url::Url::parse(&raw).map_err(|_| anyhow::anyhow!("REDIS_URL is not a valid URL"))?;
    match parsed.scheme() {
        "rediss" => {}
        "redis" if plaintext_allowed(&parsed) => {}
        _ => anyhow::bail!("REDIS_URL must use rediss:// unless it is a private Fly address"),
    }
    let client = redis::Client::open(raw.as_str())
        .map_err(|_| anyhow::anyhow!("REDIS_URL is not a usable Redis URL"))?;
    let config = ConnectionManagerConfig::new()
        .set_connection_timeout(Some(Duration::from_secs(2)))
        .set_response_timeout(Some(Duration::from_millis(500)))
        .set_number_of_retries(2)
        .set_max_delay(Duration::from_secs(2));
    let manager = client
        .get_connection_manager_lazy(config)
        .map_err(|_| anyhow::anyhow!("Redis connection manager could not be created"))?;
    REDIS
        .set(manager)
        .map_err(|_| anyhow::anyhow!("Redis was already initialised"))?;
    Ok(true)
}

/// The shared connection, unless Redis is unconfigured or cooling down.
fn connection() -> Option<ConnectionManager> {
    if BYPASS_UNTIL.load(Ordering::Relaxed) > unix_seconds() {
        return None;
    }
    REDIS.get().cloned()
}

fn failed(operation: &'static str, error: &redis::RedisError) {
    let now = unix_seconds();
    BYPASS_UNTIL.store(now + COOL_DOWN_SECONDS, Ordering::Relaxed);
    let last = LAST_WARNING.swap(now, Ordering::Relaxed);
    if now.saturating_sub(last) >= COOL_DOWN_SECONDS {
        tracing::warn!(operation, error_kind = ?error.kind(), "Redis unavailable; using PostgreSQL");
    }
}

/// Counts one hit in the current one-minute window for an already-hashed
/// rate-limit key. `None` means the caller must count in PostgreSQL instead.
pub async fn fixed_window_hit(digest: &str) -> Option<i64> {
    let mut connection = connection()?;
    let key = format!("rl:{}:{}", digest, unix_seconds() / 60);
    let result: redis::RedisResult<(i64,)> = redis::pipe()
        .atomic()
        .incr(key.as_str(), 1)
        .expire(key.as_str(), 120)
        .ignore()
        .query_async(&mut connection)
        .await;
    match result {
        Ok((count,)) => Some(count),
        Err(error) => {
            failed("rate-limit", &error);
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plaintext_only_on_private_networks() {
        let allowed = |url: &str| plaintext_allowed(&url::Url::parse(url).unwrap());
        assert!(allowed("redis://default:x@campusmate-redis.internal:6379"));
        assert!(allowed("redis://localhost:6379"));
        assert!(!allowed("redis://default:x@example.upstash.io:6379"));
    }

    #[tokio::test]
    async fn unconfigured_redis_defers_to_postgres() {
        assert_eq!(fixed_window_hit("digest").await, None);
    }
}
