//! Admin-only, bounded diagnostics. Never record URLs, payloads, user IDs or tokens.
//! Runtime measurements belong to one process; durable product counts come from SQL.
use std::{collections::BTreeMap, sync::Mutex, time::{Duration, Instant}};

use axum::{extract::{MatchedPath, Request, State}, http::HeaderMap, middleware::Next, response::Response, Json};
use chrono::Utc;
use serde_json::{json, Value};

use crate::{admin, error::ApiError, AppState};

const HEALTH_TTL: Duration = Duration::from_secs(20);
const ANALYTICS_TTL: Duration = Duration::from_secs(60);
const LATENCY_BOUNDS: [u64; 10] = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, u64::MAX];

#[derive(Default, Clone)]
struct Counter { requests: u64, errors: u64, total_ms: u64, histogram: [u64; 10] }

impl Counter {
    fn record(&mut self, status: u16, ms: u64) {
        self.requests += 1;
        self.errors += u64::from(status >= 500);
        self.total_ms = self.total_ms.saturating_add(ms);
        let bucket = LATENCY_BOUNDS.iter().position(|limit| ms <= *limit).unwrap_or(9);
        self.histogram[bucket] += 1;
    }
    fn merge(&mut self, other: &Self) {
        self.requests += other.requests;
        self.errors += other.errors;
        self.total_ms = self.total_ms.saturating_add(other.total_ms);
        for (target, value) in self.histogram.iter_mut().zip(other.histogram) { *target += value; }
    }
    fn value(&self) -> Value {
        let target = self.requests.saturating_mul(95).div_ceil(100);
        let mut seen = 0;
        let p95 = LATENCY_BOUNDS.iter().zip(self.histogram).find_map(|(bound, count)| {
            seen += count;
            (target > 0 && seen >= target).then_some(*bound)
        }).filter(|bound| *bound != u64::MAX);
        json!({"requests":self.requests,"serverErrors":self.errors,
            "errorRate":if self.requests>0 {Some(self.errors as f64*100.0/self.requests as f64)} else {None},
            "averageMs":self.total_ms.checked_div(self.requests),
            "p95UpperBoundMs":p95})
    }
}

type Minutes = BTreeMap<i64, BTreeMap<String, Counter>>;
type Cached = Option<(Instant, Value)>;

pub struct Monitor {
    started: Instant,
    minutes: Mutex<Minutes>,
    health: tokio::sync::Mutex<Cached>,
    analytics: tokio::sync::Mutex<Cached>,
    sentry: tokio::sync::Mutex<Cached>,
    cpu: Mutex<Option<(Instant, u64)>>,
}

impl Default for Monitor {
    fn default() -> Self {
        Self { started:Instant::now(), minutes:Mutex::new(BTreeMap::new()),
            health:tokio::sync::Mutex::new(None), analytics:tokio::sync::Mutex::new(None), sentry:tokio::sync::Mutex::new(None), cpu:Mutex::new(None) }
    }
}

impl Monitor {
    fn record(&self, minute: i64, route: String, status: u16, ms: u64) {
        let mut history = self.minutes.lock().unwrap_or_else(|p| p.into_inner());
        history.retain(|at, _| *at >= minute - 29);
        let routes = history.entry(minute).or_default();
        // The key is a router template. Bound cardinality even if a future route is dynamic.
        let key = if routes.len() >= 128 && !routes.contains_key(&route) { "other".into() } else { route };
        routes.entry(key).or_default().record(status, ms);
    }

    fn snapshot(&self) -> Value {
        let now = Utc::now().timestamp() / 60;
        let history = self.minutes.lock().unwrap_or_else(|p| p.into_inner());
        let mut total = Counter::default();
        let mut routes: BTreeMap<String, Counter> = BTreeMap::new();
        let minutes: Vec<Value> = (now-29..=now).map(|at| {
            let mut minute = Counter::default();
            if let Some(entries) = history.get(&at) {
                for (route, counter) in entries {
                    minute.merge(counter);
                    routes.entry(route.clone()).or_default().merge(counter);
                }
            }
            total.merge(&minute);
            json!({"at":at*60*1000,"metrics":minute.value()})
        }).collect();
        json!({"scope":"instance","windowMinutes":30,"uptimeSeconds":self.started.elapsed().as_secs(),
            "total":total.value(),"minutes":minutes,
            "routes":routes.into_iter().map(|(route,counter)|json!({"route":route,"metrics":counter.value()})).collect::<Vec<_>>()})
    }

