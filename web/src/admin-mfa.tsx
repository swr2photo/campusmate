import { useEffect, useRef, useState } from 'react';
import { Fingerprint, KeyRound, LoaderCircle, QrCode, ShieldCheck, Smartphone } from 'lucide-react';
import { rustAdmin } from './lib/rust-admin';
import type { AdminMfaState } from './lib/admin-auth';

export function AdminMfaDialog({ state }: { state: AdminMfaState | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [code, setCode] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [time, setTime] = useState(Date.now());
  const [recoveryAttempted, setRecoveryAttempted] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (state) {
      if (!dialog.current?.open) dialog.current?.showModal();
    } else {
      dialog.current?.close();
      setCode('');
      setTotpCode('');
      setRecoveryAttempted(false);
    }
    return () => {
      if (element?.open) element.close();
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLInputElement>('.login-card input[autocomplete="username"]')
          ?.focus({ preventScroll: true }),
      );
    };
  }, [!!state]);

  useEffect(() => {
    if (!state) return;
    const timer = setInterval(() => setTime(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [!!state]);

  const blocked = !!state?.busy || !!state?.popupOpen;
  const seconds = state ? Math.max(0, Math.ceil((state.expiresAt - time) / 1000)) : 0;
  const hasPasskey = state?.methods ? Boolean(state.methods.passkey) : true;
  const hasTotp = Boolean(state?.methods?.totp);
  const hasApp = state?.methods ? Boolean(state.methods.appApproval) : true;
  const appPending = state?.approvalStatus === 'pending';

  return (
    <dialog
      ref={dialog}
      className="admin-mfa-dialog"
      aria-labelledby="mfa-title"
      aria-describedby="mfa-description"
      aria-busy={state?.busy || undefined}
      onCancel={event => {
        event.preventDefault();
        rustAdmin.cancelMfa();
      }}
    >
      {state ? (
        <div className="admin-mfa-content">
          <span className="admin-mfa-mark">
            <ShieldCheck size={26} aria-hidden="true" />
          </span>
          <h2 id="mfa-title">ยืนยันตัวตนอีกขั้น</h2>
          <p id="mfa-description" className="muted">
            บัญชีนี้เปิดการยืนยันสองชั้นไว้ เลือกวิธีที่สะดวกเพื่อเข้าสู่เว็บแอดมิน
          </p>
          <p className="admin-mfa-account">{state.email}</p>

          {hasPasskey ? (
            <>
              <button
                className="primary admin-mfa-primary"
                type="button"
                disabled={state.busy}
                onClick={() => {
                  setRecoveryAttempted(false);
                  rustAdmin.openMfa();
                }}
              >
                {state.busy ? (
                  <LoaderCircle className="spin" size={19} aria-hidden="true" />
                ) : (
                  <Fingerprint size={21} aria-hidden="true" />
                )}
                {state.busy
                  ? 'กำลังตรวจผลยืนยัน…'
                  : state.popupOpen
                  ? 'กลับไปหน้าต่างยืนยัน'
                  : 'ยืนยันด้วย passkey'}
              </button>
              <button
                className="admin-mfa-secondary"
                type="button"
                disabled={state.busy}
                onClick={() => {
                  setRecoveryAttempted(false);
                  rustAdmin.openMfa('hybrid');
                }}
              >
                <QrCode size={18} aria-hidden="true" />
                ใช้มือถือสแกน QR (เครื่องอื่น)
              </button>
              <p className="small muted">
                หากตั้ง Passkey ไว้บนมือถือหรืออุปกรณ์อื่น กดปุ่ม &ldquo;ใช้มือถือสแกน QR&rdquo; หรือยืนยันผ่านแอปด้านล่าง
              </p>
            </>
          ) : (
            <p className="small muted">
              บัญชีนี้ใช้การยืนยันผ่านแอป Authenticator หรือการอนุมัติจากแอป CampusMate
            </p>
          )}

          {hasApp ? (
            <div className="admin-mfa-method-box">
              <button
                className="admin-mfa-secondary"
                type="button"
                disabled={blocked}
                onClick={() => {
                  setRecoveryAttempted(false);
                  void rustAdmin.requestAppApproval();
                }}
              >
                {appPending ? (
                  <LoaderCircle className="spin" size={17} aria-hidden="true" />
                ) : (
                  <Smartphone size={18} aria-hidden="true" />
                )}
                {appPending ? 'ส่งคำขออนุมัติไปที่แอปซ้ำ' : 'อนุมัติผ่านแอป CampusMate'}
              </button>
              {appPending && state.approvalMessage ? (
                <p role="status" className="admin-mfa-waiting">
                  {state.approvalMessage}
                </p>
              ) : null}
            </div>
          ) : null}

          {hasTotp ? (
            <details open={!hasPasskey} className="admin-mfa-recovery admin-mfa-totp">
              <summary>
                <Smartphone size={16} aria-hidden="true" /> ใช้รหัส 6 หลักจากแอป Authenticator
              </summary>
              <form
                onSubmit={event => {
                  event.preventDefault();
                  if (blocked || totpCode.replace(/\D/g, '').length !== 6) return;
                  const clean = totpCode;
                  setTotpCode('');
                  setRecoveryAttempted(false);
                  void rustAdmin.verifyTotp(clean);
                }}
              >
                <label htmlFor="mfa-totp-code">รหัสยืนยัน 6 หลัก</label>
                <input
                  id="mfa-totp-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={10}
                  value={totpCode}
                  onChange={event => setTotpCode(event.target.value)}
                  disabled={blocked}
                  required
                  placeholder="000000"
                />
                <button
                  type="submit"
                  className={!hasPasskey ? 'primary' : undefined}
                  disabled={blocked || totpCode.replace(/\D/g, '').length !== 6}
                >
                  ยืนยันรหัส 6 หลัก
                </button>
              </form>
            </details>
          ) : null}

          {state.popupOpen ? (
            <p role="status" className="admin-mfa-waiting">
              กำลังรอผลจากหน้าต่างยืนยัน หากยังไม่มีหน้าต่าง ให้กดปุ่มด้านบน
            </p>
          ) : null}

          {state.error ? (
            <p id="mfa-feedback" role="alert" className="error">
              {state.error}
            </p>
          ) : null}

          <details className="admin-mfa-recovery">
            <summary>
              <KeyRound size={16} aria-hidden="true" /> ใช้รหัสกู้คืนแทน
            </summary>
            <form
              onSubmit={event => {
                event.preventDefault();
                if (blocked || !code.trim()) return;
                const supplied = code;
                setCode('');
                setRecoveryAttempted(true);
                void rustAdmin.recoverMfa(supplied);
              }}
            >
              <label htmlFor="mfa-recovery-code">รหัสกู้คืนหนึ่งชุด</label>
              <input
                id="mfa-recovery-code"
                value={code}
                onChange={event => {
                  setCode(event.target.value);
                  setRecoveryAttempted(false);
                }}
                disabled={blocked}
                required
                aria-describedby={
                  recoveryAttempted && state.error
                    ? 'mfa-recovery-help mfa-feedback'
                    : 'mfa-recovery-help'
                }
                aria-invalid={recoveryAttempted && !!state.error}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={40}
                placeholder="XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX"
              />
              <p id="mfa-recovery-help" className="small muted">
                รหัสที่เก็บไว้ตอนเปิด 2FA แต่ละชุดใช้ได้ครั้งเดียว กรุณาปิดหน้าต่าง passkey ก่อนใช้รหัสกู้คืน
              </p>
              <button type="submit" disabled={blocked || !code.trim()}>
                ยืนยันด้วยรหัสกู้คืน
              </button>
            </form>
          </details>

          <div className="admin-mfa-footer">
            <span className="small muted" role="timer" aria-label="เวลาที่เหลือในการยืนยัน">
              เหลือ {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
            </span>
            <button type="button" onClick={() => rustAdmin.cancelMfa()}>
              ยกเลิกการเข้าสู่ระบบ
            </button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
