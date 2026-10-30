import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Database, Inbox, Power, RefreshCw, ShieldAlert, ShieldCheck, UserPlus, Users, Wrench } from 'lucide-react';
import { UserPicker, splitRecipients } from './admin-user-picker';
import { EChart } from './components/EChart';

type Row = Record<string, any>;

interface Props {
  api: (op: string, data?: Row) => Promise<Row>;
  refreshKey: number;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  onOpenFeedback: () => void;
}

const REFRESH_MS = 15_000;
const LEVELS: Record<string, { label: string; hint: string; tone: string; Icon: typeof CheckCircle2 }> = {
  ok: { label: 'ระบบทำงานปกติ', hint: 'ไม่มีข้อผิดพลาดฝั่งเซิร์ฟเวอร์ที่น่ากังวลใน 5 นาทีล่าสุด', tone: 'ok', Icon: CheckCircle2 },
  degraded: { label: 'เริ่มมีปัญหา', hint: 'มีข้อผิดพลาดหรือความช้าเกินปกติ ควรตรวจสอบ', tone: 'warn', Icon: AlertTriangle },
  down: { label: 'ระบบขัดข้อง', hint: 'คำขอล้มเหลวจำนวนมาก หรือฐานข้อมูลตอบไม่ได้', tone: 'down', Icon: ShieldAlert },
  quiet: { label: 'ยังไม่มีการใช้งานพอให้ประเมิน', hint: 'มีคำขอน้อยกว่า 10 ครั้งใน 5 นาทีล่าสุด', tone: 'quiet', Icon: Activity },
};

const time = (value: any) => (value ? new Date(value).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }) : '—');
// datetime-local (Bangkok wall clock) <-> RFC 3339 with the Bangkok offset.
const toLocalInput = (iso?: string) => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() + 7 * 3600_000).toISOString().slice(0, 16);
};
const fromLocalInput = (value: string) => (value ? `${value}:00+07:00` : '');

const normalizeList = (value: any): string[] => {
  if (Array.isArray(value)) {
    return [...new Set(value.map((v) => String(v || '').trim()).filter(Boolean))];
  }
  if (typeof value === 'string') {
    return splitRecipients(value);
  }
  return [];
};

export async function fetchMaintenanceWithAllowlist(api: (op: string, data?: Row) => Promise<Row>) {
  const next = await api('serviceStatus');
  const maint = next?.maintenance || {};
  let allowedUids = normalizeList(maint.allowedUids);
  let allowedEmails = normalizeList(maint.allowedEmails).map((e) => e.toLowerCase());

  if (!allowedUids.length && !allowedEmails.length) {
    try {
      const settings = await api('settings');
      const params = settings?.features || settings?.remoteParameters || {};
      const fallbackUids = normalizeList(params.allowed_uids_maintenance);
      const fallbackEmails = normalizeList(params.allowed_emails_maintenance).map((e) => e.toLowerCase());
      if (fallbackUids.length) allowedUids = fallbackUids;
      if (fallbackEmails.length) allowedEmails = fallbackEmails;
    } catch {
      // ignore fallback read errors
    }
  }

  return {
    ...next,
    maintenance: {
      enabled: false,
      autoProtect: false,
      title: '',
      message: '',
      endsAt: '',
      ...maint,
      allowedUids,
      allowedEmails,
    },
  };
}

