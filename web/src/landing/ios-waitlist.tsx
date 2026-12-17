import { useState, useEffect, useMemo, useRef } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  GraduationCap,
  LockKeyhole,
  Mail,
  RefreshCw,
  Smartphone,
  X,
} from 'lucide-react';
import './waitlist.css';
import {
  evaluatePasswordRules,
  getPasswordIssues,
  MAX_PASSWORD_LENGTH,
} from '@/lib/password-policy';
import { webAnalyticsManager } from '@/lib/analytics-manager';

// The iOS waitlist / pre-registration dialog and the list of supported
// universities. The validation and both backend calls are the old landing
// page's, unchanged; only the dialog's markup is new.

export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.campusmate.app';

export function AppleLogo({ className = 'size-5', ...props }: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 170 170"
      className={className}
      fill="currentColor"
      {...props}
    >
      <path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.35.13-9.16-1.9-14.42-6.08-3.7-3.04-7.58-7.71-11.65-14.01-6.73-10.43-11.75-21.78-15.06-34.05-3.31-12.27-4.97-23.75-4.97-34.45 0-14.34 3.52-25.99 10.56-34.94 7.04-8.96 15.89-13.57 26.56-13.84 5.23 0 11.09 1.48 17.58 4.43 6.49 2.95 10.42 4.48 11.78 4.59 1.52-.11 5.76-1.74 12.72-4.89 6.96-3.15 13.06-4.52 18.3-4.11 13.7.65 24.38 5.67 32.04 15.06-12.18 7.39-18.16 17.61-17.94 30.65.22 10.22 4.13 18.7 11.73 25.43 7.6 6.74 16.74 10.65 27.42 11.74-2.18 6.74-4.89 13.7-8.14 20.88zM119.22 31.84c0-7.39 2.66-14.24 7.99-20.55 5.33-6.31 11.85-10.43 19.56-12.37.22 1.09.33 2.17.33 3.26 0 7.18-2.77 14.13-8.31 20.87-5.54 6.74-12.07 10.76-19.57 12.06z" />
    </svg>
  );
}

interface IosWaitlistModalProps {
  open: boolean;
  onClose: () => void;
  initialUniversityId?: string;
  initialDomain?: string;
  initialEmail?: string;
}

type WaitlistMode = 'waitlist' | 'account';

export interface SupportedUniversity {
  id: string;
  name: string;
  shortName: string;
  primaryDomain: string;
  allDomains: string[];
  region: string;
  studentIdRule: string;
  example: string;
  popular?: boolean;
}

