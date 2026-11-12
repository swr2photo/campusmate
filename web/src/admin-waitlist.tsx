import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Download,
  Eye,
  Globe,
  GraduationCap,
  Laptop,
  Mail,
  Monitor,
  Network,
  RefreshCw,
  Search,
  Shield,
  Smartphone,
  Tablet,
  Trash2,
  X,
} from 'lucide-react';

type Row = Record<string, any>;

interface Props {
  api: (op: string, data?: Row) => Promise<Row>;
  busy: boolean;
  refreshKey: number;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export interface ParsedClientInfo {
  deviceType: 'iphone' | 'ipad' | 'mac' | 'android' | 'windows' | 'linux' | 'other';
  deviceLabel: string;
  os: string;
  browser: string;
  isApple: boolean;
  isMobile: boolean;
}

export function parseUserAgent(uaString?: string | null): ParsedClientInfo {
  if (!uaString || uaString === 'unknown') {
    return {
      deviceType: 'other',
      deviceLabel: 'ไม่ระบุ (ก่อนอัปเดตระบบ)',
      os: '—',
      browser: '—',
      isApple: false,
      isMobile: false,
    };
  }

  const ua = uaString;
  let deviceType: ParsedClientInfo['deviceType'] = 'other';
  let deviceLabel = 'อุปกรณ์ทั่วไป';
  let os = '—';
  let browser = 'เบราว์เซอร์';
  let isApple = false;
  let isMobile = false;

  // OS & Device detection
  if (/iPhone/i.test(ua)) {
    deviceType = 'iphone';
    deviceLabel = 'Apple iPhone';
    isApple = true;
    isMobile = true;
    const match = ua.match(/iPhone OS (\d+([_\.]\d+)*)/i);
    os = match ? `iOS ${match[1].replace(/_/g, '.')}` : 'iOS';
  } else if (/iPad/i.test(ua)) {
    deviceType = 'ipad';
    deviceLabel = 'Apple iPad';
    isApple = true;
    isMobile = true;
    const match = ua.match(/CPU OS (\d+([_\.]\d+)*)/i);
    os = match ? `iPadOS ${match[1].replace(/_/g, '.')}` : 'iPadOS';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    deviceType = 'mac';
    deviceLabel = 'Apple Mac';
    isApple = true;
    const match = ua.match(/Mac OS X (\d+([_\.]\d+)*)/i);
    os = match ? `macOS ${match[1].replace(/_/g, '.')}` : 'macOS';
  } else if (/Android/i.test(ua)) {
    deviceType = 'android';
    isMobile = true;
    const modelMatch = ua.match(/Android[^;]+; ([^)]+)\)/i);
    const model = modelMatch ? modelMatch[1].replace(/Build\/.+/i, '').trim() : '';
    deviceLabel = model ? `Android (${model})` : 'อุปกรณ์ Android';
    const match = ua.match(/Android (\d+(\.\d+)*)/i);
    os = match ? `Android ${match[1]}` : 'Android';
  } else if (/Windows NT/i.test(ua)) {
    deviceType = 'windows';
    deviceLabel = 'Windows PC';
    if (/Windows NT 10.0/i.test(ua)) os = 'Windows 10 / 11';
    else if (/Windows NT 6.3/i.test(ua)) os = 'Windows 8.1';
    else if (/Windows NT 6.1/i.test(ua)) os = 'Windows 7';
    else os = 'Windows';
  } else if (/Linux/i.test(ua)) {
    deviceType = 'linux';
    deviceLabel = 'Linux PC';
    os = 'Linux';
  }

  // Browser detection
  if (/Line\//i.test(ua)) {
    browser = 'LINE In-App Browser';
  } else if (/Instagram/i.test(ua)) {
    browser = 'Instagram In-App';
  } else if (/FBAV|FBAN/i.test(ua)) {
    browser = 'Facebook In-App';
  } else if (/Edg\//i.test(ua)) {
    const match = ua.match(/Edg\/(\d+[\.\d]*)/i);
    browser = match ? `Microsoft Edge ${match[1].split('.')[0]}` : 'Microsoft Edge';
  } else if (/Chrome\//i.test(ua) && !/Chromium\//i.test(ua)) {
    const match = ua.match(/Chrome\/(\d+[\.\d]*)/i);
    browser = match ? `Google Chrome ${match[1].split('.')[0]}` : 'Google Chrome';
  } else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) {
    const match = ua.match(/Version\/(\d+[\.\d]*)/i);
    browser = match ? `Safari ${match[1].split('.')[0]}` : 'Safari';
  } else if (/Firefox\//i.test(ua)) {
    const match = ua.match(/Firefox\/(\d+[\.\d]*)/i);
    browser = match ? `Firefox ${match[1].split('.')[0]}` : 'Firefox';
  }

  return { deviceType, deviceLabel, os, browser, isApple, isMobile };
}

