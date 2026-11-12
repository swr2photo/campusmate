import { useEffect, useState } from 'react';
import { webAnalyticsManager } from './lib/analytics-manager';

type Row = Record<string, any>;
const tools = [
  ['GA4 / Firebase Analytics', 'analytics_ga4_enabled', 'ga4_measurement_id', 'Measurement ID สาธารณะ'],
  ['Microsoft Clarity', 'analytics_clarity_enabled', 'clarity_project_id', 'Project ID สาธารณะ'],
  ['Statsig', 'analytics_statsig_enabled', 'statsig_client_key', 'Client SDK key สาธารณะ'],
] as const;

/** Preserve existing public analytics switches without simulated provider reports. */
export function AdminAnalyticsSettings({ api, onNotice }: { api: (op: string, data?: Row) => Promise<Row>; onNotice: (message: string) => void }) {
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    void api('settings').then(result => {
      if (!active) return;
      const features = result.features || {};
      setDraft(Object.fromEntries(tools.flatMap(([, toggle, key]) => [[toggle, features[toggle] === 'true' ? 'true' : 'false'], [key, String(features[key] || '')]])));
    }).catch(err => { if (active) setError(err.message || 'อ่านการตั้งค่าไม่สำเร็จ'); });
    return () => { active = false; };
  }, [api]);
  async function save() {
    if (!draft || saving) return;
    setSaving(true); setError('');
    try {
      const latest = await api('settings');
      const features = { ...latest.features, ...draft };
      await api('saveFeatures', { features, etag: latest.etag });
      webAnalyticsManager.syncConfig(features);
      onNotice('บันทึกการตั้งค่าเครื่องมือวิเคราะห์แล้ว');
    } catch (err) { setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ กรุณาลองใหม่'); }
    finally { setSaving(false); }
  }
  if (!draft) return <p role="status">{error || 'กำลังอ่านการตั้งค่าเดิม…'}</p>;
  return <div>
    <p className="muted small">ตั้งค่าเฉพาะ ID และ Client key สาธารณะของเครื่องมือเดิม · การเปิดสวิตช์ไม่ยืนยันว่า SDK ส่งข้อมูลสำเร็จ · ห้ามใส่ Sentry token หรือรหัสลับที่นี่</p>
    {error && <p className="obs-error" role="alert">{error}</p>}
    <div className="obs-services">{tools.map(([name, toggle, key, hint]) => <div className="obs-service" key={toggle}><label className="toggle"><span>{name}</span><input type="checkbox" disabled={saving} checked={draft[toggle] === 'true'} onChange={e => setDraft({ ...draft, [toggle]: String(e.target.checked) })} /></label><label>{hint}<input maxLength={500} disabled={saving} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} /></label></div>)}</div>
    <button type="button" disabled={saving} onClick={() => void save()} style={{ marginTop: 16 }}>{saving ? 'กำลังบันทึก…' : 'บันทึกการตั้งค่าเครื่องมือเดิม'}</button>
  </div>;
}
