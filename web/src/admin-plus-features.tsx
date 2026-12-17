import { useCallback, useEffect, useState } from 'react';
import { Crown, RefreshCw, Save, ShieldCheck } from 'lucide-react';

export type PlusFeatureKey =
  | 'noAds'
  | 'advancedFilters'
  | 'incomingLikeProfiles'
  | 'unlimitedRewind'
  | 'incognito'
  | 'campusPassport'
  | 'profileBoost'
  | 'superLike'
  | 'partyVip'
  | 'readReceipts'
  | 'vipBadge';

type FeatureMeta = {
  key: PlusFeatureKey;
  label: string;
  description: string;
  group: 'discovery' | 'profile' | 'chat';
};

export const PLUS_FEATURE_CATALOG: FeatureMeta[] = [
  {
    key: 'profileBoost',
    label: 'Boost โปรไฟล์ (1 วัน / สัปดาห์)',
    description: 'เปิดใช้งานปุ่ม Boost ดันโปรไฟล์ขึ้นอันดับต้น 24 ชม. จำกัด 1 ครั้งต่อสัปดาห์',
    group: 'profile',
  },
  {
    key: 'superLike',
    label: 'Super Like',
    description: 'ส่ง Super Like ให้คนที่ถูกใจเป็นพิเศษ',
    group: 'discovery',
  },
  {
    key: 'unlimitedRewind',
    label: 'ย้อนกลับไม่จำกัด (Rewind)',
    description: 'ดึงการ์ดคนที่กดข้ามไปแล้วกลับมาดูใหม่ได้ตลอด',
    group: 'discovery',
  },
  {
    key: 'incomingLikeProfiles',
    label: 'ดูคนที่มากดถูกใจคุณ',
    description: 'ปลดล็อกรูปและโปรไฟล์เต็มในหน้า "คนที่ถูกใจฉัน"',
    group: 'discovery',
  },
  {
    key: 'advancedFilters',
    label: 'ตัวกรองค้นหาขั้นสูง',
    description: 'กรองตามคณะ ชั้นปี ระยะทาง และความชอบแบบละเอียด',
    group: 'discovery',
  },
  {
    key: 'campusPassport',
    label: 'Campus Passport',
    description: 'ค้นหาและจับคู่เพื่อนข้ามวิทยาเขตหรือต่างมหาวิทยาลัย',
    group: 'discovery',
  },
  {
    key: 'incognito',
    label: 'โหมดไม่ระบุตัวตน (Incognito)',
    description: 'ซ่อนโปรไฟล์จากฟีดทั่วไป แสดงเฉพาะคนที่คุณกดถูกใจก่อน',
    group: 'profile',
  },
  {
    key: 'vipBadge',
    label: 'กรอบทองและป้ายสถานะ Plus',
    description: 'แสดงกรอบสีทองและป้าย PLUS บนการ์ดและหน้าโปรไฟล์',
    group: 'profile',
  },
  {
    key: 'noAds',
    label: 'ซ่อนโฆษณาคั่น (No Ads)',
    description: 'ใช้งานหน้าฟีดค้นหาได้ลื่นไหลโดยไม่มีการ์ดโฆษณาคั่น',
    group: 'discovery',
  },
  {
    key: 'readReceipts',
    label: 'สถานะอ่านแชต (Read Receipts)',
    description: 'ดูเวลาที่อีกฝ่ายอ่านข้อความในห้องสนทนาทุกข้อความ',
    group: 'chat',
  },
  {
    key: 'partyVip',
    label: 'สิทธิ์ VIP ตี้และกิจกรรม',
    description: 'แสดงป้าย VIP บนตี้ที่สร้างและสิทธิพิเศษในการปักหมุดตี้',
    group: 'chat',
  },
];

const DEFAULT_MAP: Record<PlusFeatureKey, boolean> = PLUS_FEATURE_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = true;
    return acc;
  },
  {} as Record<PlusFeatureKey, boolean>,
);