    fn resources(&self) -> Value {
        // Linux/Fly process measurements. Missing files remain unknown, never invented zeroes.
        let memory = std::fs::read_to_string("/proc/self/status").ok().and_then(|text| {
            text.lines().find(|line|line.starts_with("VmRSS:"))
                .and_then(|line|line.split_whitespace().nth(1))
                .and_then(|v|v.parse::<u64>().ok()).map(|kb|kb*1024)
        });
        let container_memory=std::fs::read_to_string("/sys/fs/cgroup/memory.current").ok().and_then(|s|s.trim().parse::<u64>().ok());
        let cpu_us = std::fs::read_to_string("/sys/fs/cgroup/cpu.stat").ok().and_then(|text|{
            text.lines().find_map(|line|line.strip_prefix("usage_usec ").and_then(|v|v.trim().parse::<u64>().ok()))
        });
        let cpu_percent = cpu_us.and_then(|us| {
            let now = Instant::now();
            let mut previous = self.cpu.lock().unwrap_or_else(|p|p.into_inner());
            let percent = previous.as_ref().and_then(|(at, last)| {
                let elapsed = now.duration_since(*at).as_micros() as f64;
                (elapsed > 0.0 && us >= *last).then_some(us.saturating_sub(*last) as f64 / elapsed * 100.0)
            });
            *previous=Some((now,us));
            percent
        });
        json!({"residentMemoryBytes":memory,"containerMemoryBytes":container_memory,"containerCpuPercent":cpu_percent,
            "cpuScope":"cgroup v2 usage between health samples; 100 percent per CPU core"})
    }
}

pub async fn observe(State(state): State<AppState>, request: Request, next: Next) -> Response {
    let template = request.extensions().get::<MatchedPath>().map(|p|p.as_str()).unwrap_or("unmatched");
    let excluded = matches!(template,"/livez"|"/healthz"|"/admin/system-health"|"/v1/admin/system-health"|"/v1/admin/metrics"|"/v1/events")
        || request.uri().path()=="/v1/rpc/adminConsole";
    let route = format!("{} {}",request.method(),template);
    let started=Instant::now();
    let response=next.run(request).await;
    if !excluded { state.monitor.record(Utc::now().timestamp()/60,route,response.status().as_u16(),started.elapsed().as_millis() as u64); }
    response
}

pub async fn health_route(State(state):State<AppState>,headers:HeaderMap)->Result<Json<Value>,ApiError>{
    admin::require_admin(&state,&headers).await?;
    Ok(Json(system_health(&state).await))
}

fn service(id:&str,name:&str,status:&str,latency:Option<u64>,detail:&str)->Value{
    json!({"id":id,"name":name,"status":status,"latencyMs":latency,"detail":detail})
}