export function getIpVersion(ip?: string | null, storedVersion?: string | null): string {
  if (storedVersion && (storedVersion === 'IPv4' || storedVersion === 'IPv6')) {
    return storedVersion;
  }
  if (!ip || ip === 'unknown') return '—';
  return ip.includes(':') ? 'IPv6' : 'IPv4';
}

function AppleLogo({
  size = 24,
  color = 'currentColor',
  className,
}: {
  size?: number;
  color?: string;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 170 170"
      width={size}
      height={size}
      fill={color}
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
    >
      <path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.35.13-9.16-1.9-14.42-6.08-3.7-3.04-7.58-7.71-11.65-14.01-6.73-10.43-11.75-21.78-15.06-34.05-3.31-12.27-4.97-23.75-4.97-34.45 0-14.34 3.52-25.99 10.56-34.94 7.04-8.96 15.89-13.57 26.56-13.84 5.23 0 11.09 1.48 17.58 4.43 6.49 2.95 10.42 4.48 11.78 4.59 1.52-.11 5.76-1.74 12.72-4.89 6.96-3.15 13.06-4.52 18.3-4.11 13.7.65 24.38 5.67 32.04 15.06-12.18 7.39-18.16 17.61-17.94 30.65.22 10.22 4.13 18.7 11.73 25.43 7.6 6.74 16.74 10.65 27.42 11.74-2.18 6.74-4.89 13.7-8.14 20.88zM119.22 31.84c0-7.39 2.66-14.24 7.99-20.55 5.33-6.31 11.85-10.43 19.56-12.37.22 1.09.33 2.17.33 3.26 0 7.18-2.77 14.13-8.31 20.87-5.54 6.74-12.07 10.76-19.57 12.06z" />
    </svg>
  );
}

function DeviceIcon({
  deviceType,
  isApple,
  size = 14,
}: {
  deviceType: string;
  isApple: boolean;
  size?: number;
}) {
  if (isApple) {
    return <AppleLogo size={size} color="#0f172a" />;
  }
  switch (deviceType) {
    case 'iphone':
    case 'android':
      return <Smartphone size={size} color="#0284c7" />;
    case 'ipad':
      return <Tablet size={size} color="#7c3aed" />;
    case 'mac':
    case 'windows':
    case 'linux':
      return <Laptop size={size} color="#475569" />;
    default:
      return <Monitor size={size} color="#64748b" />;
  }
}

const formatDate = (value: any) =>
  value
    ? new Date(value).toLocaleString('th-TH', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Bangkok',
      })
    : '—';

