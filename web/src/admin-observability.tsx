import { useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, Database, RefreshCw, ShieldCheck } from 'lucide-react';
import { EChart } from './components/EChart';
import { createObservabilityPoller } from './lib/observability-polling.mjs';
import './admin-observability.css';
import { AdminAnalyticsSettings } from './admin-analytics-settings';

type Row = Record<string, any>;
type Props = {
  api: (op: string, data?: Row) => Promise<Row>;
  busy: boolean;
  refreshKey?: number;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
};

const number = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('th-TH', { maximumFractionDigits: 1 }) : '—';
const date = (iso?: string) => iso ? new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'medium' }) : 'ยังไม่มีข้อมูล';
const statuses: Record<string, string> = {
  healthy: 'พร้อมใช้งาน', down: 'ตรวจพบปัญหา', degraded: 'ควรตรวจสอบ', partial: 'ตรวจได้บางส่วน', unknown: 'ยังยืนยันไม่ได้',
  unconfigured: 'ยังไม่เชื่อมต่อ', misconfigured: 'ตรวจการตั้งค่า', unavailable: 'เชื่อมต่อไม่สำเร็จ',
  'permission-denied': 'สิทธิ์ไม่เพียงพอ', connected: 'เชื่อมต่อแล้ว',
};

function Status({ value = 'unknown' }: { value?: string }) {
  return <span className={`obs-status obs-status-${value}`}><span aria-hidden="true" />{statuses[value] || value}</span>;
}

