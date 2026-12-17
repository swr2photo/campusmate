//! Per-account change signals over Server-Sent Events.
//!
//! A signal names only a coarse topic (for example `conversations`). It never
//! carries record data: the client refetches through the normal authorized
//! endpoint, so a stale or misrouted signal cannot disclose anything. Signals
//! are written with `pg_notify` inside the writer's transaction, which
//! PostgreSQL delivers only after commit and drops on rollback.
use std::{
    collections::HashMap,
    convert::Infallible,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, RwLock,
    },
    time::Duration,
};

use axum::{
    extract::State,
    http::HeaderMap,
    response::sse::{Event, KeepAlive, Sse},
};
use futures_util::{stream, Stream};
use sqlx::{postgres::PgListener, PgConnection, PgPool};
use tokio::sync::broadcast;

use crate::{error::ApiError, AppState};

pub const CHANNEL: &str = "campusmate_events";
const TOPICS: &[&str] = &[
    "account",
    "profile",
    "decisions",
    "conversations",
    "messages",
    "appointments",
    "notifications",
    "membership",
    "parties",
    "group-messages",
    "calls",
    "blocks",
    "config",
    "preferences",
    "presence",
    "mfa",
];

#[derive(Clone, Debug)]
pub struct Signal {
    pub user: Arc<str>,
    pub topic: Arc<str>,
    /// Optional resource ID (room, party, call) so a client can refetch one item.
    pub id: Option<Arc<str>>,
}

/// Signals buffered per connected account before its stream must resync.
const USER_BUFFER: usize = 64;

/// Routes each signal only to the streams of the account it names, so one
/// busy account cannot wake every open stream or make them all lag.
pub struct Hub {
    users: RwLock<HashMap<Arc<str>, broadcast::Sender<Signal>>>,
    /// Hub-wide signals (`resync` after a listener gap) for every stream.
    everyone: broadcast::Sender<Signal>,
    /// Set while the listener holds a LISTEN on a direct connection.
    listening: AtomicBool,
}

/// One stream's view of the hub; dropping it forgets an account that has no
/// other open stream on this machine.
pub struct Subscription {
    hub: Arc<Hub>,
    user: Arc<str>,
    own: broadcast::Receiver<Signal>,
    everyone: broadcast::Receiver<Signal>,
}

impl Subscription {
    /// Next signal for this account or for everyone. Cancel-safe.
    pub async fn recv(&mut self) -> Result<Signal, broadcast::error::RecvError> {
        tokio::select! {
            biased;
            signal = self.everyone.recv() => signal,
            signal = self.own.recv() => signal,
        }
    }
}

impl Drop for Subscription {
    fn drop(&mut self) {
        let mut users = self.hub.users.write().unwrap_or_else(|e| e.into_inner());
        // Our own receiver is still alive here, so one means nobody else.
        if users
            .get(&self.user)
            .is_some_and(|sender| sender.receiver_count() <= 1)
        {
            users.remove(&self.user);
        }
    }
}

