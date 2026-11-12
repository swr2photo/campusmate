import React, { useEffect, useState, useMemo } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Shield,
  Clock,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Eye,
  User as UserIcon,
  ChevronRight,
  ExternalLink,
  Camera,
  Image as ImageIcon,
  Sparkles,
  HelpCircle,
  X,
  FileText,
} from 'lucide-react';

type Row = Record<string, any>;

interface Props {
  api: (op: string, data?: Row) => Promise<Row>;
  busy: boolean;
  refreshKey?: number;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  onSelectUser?: (uid: string) => void;
}

const date = (value: any) =>
  value
    ? new Date(value).toLocaleString('th-TH', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Bangkok',
      })
    : '—';

export function AdminIdentityReviews({
  api,
  busy: parentBusy,
  refreshKey = 0,
  onNotice,
  onError,
  onSelectUser,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [reviews, setReviews] = useState<Row[]>([]);
  const [alternatives, setAlternatives] = useState<Row[]>([]);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'reviews' | 'alternatives'>('reviews');

  // Inspection modal state
  const [selectedReview, setSelectedReview] = useState<Row | null>(null);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceData, setEvidenceData] = useState<{
    reference?: { mimeType: string; base64: string };
    live?: { mimeType: string; base64: string };
  } | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api('identityReviews');
      setReviews(Array.isArray(res?.reviews) ? res.reviews : []);
      setAlternatives(Array.isArray(res?.alternatives) ? res.alternatives : []);
    } catch (err: any) {
      onError(err?.message || 'ไม่สามารถโหลดคิวตรวจทานใบหน้าได้');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [refreshKey]);

  const openEvidence = async (review: Row) => {
    setSelectedReview(review);
    setReviewNote('');
    setEvidenceData(null);
    setEvidenceLoading(true);
    try {
      const res = await api('identityReviewEvidence', { attemptId: review.attemptId });
      setEvidenceData({
        reference: res?.reference,
        live: res?.live,
      });
    } catch (err: any) {
      onError(err?.message || 'ไม่สามารถโหลดภาพหลักฐานการยืนยันใบหน้าได้');
    } finally {
      setEvidenceLoading(false);
    }
  };

  const handleDecision = async (decision: 'APPROVE' | 'REJECT') => {
    if (!selectedReview) return;
    const actionLabel = decision === 'APPROVE' ? 'อนุมัติการยืนยันใบหน้า' : 'ปฏิเสธคำขอ';
    const confirmMsg = decision === 'APPROVE'
      ? `ยืนยันการอนุมัติตรายืนยันใบหน้า (Face Verified) ให้กับ ${selectedReview.name || selectedReview.email || selectedReview.userId} หรือไม่?`
      : `ยืนยันการปฏิเสธคำขอยืนยันใบหน้าของ ${selectedReview.name || selectedReview.email || selectedReview.userId} หรือไม่?`;

    if (!window.confirm(confirmMsg)) return;

    setActionBusy(true);
    try {
      await api('identityReviewDecision', {
        attemptId: selectedReview.attemptId,
        decision,
        note: reviewNote,
      });
      onNotice(`${actionLabel}เรียบร้อยแล้ว`);
      setSelectedReview(null);
      setEvidenceData(null);
      await loadData();
    } catch (err: any) {
      onError(err?.message || `${actionLabel}ไม่สำเร็จ`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleAlternativeDecision = async (reqId: string, decision: 'RESOLVE' | 'DECLINE') => {
    const actionLabel = decision === 'RESOLVE' ? 'รับทราบ/อนุมัติคำขอ' : 'ปฏิเสธคำขอ';
    if (!window.confirm(`ยืนยันการ${actionLabel}คำขอกรณีพิเศษนี้หรือไม่?`)) return;
    try {
      await api('identityAlternativeDecision', {
        requestId: reqId,
        decision,
      });
      onNotice(`${actionLabel}เรียบร้อยแล้ว`);
      await loadData();
    } catch (err: any) {
      onError(err?.message || `${actionLabel}ไม่สำเร็จ`);
    }
  };

  const filteredReviews = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return reviews;
    return reviews.filter(
      (r) =>
        String(r.name || '').toLowerCase().includes(q) ||
        String(r.email || '').toLowerCase().includes(q) ||
        String(r.studentId || '').toLowerCase().includes(q) ||
        String(r.userId || '').toLowerCase().includes(q) ||
        String(r.attemptId || '').toLowerCase().includes(q)
    );
  }, [reviews, query]);

  return (
    <div className="panel" style={{ padding: '24px 28px' }}>
      {/* Header */}
      <div className="panel-heading" style={{ marginBottom: 20 }}>
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 0 }}>
            <ShieldCheck size={24} color="#059669" />
            คิวตรวจทานใบหน้า (Identity Reviews)
            <span className="count" style={{ background: '#ecfdf5', color: '#059669', borderColor: '#a7f3d0' }}>
              {reviews.length}
            </span>
          </h2>
          <p className="small muted" style={{ marginTop: 4 }}>
            ตรวจสอบภาพถ่ายใบหน้าจริงจากการสแกน (AWS Face Liveness) เปรียบเทียบกับภาพโปรไฟล์อ้างอิงเพื่ออนุมัติตรายืนยันตัวตน
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            onClick={() => void loadData()}
            disabled={loading || parentBusy}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            รีเฟรชข้อมูล
          </button>
        </div>
      </div>

      {/* Tabs & Search Filter */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className={tab === 'reviews' ? 'primary' : ''}
            onClick={() => setTab('reviews')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Camera size={15} /> คำขอตรวจทานภาพสแกน ({reviews.length})
          </button>
          <button
            className={tab === 'alternatives' ? 'primary' : ''}
            onClick={() => setTab('alternatives')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <HelpCircle size={15} /> คำขอกรณีพิเศษ ({alternatives.length})
          </button>
        </div>

        {tab === 'reviews' && (
          <div className="input-icon" style={{ minWidth: 280, maxWidth: 380, width: '100%' }}>
            <Search size={16} />
            <input
              placeholder="ค้นหาชื่อ อีเมล รหัสนักศึกษา หรือ UID"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}
      </div>

      {/* Reviews Tab Content */}
      {tab === 'reviews' && (
        <>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: '#64748b' }}>
              <div role="status" aria-busy="true" className="cm-skeleton-stack"><span className="sr-only">กำลังโหลดรายการคำขอตรวจทาน</span><span className="cm-skeleton" /><span className="cm-skeleton" /><span className="cm-skeleton" /><span className="cm-skeleton" /></div>
            </div>
          ) : filteredReviews.length > 0 ? (
            <div className="table-scroll" style={{ border: '1px solid #e2e8f0', borderRadius: 10 }}>
              <table>
                <thead>
                  <tr>
                    <th>ผู้ใช้งาน</th>
                    <th>คณะ / รหัสนักศึกษา</th>
                    <th>เวลาส่งคำขอ</th>
                    <th>โหมดการสแกน</th>
                    <th>สถานะหลักฐาน</th>
                    <th style={{ textAlign: 'right' }}>การดำเนินการ</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredReviews.map((r) => (
                    <tr key={r.attemptId}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {r.avatarUrl ? (
                            <img
                              src={r.avatarUrl}
                              alt=""
                              style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover', border: '1px solid #cbd5e1' }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 38,
                                height: 38,
                                borderRadius: '50%',
                                background: '#f1f5f9',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: '#94a3b8',
                              }}
                            >
                              <UserIcon size={20} />
                            </div>
                          )}
                          <div>
                            <strong style={{ fontSize: 13, color: '#0f172a' }}>{r.name || 'ยังไม่ระบุชื่อ'}</strong>
                            <div style={{ fontSize: 12, color: '#64748b' }}>{r.email || r.userId}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div><strong>{r.faculty || '—'}</strong></div>
                        <small style={{ color: '#64748b' }}>{r.studentId ? `🆔 ${r.studentId}` : '—'}</small>
                      </td>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                        {date(r.createdAt)}
                      </td>
                      <td>
                        <span
                          className="badge"
                          style={{
                            fontSize: 11,
                            padding: '3px 8px',
                            background: '#f8fafc',
                            color: '#475569',
                            border: '1px solid #e2e8f0',
                          }}
                        >
                          {r.challenge === 'FACE_MOVEMENT_AND_LIGHT'
                            ? 'สแกนแสง & หันหน้า'
                            : r.challenge === 'FACE_MOVEMENT'
                            ? 'หันหน้าอย่างเดียว'
                            : r.challenge}
                        </span>
                      </td>
                      <td>
                        {r.hasEvidence ? (
                          <span
                            className="badge resolved"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}
                          >
                            <CheckCircle2 size={12} /> ภาพพร้อมตรวจ
                          </span>
                        ) : (
                          <span
                            className="badge dismissed"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}
                          >
                            <AlertTriangle size={12} /> ไม่มีภาพ
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          {onSelectUser && (
                            <button
                              onClick={() => onSelectUser(r.userId)}
                              title="ดูประวัติผู้ใช้เต็ม"
                              style={{ padding: '6px 10px', fontSize: 12 }}
                            >
                              <UserIcon size={14} />
                            </button>
                          )}
                          <button
                            className="primary"
                            onClick={() => void openEvidence(r)}
                            disabled={!r.hasEvidence || parentBusy}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', fontSize: 12 }}
                          >
                            <Eye size={14} /> ตรวจทานภาพ
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '48px 20px', background: '#f8fafc', borderRadius: 12, border: '1px solid #e2e8f0' }}>
              <ShieldCheck size={44} color="#10b981" style={{ margin: '0 auto 12px' }} />
              <h3 style={{ margin: '0 0 6px', fontSize: 16, color: '#0f172a' }}>ไม่มีคำขอตรวจทานใบหน้าที่ค้างอยู่</h3>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                คำขอตรวจทานทั้งหมดได้รับการดำเนินการเรียบร้อยแล้ว
              </p>
            </div>
          )}
        </>
      )}

      {/* Alternatives Tab Content */}
      {tab === 'alternatives' && (
        <>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: '#64748b' }}>
              <div role="status" aria-busy="true" className="cm-skeleton-stack"><span className="sr-only">กำลังโหลดรายการคำขอ</span><span className="cm-skeleton" /><span className="cm-skeleton" /><span className="cm-skeleton" /><span className="cm-skeleton" /></div>
            </div>
          ) : alternatives.length > 0 ? (
            <div className="table-scroll" style={{ border: '1px solid #e2e8f0', borderRadius: 10 }}>
              <table>
                <thead>
                  <tr>
                    <th>ผู้ใช้งาน</th>
                    <th>เหตุผลที่ไม่สะดวกสแกนกล้อง</th>
                    <th>รายละเอียดเพิ่มเติม</th>
                    <th>เวลาส่งคำขอ</th>
                    <th style={{ textAlign: 'right' }}>การดำเนินการ</th>
                  </tr>
                </thead>
                <tbody>
                  {alternatives.map((alt) => (
                    <tr key={alt.id}>
                      <td>
                        <strong>{alt.name || alt.email || alt.userId}</strong>
                        {alt.studentId && <div style={{ fontSize: 12, color: '#64748b' }}>รหัส: {alt.studentId}</div>}
                      </td>
                      <td>
                        <span className="badge pending">
                          {alt.reason === 'PHOTOSENSITIVITY'
                            ? 'อาการแพ้แสงไฟกะพริบ'
                            : alt.reason === 'CAMERA_UNAVAILABLE'
                            ? 'อุปกรณ์ไม่มีกล้อง/กล้องเสีย'
                            : alt.reason === 'ACCESSIBILITY'
                            ? 'ความต้องการพิเศษด้านการเข้าถึง'
                            : alt.reason}
                        </span>
                      </td>
                      <td style={{ fontSize: 13, color: '#475569' }}>{alt.note || '—'}</td>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{date(alt.createdAt)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            className="primary"
                            onClick={() => void handleAlternativeDecision(alt.id, 'RESOLVE')}
                            disabled={parentBusy}
                            style={{ fontSize: 12, padding: '6px 12px' }}
                          >
                            รับทราบ/แก้ไขแล้ว
                          </button>
                          <button
                            onClick={() => void handleAlternativeDecision(alt.id, 'DECLINE')}
                            disabled={parentBusy}
                            style={{ fontSize: 12, padding: '6px 12px' }}
                          >
                            ปฏิเสธ
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '48px 20px', background: '#f8fafc', borderRadius: 12, border: '1px solid #e2e8f0' }}>
              <HelpCircle size={44} color="#94a3b8" style={{ margin: '0 auto 12px' }} />
              <h3 style={{ margin: '0 0 6px', fontSize: 16, color: '#0f172a' }}>ไม่มีคำขอกรณีพิเศษในขณะนี้</h3>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                คำขอกรณีพิเศษจากผู้ใช้ที่เข้าถึงกล้องไม่ได้จะแสดงที่นี่
              </p>
            </div>
          )}
        </>
      )}

      {/* Evidence Comparison Modal */}
      {selectedReview && (
        <div className="user-modal-backdrop" onClick={() => !actionBusy && setSelectedReview(null)}>
          <div
            className="user-modal"
            style={{ maxWidth: 840, width: '92%' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="user-modal-header">
              <div>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0, fontSize: 17 }}>
                  <ShieldCheck size={20} color="#059669" />
                  ตรวจทานภาพถ่ายเปรียบเทียบใบหน้า
                </h3>
                <p className="small muted" style={{ margin: '3px 0 0' }}>
                  ผู้ใช้: <strong>{selectedReview.name || selectedReview.email}</strong> (UID: {selectedReview.userId})
                </p>
              </div>
              <button
                className="close-btn"
                onClick={() => setSelectedReview(null)}
                disabled={actionBusy}
                aria-label="ปิดหน้าต่าง"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '20px 24px' }}>
              {evidenceLoading ? (
                <div style={{ textAlign: 'center', padding: '60px 0', color: '#64748b' }}>
                  <div role="status" aria-busy="true" className="cm-skeleton-stack"><span className="sr-only">กำลังดาวน์โหลดภาพหลักฐานที่เข้ารหัส</span><span className="cm-skeleton" /><span className="cm-skeleton" /><span className="cm-skeleton" /></div>
                </div>
              ) : evidenceData ? (
                <>
                  {/* Side-by-side Comparison Photos */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                      gap: 20,
                      marginBottom: 20,
                    }}
                  >
                    {/* Reference Photo Card */}
                    <div
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: 12,
                        padding: 16,
                        textAlign: 'center',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 10 }}>
                        <ImageIcon size={16} color="#2563eb" />
                        <strong style={{ fontSize: 14, color: '#1e293b' }}>1. ภาพโปรไฟล์อ้างอิง (Pinned Avatar)</strong>
                      </div>
                      {evidenceData.reference ? (
                        <div style={{ borderRadius: 8, overflow: 'hidden', border: '1px solid #e2e8f0', background: '#000', display: 'inline-block' }}>
                          <img
                            src={`data:${evidenceData.reference.mimeType};base64,${evidenceData.reference.base64}`}
                            alt="Reference Profile"
                            style={{ display: 'block', maxWidth: '100%', maxHeight: 320, objectFit: 'contain' }}
                          />
                        </div>
                      ) : (
                        <div style={{ padding: '40px 0', color: '#94a3b8' }}>ไม่พบภาพอ้างอิง</div>
                      )}
                      <div style={{ fontSize: 11, color: '#64748b', marginTop: 8 }}>
                        ภาพที่ผู้ใช้ตั้งเป็นภาพโปรไฟล์หลักตอนเริ่มขอสแกน
                      </div>
                    </div>

                    {/* Live AWS Liveness Frame Card */}
                    <div
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: 12,
                        padding: 16,
                        textAlign: 'center',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 10 }}>
                        <Camera size={16} color="#059669" />
                        <strong style={{ fontSize: 14, color: '#1e293b' }}>2. ภาพสแกนสด (AWS Face Liveness)</strong>
                      </div>
                      {evidenceData.live ? (
                        <div style={{ borderRadius: 8, overflow: 'hidden', border: '1px solid #e2e8f0', background: '#000', display: 'inline-block' }}>
                          <img
                            src={`data:${evidenceData.live.mimeType};base64,${evidenceData.live.base64}`}
                            alt="Live AWS Face Liveness Frame"
                            style={{ display: 'block', maxWidth: '100%', maxHeight: 320, objectFit: 'contain' }}
                          />
                        </div>
                      ) : (
                        <div style={{ padding: '40px 0', color: '#94a3b8' }}>ไม่พบภาพสแกนสดจากระบบ</div>
                      )}
                      <div style={{ fontSize: 11, color: '#64748b', marginTop: 8 }}>
                        เฟรมภาพสดที่ระบบแคปเจอร์ขณะตรวจจับการเคลื่อนไหวของใบหน้าจริง
                      </div>
                    </div>
                  </div>

                  {/* Verification Metadata Box */}
                  <div
                    style={{
                      background: '#f1f5f9',
                      borderRadius: 8,
                      padding: '12px 16px',
                      fontSize: 12,
                      color: '#475569',
                      marginBottom: 16,
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 16,
                    }}
                  >
                    <div><strong>Attempt ID:</strong> <code>{selectedReview.attemptId}</code></div>
                    <div><strong>เวลาส่งคำขอ:</strong> {date(selectedReview.createdAt)}</div>
                    <div><strong>การทดสอบ:</strong> {selectedReview.challenge}</div>
                  </div>

                  {/* Review Note */}
                  <label style={{ display: 'block', marginBottom: 18 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#1e293b' }}>
                      บันทึก / เหตุผลการพิจารณา (ระบุหรือไม่ก็ได้):
                    </span>
                    <textarea
                      maxLength={500}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder="เช่น ใบหน้าตรงกับรูปโปรไฟล์ชัดเจน หรือ แสงมืดเกินไปจนไม่สามารถยืนยันตัวตนได้"
                      style={{ marginTop: 6, minHeight: 65 }}
                    />
                  </label>

                  {/* Modal Actions */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      onClick={() => setSelectedReview(null)}
                      disabled={actionBusy}
                    >
                      ยกเลิก / ปิดหน้าต่าง
                    </button>
                    <button
                      className="danger"
                      onClick={() => void handleDecision('REJECT')}
                      disabled={actionBusy}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                      <XCircle size={16} /> ปฏิเสธคำขอ (ไม่ผ่าน)
                    </button>
                    <button
                      className="primary"
                      onClick={() => void handleDecision('APPROVE')}
                      disabled={actionBusy || !evidenceData.reference}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#059669', borderColor: '#059669' }}
                    >
                      <CheckCircle2 size={16} /> อนุมัติการยืนยันใบหน้า (ผ่าน)
                    </button>
                  </div>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px 0', color: '#dc2626' }}>
                  ไม่สามารถเปิดดูภาพหลักฐานได้
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