export async function saveMaintenanceWithAllowlist(
  api: (op: string, data?: Row) => Promise<Row>,
  next: Row,
  revision?: any
) {
  const allowedUids = normalizeList(next.allowedUids).slice(0, 200);
  const allowedEmails = normalizeList(next.allowedEmails)
    .map((e) => e.toLowerCase())
    .slice(0, 200);

  const baseMaintenance = {
    enabled: Boolean(next.enabled),
    autoProtect: Boolean(next.autoProtect),
    title: String(next.title || '').trim(),
    message: String(next.message || '').trim(),
    endsAt: String(next.endsAt || ''),
  };

  try {
    await api('saveMaintenance', {
      maintenance: {
        ...baseMaintenance,
        allowedUids,
        allowedEmails,
      },
      revision,
    });
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (msg.includes('allowedUids') || msg.includes('allowedEmails')) {
      // Fallback for older server binary before redeploy: save core maintenance + store allowlist in remoteConfig
      await api('saveMaintenance', {
        maintenance: baseMaintenance,
        revision,
      });
      try {
        const settings = await api('settings');
        const existingParams =
          settings?.features && typeof settings.features === 'object' ? settings.features : {};
        await api('saveRemoteParameters', {
          parameters: {
            ...existingParams,
            allowed_uids_maintenance: allowedUids.join(','),
            allowed_emails_maintenance: allowedEmails.join(','),
          },
          etag: settings?.etag,
        });
      } catch {
        // ignore secondary sync error if remoteConfig fails
      }
    } else {
      throw err;
    }
  }
}