impl Hub {
    pub fn new() -> Arc<Self> {
        let (everyone, _) = broadcast::channel(16);
        Arc::new(Self {
            users: RwLock::new(HashMap::new()),
            everyone,
            listening: AtomicBool::new(false),
        })
    }
    pub fn is_listening(&self) -> bool {
        self.listening.load(Ordering::Relaxed)
    }
    /// Accounts with at least one open stream on this machine.
    pub fn connected_accounts(&self) -> usize {
        self.users.read().unwrap_or_else(|e| e.into_inner()).len()
    }
    pub fn subscribe(self: &Arc<Self>, user: &str) -> Subscription {
        let user: Arc<str> = Arc::from(user);
        let own = self
            .users
            .write()
            .unwrap_or_else(|e| e.into_inner())
            .entry(user.clone())
            .or_insert_with(|| broadcast::channel(USER_BUFFER).0)
            .subscribe();
        Subscription {
            hub: self.clone(),
            user,
            own,
            everyone: self.everyone.subscribe(),
        }
    }
    /// Delivers a parsed NOTIFY payload. Payloads are produced only by
    /// [`publish`]; anything malformed is ignored.
    pub fn dispatch(&self, payload: &str) {
        let mut parts = payload.splitn(3, '\u{1f}');
        let (Some(user), Some(topic)) = (parts.next(), parts.next()) else {
            return;
        };
        if !valid_user(user) || !TOPICS.contains(&topic) {
            return;
        }
        let users = self.users.read().unwrap_or_else(|e| e.into_inner());
        // Most signals name an account with no stream on this machine.
        let Some(sender) = users.get(user) else {
            return;
        };
        let id = parts
            .next()
            .filter(|id| !id.is_empty() && id.len() <= 259)
            .map(Arc::from);
        let _ = sender.send(Signal {
            user: Arc::from(user),
            topic: Arc::from(topic),
            id,
        });
    }
}

