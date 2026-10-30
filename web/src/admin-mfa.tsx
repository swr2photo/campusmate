import { useEffect, useRef, useState } from 'react';
import { Fingerprint, KeyRound, LoaderCircle, ShieldCheck } from 'lucide-react';
import { rustAdmin } from './lib/rust-admin';
import type { AdminMfaState } from './lib/admin-auth';

export function AdminMfaDialog({ state }: { state: AdminMfaState | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [code, setCode] = useState(''), [time, setTime] = useState(Date.now()), [recoveryAttempted, setRecoveryAttempted] = useState(false);
  useEffect(() => {
    const element = dialog.current;
    if (state) { if (!dialog.current?.open) dialog.current?.showModal(); }
    else { dialog.current?.close(); setCode(''); }
    return () => {
      if (element?.open) element.close();
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.login-card input[autocomplete="username"]')?.focus({ preventScroll: true }));
    };
  }, [!!state]);
  useEffect(() => { if (!state) return; const timer = setInterval(() => setTime(Date.now()), 1000); return () => clearInterval(timer); }, [!!state]);
  const blocked = !!state?.busy || !!state?.popupOpen;
  const seconds = state ? Math.max(0, Math.ceil((state.expiresAt - time) / 1000)) : 0;
  return <dialog ref={dialog} className="admin-mfa-dialog" aria-labelledby="mfa-title" aria-describedby="mfa-description" aria-busy={state?.busy || undefined}
    onCancel={event => { event.preventDefault(); rustAdmin.cancelMfa(); }}>
    {state ? <div className="admin-mfa-content">
      <span className="admin-mfa-mark"><ShieldCheck size={26} aria-hidden="true" /></span>
      <h2 id="mfa-title">ยืนยันตัวตนอีกขั้น</h2>
      <p id="mfa-description" className="muted">บัญชีนี้เปิดการยืนยันสองชั้นไว้ ใช้ passkey เดิมเพื่อเข้าสู่เว็บแอดมิน</p>
      <p className="admin-mfa-account">{state.email}</p>
      <button className="primary admin-mfa-primary" type="button" disabled={state.busy} onClick={() => { setRecoveryAttempted(false); rustAdmin.openMfa(); }}>
        {state.busy ? <LoaderCircle className="spin" size={19} aria-hidden="true" /> : <Fingerprint size={21} aria-hidden="true" />}
        {state.busy ? 'กำลังตรวจผลยืนยัน…' : state.popupOpen ? 'กลับไปหน้าต่างยืนยัน' : 'ยืนยันด้วย passkey'}
      </button>
      <p className="small muted">ยืนยันในหน้าต่างระบบด้วย Face ID, ลายนิ้วมือ หรือรหัสปลดล็อกของอุปกรณ์ หาก passkey อยู่บนมือถือ ระบบอาจให้ใช้มือถือยืนยัน</p>
      {state.popupOpen ? <p role="status" className="admin-mfa-waiting">กำลังรอผลจากหน้าต่างยืนยัน หากยังไม่มีหน้าต่าง ให้กดปุ่มด้านบน</p> : null}
      {state.error ? <p id="mfa-feedback" role="alert" className="error">{state.error}</p> : null}
      <details className="admin-mfa-recovery">
        <summary><KeyRound size={16} aria-hidden="true" /> ใช้รหัสกู้คืนแทน</summary>
        <form onSubmit={event => { event.preventDefault(); if (blocked || !code.trim()) return; const supplied = code; setCode(''); setRecoveryAttempted(true); void rustAdmin.recoverMfa(supplied); }}>
          <label htmlFor="mfa-recovery-code">รหัสกู้คืนหนึ่งชุด</label>
          <input id="mfa-recovery-code" value={code} onChange={event => { setCode(event.target.value); setRecoveryAttempted(false); }} disabled={blocked} required
            aria-describedby={recoveryAttempted && state.error ? 'mfa-recovery-help mfa-feedback' : 'mfa-recovery-help'} aria-invalid={recoveryAttempted && !!state.error}
            autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} placeholder="XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX" />
          <p id="mfa-recovery-help" className="small muted">รหัสที่เก็บไว้ตอนเปิด 2FA แต่ละชุดใช้ได้ครั้งเดียว กรุณาปิดหน้าต่าง passkey ก่อนใช้รหัสกู้คืน</p>
          <button type="submit" disabled={blocked || !code.trim()}>ยืนยันด้วยรหัสกู้คืน</button>
        </form>
      </details>
      <div className="admin-mfa-footer"><span className="small muted" role="timer" aria-label="เวลาที่เหลือในการยืนยัน">เหลือ {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
        <button type="button" onClick={() => rustAdmin.cancelMfa()}>ยกเลิกการเข้าสู่ระบบ</button></div>
    </div> : null}
  </dialog>;
}
