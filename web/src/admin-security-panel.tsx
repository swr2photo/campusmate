import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Edit3,
  Fingerprint,
  KeyRound,
  LoaderCircle,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { QrCodeSvg } from './components/QrCodeSvg';
import type { AdminMfaActionState } from './lib/admin-auth';
import { rustAdmin, type MfaStatusResponse, type TotpSetupResponse } from './lib/rust-admin';

function formatThaiDate(iso: string | null | undefined) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('th-TH', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Bangkok',
    });
  } catch {
    return iso;
  }
}

export function AdminSecurityPanel({
  busy,
  onNotice,
  onError,
}: {
  busy: boolean;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [status, setStatus] = useState<MfaStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [actionState, setActionState] = useState<AdminMfaActionState | null>(null);

  const [password, setPassword] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');

  const [totpSetup, setTotpSetup] = useState<TotpSetupResponse | null>(null);
  const [totpConfirmCode, setTotpConfirmCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);

  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  // Action fallback inputs (for disable ceremony via TOTP or recovery code)
  const [disableTotpCode, setDisableTotpCode] = useState('');
  const [disableRecoveryCode, setDisableRecoveryCode] = useState('');
  const [actionNow, setActionNow] = useState(() => Date.now());

  async function refreshStatus() {
    setLoading(true);
    try {
      const next = await rustAdmin.getMfaStatus();
      setStatus(next);
    } catch (err: any) {
      onError(err?.message || 'โหลดข้อมูลความปลอดภัยไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshStatus();
    return rustAdmin.subscribeMfaAction(setActionState);
  }, []);

  useEffect(() => {
    if (!actionState) {
      setDisableTotpCode('');
      setDisableRecoveryCode('');
      return;
    }
    setActionNow(Date.now());
    const timer = window.setInterval(() => setActionNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [!!actionState]);

  async function runAction(fn: () => Promise<void>) {
    setWorking(true);
    onError('');
    try {
      await fn();
    } catch (err: any) {
      onError(err?.message || 'ดำเนินการไม่สำเร็จ');
    } finally {
      setWorking(false);
    }
  }

  async function handleEnrollOrAdd(mode?: 'hybrid') {
    const label = newLabel.trim();
    const pwd = password;
    await runAction(async () => {
      const result = status?.enabled
        ? await rustAdmin.addMfaPasskey({ password: pwd, label, mode })
        : await rustAdmin.startMfaEnroll({ password: pwd, label, mode });
      setPassword('');
      setNewLabel('');
      if (Array.isArray(result?.recoveryCodes) && result.recoveryCodes.length > 0) {
        setRecoveryCodes(result.recoveryCodes);
      }
      await refreshStatus();
      onNotice(status?.enabled ? 'เพิ่ม Passkey ใหม่เรียบร้อยแล้ว' : 'เปิดการยืนยันสองชั้นเรียบร้อยแล้ว');
    });
  }

  async function handleRemovePasskey(credentialId: string, label: string) {
    if (!window.confirm(`ต้องการลบ Passkey "${label || 'Passkey'}" ออกจากบัญชีแอดมินหรือไม่?`)) return;
    await runAction(async () => {
      await rustAdmin.removeMfaPasskey(credentialId, password);
      setPassword('');
      await refreshStatus();
      onNotice('ลบ Passkey เรียบร้อยแล้ว');
    });
  }

  async function handleRenamePasskey(credentialId: string) {
    const clean = editingLabel.trim();
    if (!clean) return;
    await runAction(async () => {
      await rustAdmin.renameMfaPasskey(credentialId, clean);
      setEditingId(null);
      setEditingLabel('');
      await refreshStatus();
      onNotice('เปลี่ยนชื่ออุปกรณ์ Passkey แล้ว');
    });
  }

  async function handleStartTotpSetup() {
    await runAction(async () => {
      const res = await rustAdmin.setupTotp(password);
      setPassword('');
      setTotpSetup(res);
      setTotpConfirmCode('');
    });
  }

  async function handleConfirmTotp() {
    const clean = totpConfirmCode.replace(/\D/g, '');
    if (clean.length !== 6) return;
    await runAction(async () => {
      const res = await rustAdmin.confirmTotp(clean);
      setTotpSetup(null);
      setTotpConfirmCode('');
      if (Array.isArray(res?.recoveryCodes) && res.recoveryCodes.length > 0) {
        setRecoveryCodes(res.recoveryCodes);
      }
      await refreshStatus();
      onNotice('เปิดใช้งานแอป Authenticator เรียบร้อยแล้ว');
    });
  }

  async function handleDisableTotp() {
    if (!window.confirm('ต้องการปิดการยืนยันด้วยแอป Authenticator หรือไม่?')) return;
    await runAction(async () => {
      await rustAdmin.disableTotp(password);
      setPassword('');
      await refreshStatus();
      onNotice('ปิดการใช้แอป Authenticator แล้ว');
    });
  }

  async function handleRegenerateCodes() {
    if (!window.confirm('การสร้างรหัสสำรองชุดใหม่จะยกเลิกชุดเก่าทั้งหมด ต้องการดำเนินการต่อหรือไม่?')) return;
    await runAction(async () => {
      const res = await rustAdmin.regenerateRecoveryCodes(password);
      setPassword('');
      setRecoveryCodes(res.recoveryCodes);
      await refreshStatus();
      onNotice('สร้างรหัสสำรอง 10 ชุดใหม่แล้ว กรุณาเก็บไว้ในที่ปลอดภัย');
    });
  }

  async function handleDisableAllMfa() {
    if (!window.confirm('ต้องการปิดการยืนยันสองชั้นทั้งหมดสำหรับบัญชีแอดมินหรือไม่?')) return;
    await runAction(async () => {
      await rustAdmin.disableMfa();
      setPassword('');
      setRecoveryCodes(null);
      setTotpSetup(null);
      await refreshStatus();
      onNotice('ปิดการยืนยันสองชั้นทั้งหมดแล้ว');
    });
  }

  const locked = busy || working;

  return (
    <section className="panel mfa-security-panel">
      <div className="panel-heading">
        <div>
          <h2>ความปลอดภัยและการยืนยันสองชั้น (2FA)</h2>
          <p className="muted">
            จัดการ Passkey หลายอุปกรณ์ การสแกน QR ข้ามอุปกรณ์ แอป Authenticator และรหัสสำรองสำหรับบัญชีแอดมินนี้
          </p>
        </div>
        <button type="button" disabled={loading || locked} onClick={() => void refreshStatus()}>
          <RefreshCw size={15} className={loading ? 'spin' : ''} /> รีเฟรชสถานะ 2FA
        </button>
      </div>

      {loading && !status ? (
        <div role="status" aria-busy="true" className="cm-skeleton-stack"><span className="sr-only">กำลังโหลดสถานะความปลอดภัย…</span><span className="cm-skeleton" /><span className="cm-skeleton" /><span className="cm-skeleton" /></div>
      ) : status ? (
        <>
          <div className="mfa-status-strip">
            <div className="mfa-status-item">
              <span className="small muted">สถานะ 2FA</span>
              <span className={`badge ${status.enabled ? 'resolved' : 'pending'}`}>
                {status.enabled ? 'เปิดใช้งานอยู่' : 'ยังไม่ได้เปิด'}
              </span>
            </div>
            <div className="mfa-status-item">
              <span className="small muted">Passkey ที่ใช้งานได้</span>
              <strong>{status.usableCredentialCount} / 10</strong>
            </div>
            <div className="mfa-status-item">
              <span className="small muted">Authenticator App</span>
              <strong>{status.totpEnabled ? 'เปิดใช้งานอยู่' : 'ยังไม่ได้ตั้งค่า'}</strong>
            </div>
            <div className="mfa-status-item">
              <span className="small muted">รหัสสำรองคงเหลือ</span>
              <strong>{status.recoveryCodesRemaining} ชุด</strong>
            </div>
          </div>

          {(status.needsReenrollment || status.passkeyNeedsReenrollment) && (
            <div className="mfa-warning-banner" role="alert">
              <AlertTriangle size={18} />
              <div>
                <strong>
                  {status.needsReenrollment
                    ? 'Passkey เดิมผูกกับโดเมนเก่าและยังไม่มีตัวสำรองอื่น'
                    : 'พบ Passkey บางชุดที่ผูกกับโดเมนเดิม'}
                </strong>
                <p className="small muted" style={{ margin: '2px 0 0' }}>
                  แนะนำให้เพิ่ม Passkey ใหม่บนอุปกรณ์นี้ หรือเพิ่มแอป Authenticator สำรองไว้เพื่อความสะดวกในการเข้าสู่ระบบ
                </p>
              </div>
            </div>
          )}

          {actionState && (() => {
            const actionBlocked = actionState.busy || actionState.popupOpen;
            const showPasskeyButtons = actionState.kind !== 'disable' || actionState.methods?.passkey !== false;
            const showAppButton = actionState.kind === 'disable' && actionState.methods?.appApproval !== false;
            const actionSecondsLeft = Math.max(0, Math.ceil((actionState.expiresAt - actionNow) / 1000));
            return (
              <div className="mfa-action-card" role="region" aria-label="กำลังรอยืนยันคำสั่ง 2FA">
                <div className="mfa-action-head">
                  <ShieldCheck size={20} />
                  <strong>
                    {actionState.kind === 'enroll'
                      ? 'กำลังเปิดใช้งาน Passkey'
                      : actionState.kind === 'add_passkey'
                      ? 'กำลังเพิ่ม Passkey ใหม่'
                      : 'ยืนยันเพื่อปิดการยืนยันสองชั้น'}
                  </strong>
                  <span role="timer" className="small muted" style={{ marginLeft: 'auto' }}>
                    เหลือ {Math.floor(actionSecondsLeft / 60)}:{String(actionSecondsLeft % 60).padStart(2, '0')}
                  </span>
                </div>
                {actionState.error ? (
                  <p role="alert" className="error" style={{ margin: '8px 0' }}>
                    {actionState.error}
                  </p>
                ) : null}
                {actionState.popupOpen ? (
                  <p role="status" className="admin-mfa-waiting">
                    กำลังรอผลจากหน้าต่างยืนยัน หากต้องการใช้วิธีอื่นในหน้านี้ กรุณาปิดหน้าต่างยืนยันก่อน
                  </p>
                ) : null}
                {actionState.approvalStatus === 'pending' && actionState.approvalMessage ? (
                  <p role="status" className="admin-mfa-waiting">
                    {actionState.approvalMessage}
                  </p>
                ) : null}
                <div className="mfa-btn-row">
                  {showPasskeyButtons && (
                    <>
                      <button
                        type="button"
                        className="primary"
                        disabled={actionState.busy}
                        onClick={() => rustAdmin.openMfaActionPopup()}
                      >
                        {actionState.busy ? (
                          <LoaderCircle size={15} className="spin" />
                        ) : (
                          <Fingerprint size={15} />
                        )}
                        {actionState.popupOpen ? 'กลับไปหน้าต่างยืนยัน' : 'เปิดหน้าต่างยืนยัน'}
                      </button>
                      <button
                        type="button"
                        disabled={actionState.busy}
                        onClick={() => rustAdmin.openMfaActionPopup('hybrid')}
                      >
                        <QrCode size={15} />
                        ใช้มือถือสแกน QR
                      </button>
                    </>
                  )}
                  {showAppButton && (
                    <button
                      type="button"
                      disabled={actionBlocked}
                      onClick={() => void rustAdmin.requestActionAppApproval()}
                    >
                      <Smartphone size={15} />
                      อนุมัติผ่านแอป CampusMate
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => rustAdmin.cancelMfaAction()}
                  >
                    ยกเลิก
                  </button>
                </div>

                {actionState.kind === 'disable' && (
                  <div className="mfa-action-fallbacks">
                    {actionState.methods?.totp && (
                      <form
                        className="mfa-inline-form"
                        onSubmit={e => {
                          e.preventDefault();
                          if (actionBlocked || disableTotpCode.replace(/\D/g, '').length !== 6) return;
                          const clean = disableTotpCode;
                          setDisableTotpCode('');
                          void rustAdmin.verifyActionTotp(clean);
                        }}
                      >
                        <input
                          aria-label="รหัส 6 หลัก Authenticator เพื่อปิด 2FA"
                          placeholder="รหัส 6 หลักจาก Authenticator"
                          inputMode="numeric"
                          maxLength={8}
                          value={disableTotpCode}
                          disabled={actionBlocked}
                          onChange={e => setDisableTotpCode(e.target.value)}
                        />
                        <button type="submit" disabled={actionBlocked || disableTotpCode.replace(/\D/g, '').length !== 6}>
                          ยืนยันรหัส 6 หลัก
                        </button>
                      </form>
                    )}
                    <form
                      className="mfa-inline-form"
                      onSubmit={e => {
                        e.preventDefault();
                        if (actionBlocked || !disableRecoveryCode.trim()) return;
                        const clean = disableRecoveryCode;
                        setDisableRecoveryCode('');
                        void rustAdmin.recoverMfaAction(clean);
                      }}
                    >
                      <input
                        aria-label="รหัสกู้คืนเพื่อปิด 2FA"
                        placeholder="หรือใช้รหัสกู้คืนหนึ่งชุด"
                        value={disableRecoveryCode}
                        disabled={actionBlocked}
                        onChange={e => setDisableRecoveryCode(e.target.value)}
                      />
                      <button type="submit" disabled={actionBlocked || !disableRecoveryCode.trim()}>
                        ใช้รหัสกู้คืน
                      </button>
                    </form>
                  </div>
                )}
              </div>
            );
          })()}

          {recoveryCodes && recoveryCodes.length > 0 && (
            <div className="mfa-recovery-box" role="region" aria-label="รหัสสำรองชุดใหม่">
              <div className="mfa-recovery-head">
                <div>
                  <strong>รหัสสำรองสำหรับเข้าสู่ระบบ (ใช้ได้ชุดละ 1 ครั้ง)</strong>
                  <p className="small muted" style={{ margin: '2px 0 0' }}>
                    บันทึกรหัสทั้ง 10 ชุดนี้ไว้ในที่ปลอดภัย ระบบจะแสดงให้เห็นเพียงครั้งนี้ครั้งเดียว
                  </p>
                </div>
                <div className="mfa-btn-row">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(recoveryCodes.join('\n'));
                        setCopiedCodes(true);
                        setTimeout(() => setCopiedCodes(false), 2000);
                      } catch {}
                    }}
                  >
                    {copiedCodes ? <Check size={14} /> : <Copy size={14} />}
                    {copiedCodes ? 'คัดลอกแล้ว' : 'คัดลอกทั้งหมด'}
                  </button>
                  <button type="button" onClick={() => setRecoveryCodes(null)}>
                    ปิดกล่องนี้
                  </button>
                </div>
              </div>
              <div className="mfa-codes-grid">
                {recoveryCodes.map(c => (
                  <code key={c}>{c}</code>
                ))}
              </div>
            </div>
          )}

          <div className="mfa-password-row">
            <label style={{ margin: 0, flex: '1 1 260px' }}>
              รหัสผ่านบัญชี (จำเป็นหากเข้าสู่ระบบเกิน 5 นาที)
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="ใส่รหัสผ่านก่อนเพิ่ม/ลบ Passkey, ตั้งค่า Authenticator หรือขอรหัสใหม่"
              />
            </label>
          </div>

          <div className="two-columns mfa-sections-grid">
            {/* Passkeys card */}
            <div className="mfa-subcard">
              <div className="mfa-subcard-head">
                <Fingerprint size={18} />
                <div>
                  <h3>Passkey ที่ลงทะเบียน ({status.credentials.length}/10)</h3>
                  <p className="small muted" style={{ margin: 0 }}>
                    รองรับทั้งอุปกรณ์นี้ และการสแกน QR ข้ามอุปกรณ์จากมือถือหรือแท็บเล็ต
                  </p>
                </div>
              </div>

              {status.credentials.length === 0 ? (
                <p className="small muted">ยังไม่มี Passkey ในบัญชีนี้</p>
              ) : (
                <ul className="mfa-cred-list">
                  {status.credentials.map(cred => {
                    const isEditing = editingId === cred.id;
                    const cannotRemove = status.usableCredentialCount <= 1 && !status.totpEnabled;
                    return (
                      <li key={cred.id} className="mfa-cred-item">
                        <div className="mfa-cred-main">
                          {isEditing ? (
                            <div className="mfa-inline-form" style={{ marginBottom: 6 }}>
                              <input
                                value={editingLabel}
                                maxLength={80}
                                onChange={e => setEditingLabel(e.target.value)}
                                aria-label="ชื่ออุปกรณ์ Passkey ใหม่"
                              />
                              <button
                                type="button"
                                className="primary"
                                disabled={locked || !editingLabel.trim()}
                                onClick={() => void handleRenamePasskey(cred.id)}
                              >
                                บันทึก
                              </button>
                              <button type="button" onClick={() => setEditingId(null)}>
                                ยกเลิก
                              </button>
                            </div>
                          ) : (
                            <div className="mfa-cred-title">
                              <strong>{cred.label || 'Passkey'}</strong>
                              <span className={`badge ${cred.currentRp ? 'resolved' : 'pending'}`}>
                                {cred.currentRp ? 'โดเมนปัจจุบัน' : `โดเมนเดิม (${cred.rpId})`}
                              </span>
                              {cred.transports?.includes('hybrid') && (
                                <span className="badge">ข้ามอุปกรณ์</span>
                              )}
                            </div>
                          )}
                          <small className="muted">
                            เพิ่มเมื่อ {formatThaiDate(cred.createdAt)} · ใช้ล่าสุด {formatThaiDate(cred.lastUsedAt)}
                          </small>
                        </div>
                        {!isEditing && (
                          <div className="mfa-cred-actions">
                            <button
                              type="button"
                              title="เปลี่ยนชื่ออุปกรณ์"
                              disabled={locked}
                              onClick={() => {
                                setEditingId(cred.id);
                                setEditingLabel(cred.label || 'Passkey');
                              }}
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              type="button"
                              title={
                                cannotRemove
                                  ? 'ต้องมี Authenticator App หรือ Passkey อื่นเหลืออย่างน้อย 1 วิธี'
                                  : 'ลบ Passkey นี้'
                              }
                              disabled={locked || cannotRemove}
                              onClick={() => void handleRemovePasskey(cred.id, cred.label)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="mfa-add-box">
                <label style={{ margin: '0 0 8px' }}>
                  ชื่อเรียกอุปกรณ์ (ไม่บังคับ)
                  <input
                    value={newLabel}
                    maxLength={80}
                    onChange={e => setNewLabel(e.target.value)}
                    placeholder="เช่น Windows Chrome, MacBook, iPhone"
                  />
                </label>
                <div className="mfa-btn-row">
                  <button
                    type="button"
                    className="primary"
                    disabled={locked || !!actionState || status.credentials.length >= 10}
                    onClick={() => void handleEnrollOrAdd()}
                  >
                    <Plus size={15} />
                    {status.enabled ? 'เพิ่ม Passkey อุปกรณ์นี้' : 'เปิด 2FA ด้วย Passkey นี้'}
                  </button>
                  <button
                    type="button"
                    disabled={locked || !!actionState || status.credentials.length >= 10}
                    onClick={() => void handleEnrollOrAdd('hybrid')}
                  >
                    <QrCode size={15} />
                    สแกน QR เพิ่ม Passkey จากมือถือ
                  </button>
                </div>
              </div>
            </div>

            {/* Authenticator App & Recovery */}
            <div className="mfa-subcard">
              <div className="mfa-subcard-head">
                <Smartphone size={18} />
                <div>
                  <h3>แอป Authenticator (รหัส 6 หลัก)</h3>
                  <p className="small muted" style={{ margin: 0 }}>
                    ใช้ Google Authenticator, Microsoft Authenticator หรือ Apple Passwords สำรองหรือเป็นวิธีหลักได้
                  </p>
                </div>
              </div>

              {totpSetup ? (
                <div className="mfa-totp-setup">
                  <p className="small muted" style={{ marginTop: 0 }}>
                    1. เปิดแอป Authenticator บนมือถือแล้วสแกน QR Code ด้านล่าง หรือคัดลอกรหัสลับไปเพิ่มแบบกรอกเอง
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'center', margin: '12px 0' }}>
                    <QrCodeSvg value={totpSetup.otpauthUrl} size={172} />
                  </div>
                  <div className="mfa-secret-row">
                    <code>{totpSetup.secretBase32}</code>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(totpSetup.secretBase32);
                          setCopiedSecret(true);
                          setTimeout(() => setCopiedSecret(false), 2000);
                        } catch {}
                      }}
                    >
                      {copiedSecret ? <Check size={14} /> : <Copy size={14} />}
                      {copiedSecret ? 'คัดลอกแล้ว' : 'คัดลอกคีย์'}
                    </button>
                  </div>
                  <form
                    className="mfa-inline-form"
                    style={{ marginTop: 12 }}
                    onSubmit={e => {
                      e.preventDefault();
                      void handleConfirmTotp();
                    }}
                  >
                    <input
                      aria-label="กรอกรหัส 6 หลักจากแอป Authenticator"
                      placeholder="2. กรอกรหัส 6 หลักเพื่อยืนยัน"
                      inputMode="numeric"
                      maxLength={8}
                      value={totpConfirmCode}
                      onChange={e => setTotpConfirmCode(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="primary"
                      disabled={locked || totpConfirmCode.replace(/\D/g, '').length !== 6}
                    >
                      ยืนยันเปิดใช้
                    </button>
                    <button type="button" onClick={() => setTotpSetup(null)}>
                      ยกเลิก
                    </button>
                  </form>
                </div>
              ) : status.totpEnabled ? (
                <div className="mfa-totp-active">
                  <p className="small">
                    แอป Authenticator กำลังเปิดใช้งานอยู่ สามารถใช้รหัส 6 หลักในการเข้าสู่ระบบเว็บแอดมินได้ทันที
                  </p>
                  <button
                    type="button"
                    disabled={locked || status.usableCredentialCount === 0}
                    title={
                      status.usableCredentialCount === 0
                        ? 'ต้องมี Passkey อย่างน้อย 1 ชุดจึงจะปิด Authenticator แยกได้'
                        : undefined
                    }
                    onClick={() => void handleDisableTotp()}
                  >
                    <ShieldOff size={15} /> ปิดแอป Authenticator
                  </button>
                  {status.usableCredentialCount === 0 && (
                    <p className="small muted" style={{ marginTop: 8 }}>
                      หมายเหตุ: ยังปิดเฉพาะแอป Authenticator ไม่ได้จนกว่าจะมี Passkey อย่างน้อย 1 ชุด
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    className="primary"
                    disabled={locked}
                    onClick={() => void handleStartTotpSetup()}
                  >
                    <QrCode size={15} /> ตั้งค่าแอป Authenticator
                  </button>
                </div>
              )}

              {status.enabled && (
                <div className="mfa-footer-controls">
                  <button type="button" disabled={locked} onClick={() => void handleRegenerateCodes()}>
                    <KeyRound size={15} /> สร้างรหัสสำรอง 10 ชุดใหม่
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={locked || !!actionState}
                    onClick={() => void handleDisableAllMfa()}
                  >
                    <ShieldOff size={15} /> ปิดการยืนยันสองชั้นทั้งหมด
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