pub async fn system_health(state:&AppState)->Value{
    // Hold one asynchronous lock across the probe: concurrent admins share one result.
    let mut cache=state.monitor.health.lock().await;
    if let Some((at,value))=cache.as_ref(){ if at.elapsed()<HEALTH_TTL {return value.clone();} }
    let db=async {
        let started=Instant::now();
        let ok=matches!(tokio::time::timeout(Duration::from_secs(2),sqlx::query_scalar::<_,i32>("SELECT 1").fetch_one(&state.db)).await,Ok(Ok(1)));
        service("database","Neon PostgreSQL",if ok{"healthy"}else{"down"},Some(started.elapsed().as_millis() as u64),"SELECT 1 · รวมเวลารอ connection")
    };
    let storage=async {
        match state.media.as_ref(){
            Some(media)=>media.health_checks().await,
            None=>vec![service("r2-profile","R2 รูปโปรไฟล์","unconfigured",None,"ยังไม่ได้ตั้งค่าที่ backend"),service("r2-chat","R2 สื่อแชต","unconfigured",None,"ยังไม่ได้ตั้งค่าที่ backend")],
        }
    };
    let queues=async{
        let mail=queue_health(state,"mail-queue","คิวอีเมล", "SELECT jsonb_build_object('pending',count(*),'oldestSeconds',coalesce(max(extract(epoch FROM(now()-created_at))),0)) FROM outbox WHERE delivered_at IS NULL AND finished_at IS NULL",300).await;
        let push=queue_health(state,"push-queue","คิว Push", "SELECT jsonb_build_object('pending',count(*),'oldestSeconds',coalesce(max(extract(epoch FROM(now()-created_at))),0)) FROM push_outbox WHERE finished_at IS NULL AND sent_at IS NULL",120).await;
        vec![mail,push]
    };
    let (database,storage,queues)=tokio::join!(db,storage,queues);
    let mut services=vec![service("api","Rust API","healthy",None,"backend ที่ตอบคำขอนี้ ไม่ใช่ทุก Machine"),database];
    services.extend(storage);
    services.extend(queues);
    services.push(service("rekognition","AWS Rekognition","unknown",None,
        if state.identity.is_some(){"ตั้งค่าแล้ว · ดูผลการสแกนจริงในสถิติ; ไม่สร้าง liveness session จาก health check และยังไม่ได้ตรวจโควต้า"}else{"ยังไม่ได้ตั้งค่าที่ backend"}));
    services.push(service("firestore","Firestore","unknown",None,"backend นี้ใช้ PostgreSQL · ยังไม่มี authenticated read probe ของ Firestore"));
    services.push(service("functions","Cloud Functions","unknown",None,"ยังไม่มี health endpoint ที่ตรวจสอบสิทธิ์สำหรับฟังก์ชันเดิม"));
    services.push(service("realtime","การแจ้งเปลี่ยนแปลงแบบ Realtime","unknown",None,
        if state.events.is_some(){"ตั้งค่า hub แล้ว · ยังไม่มีการทดสอบส่งถึงอุปกรณ์ปลายทาง"}else{"ยังไม่ได้ตั้งค่า hub"}));
    let overall=if services.iter().any(|s|s["status"]=="down"){"down"}
        else if services.iter().any(|s|s["status"]!="healthy"){"partial"}else{"healthy"};
    let value=json!({"checkedAt":Utc::now(),"cacheSeconds":HEALTH_TTL.as_secs(),"overall":overall,
        "services":services,"pool":{"size":state.db.size(),"idle":state.db.num_idle()},
        "awsRegion":state.identity.as_ref().map(|s|s.region.as_str()),"resources":state.monitor.resources()});
    *cache=Some((Instant::now(),value.clone()));
    value
}

async fn queue_health(state:&AppState,id:&str,name:&str,sql:&str,stale_seconds:u64)->Value{
    let started=Instant::now();
    let result=tokio::time::timeout(Duration::from_secs(2),sqlx::query_scalar::<_,Value>(sql).fetch_one(&state.db_read)).await;
    match result{
        Ok(Ok(queue))=>{
            let pending=queue["pending"].as_u64().unwrap_or(0);
            let oldest=queue["oldestSeconds"].as_f64().unwrap_or(0.0).max(0.0) as u64;
            let detail=format!("รอส่ง {pending} รายการ · เก่าสุด {oldest} วินาที · ตรวจเฉพาะ backlog ไม่ยืนยันการส่งถึงปลายทาง");
            service(id,name,if pending>0&&oldest>stale_seconds{"degraded"}else{"healthy"},Some(started.elapsed().as_millis() as u64),&detail)
        },
        _=>service(id,name,"unknown",None,"อ่านสถานะคิวไม่ได้หรือเกินเวลาตรวจ"),
    }
}

pub fn runtime(state:&AppState)->Value{state.monitor.snapshot()}