export function AdminWaitlist({ api, busy, refreshKey, onNotice, onError }: Props) {
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedRow, setSelectedRow] = useState<Row | null>(null);

  const fetchWaitlist = useCallback(
    async (targetPage = 0) => {
      setLoading(true);
      try {
        const result = await api('iosWaitlist', { page: targetPage });
        const list: Row[] = Array.isArray(result?.rows) ? result.rows : [];
        setRows(list);
        setTotal(Number(result?.total || 0));
        setPage(Number(result?.page || 0));
        setHasMore(Boolean(result?.hasMore));
      } catch (err: any) {
        onError(err?.message || 'ไม่สามารถโหลดรายชื่อผู้ลงทะเบียน iOS ได้');
      } finally {
        setLoading(false);
      }
    },
    [api, onError]
  );

  useEffect(() => {
    void fetchWaitlist(0);
  }, [fetchWaitlist, refreshKey]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedRow(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleCopy = (text: string, id: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDelete = async (id: string, email: string) => {
    if (!window.confirm(`ยืนยันการลบ ${email} ออกจากรายการรอ iOS ตามคำขอยกเลิก (PDPA) หรือไม่?`)) {
      return;
    }
    setDeletingId(id);
    try {
      await api('deleteIosWaitlist', { id });
      onNotice(`ลบอีเมล ${email} สำเร็จ`);
      if (selectedRow?.id === id) {
        setSelectedRow(null);
      }
      await fetchWaitlist(page);
    } catch (err: any) {
      onError(err?.message || 'ลบรายการไม่สำเร็จ');
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    if (rows.length === 0) {
      onError('ไม่มีข้อมูลสำหรับส่งออก');
      return;
    }
    const headers = [
      'ลำดับ',
      'อีเมล',
      'กลุ่มผู้ใช้',
      'IP Address',
      'IP Version',
      'อุปกรณ์ (Device)',
      'ระบบปฏิบัติการ (OS)',
      'เบราว์เซอร์ (Browser)',
      'ขนาดหน้าจอ (Screen)',
      'ภาษา (Language)',
      'เวอร์ชันความยินยอม',
      'วันที่ลงทะเบียน',
      'User-Agent',
    ];
    const csvRows = rows.map((r, i) => {
      const isPsu = String(r.email || '').toLowerCase().endsWith('@psu.ac.th');
      const parsed = parseUserAgent(r.userAgent);
      const ipVer = getIpVersion(r.ipAddress, r.ipVersion);
      const devInfo = r.deviceInfo || {};
      return [
        i + 1,
        `"${r.email || ''}"`,
        `"${isPsu ? 'นักศึกษา ม.อ.' : 'บุคคลทั่วไป / ภายนอก'}"`,
        `"${r.ipAddress || ''}"`,
        `"${ipVer}"`,
        `"${parsed.deviceLabel}"`,
        `"${parsed.os}"`,
        `"${parsed.browser}"`,
        `"${devInfo.screen || ''}"`,
        `"${devInfo.language || ''}"`,
        `"${r.consentVersion || ''}"`,
        `"${formatDate(r.createdAt)}"`,
        `"${(r.userAgent || '').replace(/"/g, '""')}"`,
      ];
    });
    const csvContent = '\uFEFF' + [headers.join(','), ...csvRows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `campusmate-ios-waitlist-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotice('ส่งออกไฟล์ CSV พร้อมข้อมูล IP และอุปกรณ์แล้ว');
  };

  const filteredRows = useMemo(() => {
    if (!search.trim()) return rows;
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const email = String(r.email || '').toLowerCase();
      const ip = String(r.ipAddress || '').toLowerCase();
      const ua = String(r.userAgent || '').toLowerCase();
      return email.includes(q) || ip.includes(q) || ua.includes(q);
    });
  }, [rows, search]);

  const psuCount = useMemo(() => {
    return rows.filter((r) => String(r.email || '').toLowerCase().endsWith('@psu.ac.th')).length;
  }, [rows]);

  const appleDeviceCount = useMemo(() => {
    return rows.filter((r) => parseUserAgent(r.userAgent).isApple).length;
  }, [rows]);

  const otherCount = rows.length - psuCount;

  return (
    <div>
      {/* Header Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 20,
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: 22,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              color: '#0f172a',
            }}
          >
            <AppleLogo size={24} color="#0f172a" />
            ลงทะเบียนรอ iOS (Waitlist)
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            รายชื่ออีเมลที่ขอรับการแจ้งเตือนเมื่อเปิดตัว CampusMate บน App Store & TestFlight พร้อมบันทึก IP และอุปกรณ์
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => fetchWaitlist(page)}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            รีเฟรช
          </button>
          <button
            type="button"
            className="primary"
            onClick={handleExportCsv}
            disabled={rows.length === 0 || loading || busy}
          >
            <Download size={14} />
            ส่งออก CSV (พร้อมข้อมูลอุปกรณ์ & IP)
          </button>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="stats" style={{ marginBottom: 20 }}>
        <div className="stat">
          <span>ผู้ลงทะเบียนทั้งหมด</span>
          <strong>{total.toLocaleString()}</strong>
          <small>คน</small>
        </div>

        <div className="stat">
          <span style={{ color: '#059669', fontWeight: 600 }}>นักศึกษา ม.อ. (@psu.ac.th)</span>
          <strong style={{ color: '#059669' }}>{psuCount.toLocaleString()}</strong>
          <small>
            {total > 0 ? `${Math.round((psuCount * 100) / (total || 1))}% ของที่โหลด` : '0%'}
          </small>
        </div>

        <div className="stat">
          <span style={{ color: '#6366f1', fontWeight: 600 }}>อุปกรณ์ Apple (iOS / Mac)</span>
          <strong style={{ color: '#6366f1' }}>{appleDeviceCount.toLocaleString()}</strong>
          <small>
            {rows.length > 0 ? `${Math.round((appleDeviceCount * 100) / rows.length)}% ของที่ตรวจพบ` : 'รอตรวจจับ'}
          </small>
        </div>

        <div className="stat">
          <span style={{ color: '#0f172a', fontWeight: 600 }}>เวอร์ชันความยินยอม (PDPA)</span>
          <strong style={{ fontSize: 18, marginTop: 14 }}>ios-launch-2026-10</strong>
          <small>ความยินยอมรับข่าวเปิดตัว</small>
        </div>
      </div>

      {/* Search Toolbar */}
      <section className="panel" style={{ padding: '16px 20px', marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 300px', position: 'relative' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8',
              }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาอีเมลนักศึกษา, IP Address, หรือประเภทอุปกรณ์..."
              style={{ paddingLeft: 36, paddingRight: 32, width: '100%' }}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                style={{
                  position: 'absolute',
                  right: 8,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  padding: 4,
                  cursor: 'pointer',
                  color: '#94a3b8',
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main Table Panel */}
      <section className="panel" style={{ padding: 0, overflow: 'hidden', marginBottom: 20 }}>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th style={{ width: 50, textAlign: 'center' }}>#</th>
                <th>อีเมลผู้ลงทะเบียน</th>
                <th style={{ width: 140 }}>กลุ่มผู้ใช้</th>
                <th style={{ width: 180 }}>อุปกรณ์ที่ลงทะเบียน</th>
                <th style={{ width: 170 }}>IP & เวอร์ชัน</th>
                <th style={{ width: 160 }}>เวอร์ชันความยินยอม</th>
                <th style={{ width: 160 }}>วันที่ลงทะเบียน</th>
                <th style={{ width: 110, textAlign: 'center' }}>จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px 16px', color: '#64748b' }}>
                    <div role="status" aria-busy="true" className="cm-skeleton-stack"><span className="sr-only">กำลังโหลดรายการรอ</span><span className="cm-skeleton" /><span className="cm-skeleton" /><span className="cm-skeleton" /><span className="cm-skeleton" /></div>
                    กำลังโหลดข้อมูลผู้ลงทะเบียน...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px 16px', color: '#64748b' }}>
                    <Mail size={24} style={{ display: 'block', margin: '0 auto 8px', color: '#94a3b8' }} />
                    <strong style={{ display: 'block', fontSize: 14, color: '#0f172a', marginBottom: 4 }}>
                      {search ? 'ไม่พบข้อมูลที่ตรงกับการค้นหา' : 'ยังไม่มีผู้ลงทะเบียนรอ iOS ในขณะนี้'}
                    </strong>
                    <span style={{ fontSize: 12 }}>
                      เมื่อผู้ใช้กดลงทะเบียนผ่านหน้าแรก รายชื่อและข้อมูลอุปกรณ์/IP จะแสดงที่นี่โดยอัตโนมัติ
                    </span>
                  </td>
                </tr>
              ) : (
                filteredRows.map((r, idx) => {
                  const isPsu = String(r.email || '').toLowerCase().endsWith('@psu.ac.th');
                  const parsed = parseUserAgent(r.userAgent);
                  const ipVersion = getIpVersion(r.ipAddress, r.ipVersion);

                  return (
                    <tr key={r.id}>
                      {/* Index */}
                      <td style={{ textAlign: 'center', color: '#64748b', fontSize: 12, fontFamily: 'monospace' }}>
                        {page * 50 + idx + 1}
                      </td>

                      {/* Email with copy button */}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <strong style={{ fontSize: 13, color: '#0f172a' }}>{r.email}</strong>
                          <button
                            type="button"
                            onClick={() => handleCopy(r.email, r.id)}
                            title="คัดลอกอีเมล"
                            style={{ padding: '2px 5px', fontSize: 11 }}
                          >
                            {copiedId === r.id ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                          </button>
                        </div>
                      </td>

                      {/* User Group Badge */}
                      <td>
                        {isPsu ? (
                          <span
                            className="badge resolved"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}
                          >
                            <GraduationCap size={13} />
                            นักศึกษา ม.อ.
                          </span>
                        ) : (
                          <span
                            className="badge"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}
                          >
                            <Globe size={13} />
                            บุคคลทั่วไป
                          </span>
                        )}
                      </td>

                      {/* Device & OS */}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <DeviceIcon deviceType={parsed.deviceType} isApple={parsed.isApple} size={15} />
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: '#0f172a' }}>
                              {parsed.deviceLabel}
                            </span>
                            <span style={{ fontSize: 11, color: '#64748b' }}>
                              {parsed.os !== '—' ? parsed.os : parsed.browser}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* IP Address & IP Version */}
                      <td>
                        {r.ipAddress ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontFamily: 'monospace', fontSize: 12, color: '#0f172a', fontWeight: 500 }}>
                              {r.ipAddress}
                            </span>
                            <span
                              className={`badge ${ipVersion === 'IPv6' ? 'resolved' : ''}`}
                              style={{
                                fontSize: 10,
                                padding: '1px 5px',
                                fontFamily: 'monospace',
                                fontWeight: 700,
                              }}
                            >
                              {ipVersion}
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: 12 }}>—</span>
                        )}
                      </td>

                      {/* Consent Version */}
                      <td>
                        <span
                          className="badge"
                          style={{
                            fontFamily: 'monospace',
                            fontSize: 11,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <CheckCircle2 size={12} color="#10b981" />
                          {r.consentVersion}
                        </span>
                      </td>

                      {/* Registered At */}
                      <td style={{ fontFamily: 'monospace', fontSize: 12, color: '#64748b', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Calendar size={13} color="#94a3b8" />
                          <span>{formatDate(r.createdAt)}</span>
                        </div>
                      </td>

                      {/* Actions: View Details & PDPA Delete */}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => setSelectedRow(r)}
                            title="ดูรายละเอียด IP, อุปกรณ์ และเวอร์ชัน"
                            style={{ padding: '5px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <Eye size={13} />
                            <span style={{ fontSize: 11 }}>ดู</span>
                          </button>
                          <button
                            type="button"
                            className="danger"
                            disabled={deletingId === r.id}
                            onClick={() => handleDelete(r.id, r.email)}
                            title="ลบตามคำขอยกเลิก (PDPA)"
                            style={{ padding: '5px 8px' }}
                          >
                            <Trash2 size={13} className={deletingId === r.id ? 'animate-pulse' : ''} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {total > 50 && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 20px',
              borderTop: '1px solid #e2e8f0',
              fontSize: 12,
              color: '#64748b',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div>
              แสดง {page * 50 + 1} - {Math.min((page + 1) * 50, total)} จากทั้งหมด {total} รายการ
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                disabled={page === 0 || loading}
                onClick={() => fetchWaitlist(page - 1)}
                style={{ padding: '4px 10px', fontSize: 12 }}
              >
                ย้อนกลับ
              </button>
              <button
                type="button"
                disabled={!hasMore || loading}
                onClick={() => fetchWaitlist(page + 1)}
                style={{ padding: '4px 10px', fontSize: 12 }}
              >
                ถัดไป
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Details Modal (ดูรายละเอียด IP, Version และอุปกรณ์) */}
      {selectedRow && (
        <div
          className="user-modal-backdrop"
          onClick={() => setSelectedRow(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="user-modal"
            style={{ maxWidth: 660, maxHeight: '92vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="user-modal-header" style={{ padding: '18px 24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: '#f1f5f9',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <DeviceIcon
                    deviceType={parseUserAgent(selectedRow.userAgent).deviceType}
                    isApple={parseUserAgent(selectedRow.userAgent).isApple}
                    size={22}
                  />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#0f172a' }}>
                    {selectedRow.email}
                  </h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                    {String(selectedRow.email || '').toLowerCase().endsWith('@psu.ac.th') ? (
                      <span className="badge resolved" style={{ fontSize: 11 }}>
                        <GraduationCap size={12} style={{ display: 'inline', marginRight: 3 }} />
                        นักศึกษา ม.อ.
                      </span>
                    ) : (
                      <span className="badge" style={{ fontSize: 11 }}>
                        <Globe size={12} style={{ display: 'inline', marginRight: 3 }} />
                        บุคคลทั่วไป
                      </span>
                    )}
                    <span
                      className={`badge ${getIpVersion(selectedRow.ipAddress, selectedRow.ipVersion) === 'IPv6' ? 'resolved' : ''}`}
                      style={{ fontSize: 11, fontFamily: 'monospace' }}
                    >
                      {getIpVersion(selectedRow.ipAddress, selectedRow.ipVersion)}
                    </span>
                  </div>
                </div>
              </div>
              <button
                className="user-modal-close"
                onClick={() => setSelectedRow(null)}
                aria-label="ปิดหน้าต่าง"
              >
                <X size={20} />
              </button>
            </div>

            {/* Quick Meta Bar */}
            <div className="user-modal-uid-bar" style={{ padding: '10px 24px' }}>
              <div
                className="user-uid-pill"
                onClick={() => handleCopy(selectedRow.id, `modal-id-${selectedRow.id}`)}
                title="กดเพื่อคัดลอก ID"
              >
                <span className="uid-label">ID:</span>
                <code>{selectedRow.id}</code>
                {copiedId === `modal-id-${selectedRow.id}` ? (
                  <Check size={13} color="#10b981" />
                ) : (
                  <Copy size={13} color="#94a3b8" />
                )}
              </div>
              <div className="user-meta-item">
                <Calendar size={13} />
                ลงทะเบียน {formatDate(selectedRow.createdAt)}
              </div>
            </div>

            {/* Modal Body / Detail Sections */}
            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* SECTION 1: Network & IP */}
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 12,
                  padding: '16px 18px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <Network size={16} color="#0284c7" />
                  <strong style={{ fontSize: 14, color: '#0f172a' }}>
                    ข้อมูลที่อยู่ IP และเครือข่าย
                  </strong>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: 14,
                  }}
                >
                  {/* IP Address */}
                  <div>
                    <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>
                      ที่อยู่ IP (Client IP Address)
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <strong
                        style={{
                          fontFamily: 'monospace',
                          fontSize: 14,
                          color: selectedRow.ipAddress ? '#0f172a' : '#94a3b8',
                        }}
                      >
                        {selectedRow.ipAddress || 'ไม่ระบุ (ลงทะเบียนก่อนอัปเดตระบบ)'}
                      </strong>
                      {selectedRow.ipAddress && (
                        <button
                          type="button"
                          onClick={() => handleCopy(selectedRow.ipAddress, 'modal-ip')}
                          title="คัดลอก IP"
                          style={{ padding: '2px 6px', fontSize: 11 }}
                        >
                          {copiedId === 'modal-ip' ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                          {copiedId === 'modal-ip' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* IP Version */}
                  <div>
                    <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>
                      เวอร์ชัน IP (IP Version)
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span
                        className={`badge ${getIpVersion(selectedRow.ipAddress, selectedRow.ipVersion) === 'IPv6' ? 'resolved' : ''}`}
                        style={{
                          fontSize: 12,
                          fontFamily: 'monospace',
                          fontWeight: 700,
                          padding: '3px 8px',
                        }}
                      >
                        {getIpVersion(selectedRow.ipAddress, selectedRow.ipVersion)}
                      </span>
                      <span style={{ fontSize: 12, color: '#64748b' }}>
                        {getIpVersion(selectedRow.ipAddress, selectedRow.ipVersion) === 'IPv6'
                          ? 'IPv6 รองรับเครือข่ายยุคใหม่'
                          : getIpVersion(selectedRow.ipAddress, selectedRow.ipVersion) === 'IPv4'
                          ? 'IPv4 มาตรฐาน'
                          : 'ไม่ทราบเวอร์ชัน'}
                      </span>
                    </div>
                  </div>

                  {/* Time Zone */}
                  <div>
                    <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>
                      เขตเวลาอุปกรณ์ (Time Zone)
                    </label>
                    <span style={{ fontSize: 13, color: '#0f172a', fontWeight: 500 }}>
                      {selectedRow.deviceInfo?.timeZone || 'Asia/Bangkok (GMT+7)'}
                    </span>
                  </div>
                </div>
              </div>

              {/* SECTION 2: Device & Operating System */}
              {(() => {
                const parsed = parseUserAgent(selectedRow.userAgent);
                const devInfo = selectedRow.deviceInfo || {};
                return (
                  <div
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: 12,
                      padding: '16px 18px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                      <Cpu size={16} color="#7c3aed" />
                      <strong style={{ fontSize: 14, color: '#0f172a' }}>
                        อุปกรณ์และสภาพแวดล้อมระบบ (Device & OS)
                      </strong>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                        gap: 14,
                      }}
                    >
                      {/* Device Label */}
                      <div>
                        <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>
                          อุปกรณ์ที่ลงทะเบียน
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <DeviceIcon deviceType={parsed.deviceType} isApple={parsed.isApple} size={15} />
                          <strong style={{ fontSize: 13, color: '#0f172a' }}>{parsed.deviceLabel}</strong>
                        </div>
                      </div>

                      {/* OS */}
                      <div>
                        <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>
                          ระบบปฏิบัติการ (OS)
                        </label>
                        <strong style={{ fontSize: 13, color: '#0f172a' }}>{parsed.os}</strong>
                      </div>

                      {/* Browser */}
                      <div>
                        <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>
                          เว็บบราวเซอร์ (Browser)
                        </label>
                        <strong style={{ fontSize: 13, color: '#0f172a' }}>{parsed.browser}</strong>
                      </div>

                      {/* Screen Resolution */}
                      <div>
                        <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>
                          ความละเอียดหน้าจอ (Display Screen)
                        </label>
                        <span style={{ fontSize: 13, color: '#0f172a', fontFamily: 'monospace' }}>
                          {devInfo.screen ? `${devInfo.screen} px` : '—'}
                          {devInfo.devicePixelRatio ? ` (${devInfo.devicePixelRatio}x Retina)` : ''}
                        </span>
                      </div>

                      {/* Language */}
                      <div>
                        <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>
                          ภาษาของระบบ (Language)
                        </label>
                        <span style={{ fontSize: 13, color: '#0f172a' }}>
                          {devInfo.language || '—'}
                        </span>
                      </div>

                      {/* Platform */}
                      <div>
                        <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>
                          แพลตฟอร์มเบื้องหลัง (Platform)
                        </label>
                        <span style={{ fontSize: 13, color: '#0f172a', fontFamily: 'monospace' }}>
                          {devInfo.platform || (parsed.isApple ? 'Apple WebKit' : '—')}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* SECTION 3: PDPA & Consent Version */}
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 12,
                  padding: '16px 18px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <Shield size={16} color="#059669" />
                  <strong style={{ fontSize: 14, color: '#0f172a' }}>
                    ความยินยอมและข้อกำหนด PDPA (Consent Version)
                  </strong>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: 14,
                  }}
                >
                  <div>
                    <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>
                      เวอร์ชันความยินยอม
                    </label>
                    <span
                      className="badge"
                      style={{
                        fontFamily: 'monospace',
                        fontSize: 12,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <CheckCircle2 size={13} color="#10b981" />
                      {selectedRow.consentVersion}
                    </span>
                  </div>

                  <div>
                    <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>
                      วัตถุประสงค์
                    </label>
                    <span style={{ fontSize: 12, color: '#0f172a' }}>
                      ขอรับข่าวสารและแจ้งเตือนเมื่อเปิดตัว CampusMate บน iOS App Store & TestFlight
                    </span>
                  </div>

                  <div>
                    <label style={{ fontSize: 12, color: '#64748b', display: 'block', marginBottom: 4 }}>
                      เวลาบันทึกความยินยอม (Timestamp)
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#64748b' }}>
                      <Clock size={13} />
                      <span>{formatDate(selectedRow.createdAt)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 4: Raw User-Agent Header */}
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 12,
                  padding: '16px 18px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 8,
                  }}
                >
                  <label style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>
                    User-Agent ฉบับเต็ม (Raw HTTP Header)
                  </label>
                  {selectedRow.userAgent && (
                    <button
                      type="button"
                      onClick={() => handleCopy(selectedRow.userAgent, 'modal-ua')}
                      style={{ padding: '2px 8px', fontSize: 11 }}
                    >
                      {copiedId === 'modal-ua' ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                      {copiedId === 'modal-ua' ? 'คัดลอกแล้ว' : 'คัดลอก UA'}
                    </button>
                  )}
                </div>

                <div
                  style={{
                    background: '#0f172a',
                    color: '#e2e8f0',
                    fontFamily: 'monospace',
                    fontSize: 11,
                    padding: '10px 12px',
                    borderRadius: 8,
                    wordBreak: 'break-all',
                    lineHeight: 1.5,
                  }}
                >
                  {selectedRow.userAgent || 'ไม่มีข้อมูล User-Agent สำหรับรายการนี้ (บันทึกก่อนอัปเดตระบบ)'}
                </div>
              </div>
            </div>

            {/* Modal Footer Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '16px 24px',
                borderTop: '1px solid #e2e8f0',
                background: '#fafafa',
                borderBottomLeftRadius: 16,
                borderBottomRightRadius: 16,
              }}
            >
              <button
                type="button"
                className="danger"
                disabled={deletingId === selectedRow.id}
                onClick={() => handleDelete(selectedRow.id, selectedRow.email)}
                style={{ fontSize: 12, padding: '6px 12px' }}
              >
                <Trash2 size={13} />
                ลบตามคำขอยกเลิก (PDPA)
              </button>

              <button
                type="button"
                className="primary"
                onClick={() => setSelectedRow(null)}
                style={{ fontSize: 12, padding: '6px 16px' }}
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
