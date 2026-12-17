import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  Gift,
  Link2,
  Pause,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { generateQrMatrix } from './lib/qr';
import { buildCampusQrScanValue, buildCampusShareLink } from './app/promo-rules.mjs';
import { AdminPlusFeaturesPanel } from './admin-plus-features';

type Row = Record<string, any>;

interface Props {
  api: (op: string, data?: Row) => Promise<Row>;
  busy: boolean;
  refreshKey: number;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

interface PromoCampaign {
  id: string;
  code: string;
  title: string;
  description: string;
  plusDays: number;
  maxRedemptions: number | null;
  maxPerUser: number;
  usedCount: number;
  remaining: number | null;
  newUsersOnly: boolean;
  requireFaceVerified: boolean;
  allowedDomains: string[];
  stackMode: 'extend' | 'max';
  startsAtMs: number | null;
  expiresAtMs: number | null;
  active: boolean;
  showInApp?: boolean;
  status?: 'active' | 'scheduled' | 'expired' | 'exhausted' | 'paused';
  qrPayload: string;
  createdAtMs: number;
  updatedAtMs: number;
}

function resolveCampaignStatus(c: PromoCampaign): 'active' | 'scheduled' | 'expired' | 'exhausted' | 'paused' {
  if (c.status) return c.status;
  const now = Date.now();
  if (!c.active) return 'paused';
  if (c.expiresAtMs && c.expiresAtMs <= now) return 'expired';
  if (c.maxRedemptions !== null && c.usedCount >= c.maxRedemptions) return 'exhausted';
  if (c.startsAtMs && c.startsAtMs > now) return 'scheduled';
  return 'active';
}

function getStatusBadgeMeta(status: 'active' | 'scheduled' | 'expired' | 'exhausted' | 'paused'): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'active':
      return { label: 'กำลังใช้งาน', badgeClass: 'resolved' };
    case 'scheduled':
      return { label: 'รอเปิดใช้งาน', badgeClass: 'reviewing' };
    case 'expired':
      return { label: 'หมดอายุแล้ว', badgeClass: 'dismissed' };
    case 'exhausted':
      return { label: 'สิทธิ์ครบแล้ว', badgeClass: 'pending' };
    case 'paused':
    default:
      return { label: 'ปิดชั่วคราว', badgeClass: 'dismissed' };
  }
}

interface RedemptionLog {
  id: string;
  user: {
    uid: string;
    displayName: string;
    email?: string;
    university?: string;
    photoUrl?: string;
    isFaceVerified?: boolean;
  };
  grantedDays: number;
  previousUntilMs: number | null;
  newUntilMs: number;
  sourcePlatform: string;
  createdAtMs: number;
}

const fmtDateTime = (ms: number | null | undefined): string => {
  if (!ms) return 'ไม่กำหนด';
  return new Date(ms).toLocaleString('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Bangkok',
  });
};