export const SUPPORTED_UNIVERSITIES: SupportedUniversity[] = [
  {
    id: 'psu',
    name: 'มหาวิทยาลัยสงขลานครินทร์ (ม.อ.)',
    shortName: 'ม.อ. PSU',
    primaryDomain: 'psu.ac.th',
    allDomains: ['psu.ac.th', 'email.psu.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'รหัสนักศึกษา 10 หลัก (เช่น 6710210317)',
    example: '6710xxxxx@psu.ac.th',
    popular: true,
  },
  {
    id: 'cu',
    name: 'จุฬาลงกรณ์มหาวิทยาลัย (CU)',
    shortName: 'จุฬาฯ CU',
    primaryDomain: 'student.chula.ac.th',
    allDomains: ['student.chula.ac.th', 'chula.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'รหัสนักศึกษา 10 หลัก หรืออีเมลจุฬาฯ',
    example: '6730012321@student.chula.ac.th',
    popular: true,
  },
  {
    id: 'tu',
    name: 'มหาวิทยาลัยธรรมศาสตร์ (TU)',
    shortName: 'มธ. TU',
    primaryDomain: 'dome.tu.ac.th',
    allDomains: ['dome.tu.ac.th', 'tu.ac.th'],
    region: 'กรุงเทพฯ/ปทุมธานี',
    studentIdRule: 'อีเมลโดม หรือรหัสนักศึกษา @dome.tu.ac.th',
    example: '6701234567@dome.tu.ac.th',
    popular: true,
  },
  {
    id: 'cmu',
    name: 'มหาวิทยาลัยเชียงใหม่ (CMU)',
    shortName: 'มช. CMU',
    primaryDomain: 'cmu.ac.th',
    allDomains: ['cmu.ac.th'],
    region: 'ภาคเหนือ',
    studentIdRule: 'อีเมลนักศึกษา มช. @cmu.ac.th',
    example: 'student_name@cmu.ac.th',
    popular: true,
  },
  {
    id: 'ku',
    name: 'มหาวิทยาลัยเกษตรศาสตร์ (KU)',
    shortName: 'มก. KU',
    primaryDomain: 'ku.th',
    allDomains: ['ku.th', 'ku.ac.th'],
    region: 'กรุงเทพฯ/วิทยาเขต',
    studentIdRule: 'อีเมล KU Google/Nontri @ku.th',
    example: 'student.name@ku.th',
    popular: true,
  },
  {
    id: 'kku',
    name: 'มหาวิทยาลัยขอนแก่น (KKU)',
    shortName: 'มข. KKU',
    primaryDomain: 'kkumail.com',
    allDomains: ['kkumail.com', 'kku.ac.th'],
    region: 'ภาคอีสาน',
    studentIdRule: 'อีเมล KKU Mail @kkumail.com',
    example: 'student@kkumail.com',
    popular: true,
  },
  {
    id: 'mu',
    name: 'มหาวิทยาลัยมหิดล (MU)',
    shortName: 'มหิดล MU',
    primaryDomain: 'mahidol.edu',
    allDomains: ['mahidol.edu', 'mahidol.ac.th'],
    region: 'กรุงเทพฯ/ศาลายา',
    studentIdRule: 'อีเมลนักศึกษา @mahidol.edu',
    example: 'student.nam@mahidol.edu',
    popular: true,
  },
  {
    id: 'kmutt',
    name: 'มจธ. พระจอมเกล้าธนบุรี (บางมด)',
    shortName: 'มจธ. KMUTT',
    primaryDomain: 'kmutt.ac.th',
    allDomains: ['kmutt.ac.th', 'mail.kmutt.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @mail.kmutt.ac.th',
    example: 'student@mail.kmutt.ac.th',
  },
  {
    id: 'kmitl',
    name: 'สจล. พระจอมเกล้าเจ้าคุณทหารลาดกระบัง',
    shortName: 'สจล. KMITL',
    primaryDomain: 'kmitl.ac.th',
    allDomains: ['kmitl.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @kmitl.ac.th',
    example: '67xxxxxx@kmitl.ac.th',
  },
  {
    id: 'kmutnb',
    name: 'มจพ. พระจอมเกล้าพระนครเหนือ',
    shortName: 'มจพ. KMUTNB',
    primaryDomain: 'kmutnb.ac.th',
    allDomains: ['kmutnb.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @kmutnb.ac.th',
    example: 's67xxxxxxxx@kmutnb.ac.th',
  },
  {
    id: 'swu',
    name: 'มหาวิทยาลัยศรีนครินทรวิโรฒ (มศว)',
    shortName: 'มศว SWU',
    primaryDomain: 'g.swu.ac.th',
    allDomains: ['g.swu.ac.th', 'swu.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @g.swu.ac.th',
    example: 'student@g.swu.ac.th',
  },
  {
    id: 'wu',
    name: 'มหาวิทยาลัยวลัยลักษณ์ (WU)',
    shortName: 'ม.วลัยลักษณ์',
    primaryDomain: 'mail.wu.ac.th',
    allDomains: ['mail.wu.ac.th', 'wu.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'อีเมลนักศึกษา @mail.wu.ac.th',
    example: 'student@mail.wu.ac.th',
    popular: true,
  },
  {
    id: 'tsu',
    name: 'มหาวิทยาลัยทักษิณ (TSU)',
    shortName: 'ม.ทักษิณ',
    primaryDomain: 'tsu.ac.th',
    allDomains: ['tsu.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'อีเมลนักศึกษา @tsu.ac.th',
    example: '67xxxxxx@tsu.ac.th',
    popular: true,
  },
  {
    id: 'skru',
    name: 'มหาวิทยาลัยราชภัฏสงขลา (SKRU)',
    shortName: 'มรภ.สงขลา',
    primaryDomain: 'skru.ac.th',
    allDomains: ['skru.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'อีเมลนักศึกษา @skru.ac.th',
    example: 'student@skru.ac.th',
  },
  {
    id: 'pkru',
    name: 'มหาวิทยาลัยราชภัฏภูเก็ต (PKRU)',
    shortName: 'มรภ.ภูเก็ต',
    primaryDomain: 'pkru.ac.th',
    allDomains: ['pkru.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'อีเมลนักศึกษา @pkru.ac.th',
    example: 'student@pkru.ac.th',
  },
  {
    id: 'ruts',
    name: 'มทร.ศรีวิชัย (RUTS)',
    shortName: 'มทร.ศรีวิชัย',
    primaryDomain: 'ruts.ac.th',
    allDomains: ['ruts.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'อีเมลนักศึกษา @ruts.ac.th',
    example: 'student@ruts.ac.th',
  },
  {
    id: 'buu',
    name: 'มหาวิทยาลัยบูรพา (BUU)',
    shortName: 'ม.บูรพา',
    primaryDomain: 'buu.ac.th',
    allDomains: ['buu.ac.th', 'go.buu.ac.th'],
    region: 'ภาคตะวันออก',
    studentIdRule: 'อีเมลนักศึกษา @go.buu.ac.th',
    example: '67xxxxxx@go.buu.ac.th',
  },
  {
    id: 'mfu',
    name: 'มหาวิทยาลัยแม่ฟ้าหลวง (MFU)',
    shortName: 'มฟล. MFU',
    primaryDomain: 'lamduan.mfu.ac.th',
    allDomains: ['lamduan.mfu.ac.th', 'mfu.ac.th'],
    region: 'ภาคเหนือ',
    studentIdRule: 'อีเมลนักศึกษา @lamduan.mfu.ac.th',
    example: '67xxxxxx@lamduan.mfu.ac.th',
  },
  {
    id: 'nu',
    name: 'มหาวิทยาลัยนเรศวร (NU)',
    shortName: 'ม.นเรศวร',
    primaryDomain: 'nu.ac.th',
    allDomains: ['nu.ac.th'],
    region: 'ภาคเหนือ',
    studentIdRule: 'อีเมลนักศึกษา @nu.ac.th',
    example: 'student@nu.ac.th',
  },
  {
    id: 'up',
    name: 'มหาวิทยาลัยพะเยา (UP)',
    shortName: 'ม.พะเยา',
    primaryDomain: 'up.ac.th',
    allDomains: ['up.ac.th'],
    region: 'ภาคเหนือ',
    studentIdRule: 'อีเมลนักศึกษา @up.ac.th',
    example: 'up67xxxxxx@up.ac.th',
  },
  {
    id: 'sut',
    name: 'มหาวิทยาลัยเทคโนโลยีสุรนารี (SUT)',
    shortName: 'มทส. SUT',
    primaryDomain: 'g.sut.ac.th',
    allDomains: ['g.sut.ac.th', 'sut.ac.th'],
    region: 'ภาคอีสาน',
    studentIdRule: 'อีเมลนักศึกษา @g.sut.ac.th',
    example: 'b67xxxxx@g.sut.ac.th',
  },
  {
    id: 'msu',
    name: 'มหาวิทยาลัยมหาสารคาม (MSU)',
    shortName: 'ม.มหาสารคาม',
    primaryDomain: 'msu.ac.th',
    allDomains: ['msu.ac.th'],
    region: 'ภาคอีสาน',
    studentIdRule: 'อีเมลนักศึกษา @msu.ac.th',
    example: '67xxxxxx@msu.ac.th',
  },
  {
    id: 'bu',
    name: 'มหาวิทยาลัยกรุงเทพ (BU)',
    shortName: 'ม.กรุงเทพ',
    primaryDomain: 'bumail.net',
    allDomains: ['bumail.net'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @bumail.net',
    example: 'student@bumail.net',
  },
  {
    id: 'su',
    name: 'มหาวิทยาลัยศิลปากร (SU)',
    shortName: 'ม.ศิลปากร',
    primaryDomain: 'su.ac.th',
    allDomains: ['su.ac.th', 'silpakorn.edu'],
    region: 'กรุงเทพฯ/นครปฐม',
    studentIdRule: 'อีเมลนักศึกษา @silpakorn.edu หรือ @su.ac.th',
    example: 'student@silpakorn.edu',
  },
  {
    id: 'other',
    name: 'สถาบันอื่นๆ ทั่วไทย (@*.ac.th)',
    shortName: 'สถาบันอื่น',
    primaryDomain: 'ac.th',
    allDomains: ['ac.th'],
    region: 'ทั่วประเทศไทย',
    studentIdRule: 'อีเมลนักศึกษามหาวิทยาลัยที่ลงท้ายด้วย @*.ac.th',
    example: 'student@university.ac.th',
    popular: true,
  },
];

export function validateUniversityEmail(email: string): string | null {
  const clean = email.trim().toLowerCase();
  if (!clean || !clean.includes('@')) return 'กรุณากรอกอีเมลมหาวิทยาลัย';
  if (clean.endsWith('@psu.ac.th')) {
    const local = clean.slice(0, -'@psu.ac.th'.length);
    if (local.length !== 10 || !/^\d{10}$/.test(local)) {
      return 'สำหรับ @psu.ac.th ต้องใช้อีเมลรหัสนักศึกษา 10 หลัก (เช่น 6710xxxxx@psu.ac.th)';
    }
    return null;
  }
  const domain = clean.split('@')[1] || '';
  const isThaiUni =
    domain.endsWith('.ac.th') ||
    ['ku.th', 'kkumail.com', 'bumail.net', 'silpakorn.edu', 'mahidol.edu'].includes(domain);
  if (!isThaiUni) {
    return 'การสมัครสมาชิกต้องใช้อีเมลนักศึกษามหาวิทยาลัย (@*.ac.th หรือมหาลัยที่รองรับ)';
  }
  return null;
}

export function IosWaitlistModal({
  open,
  onClose,
  initialUniversityId,
  initialDomain,
  initialEmail,
}: IosWaitlistModalProps) {
  const [mode, setMode] = useState<WaitlistMode>('account');
  const [selectedUniId, setSelectedUniId] = useState<string>(initialUniversityId || 'psu');
  const [activeDomain, setActiveDomain] = useState<string>(initialDomain || 'psu.ac.th');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [consent, setConsent] = useState(true);
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [successType, setSuccessType] = useState<WaitlistMode>('account');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      // Each opening starts on the form, not on an earlier success screen.
      setSuccess(false);
      setError('');
      const targetUniId = initialUniversityId || 'psu';
      setSelectedUniId(targetUniId);
      const uni = SUPPORTED_UNIVERSITIES.find((u) => u.id === targetUniId) || SUPPORTED_UNIVERSITIES[0];
      const dom = initialDomain || uni.primaryDomain;
      setActiveDomain(dom);

      if (initialEmail) {
        if (targetUniId !== 'other' && initialEmail.includes('@')) {
          const [local, d] = initialEmail.split('@');
          setEmail(local.trim());
          if (d) setActiveDomain(d.trim().toLowerCase());
        } else {
          setEmail(initialEmail.trim());
        }
      } else {
        setEmail((prev) => (targetUniId !== 'other' && prev.includes('@') ? prev.split('@')[0].trim() : prev.trim()));
      }
    }
  }, [open, initialUniversityId, initialDomain, initialEmail]);

  const selectedUni = useMemo(() => {
    return SUPPORTED_UNIVERSITIES.find((u) => u.id === selectedUniId) || SUPPORTED_UNIVERSITIES[0];
  }, [selectedUniId]);

  const handleSelectUniversity = (uni: SupportedUniversity) => {
    setSelectedUniId(uni.id);
    setActiveDomain(uni.primaryDomain);
    setError('');
    if (uni.id !== 'other') {
      setEmail((prev) => (prev.includes('@') ? prev.split('@')[0].trim() : prev.trim()));
    }
  };

  const getFullEmail = (input: string) => {
    const trimmed = input.trim();
    if (!trimmed) return '';
    if (selectedUni.id === 'other') return trimmed.toLowerCase();
    if (trimmed.includes('@')) return trimmed.toLowerCase();
    return `${trimmed}@${activeDomain}`.toLowerCase();
  };

  const handleEmailChange = (val: string) => {
    setError('');
    if (selectedUni.id !== 'other') {
      if (val.includes('@')) {
        const [local, typedDomain] = val.split('@');
        if (typedDomain) {
          const matchedUni = SUPPORTED_UNIVERSITIES.find((u) =>
            u.allDomains.some((d) => d.toLowerCase() === typedDomain.toLowerCase())
          );
          if (matchedUni) {
            setSelectedUniId(matchedUni.id);
            setActiveDomain(typedDomain.toLowerCase());
          }
        }
        setEmail(local.trim());
        return;
      }
    }
    setEmail(val);
  };

  const emailPlaceholder = useMemo(() => {
    if (selectedUni.id === 'other') {
      return mode === 'account' ? 'เช่น student@university.ac.th' : 'เช่น student@university.ac.th หรืออีเมลของคุณ';
    }
    if (selectedUni.id === 'psu') {
      return 'รหัสนักศึกษา 10 หลัก (เช่น 6710210317)';
    }
    const ex = selectedUni.example || '';
    const local = ex.includes('@') ? ex.split('@')[0] : ex;
    return `เช่น ${local || 'รหัสนักศึกษาหรือชื่อผู้ใช้'}`;
  }, [selectedUni, mode]);

  const fullAccountEmail = useMemo(() => {
    return getFullEmail(email);
  }, [email, selectedUni.id, activeDomain]);

  const passwordRules = useMemo(() => {
    return evaluatePasswordRules(password, { email: fullAccountEmail });
  }, [password, fullAccountEmail]);

  const passwordScore = useMemo(() => {
    if (!password) return 0;
    let score = 0;
    if (passwordRules.minLength) score++;
    if (passwordRules.lower && passwordRules.upper) score++;
    if (passwordRules.digit) score++;
    if (passwordRules.special) score++;
    return score;
  }, [password, passwordRules]);

  // Focus moves into the dialog and stays there (Tab wraps), Escape closes
  // it, the page behind stops scrolling, and focus returns on close.
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([tabindex="-1"]), select, a[href]')
      ).filter((el) => el.offsetParent !== null);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      root.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const handleWaitlistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedInput = email.trim();
    if (!trimmedInput) {
      setError('กรุณากรอกอีเมลสำหรับรับการแจ้งเตือน');
      return;
    }

    const cleanEmail = getFullEmail(email);
    if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      setError('กรุณากรอกอีเมลให้ถูกต้อง');
      return;
    }
    if (!consent) {
      setError('กรุณายินยอมรับการแจ้งเตือนเปิดตัวก่อนลงทะเบียน');
      return;
    }

    setSubmitting(true);
    try {
      const backendUrl = String(
        import.meta.env.VITE_RUST_BACKEND_URL || 'https://api.getcampusmate.app'
      ).replace(/\/+$/, '');
      const getClientMetadata = () => {
        try {
          return {
            platform: typeof navigator !== 'undefined' ? navigator.platform : undefined,
            language: typeof navigator !== 'undefined' ? navigator.language : undefined,
            screen: typeof window !== 'undefined' && window.screen ? `${window.screen.width}x${window.screen.height}` : undefined,
            devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : undefined,
            timeZone: typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined,
          };
        } catch {
          return {};
        }
      };

      const response = await fetch(`${backendUrl}/v1/ios-waitlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          consent: true,
          consentVersion: 'ios-launch-2026-10',
          website: honeypot,
          deviceInfo: getClientMetadata(),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error?.message || 'ไม่สามารถลงทะเบียนได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
      }
      webAnalyticsManager.track(
        'ios_waitlist_submitted',
        { university_id: selectedUni.id, source: 'landing_waitlist' },
        'landing',
      );
      setSuccessType('waitlist');
      setSuccess(true);
    } catch (err: any) {
      setError(err?.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ กรุณาลองใหม่');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedInput = email.trim();
    if (!trimmedInput) {
      setError(selectedUni.id === 'psu' ? 'กรุณากรอกรหัสนักศึกษา 10 หลัก' : 'กรุณากรอกรหัสนักศึกษาหรือชื่อผู้ใช้');
      return;
    }

    const cleanEmail = getFullEmail(email);
    const emailErr = validateUniversityEmail(cleanEmail);
    if (emailErr) {
      setError(emailErr);
      return;
    }

    // Every account, admins included, goes through the same password rules.
    const issues = getPasswordIssues(password, { email: cleanEmail, confirmPassword });
    if (issues.length > 0) {
      setError(issues[0]);
      return;
    }

    if (!consent) {
      setError('กรุณายินยอมเงื่อนไขการใช้งานและนโยบายความเป็นส่วนตัว');
      return;
    }

    setSubmitting(true);
    try {
      const backendUrl = String(
        import.meta.env.VITE_RUST_BACKEND_URL || 'https://api.getcampusmate.app'
      ).replace(/\/+$/, '');

      // 1. Call native signup endpoint (creates account + sends verification email)
      const signupRes = await fetch(`${backendUrl}/v1/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password,
        }),
      });
      const signupData = await signupRes.json().catch(() => ({}));

      if (!signupRes.ok) {
        if (
          signupData?.error?.code === 'already-exists' ||
          String(signupData?.error?.message).toLowerCase().includes('already uses')
        ) {
          throw new Error(
            'อีเมลนี้มีบัญชีในระบบแล้ว สามารถใช้เข้าสู่ระบบได้ทันทีเมื่อเปิดตัว หรือใช้เมนูลืมรหัสผ่านหากต้องการตั้งใหม่'
          );
        }
        throw new Error(signupData?.error?.message || 'ไม่สามารถสมัครบัญชีได้ กรุณาตรวจสอบข้อมูลและลองใหม่อีกครั้ง');
      }

      // 2. Also record in iOS waitlist list so admin can track them for the launch release
      await fetch(`${backendUrl}/v1/ios-waitlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          consent: true,
          consentVersion: 'ios-launch-2026-10',
          website: honeypot,
          deviceInfo: {
            platform: typeof navigator !== 'undefined' ? navigator.platform : undefined,
            language: typeof navigator !== 'undefined' ? navigator.language : undefined,
            screen: typeof window !== 'undefined' && window.screen ? `${window.screen.width}x${window.screen.height}` : undefined,
            devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : undefined,
            timeZone: typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined,
          },
        }),
      }).catch(() => {});

      webAnalyticsManager.track(
        'sign_up',
        { method: 'campus_email', university_id: selectedUni.id, source: 'landing_early_signup' },
        'landing',
      );
      setSuccessType('account');
      setSuccess(true);
    } catch (err: any) {
      setError(err?.message || 'เกิดข้อผิดพลาดในการสร้างบัญชี กรุณาลองใหม่');
    } finally {
      setSubmitting(false);
    }
  };

  const isAccount = mode === 'account';
  const isOther = selectedUni.id === 'other';
  const popular = SUPPORTED_UNIVERSITIES.filter((u) => u.popular);
  // The quick picks are a 3 x 3 grid; "other" stays in the full list below.
  const quickPicks = popular.filter((u) => u.id !== 'other');
  const strengthLabel = ['', 'ยังไม่ปลอดภัย', 'พอใช้', 'ดี', 'ปลอดภัยสูง'][passwordScore];
  const passwordChecks = [
    { ok: passwordRules.minLength, label: '8 ตัวอักษรขึ้นไป' },
    { ok: passwordRules.lower && passwordRules.upper, label: 'ตัวพิมพ์เล็กและใหญ่' },
    { ok: passwordRules.digit, label: 'มีตัวเลข (0-9)' },
    { ok: passwordRules.special, label: 'มีอักขระพิเศษ (@, #, !)' },
  ];
  const switchMode = (next: WaitlistMode) => {
    setMode(next);
    setError('');
  };

  return (
    <div className="wl">
      <div className="wl__backdrop" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="wl-title"
        tabIndex={-1}
        className="wl__sheet"
      >
        <span className="wl__grab" aria-hidden />
        <button type="button" onClick={onClose} className="wl__close" aria-label="ปิดหน้าต่าง">
          <X size={18} />
        </button>

        {success ? (
          <div className="wl__done" aria-live="polite">
            <svg className="wl__check" viewBox="0 0 52 52" aria-hidden>
              <circle cx="26" cy="26" r="23" />
              <path d="M15.5 27.5l7 7 14-15" />
            </svg>
            <h2 id="wl-title" className="wl__title">
              {successType === 'account' ? 'สร้างบัญชีล่วงหน้าสำเร็จ' : 'ลงทะเบียนรับแจ้งเตือนแล้ว'}
            </h2>
            {successType === 'account' ? (
              <>
                <p className="wl__sub">
                  เราส่งลิงก์ยืนยันไปที่ <b>{fullAccountEmail || email}</b> แล้ว
                </p>
                <ol className="wl__steps">
                  <li>เปิดกล่องจดหมาย หรือโฟลเดอร์ Junk/Spam ของอีเมลมหาวิทยาลัย</li>
                  <li>กดลิงก์ยืนยันในอีเมลจาก CampusMate</li>
                  <li>วันเปิดตัวบน iOS เข้าสู่ระบบด้วยอีเมลและรหัสผ่านนี้ได้ทันที</li>
                </ol>
              </>
            ) : (
              <p className="wl__sub">
                เราบันทึก <b>{fullAccountEmail || email}</b> แล้ว และจะส่งอีเมลแจ้งทันทีที่เปิดให้ดาวน์โหลดบน App Store หรือ TestFlight
              </p>
            )}
            <img className="wl__done-art" src="/landing/mascots-matched.webp" alt="" width={640} height={436} />
            <button type="button" onClick={onClose} className="wl__submit">
              เข้าใจแล้ว
            </button>
          </div>
        ) : (
          <>
            <header className="wl__head">
              <img className="wl__art" src="/landing/mascots-waiting.webp" alt="" width={640} height={415} />
              <span className="wl__kicker">
                <Smartphone size={14} aria-hidden /> iPhone และ iPad · เร็วๆ นี้
              </span>
              <h2 id="wl-title" className="wl__title">CampusMate บน iOS กำลังมา</h2>
              <p className="wl__sub">
                {isAccount
                  ? 'สร้างบัญชีและยืนยันอีเมลไว้ก่อน เข้าใช้ได้ตั้งแต่วันแรกที่เปิดตัวบน App Store'
                  : 'ฝากอีเมลไว้ แล้วเราจะแจ้งทันทีที่เปิดให้ดาวน์โหลดบน App Store และ TestFlight'}
              </p>
            </header>

            <div className="wl__seg" role="radiogroup" aria-label="รูปแบบการลงทะเบียน" data-mode={mode}>
              <span className="wl__seg-knob" aria-hidden />
              <button type="button" role="radio" aria-checked={isAccount} onClick={() => switchMode('account')}>
                สร้างบัญชีล่วงหน้า <em>แนะนำ</em>
              </button>
              <button type="button" role="radio" aria-checked={!isAccount} onClick={() => switchMode('waitlist')}>
                รับแจ้งเตือนอย่างเดียว
              </button>
            </div>

            <form onSubmit={isAccount ? handleAccountSubmit : handleWaitlistSubmit} noValidate className="wl__form">
              {/* Honeypot anti-bot */}
              <input
                type="text"
                name="website"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                className="wl__trap"
                aria-hidden="true"
              />

              <div className="wl__field">
                <div className="wl__label-row">
                  <label htmlFor="wl-uni">มหาวิทยาลัย</label>
                  <span>{selectedUni.region}</span>
                </div>
                <div className="wl__chips" role="group" aria-label="มหาวิทยาลัยยอดนิยม">
                  {quickPicks.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      aria-pressed={selectedUni.id === u.id}
                      onClick={() => handleSelectUniversity(u)}
                    >
                      {u.shortName}
                    </button>
                  ))}
                </div>
                <div className="wl__select">
                  <GraduationCap size={18} aria-hidden />
                  <select
                    id="wl-uni"
                    value={selectedUniId}
                    onChange={(e) => {
                      const uni = SUPPORTED_UNIVERSITIES.find((u) => u.id === e.target.value);
                      if (uni) handleSelectUniversity(uni);
                    }}
                  >
                    <optgroup label="สถาบันยอดนิยม">
                      {popular.map((u) => (
                        <option key={u.id} value={u.id}>{u.name} — @{u.primaryDomain}</option>
                      ))}
                    </optgroup>
                    <optgroup label="ภาคใต้">
                      {SUPPORTED_UNIVERSITIES.filter((u) => u.region === 'ภาคใต้' && !u.popular).map((u) => (
                        <option key={u.id} value={u.id}>{u.name} — @{u.primaryDomain}</option>
                      ))}
                    </optgroup>
                    <optgroup label="กรุงเทพฯ และปริมณฑล">
                      {SUPPORTED_UNIVERSITIES.filter((u) => u.region.includes('กรุงเทพ') && !u.popular).map((u) => (
                        <option key={u.id} value={u.id}>{u.name} — @{u.primaryDomain}</option>
                      ))}
                    </optgroup>
                    <optgroup label="ภาคเหนือ / ภาคอีสาน / ภาคตะวันออก">
                      {SUPPORTED_UNIVERSITIES.filter((u) => ['ภาคเหนือ', 'ภาคอีสาน', 'ภาคตะวันออก'].includes(u.region) && !u.popular).map((u) => (
                        <option key={u.id} value={u.id}>{u.name} — @{u.primaryDomain}</option>
                      ))}
                    </optgroup>
                  </select>
                  <ChevronDown size={18} aria-hidden />
                </div>
              </div>

              <div className="wl__field">
                <label htmlFor="wl-email">
                  {isOther ? (isAccount ? 'อีเมลมหาวิทยาลัย' : 'อีเมลสำหรับรับการแจ้งเตือน') : 'รหัสนักศึกษา / ชื่อผู้ใช้'}
                </label>
                <div className="wl__input">
                  <Mail size={18} aria-hidden />
                  <input
                    id="wl-email"
                    type={isOther ? 'email' : 'text'}
                    inputMode={selectedUni.id === 'psu' ? 'numeric' : isOther ? 'email' : 'text'}
                    autoComplete={isOther ? 'email' : 'username'}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                    required
                    value={email}
                    onChange={(e) => handleEmailChange(e.target.value)}
                    placeholder={emailPlaceholder}
                    aria-describedby="wl-email-hint"
                  />
                  {!isOther ? <span className="wl__domain" title={`โดเมนอีเมล: @${activeDomain}`}>@{activeDomain}</span> : null}
                </div>
                {!isOther && selectedUni.allDomains.length > 1 ? (
                  <div className="wl__domains" role="group" aria-label="เลือกโดเมนอีเมล">
                    {selectedUni.allDomains.map((d) => (
                      <button key={d} type="button" aria-pressed={activeDomain === d} onClick={() => setActiveDomain(d)}>
                        @{d}
                      </button>
                    ))}
                  </div>
                ) : null}
                <p id="wl-email-hint" className="wl__hint">
                  {selectedUni.studentIdRule || 'ระบบจะส่งอีเมลแจ้งทันทีเมื่อแอปพร้อมดาวน์โหลด'}
                </p>
              </div>

              {isAccount ? (
                <>
                  <div className="wl__field">
                    <label htmlFor="wl-password">ตั้งรหัสผ่าน</label>
                    <div className="wl__input">
                      <LockKeyhole size={18} aria-hidden />
                      <input
                        id="wl-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={password}
                        maxLength={MAX_PASSWORD_LENGTH}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="อย่างน้อย 8 ตัวอักษร"
                        aria-describedby="wl-strength"
                      />
                      <button
                        type="button"
                        className="wl__eye"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    <div className="wl__strength" id="wl-strength" data-score={passwordScore}>
                      <div className="wl__bars" aria-hidden>
                        <i /><i /><i /><i />
                      </div>
                      <span>{password ? `ความปลอดภัย: ${strengthLabel}` : 'เกณฑ์รหัสผ่าน'}</span>
                    </div>
                    <ul className="wl__rules">
                      {passwordChecks.map((rule) => (
                        <li key={rule.label} data-ok={rule.ok || undefined}>
                          <Check size={14} aria-hidden />
                          {rule.label}
                          <span className="lp-sr">{rule.ok ? ' (ผ่านแล้ว)' : ' (ยังไม่ผ่าน)'}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="wl__field">
                    <div className="wl__label-row">
                      <label htmlFor="wl-confirm">ยืนยันรหัสผ่าน</label>
                      {password && confirmPassword ? (
                        <span className={password === confirmPassword ? 'wl__ok' : 'wl__bad'}>
                          {password === confirmPassword ? 'รหัสผ่านตรงกัน' : 'รหัสผ่านไม่ตรงกัน'}
                        </span>
                      ) : null}
                    </div>
                    <div className="wl__input">
                      <LockKeyhole size={18} aria-hidden />
                      <input
                        id="wl-confirm"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        maxLength={MAX_PASSWORD_LENGTH}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="กรอกรหัสผ่านอีกครั้ง"
                      />
                      <button
                        type="button"
                        className="wl__eye"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                      >
                        {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                </>
              ) : null}

              <label className="wl__consent">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span className="wl__box" aria-hidden><Check size={14} /></span>
                <span>
                  {isAccount ? 'ยินยอมสร้างบัญชี CampusMate และยอมรับ' : 'ยินยอมให้ CampusMate ส่งอีเมลแจ้งเตือนเมื่อเปิดตัวบน iOS ตาม'}{' '}
                  <a href="/privacy" target="_blank" rel="noopener noreferrer">นโยบายความเป็นส่วนตัว</a>
                </span>
              </label>

              {error ? (
                <div className="wl__error" role="alert">
                  <AlertCircle size={18} aria-hidden />
                  <span>{error}</span>
                </div>
              ) : null}

              <button type="submit" disabled={submitting} className="wl__submit">
                {submitting ? (
                  <>
                    <RefreshCw size={18} className="wl__spin" aria-hidden />
                    {isAccount ? 'กำลังสร้างบัญชี...' : 'กำลังบันทึก...'}
                  </>
                ) : isAccount ? (
                  'สร้างบัญชีและรับสิทธิ์วันเปิดตัว'
                ) : (
                  'ลงทะเบียนรับแจ้งเตือน'
                )}
              </button>
              <p className="wl__fine">
                ใช้ Android อยู่?{' '}
                <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">ดาวน์โหลดบน Google Play ได้เลย</a>
              </p>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