/// An authenticated Prometheus scrape. Window values are gauges, not lifetime counters.
pub async fn prometheus_route(State(state):State<AppState>,headers:HeaderMap)->Result<impl axum::response::IntoResponse,ApiError>{
    admin::require_admin(&state,&headers).await?;
    let value=state.monitor.snapshot();
    let mut text=String::from("# HELP campusmate_http_window_requests Completed requests in this instance's rolling 30 minute window\n# TYPE campusmate_http_window_requests gauge\n# TYPE campusmate_http_window_5xx gauge\n# TYPE campusmate_http_window_average_ms gauge\n");
    for row in value["routes"].as_array().into_iter().flatten(){
        let route=row["route"].as_str().unwrap_or("other").replace('\\',"\\\\").replace('"',"\\\"").replace('\n',"\\n");
        for (metric,key) in [("requests","requests"),("5xx","serverErrors"),("average_ms","averageMs")]{
            if let Some(n)=row["metrics"][key].as_u64(){text.push_str(&format!("campusmate_http_window_{metric}{{route=\"{route}\"}} {n}\n"));}
        }
    }
    Ok(([(axum::http::header::CONTENT_TYPE,"text/plain; version=0.0.4; charset=utf-8")],text))
}

pub async fn product_analytics(state:&AppState)->Result<Value,ApiError>{
    let mut cache=state.monitor.analytics.lock().await;
    if let Some((at,value))=cache.as_ref(){if at.elapsed()<ANALYTICS_TTL{return Ok(value.clone());}}
    let query=async{
        let summary=sqlx::query_scalar::<_,Value>(include_str!("observability_summary.sql")).fetch_one(&state.db_read);
        let days=sqlx::query_scalar::<_,Value>(include_str!("observability_days.sql")).fetch_one(&state.db_read);
        let features=sqlx::query_scalar::<_,Value>(include_str!("observability_features.sql")).fetch_one(&state.db_read);
        let (summary,days,features)=tokio::try_join!(summary,days,features)?;
        Ok::<_,sqlx::Error>(json!({"summary":summary,"days":days,"features":features}))
    };
    let mut value=tokio::time::timeout(Duration::from_secs(8),query).await
        .map_err(|_|ApiError::unavailable("สรุปสถิติใช้เวลานาน กรุณาลองใหม่"))??;
    value["generatedAt"]=json!(Utc::now());
    value["timeZone"]=json!("Asia/Bangkok");
    value["cacheSeconds"]=json!(ANALYTICS_TTL.as_secs());
    value["definitions"]=json!({
        "activeUsers":"บัญชีที่ยังไม่ถูกลบและมี RPC สำเร็จใน 24 ชั่วโมง/30 วัน ไม่รวม adminConsole และ presenceHeartbeat; ไม่ครอบคลุมหน้าที่เปิดออฟไลน์หรือ REST-only",
        "matchRate":"like ที่สถานะปัจจุบัน accepted / like ทั้งหมด ไม่ใช่จำนวนคู่ใหม่หรือ conversion funnel",
        "days":"14 วันตามเวลาไทย รวมวันนี้ซึ่งยังไม่สิ้นสุด",
        "funnel":"ยังไม่มี event ครบทุกขั้น จึงไม่สร้าง Funnel จากการคาดเดา"
    });
    *cache=Some((Instant::now(),value.clone()));
    Ok(value)
}