const toLocalDatetimeInput = (ms: number | null | undefined): string => {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const parseLocalDatetimeInput = (val: string): number | null => {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
};

function BrandedPromoQrSvg({ value, size = 210 }: { value: string; size?: number }) {
  const qr = useMemo(() => {
    const scanValue = buildCampusQrScanValue(value) || value;
    const render = (text: string) => {
      const { size: dim, matrix } = generateQrMatrix(text);
      const cmds: string[] = [];
      for (let y = 0; y < dim; y += 1) {
        for (let x = 0; x < dim; x += 1) {
          if (matrix[y][x]) cmds.push(`M${x},${y}h1v1h-1z`);
        }
      }
      return { path: cmds.join(''), quiet: dim + 8 };
    };
    try {
      return render(scanValue);
    } catch {
      try {
        return render(value);
      } catch {
        return null;
      }
    }
  }, [value]);

  if (!qr) return <p className="small muted">ไม่สามารถสร้าง QR ได้</p>;

  return (
    <div
      style={{
        display: 'inline-flex',
        padding: 12,
        background: '#ffffff',
        borderRadius: 16,
        border: '1px solid #cbd5e1',
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`-4 -4 ${qr.quiet} ${qr.quiet}`}
        role="img"
        aria-label="CampusMate Exclusive Promo QR"
        shapeRendering="crispEdges"
      >
        <rect x={-4} y={-4} width={qr.quiet} height={qr.quiet} fill="#ffffff" />
        <path d={qr.path} fill="#0f172a" />
      </svg>
    </div>
  );
}

function downloadPromoPosterPng(campaign: PromoCampaign) {
  const scanValue = buildCampusQrScanValue(campaign.qrPayload) || campaign.qrPayload;
  let qr;
  try {
    qr = generateQrMatrix(scanValue);
  } catch {
    qr = generateQrMatrix(campaign.qrPayload);
  }
  const width = 760;
  const height = 980;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.5, '#4338ca');
  grad.addColorStop(1, '#e11d48');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(48, 48, width - 96, height - 96, 36);
  ctx.fill();

  ctx.fillStyle = '#eef2ff';
  ctx.beginPath();
  ctx.roundRect(width / 2 - 170, 84, 340, 42, 21);
  ctx.fill();
  ctx.fillStyle = '#4338ca';
  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CAMPUSMATE EXCLUSIVE QR', width / 2, 111);

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 32px system-ui, -apple-system, sans-serif';
  ctx.fillText(campaign.title.slice(0, 34), width / 2, 168);

  ctx.fillStyle = '#be123c';
  ctx.font = '800 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(`รับ CampusMate Plus ฟรี ${campaign.plusDays} วัน`, width / 2, 208);

  if (campaign.description) {
    ctx.fillStyle = '#475569';
    ctx.font = '500 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(campaign.description.slice(0, 56), width / 2, 240);
  }

  const quiet = qr.size + 8;
  const cell = Math.floor(460 / quiet);
  const totalPx = cell * quiet;
  const originX = Math.floor((width - totalPx) / 2);
  const originY = 272;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(originX, originY, totalPx, totalPx);

  ctx.fillStyle = '#0f172a';
  for (let y = 0; y < qr.size; y += 1) {
    for (let x = 0; x < qr.size; x += 1) {
      if (qr.matrix[y][x]) {
        ctx.fillRect(originX + (x + 4) * cell, originY + (y + 4) * cell, cell, cell);
      }
    }
  }

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.roundRect(width / 2 - 180, originY + totalPx + 24, 360, 58, 16);
  ctx.fill();
  ctx.fillStyle = '#1e1b4b';
  ctx.font = '800 28px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(campaign.code, width / 2, originY + totalPx + 63);

  ctx.fillStyle = '#64748b';
  ctx.font = '600 17px system-ui, -apple-system, sans-serif';
  ctx.fillText('สแกนด้วยกล้องมือถือหรือในแอป CampusMate เพื่อรับสิทธิ์', width / 2, height - 86);

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = `campusmate-promo-${campaign.code}.png`;
  link.click();
}

export function AdminPromotions({ api, busy, refreshKey, onNotice, onError }: Props) {
  const [items, setItems] = useState<PromoCampaign[]>([]);
  const [stats, setStats] = useState({
    totalCampaigns: 0,
    activeCampaigns: 0,
    totalRedemptions: 0,
    totalReferrals: 0,
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Builder form fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [code, setCode] = useState('');
  const [plusDays, setPlusDays] = useState('7');
  const [unlimitedUsers, setUnlimitedUsers] = useState(false);
  const [maxRedemptions, setMaxRedemptions] = useState('100');
  const [maxPerUser, setMaxPerUser] = useState('1');
  const [stackMode, setStackMode] = useState<'extend' | 'max'>('extend');
  const [newUsersOnly, setNewUsersOnly] = useState(false);
  const [requireFaceVerified, setRequireFaceVerified] = useState(false);
  const [allowedDomainsText, setAllowedDomainsText] = useState('');
  const [startsAtInput, setStartsAtInput] = useState('');
  const [expiresAtInput, setExpiresAtInput] = useState('');
  const [active, setActive] = useState(true);
  const [showInApp, setShowInApp] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'all'>('active');

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [redemptionsModal, setRedemptionsModal] = useState<{
    campaign: PromoCampaign;
    rows: RedemptionLog[];
    loading: boolean;
  } | null>(null);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api('listPromoCampaigns');
      const nextItems = Array.isArray(res?.items) ? (res.items as PromoCampaign[]) : [];
      setItems(nextItems);
      if (res?.stats) {
        setStats({
          totalCampaigns: Number(res.stats.totalCampaigns ?? nextItems.length),
          activeCampaigns: Number(res.stats.activeCampaigns ?? 0),
          totalRedemptions: Number(res.stats.totalRedemptions ?? 0),
          totalReferrals: Number(res.stats.totalReferrals ?? 0),
        });
      }
      setSelectedId((prev) =>
        prev && nextItems.some((c) => c.id === prev) ? prev : (nextItems[0]?.id ?? null),
      );
    } catch (err: any) {
      onError(err?.message || 'โหลดรายการโปรโมชั่นไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [api, onError]);

  useEffect(() => {
    void loadCampaigns();
  }, [loadCampaigns, refreshKey]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setCode('');
    setPlusDays('7');
    setUnlimitedUsers(false);
    setMaxRedemptions('100');
    setMaxPerUser('1');
    setStackMode('extend');
    setNewUsersOnly(false);
    setRequireFaceVerified(false);
    setAllowedDomainsText('');
    setStartsAtInput('');
    setExpiresAtInput('');
    setActive(true);
    setShowInApp(true);
  };

  const startEdit = (c: PromoCampaign) => {
    setEditingId(c.id);
    setTitle(c.title);
    setDescription(c.description);
    setCode(c.code);
    setPlusDays(String(c.plusDays));
    setUnlimitedUsers(c.maxRedemptions === null);
    setMaxRedemptions(c.maxRedemptions === null ? '' : String(c.maxRedemptions));
    setMaxPerUser(String(c.maxPerUser));
    setStackMode(c.stackMode);
    setNewUsersOnly(c.newUsersOnly);
    setRequireFaceVerified(c.requireFaceVerified);
    setAllowedDomainsText((c.allowedDomains || []).join(', '));
    setStartsAtInput(toLocalDatetimeInput(c.startsAtMs));
    setExpiresAtInput(toLocalDatetimeInput(c.expiresAtMs));
    setActive(c.active);
    setShowInApp(Boolean(c.showInApp));
    setSelectedId(c.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const days = Number(plusDays);
    if (!title.trim()) {
      onError('กรุณากรอกชื่อแคมเปญโปรโมชั่น');
      return;
    }
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      onError('จำนวนวัน Plus ต้องอยู่ระหว่าง 1 ถึง 3,650 วัน');
      return;
    }
    const maxUsersNum = unlimitedUsers ? null : Number(maxRedemptions);
    if (!unlimitedUsers && (!Number.isInteger(maxUsersNum) || (maxUsersNum ?? 0) < 1)) {
      onError('กรุณาระบุจำนวนคนใช้งานสูงสุด หรือเลือก "ไม่จำกัดจำนวนคน"');
      return;
    }
    const perUserNum = Number(maxPerUser) || 1;
    const domains = allowedDomainsText
      .split(/[\s,]+/)
      .map((s) => s.trim().replace(/^@/, '').toLowerCase())
      .filter((s) => s.includes('.'));

    setSaving(true);
    try {
      const payload = {
        id: editingId ?? undefined,
        title: title.trim(),
        description: description.trim(),
        code: code.trim() || undefined,
        plusDays: days,
        maxRedemptions: maxUsersNum,
        maxPerUser: perUserNum,
        stackMode,
        newUsersOnly,
        requireFaceVerified,
        allowedDomains: domains,
        startsAtMs: parseLocalDatetimeInput(startsAtInput),
        expiresAtMs: parseLocalDatetimeInput(expiresAtInput),
        active,
        showInApp,
      };
      const res = editingId
        ? await api('updatePromoCampaign', payload)
        : await api('createPromoCampaign', payload);
      const savedCampaign = res?.campaign as PromoCampaign | undefined;
      onNotice(
        editingId
          ? `อัปเดตแคมเปญ "${savedCampaign?.title || title}" เรียบร้อยแล้ว`
          : `สร้าง QR โปรโมชั่น "${savedCampaign?.title || title}" สำเร็จแล้ว`,
      );
      resetForm();
      await loadCampaigns();
      if (savedCampaign?.id) setSelectedId(savedCampaign.id);
    } catch (err: any) {
      onError(err?.message || 'บันทึกแคมเปญไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (c: PromoCampaign) => {
    try {
      await api('togglePromoCampaign', { id: c.id, active: !c.active });
      onNotice(!c.active ? `เปิดใช้งาน "${c.title}" แล้ว` : `ปิดใช้งาน "${c.title}" ชั่วคราวแล้ว`);
      await loadCampaigns();
    } catch (err: any) {
      onError(err?.message || 'เปลี่ยนสถานะไม่สำเร็จ');
    }
  };

  const handleToggleShowInApp = async (c: PromoCampaign) => {
    const nextShow = !c.showInApp;
    try {
      await api('togglePromoCampaign', { id: c.id, showInApp: nextShow });
      onNotice(
        nextShow
          ? `แสดง "${c.title}" เป็นโปรโมชั่นแนะนำบนเว็บและแอปแล้ว`
          : `ซ่อน "${c.title}" จากหน้าโปรโมชั่นแนะนำแล้ว`,
      );
      await loadCampaigns();
    } catch (err: any) {
      onError(err?.message || 'อัปเดตการแสดงผลไม่สำเร็จ');
    }
  };

  const handleDelete = async (c: PromoCampaign) => {
    if (
      !window.confirm(
        `ต้องการลบแคมเปญ "${c.title}" (${c.code}) และประวัติการสแกนทั้งหมดของแคมเปญนี้ใช่หรือไม่?`,
      )
    ) {
      return;
    }
    try {
      await api('deletePromoCampaign', { id: c.id });
      if (editingId === c.id) resetForm();
      onNotice(`ลบแคมเปญ "${c.title}" แล้ว`);
      await loadCampaigns();
    } catch (err: any) {
      onError(err?.message || 'ลบแคมเปญไม่สำเร็จ');
    }
  };

  const handleOpenRedemptions = async (c: PromoCampaign) => {
    setRedemptionsModal({ campaign: c, rows: [], loading: true });
    try {
      const res = await api('promoCampaignRedemptions', { campaignId: c.id });
      setRedemptionsModal({
        campaign: c,
        rows: Array.isArray(res?.items) ? (res.items as RedemptionLog[]) : [],
        loading: false,
      });
    } catch (err: any) {
      onError(err?.message || 'โหลดประวัติการรับสิทธิ์ไม่สำเร็จ');
      setRedemptionsModal(null);
    }
  };

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onError('ไม่สามารถคัดลอกลงคลิปบอร์ดได้');
    }
  };

  const selectedCampaign = useMemo(
    () => items.find((c) => c.id === selectedId) || items[0] || null,
    [items, selectedId],
  );

  const { activeList, inactiveList, filteredItems } = useMemo(() => {
    const act: PromoCampaign[] = [];
    const inact: PromoCampaign[] = [];
    for (const c of items) {
      const st = resolveCampaignStatus(c);
      if (st === 'active' || st === 'scheduled') {
        act.push(c);
      } else {
        inact.push(c);
      }
    }
    const list =
      statusFilter === 'active' ? act : statusFilter === 'inactive' ? inact : items;
    return { activeList: act, inactiveList: inact, filteredItems: list };
  }, [items, statusFilter]);

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {/* Stats Summary */}
      <div className="stats">
        <div className="stat">
          <span>แคมเปญ QR ทั้งหมด</span>
          <strong>{stats.totalCampaigns}</strong>
          <small>เปิดใช้งาน {stats.activeCampaigns} รายการ</small>
        </div>
        <div className="stat">
          <span>สแกนรับ Plus จาก QR แอดมิน</span>
          <strong>{stats.totalRedemptions}</strong>
          <small>สิทธิ์ทั้งหมดที่แจกแล้ว</small>
        </div>
        <div className="stat">
          <span>เพื่อนแนะนำเพื่อน (ฟรี 1 วัน)</span>
          <strong>{stats.totalReferrals}</strong>
          <small>ผู้ใช้ใหม่ที่สแกน QR เพื่อน</small>
        </div>
      </div>

      {/* Plus Feature Toggles Panel */}
      <AdminPlusFeaturesPanel api={api} />

      {/* Two columns: Builder form + Live Exclusive QR Preview */}
      <div
        style={{
          display: 'grid',
          gap: 20,
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          alignItems: 'start',
        }}
      >
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>
                {editingId
                  ? 'แก้ไขแคมเปญ QR CampusMate Plus'
                  : 'สร้างคิวอาร์โค้ด CampusMate Plus ใหม่'}
              </h2>
              <p className="muted" style={{ margin: 0 }}>
                คิวอาร์ที่สร้างจะลงนามเฉพาะแอป/เว็บ CampusMate เท่านั้น เครื่องสแกนภายนอกไม่สามารถปลอมแปลงได้
              </p>
            </div>
            {editingId && (
              <button type="button" onClick={resetForm}>
                <X size={14} /> ยกเลิกแก้ไข
              </button>
            )}
          </div>

          <form onSubmit={(e) => void handleSubmit(e)}>
            <label>
              ชื่อโปรโมชั่น / กิจกรรม *
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น Open House PSU 7 วัน หรือ ต้อนรับเปิดเทอมใหม่"
                maxLength={120}
                required
              />
            </label>

            <label>
              รายละเอียดโปรโมชั่น (ไม่บังคับ)
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="ข้อความที่ผู้ใช้เห็นเมื่อสแกน เช่น เฉพาะงานปฐมนิเทศตึก CS"
                maxLength={400}
              />
            </label>

            <div className="two-columns">
              <label>
                จำนวนวัน Plus ที่ได้รับ *
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={plusDays}
                  onChange={(e) => setPlusDays(e.target.value)}
                  required
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                  {[1, 3, 7, 14, 30, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setPlusDays(String(d))}
                      style={{
                        padding: '4px 8px',
                        fontSize: 11,
                        background: plusDays === String(d) ? '#0f172a' : '#f8fafc',
                        color: plusDays === String(d) ? '#fff' : '#334155',
                      }}
                    >
                      {d} วัน
                    </button>
                  ))}
                </div>
              </label>

              <label>
                รหัสแคมเปญ (เว้นว่างเพื่อสุ่มอัตโนมัติ)
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="เช่น OPENHOUSE7"
                  maxLength={36}
                />
              </label>
            </div>

            <div className="two-columns">
              <div>
                <label>
                  จำกัดจำนวนคนสแกนสูงสุด
                  <input
                    type="number"
                    min={1}
                    max={1000000}
                    value={maxRedemptions}
                    disabled={unlimitedUsers}
                    onChange={(e) => setMaxRedemptions(e.target.value)}
                    placeholder="เช่น 100"
                  />
                </label>
                <label className="toggle" style={{ marginTop: 0 }}>
                  <span>ไม่จำกัดจำนวนคนใช้งาน</span>
                  <input
                    type="checkbox"
                    checked={unlimitedUsers}
                    onChange={(e) => setUnlimitedUsers(e.target.checked)}
                  />
                </label>
              </div>

              <label>
                จำกัดสิทธิ์ต่อผู้ใช้ 1 คน (ครั้ง)
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={maxPerUser}
                  onChange={(e) => setMaxPerUser(e.target.value)}
                />
              </label>
            </div>

            <div className="two-columns">
              <label>
                วิธีรวมวันเมื่อผู้ใช้มี Plus อยู่แล้ว
                <select
                  value={stackMode}
                  onChange={(e) => setStackMode(e.target.value as 'extend' | 'max')}
                >
                  <option value="extend">บวกวันเพิ่มจากเวลาที่เหลืออยู่ (Extend)</option>
                  <option value="max">ยืดให้ได้อย่างน้อยครบ X วันนับจากตอนนี้ (Max)</option>
                </select>
              </label>

              <label>
                จำกัดเฉพาะโดเมนอีเมลสถาบัน (คั่นด้วยจุลภาค)
                <input
                  type="text"
                  value={allowedDomainsText}
                  onChange={(e) => setAllowedDomainsText(e.target.value)}
                  placeholder="เช่น psu.ac.th, chula.ac.th (ว่าง = ทุกแห่ง)"
                />
              </label>
            </div>

            <div className="two-columns">
              <label>
                เวลาเริ่มใช้งานได้ (ไม่บังคับ)
                <input
                  type="datetime-local"
                  value={startsAtInput}
                  onChange={(e) => setStartsAtInput(e.target.value)}
                />
              </label>
              <label>
                เวลาหมดอายุ (ไม่บังคับ)
                <input
                  type="datetime-local"
                  value={expiresAtInput}
                  onChange={(e) => setExpiresAtInput(e.target.value)}
                />
              </label>
            </div>

            <div className="toggles" style={{ marginTop: 12 }}>
              <label className="toggle">
                <span>เฉพาะบัญชีสมาชิกใหม่ (ภายใน 7 วัน)</span>
                <input
                  type="checkbox"
                  checked={newUsersOnly}
                  onChange={(e) => setNewUsersOnly(e.target.checked)}
                />
              </label>
              <label className="toggle">
                <span>ต้องยืนยันตัวตนใบหน้าก่อนรับสิทธิ์</span>
                <input
                  type="checkbox"
                  checked={requireFaceVerified}
                  onChange={(e) => setRequireFaceVerified(e.target.checked)}
                />
              </label>
              <label className="toggle">
                <span>เปิดใช้งานคิวอาร์นี้ทันที</span>
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />
              </label>
              <label className="toggle">
                <span>แสดงเป็นโปรโมชั่นแนะนำในเว็บและแอป</span>
                <input
                  type="checkbox"
                  checked={showInApp}
                  onChange={(e) => setShowInApp(e.target.checked)}
                />
              </label>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button type="submit" className="primary" disabled={saving || busy}>
                <Plus size={15} />
                {saving
                  ? 'กำลังบันทึก...'
                  : editingId
                    ? 'บันทึกการแก้ไขแคมเปญ'
                    : 'สร้างคิวอาร์โค้ด CampusMate Plus'}
              </button>
              <button type="button" onClick={resetForm} disabled={saving}>
                ล้างฟอร์ม
              </button>
            </div>
          </form>
        </section>

        {/* Exclusive CampusMate QR Preview Panel */}
        <section className="panel" style={{ textAlign: 'center' }}>
          <div className="panel-heading" style={{ textAlign: 'left' }}>
            <div>
              <h2>คิวอาร์โค้ดพิเศษ CampusMate</h2>
              <p className="muted" style={{ margin: 0 }}>
                {selectedCampaign
                  ? `รหัสแคมเปญ ${selectedCampaign.code}`
                  : 'สร้างแคมเปญแรกเพื่อออก QR Code'}
              </p>
            </div>
            <button type="button" onClick={() => void loadCampaigns()} disabled={loading}>
              <RefreshCw size={14} /> รีเฟรช
            </button>
          </div>

          {selectedCampaign ? (
            <div style={{ display: 'grid', gap: 14, justifyItems: 'center' }}>
              <div
                style={{
                  padding: '20px 24px',
                  borderRadius: 24,
                  background: 'linear-gradient(135deg, #0f172a 0%, #4338ca 55%, #e11d48 100%)',
                  color: '#ffffff',
                  width: '100%',
                  maxWidth: 360,
                }}
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 12px',
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.18)',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  <Sparkles size={12} /> CampusMate Official Promo QR
                </div>
                <h3 style={{ color: '#fff', margin: '10px 0 4px', fontSize: 17 }}>
                  {selectedCampaign.title}
                </h3>
                <p style={{ color: '#fde047', margin: '0 0 14px', fontWeight: 700, fontSize: 14 }}>
                  รับ CampusMate Plus ฟรี {selectedCampaign.plusDays} วัน
                </p>

                <BrandedPromoQrSvg value={selectedCampaign.qrPayload} size={204} />

                <div style={{ marginTop: 12 }}>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '6px 14px',
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.16)',
                      fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                      fontWeight: 800,
                      letterSpacing: 1,
                    }}
                  >
                    {selectedCampaign.code}
                  </span>
                </div>
                <p style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11, margin: '8px 0 0' }}>
                  ใช้งานแล้ว {selectedCampaign.usedCount} /{' '}
                  {selectedCampaign.maxRedemptions ?? 'ไม่จำกัด'} คน
                  {selectedCampaign.remaining !== null && selectedCampaign.remaining !== undefined
                    ? ` · คงเหลือ ${selectedCampaign.remaining} สิทธิ์`
                    : ''}
                </p>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                <button
                  type="button"
                  className="primary"
                  onClick={() => downloadPromoPosterPng(selectedCampaign)}
                >
                  <Download size={14} /> ดาวน์โหลดโปสเตอร์ QR (PNG)
                </button>
                <button
                  type="button"
                  onClick={() => void copyText(selectedCampaign.code, `code-${selectedCampaign.id}`)}
                >
                  {copiedKey === `code-${selectedCampaign.id}` ? (
                    <Check size={14} />
                  ) : (
                    <Copy size={14} />
                  )}
                  {copiedKey === `code-${selectedCampaign.id}` ? 'คัดลอกโค้ดแล้ว' : 'คัดลอกโค้ด'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      buildCampusShareLink(selectedCampaign.qrPayload, window.location.origin),
                      `link-${selectedCampaign.id}`,
                    )
                  }
                >
                  {copiedKey === `link-${selectedCampaign.id}` ? (
                    <Check size={14} />
                  ) : (
                    <Link2 size={14} />
                  )}
                  {copiedKey === `link-${selectedCampaign.id}` ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์เปิดแอป'}
                </button>
              </div>
            </div>
          ) : (
            <div className="empty">
              <QrCode />
              <h3>ยังไม่มีแคมเปญ QR</h3>
              <p>กรอกแบบฟอร์มด้านซ้ายเพื่อสร้างคิวอาร์โค้ด CampusMate Plus แรกของคุณ</p>
            </div>
          )}
        </section>
      </div>

      {/* Campaigns Table */}
      <section className="panel">
        <div
          className="panel-heading"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'center' }}
        >
          <div>
            <h2 style={{ margin: 0 }}>รายการโปรโมชั่น ({filteredItems.length})</h2>
            <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
              แยกโปรโมชั่นที่กำลังใช้งานกับหมดอายุแล้ว พร้อมเลือกได้ว่าจะให้แสดงเป็นโปรโมชั่นแนะนำบนเว็บและแอปหรือไม่
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              style={{
                background: statusFilter === 'active' ? '#0f172a' : '#f8fafc',
                color: statusFilter === 'active' ? '#ffffff' : '#334155',
                borderColor: statusFilter === 'active' ? '#0f172a' : '#cbd5e1',
                fontWeight: 700,
              }}
            >
              กำลังใช้งาน ({activeList.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('inactive')}
              style={{
                background: statusFilter === 'inactive' ? '#0f172a' : '#f8fafc',
                color: statusFilter === 'inactive' ? '#ffffff' : '#334155',
                borderColor: statusFilter === 'inactive' ? '#0f172a' : '#cbd5e1',
                fontWeight: 700,
              }}
            >
              หมดอายุแล้ว / ปิดใช้งาน ({inactiveList.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              style={{
                background: statusFilter === 'all' ? '#0f172a' : '#f8fafc',
                color: statusFilter === 'all' ? '#ffffff' : '#334155',
                borderColor: statusFilter === 'all' ? '#0f172a' : '#cbd5e1',
                fontWeight: 700,
              }}
            >
              ทั้งหมด ({items.length})
            </button>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div role="status" aria-busy="true" className="cm-skeleton-stack">
            <span className="sr-only">กำลังโหลดรายการแคมเปญ…</span>
            <span className="cm-skeleton" />
            <span className="cm-skeleton" />
            <span className="cm-skeleton" />
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="empty">
            <Gift />
            <h3>
              {statusFilter === 'active'
                ? 'ไม่มีโปรโมชั่นที่กำลังใช้งาน'
                : statusFilter === 'inactive'
                  ? 'ไม่มีโปรโมชั่นที่หมดอายุหรือปิดใช้งาน'
                  : 'ยังไม่มีโปรโมชั่น'}
            </h3>
            <p>สามารถสลับแท็บด้านขวาบนหรือสร้างแคมเปญโปรโมชั่นใหม่ได้เลย</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>สถานะ & การแสดงผล</th>
                  <th>แคมเปญ & โค้ด</th>
                  <th>สิทธิ์ Plus</th>
                  <th>สิทธิ์ที่เหลือ</th>
                  <th>เงื่อนไข & ช่วงเวลา</th>
                  <th>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((c) => {
                  const isSelected = selectedCampaign?.id === c.id;
                  const st = resolveCampaignStatus(c);
                  const badgeMeta = getStatusBadgeMeta(st);
                  return (
                    <tr
                      key={c.id}
                      style={{
                        background: isSelected ? '#eff6ff' : undefined,
                      }}
                    >
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
                          <span className={`badge ${badgeMeta.badgeClass}`}>
                            {badgeMeta.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleToggleShowInApp(c)}
                            title="คลิกเพื่อเปิด/ปิดการแสดงในหน้าโปรโมชั่นแนะนำบนเว็บและแอป"
                            style={{
                              padding: '3px 8px',
                              fontSize: 11,
                              borderRadius: 999,
                              background: c.showInApp ? '#eef2ff' : '#f8fafc',
                              color: c.showInApp ? '#4338ca' : '#64748b',
                              borderColor: c.showInApp ? '#a5b4fc' : '#e2e8f0',
                            }}
                          >
                            <Sparkles size={11} />
                            {c.showInApp ? 'แสดงในแอป/เว็บ' : 'ซ่อนจากแอป/เว็บ'}
                          </button>
                        </div>
                      </td>
                      <td>
                        <strong>{c.title}</strong>
                        <div className="small muted" style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                          {c.code}
                        </div>
                        {c.description && <small>{c.description}</small>}
                      </td>
                      <td>
                        <span className="badge reviewing">+{c.plusDays} วัน</span>
                        <div className="small muted">
                          {c.stackMode === 'max' ? 'โหมด Max' : 'บวกเพิ่ม (Extend)'}
                        </div>
                      </td>
                      <td>
                        <strong>
                          {c.remaining === null || c.remaining === undefined
                            ? 'ไม่จำกัด'
                            : `คงเหลือ ${c.remaining.toLocaleString('th-TH')} สิทธิ์`}
                        </strong>
                        <div className="small muted">
                          ใช้แล้ว {c.usedCount.toLocaleString('th-TH')} /{' '}
                          {c.maxRedemptions === null
                            ? '∞'
                            : c.maxRedemptions.toLocaleString('th-TH')}{' '}
                          (สูงสุด {c.maxPerUser} ครั้ง/คน)
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {c.newUsersOnly && <span className="badge pending">เฉพาะบัญชีใหม่</span>}
                          {c.requireFaceVerified && (
                            <span className="badge">
                              <ShieldCheck size={11} /> ยืนยันหน้า
                            </span>
                          )}
                          {c.allowedDomains.length > 0 && (
                            <span className="badge">{c.allowedDomains.join(', ')}</span>
                          )}
                        </div>
                        <small className="muted" style={{ display: 'block', marginTop: 4 }}>
                          เริ่ม: {fmtDateTime(c.startsAtMs)} · หมดอายุ: {fmtDateTime(c.expiresAtMs)}
                        </small>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          <button type="button" onClick={() => setSelectedId(c.id)}>
                            <QrCode size={13} /> ดู QR
                          </button>
                          <button type="button" onClick={() => void handleOpenRedemptions(c)}>
                            <Users size={13} /> ผู้รับสิทธิ์
                          </button>
                          <button type="button" onClick={() => startEdit(c)}>
                            <Edit3 size={13} /> แก้ไข
                          </button>
                          <button type="button" onClick={() => void handleToggle(c)}>
                            {c.active ? <Pause size={13} /> : <Play size={13} />}
                            {c.active ? 'ปิด' : 'เปิด'}
                          </button>
                          <button type="button" className="danger" onClick={() => void handleDelete(c)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Redemptions Drawer / Modal */}
      {redemptionsModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 90,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setRedemptionsModal(null);
          }}
        >
          <div
            className="panel"
            style={{
              width: '100%',
              maxWidth: 720,
              maxHeight: '85vh',
              overflowY: 'auto',
              margin: 0,
            }}
          >
            <div className="panel-heading">
              <div>
                <h2>ผู้ที่สแกนรับสิทธิ์: {redemptionsModal.campaign.title}</h2>
                <p className="muted" style={{ margin: 0 }}>
                  โค้ด {redemptionsModal.campaign.code} · แจกแล้ว {redemptionsModal.rows.length} รายการล่าสุด
                </p>
              </div>
              <button type="button" onClick={() => setRedemptionsModal(null)}>
                <X size={14} /> ปิด
              </button>
            </div>

            {redemptionsModal.loading ? (
              <div role="status" aria-busy="true" className="cm-skeleton-stack">
                <span className="sr-only">กำลังโหลดรายชื่อ…</span>
                <span className="cm-skeleton" />
                <span className="cm-skeleton" />
                <span className="cm-skeleton" />
              </div>
            ) : redemptionsModal.rows.length === 0 ? (
              <div className="empty">
                <Users />
                <h3>ยังไม่มีผู้ใช้งานสแกนคิวอาร์นี้</h3>
              </div>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>ผู้ใช้</th>
                      <th>วัน Plus</th>
                      <th>ใช้ได้ถึง</th>
                      <th>ช่องทาง</th>
                      <th>เวลาสแกน</th>
                    </tr>
                  </thead>
                  <tbody>
                    {redemptionsModal.rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <strong>{r.user.displayName}</strong>
                          <small className="muted" style={{ display: 'block' }}>
                            {r.user.email || r.user.uid}
                          </small>
                        </td>
                        <td>+{r.grantedDays} วัน</td>
                        <td>{fmtDateTime(r.newUntilMs)}</td>
                        <td>{r.sourcePlatform}</td>
                        <td>{fmtDateTime(r.createdAtMs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