function usePanel(api: Props['api'], op: string, intervalMs: number, refreshKey?: number) {
  const [state, setState] = useState<{ data: Row | null; error: string; fetching: boolean }>({ data: null, error: '', fetching: true });
  const current = useRef<ReturnType<typeof createObservabilityPoller> | null>(null);
  useEffect(() => {
    let active = true;
    current.current = createObservabilityPoller({
      load: async () => { if (active) setState(s => ({ ...s, fetching: true })); return api(op); },
      onData: data => setState({ data, error: '', fetching: false }),
      onError: error => setState(s => ({ ...s, error: error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ', fetching: false })),
      intervalMs,
    });
    return () => { active = false; current.current?.dispose(); };
  }, [api, op, intervalMs, refreshKey]);
  return { ...state, refresh: () => current.current?.refresh() };
}

function PanelError({ message, stale, retry }: { message: string; stale: boolean; retry: () => void }) {
  return message ? <div className="obs-error" role="status"><AlertTriangle size={16} /><span>{message}{stale ? ' · กำลังแสดงข้อมูลครั้งก่อน' : ''}</span><button type="button" onClick={retry}>ลองอีกครั้ง</button></div> : null;
}

function Metric({ label, value, hint }: { label: string; value: unknown; hint?: string }) {
  return <div className="obs-metric"><span>{label}</span><strong>{number(value)}</strong>{hint && <small>{hint}</small>}</div>;
}

export function AdminMetrics({ api, refreshKey, onNotice }: Props) {
  const health = usePanel(api, 'systemHealth', 30_000, refreshKey);
  const product = usePanel(api, 'productAnalytics', 60_000, refreshKey);
  const crashes = usePanel(api, 'crashAnalytics', 60_000, refreshKey);
  const [showSettings, setShowSettings] = useState(false);
  const services: Row[] = health.data?.health?.services || [];
  const runtime = health.data?.runtime;
  const summary = product.data?.summary || {};
  const days: Row[] = product.data?.days || [];
  const features: Row[] = product.data?.features || [];
  const issues: Row[] = crashes.data?.issues || [];
  const refresh = () => { health.refresh(); product.refresh(); crashes.refresh(); };
  const fetching = health.fetching || product.fetching || crashes.fetching;

  return <div className="obs-page">
    <section className="panel obs-heading">
      <div><div className="obs-eyebrow"><Activity size={16} /> CAMPUSMATE OPERATIONS</div><h2>ภาพรวมแอปและสถานะระบบ</h2><p className="muted">ข้อมูลจริงจากระบบ · สถานะทุก 30 วินาที · สถิติทุก 60 วินาที · หยุดดึงเมื่อซ่อนแท็บ</p></div>
      <button type="button" disabled={fetching} onClick={refresh}><RefreshCw size={16} />{fetching ? 'กำลังอัปเดต…' : 'อัปเดตข้อมูล'}</button>
    </section>

    <section className="panel" aria-busy={health.fetching}>
      <div className="panel-heading"><div><h2><Database size={18} /> สถานะบริการ</h2><p className="muted small">ตรวจล่าสุด {date(health.data?.health?.checkedAt)}</p></div><Status value={health.data?.health?.overall} /></div>
      <PanelError message={health.error} stale={!!health.data} retry={health.refresh} />
      {!health.data && !health.error && <p role="status">กำลังตรวจการเชื่อมต่อ…</p>}
      <div className="obs-services">{services.map(s => <article className="obs-service" key={s.id}><div><strong>{s.name}</strong><Status value={s.status} /></div><p>{s.detail}</p><span className="obs-latency">{s.latencyMs == null ? 'ยังไม่มีเวลาตอบสนอง' : `${number(s.latencyMs)} ms`}</span></article>)}</div>
      {health.data && <div className="obs-footnote">Database pool {number(health.data.health?.pool?.size)} connections · ว่าง {number(health.data.health?.pool?.idle)} · AWS Region {health.data.health?.awsRegion || 'ยังไม่ตั้งค่า'}<br />สีเขียวรับรองเฉพาะสิ่งที่ระบุในรายละเอียดของการตรวจ ไม่ยืนยันการทำงานครบวงจรบนอุปกรณ์</div>}
    </section>

    <section className="panel" aria-busy={product.fetching}>
      <div className="panel-heading"><div><h2>การใช้งานและผลลัพธ์</h2><p className="muted small">ข้อมูล PostgreSQL · {date(product.data?.generatedAt)} · เวลาไทย</p></div><ShieldCheck size={20} /></div>
      <PanelError message={product.error} stale={!!product.data} retry={product.refresh} />
      {!product.data && !product.error && <p role="status">กำลังสรุปข้อมูลการใช้งาน…</p>}
      <div className="obs-metrics">
        <Metric label="บัญชีทั้งหมด" value={summary.users} hint="ไม่รวมบัญชีที่ลบแล้ว" />
        <Metric label="ผู้ใช้แอ็กทีฟ 24 ชั่วโมง" value={summary.dau} hint="RPC สำเร็จ · ไม่รวม heartbeat/แอดมิน" />
        <Metric label="ผู้ใช้แอ็กทีฟ 30 วัน" value={summary.mau} hint="ไม่รวมการเปิดแอปออฟไลน์หรือ REST-only" />
        <Metric label="สิทธิ์ CampusMate Plus" value={summary.plus} hint="รวมสิทธิ์แอดมิน/ทดสอบและสมาชิกที่ยังมีผล" />
        <Metric label="ห้องที่ส่งข้อความใน 24 ชั่วโมง" value={summary.activeChats24h} />
        <Metric label="ข้อความใน 24 ชั่วโมง" value={summary.messages24h} hint="นับรายการ ไม่อ่านข้อความเข้ารหัส" />
        <Metric label="กิจกรรมที่ยังเปิดรับ" value={summary.openParties} />
        <Metric label="Like ที่ได้รับการยอมรับ (%)" value={summary.likes > 0 ? summary.acceptedLikes / summary.likes * 100 : null} hint="สถานะ accepted ปัจจุบัน / like ทั้งหมด" />
        <Metric label="บัญชีที่ยืนยันอีเมลแล้ว" value={summary.emailVerified} />
        <Metric label="บัญชีที่ยืนยันรูปแล้ว" value={summary.faceVerified} />
        <Metric label="รอบสแกนใบหน้า 24 ชั่วโมง" value={summary.faceAttempts24h} />
        <Metric label="รอบสแกนล้มเหลว/หมดอายุ" value={summary.faceFailures24h} hint="24 ชั่วโมง · ไม่แสดงรูปหรือคะแนนใบหน้า" />
        <Metric label="อีเมลรอส่ง" value={summary.pendingEmails} />
        <Metric label="Push รอส่ง" value={summary.pendingPush} />
        <Metric label="รายงานที่รอตรวจ" value={summary.pendingReports} />
      </div>
      {days.length > 0 && <><h3>แนวโน้ม 14 วัน</h3><p className="muted small">วันนี้ยังไม่สิ้นสุด · บัญชีที่ถูกลบและข้อความที่ลบแล้วไม่นับในข้อมูลย้อนหลัง</p><EChart height={280} option={{ tooltip: { trigger: 'axis', renderMode: 'richText' }, legend: { data: ['สมัครใหม่', 'ข้อความ', 'สร้างกิจกรรม'] }, grid: { left: 55, right: 20, bottom: 30, top: 40 }, xAxis: { type: 'category', data: days.map(d => d.day.slice(5)) }, yAxis: { type: 'value', minInterval: 1 }, series: [['registrations', 'สมัครใหม่'], ['messages', 'ข้อความ'], ['meetups', 'สร้างกิจกรรม']].map(([key, name]) => ({ name, type: 'line', smooth: false, data: days.map(d => d[key]) })) }} />
        <details className="obs-data-table"><summary>ดูตัวเลขรายวัน</summary><div className="table-scroll"><table><thead><tr><th>วันที่</th><th>สมัครใหม่</th><th>ข้อความ</th><th>กิจกรรม</th></tr></thead><tbody>{days.map(d => <tr key={d.day}><td>{d.day}</td><td>{number(d.registrations)}</td><td>{number(d.messages)}</td><td>{number(d.meetups)}</td></tr>)}</tbody></table></div></details></>}
      <p className="obs-footnote">{product.data?.definitions?.funnel || 'Funnel ต้องมี event ที่วัดได้ครบทุกขั้น'}</p>
    </section>

    <section className="panel">
      <div className="panel-heading"><div><h2>ประสิทธิภาพ API</h2><p className="muted small">30 นาทีล่าสุดของ backend instance นี้ · เริ่มใหม่เมื่อ Machine restart · ไม่รวม health probe และ SSE</p></div><Status value={runtime ? (runtime.total?.requests ? (runtime.total.serverErrors ? 'partial' : 'healthy') : 'unknown') : 'unknown'} /></div>
      <div className="obs-metrics"><Metric label="คำขอ HTTP" value={runtime?.total?.requests} /><Metric label="HTTP 5xx (%)" value={runtime?.total?.errorRate} /><Metric label="เวลาตอบเฉลี่ย (ms)" value={runtime?.total?.averageMs} /><Metric label="P95 ไม่เกิน (ms)" value={runtime?.total?.p95UpperBoundMs} hint="ประมาณจาก histogram; — เมื่อไม่มีข้อมูลหรือเกิน 5 วินาที" /><Metric label="RAM ของ process (MB)" value={health.data?.health?.resources?.residentMemoryBytes == null ? null : health.data.health.resources.residentMemoryBytes / 1048576} /><Metric label="CPU Machine (%)" value={health.data?.health?.resources?.containerCpuPercent} hint="cgroup v2 ระหว่างรอบตรวจ · 100% ต่อ CPU core · — เมื่อยังไม่มีข้อมูล" /></div>
      {runtime && <EChart height={220} option={{ tooltip: { trigger: 'axis', renderMode: 'richText' }, legend: { data: ['เฉลี่ย ms', 'HTTP 5xx'] }, grid: { left: 50, right: 50, top: 35, bottom: 35 }, xAxis: { type: 'category', data: runtime.minutes.map((m: Row) => new Date(m.at).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' })) }, yAxis: [{ type: 'value', name: 'ms' }, { type: 'value', name: '5xx', minInterval: 1 }], series: [{ name: 'เฉลี่ย ms', type: 'line', connectNulls: false, data: runtime.minutes.map((m: Row) => m.metrics.averageMs) }, { name: 'HTTP 5xx', type: 'bar', yAxisIndex: 1, data: runtime.minutes.map((m: Row) => m.metrics.serverErrors) }] }} />}
      <div className="table-scroll"><table><thead><tr><th>API route</th><th>คำขอ</th><th>5xx</th><th>เฉลี่ย ms</th><th>P95 ≤ ms</th></tr></thead><tbody>{(runtime?.routes || []).map((r: Row) => <tr key={r.route}><td><code>{r.route}</code></td><td>{number(r.metrics.requests)}</td><td>{number(r.metrics.serverErrors)}</td><td>{number(r.metrics.averageMs)}</td><td>{number(r.metrics.p95UpperBoundMs)}</td></tr>)}</tbody></table></div>
      {runtime?.routes?.length === 0 && <p className="muted">ยังไม่มีคำขอ API ในช่วงที่วัด</p>}
    </section>

    <section className="panel"><h2>การใช้งานแต่ละฟีเจอร์ · 24 ชั่วโมง</h2><p className="muted small">รวม RPC ทุก instance จาก audit ที่บันทึกไว้ · ไม่รวม REST-only · ความล้มเหลวรวมการปฏิเสธตามเงื่อนไขธุรกิจ</p><PanelError message={product.error} stale={!!product.data} retry={product.refresh} />
      <div className="table-scroll"><table><thead><tr><th>ฟีเจอร์ / RPC</th><th>ครั้ง</th><th>ล้มเหลวทั้งหมด</th><th>Server error*</th><th>เฉลี่ย ms</th><th>P95 ms</th></tr></thead><tbody>{features.map(f => <tr key={f.action}><td><code>{f.action}</code></td><td>{number(f.requests)}</td><td>{number(f.failures)}</td><td>{number(f.server_errors)}</td><td>{number(f.average_ms)}</td><td>{number(f.p95_ms)}</td></tr>)}</tbody></table></div>
      {product.data && features.length === 0 && <p className="muted">ยังไม่มีบันทึกการใช้ฟีเจอร์ใน 24 ชั่วโมงที่ผ่านมา</p>}
      <p className="obs-footnote">* error code internal/unavailable ใน RPC · แยกจากอัตรา HTTP 5xx ด้านบน</p>
    </section>

    <section className="panel" aria-busy={crashes.fetching}><div className="panel-heading"><div><h2>ข้อผิดพลาดจาก Sentry</h2><p className="muted small">สูงสุด 10 ปัญหาที่ยังไม่แก้ · ไม่แสดงเนื้อหาข้อความหรือข้อมูลส่วนตัว</p></div><Status value={crashes.data?.status} /></div>
      <PanelError message={crashes.error} stale={!!crashes.data} retry={crashes.refresh} />
      {crashes.data?.status !== 'connected' && <p className="muted">{crashes.data?.detail || 'รอตรวจการเชื่อมต่อ Sentry จาก backend'}</p>}
      <div className="table-scroll"><table><thead><tr><th>รหัสปัญหา</th><th>ระดับ</th><th>Events*</th><th>ผู้ได้รับผลกระทบ*</th><th>พบล่าสุด</th></tr></thead><tbody>{issues.map(i => <tr key={i.id}><td>{i.shortId || i.id}</td><td>{i.level}</td><td>{number(i.events == null ? null : Number(i.events))}</td><td>{number(i.affectedUsers == null ? null : Number(i.affectedUsers))}</td><td>{date(i.lastSeen)}</td></tr>)}</tbody></table></div>
      {crashes.data?.status === 'connected' && issues.length === 0 && <p>ไม่มีปัญหาค้างในผลที่ Sentry ส่งกลับ</p>}
      <p className="obs-footnote">* ยอดตาม issue ของ Sentry อาจสะสมตลอดอายุปัญหา ไม่ใช่ยอดรายวัน · Crash-free sessions ยังไม่มีข้อมูล · PostHog และ OpenTelemetry exporter ยังไม่ได้เชื่อมต่อ</p>
    </section>
    <details className="panel obs-data-table" onToggle={event => setShowSettings(event.currentTarget.open)}><summary>ตั้งค่าเครื่องมือวิเคราะห์เดิม (GA4, Clarity, Statsig)</summary>{showSettings && <AdminAnalyticsSettings api={api} onNotice={onNotice} />}</details>
  </div>;
}