/** Live service health, the maintenance switch and auto-protect. */
export function AdminServiceStatus({ api, refreshKey, onNotice, onError, onOpenFeedback }: Props) {
  const [data, setData] = useState<Row | null>(null);
  const [form, setForm] = useState<Row>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [quickEntry, setQuickEntry] = useState('');

  const load = useCallback(async (resetForm = false) => {
    try {
      const next = await fetchMaintenanceWithAllowlist(api);
      setData(next);
      setLoadedAt(new Date());
      if (resetForm) {
        setForm(next.maintenance);
        setDirty(false);
      }
    } catch (error: any) {
      onError(error?.message || 'โหลดสถานะระบบไม่สำเร็จ');
    }
  }, [api, onError]);

  useEffect(() => { void load(true); }, [load]);
  // The header's refresh button; unsaved edits stay in the form.
  useEffect(() => { if (refreshKey) void load(false); }, [load, refreshKey]);
  useEffect(() => {
    const timer = setInterval(() => { void load(false); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const edit = (patch: Row) => { setForm((current) => ({ ...current, ...patch })); setDirty(true); };

  const allowedUids: string[] = normalizeList(form.allowedUids);
  const allowedEmails: string[] = normalizeList(form.allowedEmails).map((e) => e.toLowerCase());
  const pickerValues = [
    ...allowedUids,
    ...allowedEmails.map((e) => `email:${e}`),
  ];

  const handlePickerChange = (nextValues: string[]) => {
    const nextUids = nextValues.filter((v) => !v.startsWith('email:') && !v.includes('@'));
    const nextEmails = nextValues
      .filter((v) => v.startsWith('email:') || v.includes('@'))
      .map((v) => (v.startsWith('email:') ? v.slice(6) : v).trim().toLowerCase())
      .filter(Boolean);
    edit({
      allowedUids: [...new Set(nextUids)],
      allowedEmails: [...new Set(nextEmails)],
    });
  };

  const handleQuickAdd = () => {
    const items = splitRecipients(quickEntry);
    if (!items.length) return;
    const nextUids = [...allowedUids];
    const nextEmails = [...allowedEmails];
    for (const item of items) {
      if (item.includes('@')) {
        const lower = item.toLowerCase();
        if (!nextEmails.includes(lower)) nextEmails.push(lower);
      } else if (!nextUids.includes(item)) {
        nextUids.push(item);
      }
    }
    edit({ allowedUids: nextUids, allowedEmails: nextEmails });
    setQuickEntry('');
  };

  const save = async (patch: Row = {}) => {
    const next = { ...form, ...patch };
    const enabling = next.enabled && !data?.maintenance?.enabled;
    if (enabling && !window.confirm('เปิดโหมดปิดปรับปรุง: ผู้ใช้ทั่วไป (ยกเว้นผู้ดูแลและผู้ที่มีรายชื่อได้รับอนุญาต) จะใช้งานแอปไม่ได้จนกว่าจะปิด ยืนยันหรือไม่?')) return;
    setSaving(true);
    try {
      await saveMaintenanceWithAllowlist(api, next, data?.revision);
      onNotice(next.enabled ? 'เปิดโหมดปิดปรับปรุงและบันทึกสิทธิ์ผู้เข้าใช้งานแล้ว' : 'บันทึกการตั้งค่าและสิทธิ์ผู้เข้าใช้งานแล้ว');
      await load(true);
    } catch (error: any) {
      onError(error?.message || 'บันทึกไม่สำเร็จ');
      await load(false);
    } finally {
      setSaving(false);
    }
  };

  const resetBreaker = async () => {
    if (!window.confirm('ปล่อยให้ผู้ใช้กลับเข้าใช้งานทันที? ถ้าปัญหายังอยู่ ระบบจะปิดรับอัตโนมัติอีกครั้ง')) return;
    try {
      await api('resetAutoProtect');
      onNotice('ปล่อยผู้ใช้กลับเข้าใช้งานแล้ว');
      await load(false);
    } catch (error: any) {
      onError(error?.message || 'ดำเนินการไม่สำเร็จ');
    }
  };

  if (!data) return <section className="panel"><div className="empty"><RefreshCw className="spin" /><h3>กำลังโหลดสถานะระบบ</h3></div></section>;
  const status = data.status || {};
  const level = LEVELS[status.level] || LEVELS.quiet;
  const recent = status.lastFiveMinutes || {};
  const minutes: Row[] = status.minutes || [];
  const peak = Math.max(1, ...minutes.map((m) => m.total || 0));
  const auto = status.autoProtect || {};
  const live = data.maintenance?.enabled;

  return (
    <>
      <section className={`panel svc-hero svc-${live ? 'maint' : level.tone}`}>
        <div className="svc-hero-icon">{live ? <Wrench size={28} /> : <level.Icon size={28} />}</div>
        <div className="svc-hero-copy">
          <p className="eyebrow">SERVICE STATUS</p>
          <h2>{live ? 'กำลังปิดปรับปรุง: ผู้ใช้ทั่วไปใช้งานแอปไม่ได้' : level.label}</h2>
          <p className="muted">
            {live
              ? `ผู้ดูแลระบบและผู้มีรายชื่อได้รับอนุญาต (${pickerValues.length} รายการ) ยังเข้าใช้งานแอปได้ตามปกติ`
              : level.hint}
          </p>
        </div>
        <span className="small muted">อัปเดต {loadedAt ? time(loadedAt) : '—'} น.</span>
      </section>

      <div className="stats">
        <div className="stat"><span>คำขอ 5 นาทีล่าสุด</span><strong>{recent.total ?? 0}</strong><small>ทุก RPC จากแอป</small></div>
        <div className="stat"><span>ผิดพลาดฝั่งเซิร์ฟเวอร์</span><strong className={recent.failed ? 'svc-bad' : ''}>{recent.failed ?? 0}</strong><small>{recent.total ? `${Math.round(((recent.failed || 0) * 100) / recent.total)}% ของคำขอ` : 'ยังไม่มีคำขอ'}</small></div>
        <div className="stat"><span>เวลาตอบเฉลี่ย</span><strong>{recent.averageMs ?? 0}<em> ms</em></strong><small>5 นาทีล่าสุด</small></div>
        <div className="stat"><span><Database size={13} /> ฐานข้อมูล</span><strong className={status.database?.ok ? '' : 'svc-bad'}>{status.database?.ok ? `${status.database.latencyMs} ms` : 'ไม่ตอบ'}</strong><small>ตรวจล่าสุด {loadedAt ? time(loadedAt) : '—'} น.</small></div>
      </div>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>กราฟคำขอและเวลาตอบสนอง 30 นาทีล่าสุด (Apache ECharts)</h2>
            <span className="small muted">แสดงจำนวนคำขอที่สำเร็จ คำขอที่ล้มเหลว และเวลาตอบสนองเฉลี่ยรายนาที · รีเฟรชทุก 15 วินาที</span>
          </div>
          <span className="badge resolved" style={{ fontSize: 12 }}>
            {minutes.length ? `${minutes.length} นาทีล่าสุด` : 'Real-time Monitor'}
          </span>
        </div>
        {(() => {
          const chartRows: Row[] = minutes.length
            ? minutes
            : Array.from({ length: 10 }, (_, idx) => ({
                at: new Date(Date.now() - (9 - idx) * 60_000).toISOString(),
                total: 0,
                failed: 0,
                averageMs: status.database?.latencyMs ?? 12,
              }));
          const labels = chartRows.map((m) => time(m.at));
          const okCounts = chartRows.map((m) => Math.max(0, Number(m.total || 0) - Number(m.failed || 0)));
          const failedCounts = chartRows.map((m) => Number(m.failed || 0));
          const latencies = chartRows.map((m) => Number(m.averageMs || 0));
          const trafficOption = {
            tooltip: {
              trigger: 'axis',
              axisPointer: { type: 'shadow' },
              backgroundColor: 'rgba(15, 23, 42, 0.92)',
              borderColor: '#334155',
              textStyle: { color: '#f8fafc', fontSize: 12 },
            },
            legend: {
              data: ['คำขอสำเร็จ (ครั้ง)', 'ล้มเหลว (ครั้ง)', 'เวลาตอบเฉลี่ย (ms)'],
              bottom: 0,
              textStyle: { color: '#475569', fontSize: 12 },
            },
            grid: { top: 28, right: 54, bottom: 42, left: 48 },
            xAxis: {
              type: 'category',
              data: labels,
              axisLabel: { color: '#64748b', fontSize: 11 },
              axisLine: { lineStyle: { color: '#cbd5e1' } },
            },
            yAxis: [
              {
                type: 'value',
                name: 'คำขอ',
                minInterval: 1,
                axisLabel: { color: '#64748b', fontSize: 11 },
                splitLine: { lineStyle: { color: '#f1f5f9' } },
              },
              {
                type: 'value',
                name: 'ms',
                axisLabel: { color: '#64748b', fontSize: 11, formatter: '{value} ms' },
                splitLine: { show: false },
              },
            ],
            series: [
              {
                name: 'คำขอสำเร็จ (ครั้ง)',
                type: 'bar',
                stack: 'requests',
                barMaxWidth: 22,
                itemStyle: { color: '#3b82f6', borderRadius: [4, 4, 0, 0] },
                data: okCounts,
              },
              {
                name: 'ล้มเหลว (ครั้ง)',
                type: 'bar',
                stack: 'requests',
                barMaxWidth: 22,
                itemStyle: { color: '#ef4444', borderRadius: [4, 4, 0, 0] },
                data: failedCounts,
              },
              {
                name: 'เวลาตอบเฉลี่ย (ms)',
                type: 'line',
                yAxisIndex: 1,
                smooth: true,
                symbol: 'circle',
                symbolSize: 6,
                lineStyle: { width: 2.5, color: '#10b981' },
                itemStyle: { color: '#10b981' },
                areaStyle: {
                  color: {
                    type: 'linear',
                    x: 0,
                    y: 0,
                    x2: 0,
                    y2: 1,
                    colorStops: [
                      { offset: 0, color: 'rgba(16, 185, 129, 0.22)' },
                      { offset: 1, color: 'rgba(16, 185, 129, 0.01)' },
                    ],
                  },
                },
                data: latencies,
              },
            ],
          };
          return <EChart option={trafficOption} height={290} />;
        })()}
      </section>

      <div className="two-columns">
        <section className={`panel svc-card ${live ? 'svc-card-on' : ''}`}>
          <div className="panel-heading">
            <div><h2><Power size={18} /> โหมดปิดปรับปรุง</h2><p className="muted">ปิดรับผู้ใช้ชั่วคราวระหว่างแก้ไขระบบ แอปจะแสดงหน้าปิดปรับปรุงและกลับมาใช้งานได้เองเมื่อปิดโหมดนี้</p></div>
          </div>
          <label className="toggle"><span>ปิดปรับปรุงอยู่</span><input type="checkbox" checked={Boolean(form.enabled)} onChange={(e) => edit({ enabled: e.target.checked })} /></label>
          <div className="form-grid">
            <label>หัวข้อที่ผู้ใช้เห็น<input maxLength={80} placeholder="กำลังปิดปรับปรุงระบบ" value={form.title || ''} onChange={(e) => edit({ title: e.target.value })} /></label>
            <label>คาดว่าจะเสร็จ (เวลาไทย)<input type="datetime-local" value={toLocalInput(form.endsAt)} onChange={(e) => edit({ endsAt: fromLocalInput(e.target.value) })} /></label>
          </div>
          <label>ข้อความถึงผู้ใช้<textarea maxLength={600} placeholder="CampusMate ปิดปรับปรุงชั่วคราวเพื่อให้ใช้งานได้ดีขึ้น กรุณากลับมาใหม่อีกครั้ง" value={form.message || ''} onChange={(e) => edit({ message: e.target.value })} /></label>
          <div className="svc-preview" aria-label="ตัวอย่างที่ผู้ใช้เห็น">
            <small>ตัวอย่างในแอป</small>
            <strong>{form.title || 'กำลังปิดปรับปรุงระบบ'}</strong>
            <span>{form.message || 'CampusMate ปิดปรับปรุงชั่วคราวเพื่อให้ใช้งานได้ดีขึ้น กรุณากลับมาใหม่อีกครั้ง'}</span>
            {form.endsAt ? <em>คาดว่าจะกลับมาใช้งานได้ {new Date(form.endsAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' })} น.</em> : null}
          </div>

          {/* Maintenance Bypass / Allowed Users Section */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 12,
              padding: 16,
              marginTop: 16,
              marginBottom: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <h3 style={{ margin: 0, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Users size={17} color="#2563eb" />
                ผู้มีสิทธิ์เข้าใช้งานแอประหว่างปิดปรับปรุง (Allowlist)
              </h3>
              <span className="badge resolved" style={{ fontSize: 12 }}>
                แอดมินทุกคน + ผู้ได้รับอนุญาต {pickerValues.length} รายการ
              </span>
            </div>
            <p className="small muted" style={{ margin: '0 0 12px', lineHeight: 1.5 }}>
              ผู้ดูแลระบบ (Admin) เข้าใช้งานแอปได้อัตโนมัติ คุณสามารถเลือกบัญชีจากรายชื่อด้านล่าง หรือพิมพ์อีเมล / UID เพื่ออนุญาตให้เข้าใช้งานแอปได้แม้ขณะเปิดโหมดปิดปรับปรุงอยู่
            </p>

            <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="พิมพ์อีเมล (เช่น 6710...@psu.ac.th) หรือ UID แล้วกดเพิ่มสิทธิ์..."
                value={quickEntry}
                onChange={(e) => setQuickEntry(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleQuickAdd();
                  }
                }}
                style={{ flex: '1 1 220px' }}
              />
              <button
                type="button"
                className="secondary"
                disabled={saving || !quickEntry.trim()}
                onClick={handleQuickAdd}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}
              >
                <UserPlus size={15} /> เพิ่มสิทธิ์เข้าแอป
              </button>
            </div>

            <UserPicker
              api={api}
              label="รายชื่อผู้ได้รับสิทธิ์เข้าใช้งานช่วงปิดปรับปรุง"
              values={pickerValues}
              disabled={saving}
              onChange={handlePickerChange}
            />

            <details className="picker-advanced" style={{ marginTop: 10 }}>
              <summary>แก้ไขรายการ UID / อีเมลด้วยตนเอง (ขั้นสูง)</summary>
              <label style={{ marginTop: 8 }}>
                UID ผู้มีสิทธิ์เข้าแอป (คั่นด้วย ,)
                <textarea
                  rows={2}
                  placeholder="ระบุ UID คั่นด้วยเครื่องหมายจุลภาค (,)"
                  value={allowedUids.join(', ')}
                  onChange={(e) => edit({ allowedUids: splitRecipients(e.target.value) })}
                />
              </label>
              <label style={{ marginTop: 8 }}>
                อีเมลผู้มีสิทธิ์เข้าแอป (คั่นด้วย ,)
                <textarea
                  rows={2}
                  placeholder="ระบุอีเมล คั่นด้วยเครื่องหมายจุลภาค (,)"
                  value={allowedEmails.join(', ')}
                  onChange={(e) => edit({ allowedEmails: splitRecipients(e.target.value).map((v) => v.toLowerCase()) })}
                />
              </label>
            </details>
          </div>

          <div className="settings-actions">
            <button className="primary" disabled={saving || !dirty} onClick={() => void save()}>{saving ? 'กำลังบันทึก…' : 'บันทึกการตั้งค่า & สิทธิ์ผู้เข้าแอป'}</button>
            {live ? <button disabled={saving} onClick={() => void save({ enabled: false })}><ShieldCheck size={16} />เปิดให้ใช้งานตามปกติ</button> : null}
          </div>
        </section>

        <section className={`panel svc-card ${auto.tripped ? 'svc-card-alert' : ''}`}>
          <div className="panel-heading">
            <div><h2><ShieldAlert size={18} /> ตรวจจับเหตุขัดข้องอัตโนมัติ</h2><p className="muted">เมื่อคำขอล้มเหลวเกิน {auto.rule?.errorPercent ?? 50}% จากอย่างน้อย {auto.rule?.minRequests ?? 30} คำขอใน {auto.rule?.windowMinutes ?? 2} นาที ระบบจะปิดรับผู้ใช้ {Math.round((auto.rule?.coolDownSeconds ?? 180) / 60)} นาที แล้วลองเปิดใหม่ ป้องกันไม่ให้ผู้ใช้เจอข้อผิดพลาดซ้ำ ๆ</p></div>
          </div>
          <label className="toggle"><span>เปิดใช้การปิดรับอัตโนมัติ</span><input type="checkbox" checked={Boolean(form.autoProtect)} onChange={(e) => void save({ autoProtect: e.target.checked })} /></label>
          {auto.tripped ? (
            <div className="error">
              <strong>กำลังปิดรับผู้ใช้อัตโนมัติ</strong> ตั้งแต่ {time(auto.trippedAt)} น. ผู้ใช้เห็นหน้า "ระบบขัดข้องชั่วคราว"
              <div style={{ marginTop: 10 }}><button onClick={() => void resetBreaker()}>ปล่อยผู้ใช้กลับเข้าใช้งานทันที</button></div>
            </div>
          ) : <div className="info">{auto.enabled ? 'กำลังเฝ้าดูอัตราข้อผิดพลาด' : 'ปิดอยู่: ระบบจะแสดงสถานะเท่านั้น ไม่ปิดรับผู้ใช้เอง'}{auto.trips ? ` · ปิดรับอัตโนมัติไปแล้ว ${auto.trips} ครั้งตั้งแต่เซิร์ฟเวอร์เริ่มทำงาน` : ''}</div>}
          <div className="svc-feedback">
            <Inbox size={20} />
            <div><strong>{data.feedback?.new ?? 0} รายงานใหม่จากแอป</strong><span className="muted">บัคที่แจ้งในชั่วโมงล่าสุด {data.feedback?.bugsLastHour ?? 0} รายการ</span></div>
            <button onClick={onOpenFeedback}>เปิดกล่องรายงาน</button>
          </div>
        </section>
      </div>
    </>
  );
}