fn segment(value:&str)->bool{!value.is_empty()&&value.len()<=100&&value.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'||b==b'_')}

/// Only fixed regional Sentry hosts and server-managed slugs. Never proxy user URLs.
pub async fn sentry_summary(state:&AppState)->Value{
    let mut cache=state.monitor.sentry.lock().await;
    if let Some((at,value))=cache.as_ref(){if at.elapsed()<ANALYTICS_TTL{return value.clone();}}
    let value=fetch_sentry().await;
    *cache=Some((Instant::now(),value.clone()));
    value
}

async fn fetch_sentry()->Value{
    let env=|name|std::env::var(name).ok().filter(|v|!v.trim().is_empty());
    let (Some(token),Some(org),Some(project))=(env("SENTRY_READ_TOKEN"),env("SENTRY_ORG"),env("SENTRY_PROJECT")) else{
        return json!({"status":"unconfigured","detail":"ต้องตั้ง SENTRY_READ_TOKEN, SENTRY_ORG และ SENTRY_PROJECT ใน backend","issues":[],"crashFreeSessions":null});
    };
    let host=env("SENTRY_API_HOST").unwrap_or_else(||"sentry.io".into());
    if !segment(&org)||!segment(&project)||!matches!(host.as_str(),"sentry.io"|"us.sentry.io"|"de.sentry.io"){
        return json!({"status":"misconfigured","issues":[],"crashFreeSessions":null});
    }
    let Ok(client)=reqwest::Client::builder().timeout(Duration::from_secs(4)).redirect(reqwest::redirect::Policy::none()).build() else{
        return json!({"status":"unavailable","issues":[],"crashFreeSessions":null});
    };
    let response=client.get(format!("https://{host}/api/0/projects/{org}/{project}/issues/"))
        .bearer_auth(token).query(&[("query","is:unresolved"),("statsPeriod","24h"),("limit","10")]).send().await;
    let Ok(response)=response else{return json!({"status":"unavailable","issues":[],"crashFreeSessions":null});};
    if !response.status().is_success(){return json!({"status":if response.status().as_u16()==401||response.status().as_u16()==403{"permission-denied"}else{"unavailable"},"issues":[],"crashFreeSessions":null});}
    // Bound response bytes before decoding. Never expose exception titles or user/IP data.
    let mut response=response;
    let mut body=Vec::new();
    loop{
        match response.chunk().await{
            Ok(Some(chunk)) if body.len()+chunk.len()<=512*1024=>body.extend_from_slice(&chunk),
            Ok(None)=>break,
            _=>return json!({"status":"unavailable","issues":[],"crashFreeSessions":null}),
        }
    }
    let Ok(rows)=serde_json::from_slice::<Vec<Value>>(&body) else{return json!({"status":"unavailable","issues":[],"crashFreeSessions":null});};
    let issues:Vec<Value>=rows.iter().take(10).map(sentry_issue).collect();
    json!({"status":"connected","checkedAt":Utc::now(),"issues":issues,"scope":"up to 10 unresolved issues, statsPeriod 24h; issue counts may be lifetime","crashFreeSessions":null})
}

fn sentry_issue(row:&Value)->Value{
    let identifier=|key:&str|row[key].as_str().filter(|s|segment(s));
    let count=|key:&str|row[key].as_u64().or_else(||row[key].as_str().and_then(|s|s.parse::<u64>().ok()));
    let last_seen=row["lastSeen"].as_str().and_then(|s|chrono::DateTime::parse_from_rfc3339(s).ok());
    json!({"id":identifier("id"),"shortId":identifier("shortId"),
        "level":row["level"].as_str().filter(|s|matches!(*s,"fatal"|"error"|"warning"|"info"|"debug")),
        "events":count("count"),"affectedUsers":count("userCount"),"lastSeen":last_seen})
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn error_rate_counts_only_server_errors_and_handles_no_traffic(){
        let mut c=Counter::default();
        assert!(c.value()["errorRate"].is_null());
        c.record(401,20);c.record(200,80);c.record(503,900);
        assert_eq!(c.value()["serverErrors"],1);
        assert_eq!(c.value()["averageMs"],333);
        assert_eq!(c.value()["p95UpperBoundMs"],1000);
    }
    #[test]
    fn history_is_bounded_and_expired_minutes_do_not_appear(){
        let m=Monitor::default();let now=Utc::now().timestamp()/60;
        m.record(now-35,"GET /old".into(),500,1);
        for i in 0..180{m.record(now,format!("GET /route{i}"),200,3);}
        let snapshot=m.snapshot();
        assert_eq!(snapshot["total"]["requests"],180);
        assert!(snapshot["routes"].as_array().unwrap().len()<=129);
        assert_eq!(snapshot["minutes"].as_array().unwrap().len(),30);
    }
    #[test]
    fn sentry_path_segments_reject_urls_and_traversal(){
        assert!(segment("campusmate-mobile"));
        for invalid in ["../admin","x/y","x?auth=secret","","https://example.com"]{assert!(!segment(invalid));}
    }
    #[test]
    fn sentry_projection_discards_private_and_malformed_provider_fields(){
        let value=sentry_issue(&json!({"id":"123","shortId":"APP-1","title":"private@example.com","users":["private"],"level":{"bad":true},"count":"12","userCount":null,"lastSeen":"invalid"}));
        assert_eq!(value["events"],12);
        assert!(value["level"].is_null());assert!(value["affectedUsers"].is_null());assert!(value["lastSeen"].is_null());
        assert!(!value.to_string().contains("private"));
    }
}
