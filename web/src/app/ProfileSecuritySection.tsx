import { useEffect, useState } from 'react';
import { SkeletonLines } from '@/components/ui/skeleton';
import {
  Check,
  Copy,
  Edit3,
  Fingerprint,
  KeyRound,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { QrCodeSvg } from '../components/QrCodeSvg';
import {
  addMfaPasskey,
  cancelMfaAction,
  confirmTotp,
  disableMfa,
  disableTotp,
  errorMessage,
  getMfaStatus,
  openMfaActionPopup,
  recoverMfaAction,
  regenerateRecoveryCodes,
  removeMfaPasskey,
  renameMfaPasskey,
  requestActionAppApproval,
  setupTotp,
  startMfaEnroll,
  subscribeMfaAction,
  verifyActionTotp,
  type MfaActionPending,
  type MfaStatusResponse,
  type TotpSetupResponse,
} from './api';

export function ProfileSecuritySection() {
  const [status, setStatus] = useState<MfaStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [actionState, setActionState] = useState<MfaActionPending | null>(null);

  const [password, setPassword] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');

  const [totpSetup, setTotpSetup] = useState<TotpSetupResponse | null>(null);
  const [totpConfirmCode, setTotpConfirmCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);

  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const [disableTotpCode, setDisableTotpCode] = useState('');
  const [disableRecoveryCode, setDisableRecoveryCode] = useState('');
  const [actionNow, setActionNow] = useState(() => Date.now());

  async function refresh() {
    setLoading(true);
    try {
      setStatus(await getMfaStatus());
    } catch (err) {
      setFeedback({ tone: 'error', text: errorMessage(err) });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
    return subscribeMfaAction(setActionState);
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

  async function run(fn: () => Promise<void>) {
    setWorking(true);
    setFeedback(null);
    try {
      await fn();
    } catch (err) {
      setFeedback({ tone: 'error', text: errorMessage(err) });
    } finally {
      setWorking(false);
    }
  }

  async function handleAddPasskey(mode?: 'hybrid') {
    const label = newLabel.trim();
    const pwd = password;
    await run(async () => {
      const res = status?.enabled
        ? await addMfaPasskey({ password: pwd, label, mode })
        : await startMfaEnroll({ password: pwd, label, mode });
      setPassword('');
      setNewLabel('');
      if (Array.isArray(res?.recoveryCodes) && res.recoveryCodes.length > 0) {
        setRecoveryCodes(res.recoveryCodes);
      }
      await refresh();
      setFeedback({
        tone: 'success',
        text: status?.enabled ? 'เพิ่ม Passkey ใหม่เรียบร้อยแล้ว' : 'เปิดการยืนยันสองชั้นเรียบร้อยแล้ว',
      });
    });
  }

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-3.5 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
            <ShieldCheck size={17} />
          </span>
          <div>
            <h4 className="text-sm font-extrabold text-foreground">
              การยืนยันตัวตนสองชั้น (2FA)
            </h4>
            <p className="text-[11px] text-muted-foreground">
              ป้องกันบัญชีด้วย Passkey หรือแอป Authenticator
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={loading || working}
          onClick={() => void refresh()}
          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-40"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> รีเฟรช
        </button>
      </div>

      {feedback && (
        <p
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl px-3 py-2 text-xs font-semibold ${
            feedback.tone === 'error'
              ? 'bg-destructive/10 text-destructive'
              : 'bg-green-500/10 text-green-600 dark:text-green-400'
          }`}
        >
          {feedback.text}
        </p>
      )}

      {loading && !status ? (
        <SkeletonLines lines={3} />
      ) : status ? (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl border border-border/80 bg-background/60 p-2.5">
              <p className="text-[10px] text-muted-foreground">สถานะ 2FA</p>
              <p className={`text-xs font-bold ${status.enabled ? 'text-green-600 dark:text-green-400' : 'text-foreground'}`}>
                {status.enabled ? 'เปิดอยู่' : 'ปิดอยู่'}
              </p>
            </div>
            <div className="rounded-2xl border border-border/80 bg-background/60 p-2.5">
              <p className="text-[10px] text-muted-foreground">Passkey</p>
              <p className="text-xs font-bold text-foreground">{status.usableCredentialCount} / 10</p>
            </div>
            <div className="rounded-2xl border border-border/80 bg-background/60 p-2.5">
              <p className="text-[10px] text-muted-foreground">Authenticator</p>
              <p className="text-xs font-bold text-foreground">{status.totpEnabled ? 'เปิดอยู่' : 'ยังไม่ได้ตั้ง'}</p>
            </div>
          </div>

          {actionState && (() => {
            const actionBlocked = actionState.busy || actionState.popupOpen;
            const showPasskeyButtons = actionState.kind !== 'disable' || actionState.methods?.passkey !== false;
            const showAppButton = actionState.kind === 'disable' && actionState.methods?.appApproval !== false;
            const actionSecondsLeft = Math.max(0, Math.ceil((actionState.expiresAt - actionNow) / 1000));
            return (
              <div className="rounded-2xl border border-primary/40 bg-primary/5 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-foreground">
                    {actionState.kind === 'enroll'
                      ? 'กำลังเปิดใช้ Passkey'
                      : actionState.kind === 'add_passkey'
                      ? 'กำลังเพิ่ม Passkey ใหม่'
                      : 'ยืนยันเพื่อปิดการยืนยันสองชั้น'}
                  </p>
                  <span role="timer" className="text-[11px] font-medium text-muted-foreground">
                    เหลือ {Math.floor(actionSecondsLeft / 60)}:{String(actionSecondsLeft % 60).padStart(2, '0')}
                  </span>
                </div>
                {actionState.error && (
                  <p role="alert" className="text-xs font-semibold text-destructive">
                    {actionState.error}
                  </p>
                )}
                {actionState.popupOpen && (
                  <p role="status" className="text-[11px] font-medium text-primary">
                    กำลังรอผลจากหน้าต่างยืนยัน หากต้องการใช้วิธีอื่นในหน้านี้ กรุณาปิดหน้าต่างยืนยันก่อน
                  </p>
                )}
                {actionState.approvalStatus === 'pending' && actionState.approvalMessage && (
                  <p role="status" className="text-xs font-semibold text-primary">
                    {actionState.approvalMessage}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {showPasskeyButtons && (
                    <>
                      <button
                        type="button"
                        disabled={actionState.busy}
                        onClick={() => openMfaActionPopup()}
                        className="rounded-full bg-primary px-3 py-1.5 text-[11px] font-bold text-primary-foreground disabled:opacity-40"
                      >
                        {actionState.popupOpen ? 'กลับไปหน้ายืนยัน' : 'เปิดหน้าต่างยืนยัน'}
                      </button>
                      <button
                        type="button"
                        disabled={actionState.busy}
                        onClick={() => openMfaActionPopup('hybrid')}
                        className="rounded-full border border-border bg-background px-3 py-1.5 text-[11px] font-bold text-foreground disabled:opacity-40"
                      >
                        สแกน QR มือถือ
                      </button>
                    </>
                  )}
                  {showAppButton && (
                    <button
                      type="button"
                      disabled={actionBlocked}
                      onClick={() => void requestActionAppApproval()}
                      className="rounded-full border border-border bg-background px-3 py-1.5 text-[11px] font-bold text-foreground disabled:opacity-40"
                    >
                      อนุมัติผ่านแอป
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={cancelMfaAction}
                    className="rounded-full border border-border bg-background px-3 py-1.5 text-[11px] font-bold text-muted-foreground"
                  >
                    ยกเลิก
                  </button>
                </div>
                {actionState.kind === 'disable' && (
                  <div className="space-y-1.5 pt-2 border-t border-border/60">
                    {actionState.methods?.totp && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (actionBlocked || disableTotpCode.replace(/\D/g, '').length !== 6) return;
                          const clean = disableTotpCode;
                          setDisableTotpCode('');
                          void verifyActionTotp(clean);
                        }}
                        className="flex gap-1.5"
                      >
                        <input
                          value={disableTotpCode}
                          onChange={(e) => setDisableTotpCode(e.target.value)}
                          disabled={actionBlocked}
                          inputMode="numeric"
                          maxLength={8}
                          placeholder="รหัส 6 หลัก Authenticator"
                          className="flex-1 rounded-xl border border-border bg-background px-2.5 py-1.5 text-xs disabled:opacity-50"
                        />
                        <button
                          type="submit"
                          disabled={actionBlocked || disableTotpCode.replace(/\D/g, '').length !== 6}
                          className="rounded-xl bg-primary px-3 py-1.5 text-[11px] font-bold text-primary-foreground disabled:opacity-40"
                        >
                          ยืนยัน
                        </button>
                      </form>
                    )}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (actionBlocked || !disableRecoveryCode.trim()) return;
                        const clean = disableRecoveryCode;
                        setDisableRecoveryCode('');
                        void recoverMfaAction(clean);
                      }}
                      className="flex gap-1.5"
                    >
                      <input
                        value={disableRecoveryCode}
                        onChange={(e) => setDisableRecoveryCode(e.target.value)}
                        disabled={actionBlocked}
                        placeholder="หรือกรอกรหัสกู้คืนหนึ่งชุด"
                        className="flex-1 rounded-xl border border-border bg-background px-2.5 py-1.5 text-xs disabled:opacity-50"
                      />
                      <button
                        type="submit"
                        disabled={actionBlocked || !disableRecoveryCode.trim()}
                        className="rounded-xl border border-border bg-background px-3 py-1.5 text-[11px] font-bold disabled:opacity-40"
                      >
                        ใช้รหัสกู้คืน
                      </button>
                    </form>
                  </div>
                )}
              </div>
            );
          })()}

          {recoveryCodes && recoveryCodes.length > 0 && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-foreground">รหัสสำรอง 10 ชุด (ใช้ได้ชุดละ 1 ครั้ง)</p>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(recoveryCodes.join('\n'));
                        setCopiedCodes(true);
                        setTimeout(() => setCopiedCodes(false), 1800);
                      } catch {}
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-[11px] font-bold"
                  >
                    {copiedCodes ? <Check size={12} /> : <Copy size={12} />}
                    {copiedCodes ? 'คัดลอกแล้ว' : 'คัดลอก'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecoveryCodes(null)}
                    className="rounded-full bg-card px-2.5 py-1 text-[11px] font-bold text-muted-foreground"
                  >
                    ปิด
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {recoveryCodes.map((c) => (
                  <code key={c} className="rounded-lg bg-card px-2 py-1 text-center text-[11px] font-mono">
                    {c}
                  </code>
                ))}
              </div>
            </div>
          )}

          <label className="flex flex-col gap-1 text-xs font-bold text-foreground">
            รหัสผ่านบัญชี (จำเป็นหากเข้าสู่ระบบเกิน 5 นาที)
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="กรอกรหัสผ่านก่อนเพิ่ม/ลบ Passkey หรือตั้งค่าแอป"
              className="rounded-2xl border border-border bg-background px-3.5 py-2 text-xs font-normal outline-none focus:border-primary"
            />
          </label>

          {/* Passkeys */}
          <div className="rounded-2xl border border-border/80 bg-background/50 p-3 space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Fingerprint size={14} className="text-primary" />
              <span className="text-xs font-bold text-foreground">Passkey ที่ตั้งไว้ ({status.credentials.length}/10)</span>
            </div>

            {status.credentials.length > 0 && (
              <ul className="space-y-2">
                {status.credentials.map((cred) => {
                  const cannotRemove = status.usableCredentialCount <= 1 && !status.totpEnabled;
                  const isEditing = editingId === cred.id;
                  return (
                    <li key={cred.id} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2">
                      {isEditing ? (
                        <div className="flex flex-1 items-center gap-1.5">
                          <input
                            value={editingLabel}
                            maxLength={80}
                            onChange={(e) => setEditingLabel(e.target.value)}
                            className="flex-1 rounded-lg border border-border bg-background px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            disabled={working || !editingLabel.trim()}
                            onClick={() =>
                              void run(async () => {
                                await renameMfaPasskey(cred.id, editingLabel.trim());
                                setEditingId(null);
                                await refresh();
                                setFeedback({ tone: 'success', text: 'เปลี่ยนชื่ออุปกรณ์แล้ว' });
                              })
                            }
                            className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground"
                          >
                            บันทึก
                          </button>
                          <button type="button" onClick={() => setEditingId(null)} className="text-[11px] text-muted-foreground">
                            ยกเลิก
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-foreground">
                              {cred.label || 'Passkey'}{' '}
                              {!cred.currentRp && <span className="text-[10px] text-amber-600">(โดเมนเดิม)</span>}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={working}
                              onClick={() => {
                                setEditingId(cred.id);
                                setEditingLabel(cred.label || 'Passkey');
                              }}
                              aria-label="เปลี่ยนชื่อ Passkey"
                              className="rounded-lg border border-border p-1.5 text-muted-foreground hover:text-foreground"
                            >
                              <Edit3 size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={working || cannotRemove}
                              onClick={() => {
                                if (!window.confirm(`ต้องการลบ "${cred.label || 'Passkey'}" หรือไม่?`)) return;
                                void run(async () => {
                                  await removeMfaPasskey(cred.id, password);
                                  setPassword('');
                                  await refresh();
                                  setFeedback({ tone: 'success', text: 'ลบ Passkey แล้ว' });
                                });
                              }}
                              aria-label="ลบ Passkey"
                              className="rounded-lg border border-border p-1.5 text-muted-foreground hover:text-destructive disabled:opacity-40"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <input
              value={newLabel}
              maxLength={80}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="ตั้งชื่ออุปกรณ์ (เช่น มือถือ, โน้ตบุ๊ก)"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs outline-none focus:border-primary"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={working || !!actionState || status.credentials.length >= 10}
                onClick={() => void handleAddPasskey()}
                className="inline-flex items-center gap-1 rounded-full bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40"
              >
                <Plus size={13} />
                {status.enabled ? 'เพิ่ม Passkey อุปกรณ์นี้' : 'เปิด 2FA ด้วย Passkey นี้'}
              </button>
              <button
                type="button"
                disabled={working || !!actionState || status.credentials.length >= 10}
                onClick={() => void handleAddPasskey('hybrid')}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-bold text-foreground disabled:opacity-40"
              >
                <QrCode size={13} />
                สแกน QR จากมือถือ
              </button>
            </div>
          </div>

          {/* Authenticator App */}
          <div className="rounded-2xl border border-border/80 bg-background/50 p-3 space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Smartphone size={14} className="text-primary" />
              <span className="text-xs font-bold text-foreground">แอป Authenticator (รหัส 6 หลัก)</span>
            </div>

            {totpSetup ? (
              <div className="space-y-2.5">
                <p className="text-[11px] text-muted-foreground">
                  สแกน QR ด้วย Google/Microsoft Authenticator หรือคัดลอกรหัสลับไปเพิ่มในแอป แล้วกรอกรหัส 6 หลักด้านล่าง
                </p>
                <div className="flex justify-center">
                  <QrCodeSvg value={totpSetup.otpauthUrl} size={160} />
                </div>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-2.5 py-1.5">
                  <code className="truncate text-[11px] font-mono">{totpSetup.secretBase32}</code>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(totpSetup.secretBase32);
                        setCopiedSecret(true);
                        setTimeout(() => setCopiedSecret(false), 1800);
                      } catch {}
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold"
                  >
                    {copiedSecret ? <Check size={11} /> : <Copy size={11} />}
                    {copiedSecret ? 'คัดลอกแล้ว' : 'คัดลอก'}
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={totpConfirmCode}
                    onChange={(e) => setTotpConfirmCode(e.target.value)}
                    inputMode="numeric"
                    maxLength={8}
                    placeholder="รหัส 6 หลัก"
                    className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={working || totpConfirmCode.replace(/\D/g, '').length !== 6}
                    onClick={() =>
                      void run(async () => {
                        const res = await confirmTotp(totpConfirmCode.replace(/\D/g, ''));
                        setTotpSetup(null);
                        setTotpConfirmCode('');
                        if (Array.isArray(res?.recoveryCodes) && res.recoveryCodes.length > 0) {
                          setRecoveryCodes(res.recoveryCodes);
                        }
                        await refresh();
                        setFeedback({ tone: 'success', text: 'เปิดใช้งานแอป Authenticator แล้ว' });
                      })
                    }
                    className="rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40"
                  >
                    ยืนยัน
                  </button>
                  <button type="button" onClick={() => setTotpSetup(null)} className="px-2 text-xs text-muted-foreground">
                    ยกเลิก
                  </button>
                </div>
              </div>
            ) : status.totpEnabled ? (
              <div className="space-y-2">
                <p className="text-[11px] text-muted-foreground">เปิดใช้งานแอป Authenticator สำรองอยู่</p>
                <button
                  type="button"
                  disabled={working || status.usableCredentialCount === 0}
                  onClick={() => {
                    if (!window.confirm('ต้องการปิดการใช้แอป Authenticator หรือไม่?')) return;
                    void run(async () => {
                      await disableTotp(password);
                      setPassword('');
                      await refresh();
                      setFeedback({ tone: 'success', text: 'ปิดแอป Authenticator แล้ว' });
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground disabled:opacity-40"
                >
                  <ShieldOff size={13} /> ปิดแอป Authenticator
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={working}
                onClick={() =>
                  void run(async () => {
                    const res = await setupTotp(password);
                    setPassword('');
                    setTotpSetup(res);
                    setTotpConfirmCode('');
                  })
                }
                className="inline-flex items-center gap-1 rounded-full bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40"
              >
                <QrCode size={13} /> ตั้งค่าแอป Authenticator
              </button>
            )}
          </div>

          {status.enabled && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={working}
                onClick={() => {
                  if (!window.confirm('สร้างรหัสสำรองชุดใหม่ 10 ชุด (ชุดเก่าจะใช้ไม่ได้อีก)?')) return;
                  void run(async () => {
                    const res = await regenerateRecoveryCodes(password);
                    setPassword('');
                    setRecoveryCodes(res.recoveryCodes);
                    await refresh();
                    setFeedback({ tone: 'success', text: 'สร้างรหัสสำรอง 10 ชุดใหม่แล้ว' });
                  });
                }}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground disabled:opacity-40"
              >
                <KeyRound size={13} /> สร้างรหัสสำรองใหม่ ({status.recoveryCodesRemaining})
              </button>
              <button
                type="button"
                disabled={working || !!actionState}
                onClick={() => {
                  if (!window.confirm('ต้องการปิดการยืนยันสองชั้นทั้งหมดหรือไม่?')) return;
                  void run(async () => {
                    await disableMfa();
                    setRecoveryCodes(null);
                    setTotpSetup(null);
                    await refresh();
                    setFeedback({ tone: 'success', text: 'ปิดการยืนยันสองชั้นแล้ว' });
                  });
                }}
                className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-3 py-1.5 text-xs font-bold text-destructive disabled:opacity-40"
              >
                <ShieldOff size={13} /> ปิดการยืนยันสองชั้นทั้งหมด
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