fn valid_user(user: &str) -> bool {
    !user.is_empty()
        && user.len() <= 128
        && user
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// Queue a signal for each account. Delivered on commit of the caller's
/// transaction; a rolled-back write sends nothing.
pub async fn publish(
    connection: &mut PgConnection,
    users: &[&str],
    topic: &str,
    id: Option<&str>,
) -> Result<(), ApiError> {
    debug_assert!(TOPICS.contains(&topic));
    let users: Vec<&str> = users.iter().copied().filter(|u| valid_user(u)).collect();
    if users.is_empty() {
        return Ok(());
    }
    let _ = sqlx::query(
        "SELECT pg_notify($1, u || chr(31) || $3 || chr(31) || COALESCE($4::text,''))
         FROM unnest($2::text[]) AS u",
    )
    .bind(CHANNEL)
    .bind(users)
    .bind(topic)
    .bind(id.filter(|id| id.len() <= 259))
    .fetch_all(connection)
    .await?;
    Ok(())
}

/// Queues one signal per (account, resource id) pair in a single statement,
/// for fan-outs such as presence where every peer gets its own room id.
pub async fn publish_each(
    connection: &mut PgConnection,
    pairs: &[(String, String)],
    topic: &str,
) -> Result<(), ApiError> {
    debug_assert!(TOPICS.contains(&topic));
    let (users, ids): (Vec<&str>, Vec<&str>) = pairs
        .iter()
        .filter(|(user, id)| valid_user(user) && id.len() <= 259)
        .map(|(user, id)| (user.as_str(), id.as_str()))
        .unzip();
    if users.is_empty() {
        return Ok(());
    }
    let _ = sqlx::query(
        "SELECT pg_notify($1, u || chr(31) || $4 || chr(31) || i)
         FROM unnest($2::text[], $3::text[]) AS t(u, i)",
    )
    .bind(CHANNEL)
    .bind(users)
    .bind(ids)
    .bind(topic)
    .fetch_all(connection)
    .await?;
    Ok(())
}

/// Same as [`publish`] for a single account.
pub async fn publish_one(
    connection: &mut PgConnection,
    user: &str,
    topic: &str,
    id: Option<&str>,
) -> Result<(), ApiError> {
    publish(connection, &[user], topic, id).await
}

/// Whether the listener reached PostgreSQL through PgBouncer, whose server
/// connections carry its name. A LISTEN there stays on a shared server
/// connection after the transaction ends, and every later client of that
/// connection receives notifications it cannot parse, failing its commit.
async fn behind_pooler(listener: &mut PgListener) -> Result<bool, sqlx::Error> {
    let name: Option<String> = sqlx::query_scalar(
        "SELECT application_name FROM pg_stat_activity WHERE pid = pg_backend_pid()",
    )
    .fetch_optional(&mut *listener)
    .await?;
    Ok(name.as_deref() == Some("pgbouncer"))
}

/// Long-running LISTEN loop. It needs a direct (non-transaction-pooled)
/// connection; reconnects with backoff and tells every client to resync after
/// a gap, because NOTIFY is not replayed.
pub async fn listen(pool: PgPool, hub: Arc<Hub>) {
    let mut backoff = Duration::from_secs(1);
    loop {
        match PgListener::connect_with(&pool).await {
            Ok(mut listener) => {
                let direct = match behind_pooler(&mut listener).await {
                    Ok(true) => {
                        // Retrying cannot change the endpoint, and each attempt
                        // would wake a suspended database. Clients poll instead.
                        tracing::warn!("event listener refused a transaction-pooled connection; set DATABASE_LISTEN_URL to a direct endpoint");
                        return;
                    }
                    Ok(false) => true,
                    Err(_) => false,
                };
                if direct && listener.listen(CHANNEL).await.is_ok() {
                    backoff = Duration::from_secs(1);
                    hub.listening.store(true, Ordering::Relaxed);
                    hub.resync_all();
                    loop {
                        match listener.try_recv().await {
                            Ok(Some(notification)) => hub.dispatch(notification.payload()),
                            Ok(None) => {
                                hub.resync_all();
                                continue;
                            }
                            Err(_) => break,
                        }
                    }
                    hub.listening.store(false, Ordering::Relaxed);
                }
            }
            Err(_) => tracing::warn!("event listener connection failed"),
        }
        tokio::time::sleep(backoff).await;
        // Capped at ten minutes so an unreachable database is not woken twice
        // a minute forever.
        backoff = (backoff * 2).min(Duration::from_secs(600));
    }
}

impl Hub {
    fn resync_all(&self) {
        let _ = self.everyone.send(Signal {
            user: Arc::from("*"),
            topic: Arc::from("resync"),
            id: None,
        });
    }
}

/// 12 to 18 minutes, so streams opened together (after a deploy or an
/// outage) do not all reconnect in the same second.
fn stream_lifetime() -> Duration {
    use rand::Rng;
    Duration::from_secs(rand::thread_rng().gen_range(12 * 60..=18 * 60))
}

/// How often an open stream rechecks its session in the database
/// (`EVENTS_SESSION_RECHECK_SECONDS`, 30 to 600, default 60). Streams carry
/// topics only, never records, so a longer interval trades revocation delay
/// on signals for fewer queries per open stream.
fn session_recheck() -> Duration {
    static SECONDS: std::sync::OnceLock<u64> = std::sync::OnceLock::new();
    Duration::from_secs(*SECONDS.get_or_init(|| {
        std::env::var("EVENTS_SESSION_RECHECK_SECONDS")
            .ok()
            .and_then(|value| value.trim().parse::<u64>().ok())
            .unwrap_or(60)
            .clamp(30, 600)
    }))
}

fn event(signal: &Signal) -> Event {
    let data = match &signal.id {
        Some(id) => serde_json::json!({"topic":&*signal.topic,"id":&**id}),
        None => serde_json::json!({"topic":&*signal.topic}),
    };
    Event::default().event("change").data(data.to_string())
}

/// `GET /v1/events`. The stream ends when the access token expires or the
/// session is revoked; clients reconnect with a fresh token and refetch.
pub async fn stream(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, ApiError> {
    // Without a working LISTEN, a stream would stay silent; 503 makes
    // clients fall back to polling.
    let hub = state
        .events
        .clone()
        .filter(|hub| hub.is_listening())
        .ok_or_else(|| ApiError::unavailable("ระบบแจ้งเตือนแบบเรียลไทม์ไม่พร้อม"))?;
    let user = crate::auth::authenticate_session(&state, &headers).await?;
    crate::throttle(&state.db, "events", &user.uid, 30).await?;
    let receiver = hub.subscribe(&user.uid);
    let uid: Arc<str> = Arc::from(user.uid.as_str());
    let started = tokio::time::Instant::now();
    struct Ctx {
        receiver: Subscription,
        uid: Arc<str>,
        db: PgPool,
        headers: HeaderMap,
        started: tokio::time::Instant,
        last_check: tokio::time::Instant,
        lifetime: Duration,
        recheck: Duration,
        opened: bool,
    }
    let ctx = Ctx {
        receiver,
        uid,
        db: state.db.clone(),
        headers,
        started,
        last_check: started,
        lifetime: stream_lifetime(),
        recheck: session_recheck(),
        opened: false,
    };
    let events = stream::unfold(ctx, |mut ctx| async move {
        if !ctx.opened {
            ctx.opened = true;
            let ready = Event::default().event("ready").data("{}");
            return Some((Ok(ready), ctx));
        }
        loop {
            // Recheck the session periodically; close about 15 minutes in.
            if ctx.started.elapsed() > ctx.lifetime {
                return None;
            }
            if ctx.last_check.elapsed() > ctx.recheck {
                ctx.last_check = tokio::time::Instant::now();
                let mut connection = ctx.db.acquire().await.ok()?;
                let principal = crate::auth::reauthorize_session(&mut connection, &ctx.headers)
                    .await
                    .ok()?;
                if *principal.uid != *ctx.uid {
                    return None;
                }
            }
            match tokio::time::timeout(Duration::from_secs(30), ctx.receiver.recv()).await {
                Ok(Ok(signal)) => {
                    if &*signal.user == "*" || signal.user == ctx.uid {
                        let event = if &*signal.topic == "resync" {
                            Event::default().event("resync").data("{}")
                        } else {
                            event(&signal)
                        };
                        return Some((Ok(event), ctx));
                    }
                }
                Ok(Err(broadcast::error::RecvError::Lagged(_))) => {
                    return Some((Ok(Event::default().event("resync").data("{}")), ctx));
                }
                Ok(Err(broadcast::error::RecvError::Closed)) => return None,
                Err(_) => {} // timeout: loop to recheck the session; keep-alive covers idle time
            }
        }
    });
    Ok(Sse::new(events).keep_alive(
        KeepAlive::new()
            .interval(Duration::from_secs(20))
            .text("ping"),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn dispatch_rejects_unknown_topics_and_malformed_users() {
        let hub = Hub::new();
        let mut receiver = hub.subscribe("alice");
        hub.dispatch("alice\u{1f}conversations\u{1f}c-1");
        hub.dispatch("alice\u{1f}secrets\u{1f}");
        hub.dispatch("bad user\u{1f}messages\u{1f}");
        hub.dispatch("no-separator");
        let signal = receiver.own.try_recv().unwrap();
        assert_eq!(&*signal.user, "alice");
        assert_eq!(&*signal.topic, "conversations");
        assert_eq!(signal.id.as_deref(), Some("c-1"));
        assert!(receiver.own.try_recv().is_err());
    }

    #[tokio::test]
    async fn signals_reach_only_the_named_account() {
        let hub = Hub::new();
        let mut alice = hub.subscribe("alice");
        let mut bob = hub.subscribe("bob");
        hub.dispatch("alice\u{1f}messages\u{1f}c-1");
        // Nobody is connected as carol on this machine; the signal is dropped.
        hub.dispatch("carol\u{1f}messages\u{1f}c-2");
        assert_eq!(&*alice.recv().await.unwrap().user, "alice");
        assert!(bob.own.try_recv().is_err());
        hub.resync_all();
        assert_eq!(&*bob.recv().await.unwrap().topic, "resync");
        assert_eq!(&*alice.recv().await.unwrap().topic, "resync");
    }

    #[test]
    fn closing_the_last_stream_forgets_the_account() {
        let hub = Hub::new();
        let first = hub.subscribe("alice");
        let second = hub.subscribe("alice");
        assert_eq!(hub.connected_accounts(), 1);
        drop(first);
        assert_eq!(hub.connected_accounts(), 1);
        drop(second);
        assert_eq!(hub.connected_accounts(), 0);
    }
}
