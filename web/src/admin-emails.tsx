import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  Mail,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';

type Row = Record<string, any>;

interface Props {
  api: (op: string, data?: Row) => Promise<Row>;
  busy: boolean;
  refreshKey: number;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

const formatDate = (value: any) =>
  value
    ? new Date(value).toLocaleString('th-TH', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Bangkok',
      })
    : '—';

const KIND_MAP: Record<string, { label: string; badgeClass?: string }> = {
  verify_email: { label: 'ยืนยันอีเมล' },
  reset_password: { label: 'รีเซ็ตรหัสผ่าน' },
  change_email: { label: 'เปลี่ยนอีเมล' },
  delete_account_otp: { label: 'OTP ขอลบบัญชี' },
};

export function AdminEmails({ api, busy, refreshKey, onNotice, onError }: Props) {
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<{ total: number; delivered: number; pending: number; failed: number }>({
    total: 0,
    delivered: 0,
    pending: 0,
    failed: 0,
  });
  const [page, setPage] = useState(0);
  const pageSize = 50;
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedRow, setSelectedRow] = useState<Row | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fetchEmailLogs = useCallback(
    async (targetPage = 0) => {
      setLoading(true);
      try {
        const offset = targetPage * pageSize;
        const result = await api('emailLogs', {
          limit: pageSize,
          offset,
          search: search.trim() || undefined,
          kind: kindFilter !== 'all' ? kindFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
        });

        const list: Row[] = Array.isArray(result?.items) ? result.items : [];
        setRows(list);
        setTotal(Number(result?.total || 0));
        setPage(targetPage);
        if (result?.stats) {
          setStats({
            total: Number(result.stats.total || 0),
            delivered: Number(result.stats.delivered || 0),
            pending: Number(result.stats.pending || 0),
            failed: Number(result.stats.failed || 0),
          });
        }
      } catch (err: any) {
        onError(err?.message || 'ไม่สามารถโหลดประวัติการส่งอีเมลได้');
      } finally {
        setLoading(false);
      }
    },
    [api, search, kindFilter, statusFilter, onError]
  );

  useEffect(() => {
    void fetchEmailLogs(0);
  }, [fetchEmailLogs, refreshKey]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchEmailLogs(0);
  };

  const handleCopy = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleResend = async (row: Row) => {
    if (!row.userId) {
      onError('ไม่พบรหัสผู้ใช้สำหรับส่งอีเมลซ้ำ');
      return;
    }
    if (
      !window.confirm(
        `ยืนยันการส่งอีเมลยืนยันตัวตนซ้ำไปยัง ${row.email || 'ผู้ใช้รายนี้'} หรือไม่?`
      )
    ) {
      return;
    }

    setResendingId(row.id);
    try {
      await api('resendVerificationEmail', { userId: row.userId });
      onNotice(`สร้างคำขอส่งอีเมลยืนยันซ้ำไปยัง ${row.email} สำเร็จ`);
      await fetchEmailLogs(page);
    } catch (err: any) {
      onError(err?.message || 'ส่งอีเมลยืนยันซ้ำไม่สำเร็จ');
    } finally {
      setResendingId(null);
    }
  };

  const handleExportCsv = () => {
    if (rows.length === 0) {
      onError('ไม่มีข้อมูลสำหรับส่งออก');
      return;
    }
    const headers = [
      'ลำดับ',
      'อีเมลผู้รับ',
      'สถานะการยืนยันบัญชี',
      'ประเภทอีเมล',
      'สถานะการส่ง',
      'จำนวนครั้งที่ส่ง',
      'เวลาสร้างคำขอ',
      'เวลาส่งสำเร็จ',
      'รหัสข้อผิดพลาด (ถ้ามี)',
      'Outbox ID',
      'User ID',
    ];
    const csvRows = rows.map((r, i) => [
      page * pageSize + i + 1,
      `"${r.email || ''}"`,
      r.emailVerified ? '"ยืนยันแล้ว"' : '"ยังไม่ยืนยัน"',
      `"${KIND_MAP[r.kind]?.label || r.kind || ''}"`,
      `"${r.status === 'delivered' ? 'ส่งสำเร็จ' : r.status === 'pending' ? 'กำลังส่ง' : 'ล้มเหลว'}"`,
      r.attempts || 0,
      `"${formatDate(r.createdAt)}"`,
      `"${formatDate(r.deliveredAt)}"`,
      `"${r.lastErrorCode || ''}"`,
      `"${r.id || ''}"`,
      `"${r.userId || ''}"`,
    ]);

    const csvContent =
      '\uFEFF' + [headers.join(','), ...csvRows.map((cols) => cols.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `campusmate-email-logs-${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotice('ส่งออกไฟล์ CSV ประวัติการส่งอีเมลสำเร็จ');
  };

  const maxPages = Math.ceil(total / pageSize) || 1;

  return (
    <div>
      {/* Top Header Bar */}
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
            <Mail size={22} color="#0f172a" />
            ประวัติการส่งอีเมล
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            ตรวจสอบสถานะการส่งอีเมลยืนยันตัวตน, รีเซ็ตรหัสผ่าน, และ OTP ในระบบหลังบ้าน
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => fetchEmailLogs(page)}
            disabled={loading || busy}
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
            ส่งออก CSV
          </button>
        </div>
      </div>

      {/* KPI Stats Cards (Using standard .stats / .stat classes) */}
      <div className="stats" style={{ marginBottom: 20 }}>
        <div className="stat">
          <span>ส่งทั้งหมด</span>
          <strong>{stats.total.toLocaleString()}</strong>
          <small>ฉบับทั้งหมด</small>
        </div>

        <div className="stat">
          <span style={{ color: '#059669', fontWeight: 600 }}>ส่งสำเร็จ (Delivered)</span>
          <strong style={{ color: '#059669' }}>{stats.delivered.toLocaleString()}</strong>
          <small>
            {stats.total > 0 ? `${Math.round((stats.delivered * 100) / stats.total)}% ของทั้งหมด` : '0%'}
          </small>
        </div>

        <div className="stat">
          <span style={{ color: '#d97706', fontWeight: 600 }}>รอคิว / กำลังส่ง</span>
          <strong style={{ color: '#d97706' }}>{stats.pending.toLocaleString()}</strong>
          <small>ฉบับในคิว outbox</small>
        </div>

        <div className="stat">
          <span style={{ color: '#dc2626', fontWeight: 600 }}>ล้มเหลว / หมดอายุ</span>
          <strong style={{ color: '#dc2626' }}>{stats.failed.toLocaleString()}</strong>
          <small>ฉบับที่มีข้อผิดพลาด</small>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <section className="panel" style={{ padding: '16px 20px', marginBottom: 20 }}>
        <form
          onSubmit={handleSearchSubmit}
          style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <div style={{ flex: '1 1 280px', position: 'relative' }}>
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
              placeholder="ค้นหาด้วยอีเมลผู้รับ (เช่น 6710210317@psu.ac.th) หรือ User ID..."
              style={{ paddingLeft: 36, paddingRight: 32, width: '100%' }}
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  void fetchEmailLogs(0);
                }}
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

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
              style={{ width: 'auto', minWidth: 140 }}
            >
              <option value="all">ประเภททั้งหมด</option>
              <option value="verify_email">ยืนยันอีเมล</option>
              <option value="reset_password">รีเซ็ตรหัสผ่าน</option>
              <option value="change_email">เปลี่ยนอีเมล</option>
              <option value="delete_account_otp">OTP ขอลบบัญชี</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ width: 'auto', minWidth: 150 }}
            >
              <option value="all">สถานะทั้งหมด</option>
              <option value="delivered">ส่งสำเร็จ (Delivered)</option>
              <option value="pending">กำลังส่ง / รอคิว (Pending)</option>
              <option value="failed">ล้มเหลว / หมดอายุ (Failed)</option>
            </select>

            <button type="submit" className="primary" disabled={loading}>
              ค้นหา
            </button>
          </div>
        </form>
      </section>

      {/* Main Table */}
      <section className="panel" style={{ padding: 0, overflow: 'hidden', marginBottom: 20 }}>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th style={{ width: 170 }}>เวลาที่สร้าง</th>
                <th>อีเมลผู้รับ</th>
                <th style={{ width: 140 }}>ประเภท</th>
                <th style={{ width: 150 }}>สถานะการส่ง</th>
                <th style={{ width: 80, textAlign: 'center' }}>พยายาม</th>
                <th style={{ width: 120, textAlign: 'right' }}>การจัดการ</th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '40px 16px', color: '#64748b' }}>
                    <div role="status" aria-busy="true" className="cm-skeleton-stack"><span className="sr-only">กำลังโหลดข้อมูลประวัติการส่งอีเมล…</span><span className="cm-skeleton" /><span className="cm-skeleton" /><span className="cm-skeleton" /><span className="cm-skeleton" /></div>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '40px 16px', color: '#64748b' }}>
                    <Mail size={24} style={{ display: 'block', margin: '0 auto 8px', color: '#94a3b8' }} />
                    ไม่พบรายการส่งอีเมลที่ตรงกับเงื่อนไข
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const isDelivered = row.status === 'delivered';
                  const isPending = row.status === 'pending';
                  const isFailed = row.status === 'failed';

                  return (
                    <tr
                      key={row.id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedRow(row)}
                    >
                      {/* Created At */}
                      <td style={{ fontFamily: 'monospace', fontSize: 12, color: '#64748b', whiteSpace: 'nowrap' }}>
                        {formatDate(row.createdAt)}
                      </td>

                      {/* Recipient Email & Verification Status */}
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <strong style={{ fontSize: 13, color: '#0f172a' }}>{row.email || '—'}</strong>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                            {row.emailVerified ? (
                              <span style={{ color: '#16a34a', display: 'inline-flex', alignItems: 'center', gap: 3, fontWeight: 500 }}>
                                <ShieldCheck size={12} /> ยืนยันอีเมลแล้ว
                              </span>
                            ) : (
                              <span style={{ color: '#d97706', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <Clock size={12} /> บัญชียังไม่ยืนยัน
                              </span>
                            )}
                            <span style={{ color: '#cbd5e1' }}>•</span>
                            <span style={{ fontFamily: 'monospace', color: '#64748b' }}>
                              UID: {row.userId ? `${row.userId.slice(0, 8)}...` : '—'}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Email Kind */}
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span className="badge" style={{ fontSize: 11 }}>
                          {KIND_MAP[row.kind]?.label || row.kind}
                        </span>
                      </td>

                      {/* Delivery Status */}
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {isDelivered && (
                          <div>
                            <span className="badge resolved" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <CheckCircle2 size={12} /> ส่งสำเร็จ
                            </span>
                            <small style={{ display: 'block', fontSize: 10, color: '#64748b', marginTop: 2 }}>
                              {formatDate(row.deliveredAt)}
                            </small>
                          </div>
                        )}
                        {isPending && (
                          <span className="badge pending" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Clock size={12} /> รอส่งในคิว
                          </span>
                        )}
                        {isFailed && (
                          <div>
                            <span className="badge dismissed" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <XCircle size={12} /> ส่งไม่สำเร็จ
                            </span>
                            {row.lastErrorCode && (
                              <small style={{ display: 'block', fontSize: 10, color: '#dc2626', marginTop: 2, fontFamily: 'monospace' }}>
                                {row.lastErrorCode}
                              </small>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Attempts */}
                      <td style={{ textAlign: 'center', fontFamily: 'monospace', color: '#64748b' }}>
                        {row.attempts || 0}
                      </td>

                      {/* Actions */}
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedRow(row);
                            }}
                            title="ดูรายละเอียดเชิงลึก"
                            style={{ padding: '6px 10px' }}
                          >
                            <Eye size={14} />
                          </button>

                          {row.kind === 'verify_email' && !row.emailVerified && (
                            <button
                              type="button"
                              className="primary"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleResend(row);
                              }}
                              disabled={resendingId === row.id || busy}
                              title="ส่งอีเมลยืนยันตัวตนซ้ำอีกครั้ง"
                              style={{ padding: '6px 10px', fontSize: 12 }}
                            >
                              <Send size={12} className={resendingId === row.id ? 'animate-spin' : ''} />
                              ส่งซ้ำ
                            </button>
                          )}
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
            แสดง {rows.length > 0 ? page * pageSize + 1 : 0} ถึง {Math.min((page + 1) * pageSize, total)} จากทั้งหมด {total.toLocaleString()} รายการ
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              disabled={page <= 0 || loading}
              onClick={() => fetchEmailLogs(page - 1)}
              style={{ padding: '4px 10px', fontSize: 12 }}
            >
              ย้อนกลับ
            </button>
            <span>
              หน้า {page + 1} จาก {maxPages}
            </span>
            <button
              type="button"
              disabled={page + 1 >= maxPages || loading}
              onClick={() => fetchEmailLogs(page + 1)}
              style={{ padding: '4px 10px', fontSize: 12 }}
            >
              ถัดไป
            </button>
          </div>
        </div>
      </section>

      {/* Detail Modal (Using shadcn / admin.css .user-modal-backdrop & .user-modal) */}
      {selectedRow && (
        <div
          className="user-modal-backdrop"
          onClick={() => setSelectedRow(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="user-modal"
            style={{ maxWidth: 620 }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="user-modal-header">
              <div className="user-modal-identity">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      backgroundColor: '#eff6ff',
                      color: '#2563eb',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Mail size={20} />
                  </div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0f172a' }}>
                      รายละเอียดรายการส่งอีเมล
                    </h2>
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>
                      ตรวจสอบบันทึกการจัดส่งและประวัติข้อผิดพลาด
                    </p>
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="user-modal-close"
                onClick={() => setSelectedRow(null)}
                aria-label="ปิดหน้าต่าง"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body with Definition List */}
            <div className="user-modal-body" style={{ padding: '20px 24px' }}>
              <dl className="modal-profile-dl">
                <div className="modal-profile-row">
                  <dt>อีเมลผู้รับ</dt>
                  <dd style={{ fontWeight: 600, color: '#0f172a', fontSize: 14 }}>
                    {selectedRow.email || '—'}
                  </dd>
                </div>

                <div className="modal-profile-row">
                  <dt>ประเภทอีเมล</dt>
                  <dd>
                    <span className="badge" style={{ fontSize: 12 }}>
                      {KIND_MAP[selectedRow.kind]?.label || selectedRow.kind || '—'}
                    </span>
                  </dd>
                </div>

                <div className="modal-profile-row">
                  <dt>สถานะการส่ง</dt>
                  <dd>
                    <span
                      className={`badge ${
                        selectedRow.status === 'delivered'
                          ? 'resolved'
                          : selectedRow.status === 'pending'
                          ? 'pending'
                          : 'dismissed'
                      }`}
                      style={{ fontSize: 12 }}
                    >
                      {selectedRow.status === 'delivered'
                        ? 'ส่งสำเร็จ (Delivered)'
                        : selectedRow.status === 'pending'
                        ? 'รอในคิว (Pending)'
                        : 'ล้มเหลว (Failed)'}
                    </span>
                  </dd>
                </div>

                <div className="modal-profile-row">
                  <dt>สถานะการยืนยันบัญชี</dt>
                  <dd>
                    {selectedRow.emailVerified ? (
                      <span
                        style={{
                          color: '#16a34a',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <ShieldCheck size={14} /> ยืนยันอีเมลเรียบร้อยแล้ว
                      </span>
                    ) : (
                      <span
                        style={{
                          color: '#d97706',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <Clock size={14} /> บัญชียังไม่ได้ยืนยันอีเมล
                      </span>
                    )}
                  </dd>
                </div>

                <div className="modal-profile-row">
                  <dt>เวลาที่สร้างคำขอ</dt>
                  <dd style={{ fontFamily: 'monospace' }}>{formatDate(selectedRow.createdAt)}</dd>
                </div>

                <div className="modal-profile-row">
                  <dt>เวลาส่งสำเร็จ</dt>
                  <dd style={{ fontFamily: 'monospace' }}>{formatDate(selectedRow.deliveredAt)}</dd>
                </div>

                <div className="modal-profile-row">
                  <dt>จำนวนครั้งที่พยายาม</dt>
                  <dd style={{ fontFamily: 'monospace' }}>{selectedRow.attempts || 0} ครั้ง</dd>
                </div>

                {selectedRow.lastErrorCode && (
                  <div className="modal-profile-row">
                    <dt>รหัสข้อผิดพลาด</dt>
                    <dd style={{ color: '#dc2626', fontFamily: 'monospace', fontWeight: 600 }}>
                      {selectedRow.lastErrorCode}
                    </dd>
                  </div>
                )}

                <div className="modal-profile-row">
                  <dt>Outbox ID</dt>
                  <dd style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <code style={{ fontSize: 11, background: '#e2e8f0', padding: '2px 6px', borderRadius: 4 }}>
                      {selectedRow.id}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(selectedRow.id, 'outboxId')}
                      style={{ padding: '2px 6px', fontSize: 11 }}
                    >
                      {copiedKey === 'outboxId' ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                      {copiedKey === 'outboxId' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                    </button>
                  </dd>
                </div>

                <div className="modal-profile-row">
                  <dt>User ID</dt>
                  <dd style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <code style={{ fontSize: 11, background: '#e2e8f0', padding: '2px 6px', borderRadius: 4 }}>
                      {selectedRow.userId || '—'}
                    </code>
                    {selectedRow.userId && (
                      <button
                        type="button"
                        onClick={() => handleCopy(selectedRow.userId, 'userId')}
                        style={{ padding: '2px 6px', fontSize: 11 }}
                      >
                        {copiedKey === 'userId' ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                        {copiedKey === 'userId' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                      </button>
                    )}
                  </dd>
                </div>
              </dl>

              <div
                style={{
                  marginTop: 24,
                  paddingTop: 16,
                  borderTop: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 10,
                }}
              >
                {selectedRow.kind === 'verify_email' && !selectedRow.emailVerified && (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      void handleResend(selectedRow);
                      setSelectedRow(null);
                    }}
                  >
                    <Send size={13} />
                    ส่งอีเมลยืนยันซ้ำตอนนี้
                  </button>
                )}

                <button type="button" onClick={() => setSelectedRow(null)}>
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