export function AdminPlusFeaturesPanel({
  api,
}: {
  api: (op: string, data?: Record<string, any>) => Promise<Record<string, any>>;
}) {
  const [features, setFeatures] = useState<Record<PlusFeatureKey, boolean>>({ ...DEFAULT_MAP });
  const [savedSnapshot, setSavedSnapshot] = useState<Record<PlusFeatureKey, boolean>>({ ...DEFAULT_MAP });
  const [revision, setRevision] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api('settings');
      const raw = res?.plusFeatures && typeof res.plusFeatures === 'object' ? res.plusFeatures : {};
      const next: Record<PlusFeatureKey, boolean> = { ...DEFAULT_MAP };
      for (const item of PLUS_FEATURE_CATALOG) {
        if (typeof raw[item.key] === 'boolean') {
          next[item.key] = raw[item.key];
        }
      }
      setFeatures(next);
      setSavedSnapshot(next);
      setRevision(typeof res?.plusFeaturesRevision === 'string' ? res.plusFeaturesRevision : '');
    } catch (err: any) {
      setError(err?.message || 'ไม่สามารถโหลดการตั้งค่าสิทธิ์ Plus ได้');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const enabledCount = PLUS_FEATURE_CATALOG.filter((item) => features[item.key]).length;
  const dirty = PLUS_FEATURE_CATALOG.some((item) => features[item.key] !== savedSnapshot[item.key]);

  const handleToggle = (key: PlusFeatureKey) => {
    setFeatures((prev) => ({ ...prev, [key]: !prev[key] }));
    setNotice('');
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await api('savePlusFeatures', { features, revision });
      const raw = res?.plusFeatures && typeof res.plusFeatures === 'object' ? res.plusFeatures : features;
      const next: Record<PlusFeatureKey, boolean> = { ...DEFAULT_MAP };
      for (const item of PLUS_FEATURE_CATALOG) {
        if (typeof raw[item.key] === 'boolean') next[item.key] = raw[item.key];
      }
      setFeatures(next);
      setSavedSnapshot(next);
      if (typeof res?.revision === 'string') setRevision(res.revision);
      setNotice('บันทึกสิทธิ์การใช้งาน CampusMate Plus เรียบร้อยแล้ว มีผลทันทีทั้งแอปและเว็บ');
    } catch (err: any) {
      setError(err?.message || 'บันทึกการตั้งค่าไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: 16,
        padding: '18px 20px',
        marginBottom: 20,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Crown size={20} color="#d97706" />
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0f172a' }}>
              กำหนดสิทธิ์การใช้งาน CampusMate Plus ({enabledCount}/{PLUS_FEATURE_CATALOG.length})
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#64748b' }}>
              เปิดหรือปิดความสามารถของสมาชิก Plus รายส่วน มีผลทันทีทั้ง Mobile App, Web App และ Backend API
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="secondary"
            disabled={loading || saving}
            onClick={() => void loadConfig()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, padding: '7px 12px' }}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            โหลดล่าสุด
          </button>
          <button
            type="button"
            className="primary"
            disabled={loading || saving || !dirty}
            onClick={() => void handleSave()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, padding: '7px 14px' }}
          >
            <Save size={14} />
            {saving ? 'กำลังบันทึก...' : dirty ? 'บันทึกการตั้งค่า Plus' : 'บันทึกแล้ว'}
          </button>
        </div>
      </div>

      {error && (
        <div className="error" style={{ marginBottom: 12, fontSize: 13 }}>
          {error}
        </div>
      )}
      {notice && (
        <div
          style={{
            marginBottom: 12,
            padding: '10px 12px',
            borderRadius: 10,
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: 12.5,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <ShieldCheck size={15} />
          <span>{notice}</span>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(275px, 1fr))',
          gap: 10,
        }}
      >
        {PLUS_FEATURE_CATALOG.map((item) => {
          const enabled = features[item.key];
          return (
            <label
              key={item.key}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 12,
                padding: '12px 14px',
                borderRadius: 12,
                border: `1px solid ${enabled ? '#cbd5e1' : '#fecaca'}`,
                background: enabled ? '#f8fafc' : '#fff5f5',
                cursor: 'pointer',
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>{item.label}</span>
                  <span
                    className={`badge ${enabled ? 'resolved' : 'pending'}`}
                    style={{ fontSize: 10.5, padding: '1px 7px' }}
                  >
                    {enabled ? 'เปิดใช้' : 'ปิดชั่วคราว'}
                  </span>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.45, color: '#475569' }}>
                  {item.description}
                </p>
              </div>
              <input
                type="checkbox"
                checked={enabled}
                onChange={() => handleToggle(item.key)}
                aria-label={item.label}
                style={{ width: 18, height: 18, marginTop: 2, accentColor: '#e11d48', cursor: 'pointer' }}
              />
            </label>
          );
        })}
      </div>
    </div>
  );
}
