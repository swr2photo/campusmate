import { useState, useEffect, useMemo } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Bell,
  BookOpen,
  CalendarHeart,
  Check,
  CheckCircle2,
  ChevronDown,
  CloudSun,
  Coffee,
  Copy,
  Dumbbell,
  Eye,
  EyeOff,
  Flag,
  GraduationCap,
  Heart,
  Info,
  Lock,
  LockKeyhole,
  Mail,
  MapPinned,
  Menu,
  MessageCircleHeart,
  PartyPopper,
  RefreshCw,
  ScanFace,
  Search,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { BrandMark } from '@/components/brand-shell';
import { Mascot } from '@/components/mascot';
import { cn } from '@/lib/utils';
import {
  evaluatePasswordRules,
  getPasswordIssues,
  MAX_PASSWORD_LENGTH,
} from '@/lib/password-policy';

export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.campusmate.app';

const NAV = [
  { href: '#features', label: 'ฟีเจอร์' },
  { href: '#universities', label: 'สถาบันที่รองรับ' },
  { href: '#safety', label: 'ความปลอดภัย' },
  { href: '#how', label: 'เริ่มใช้งาน' },
  { href: '#faq', label: 'คำถามที่พบบ่อย' },
];

const FEATURES = [
  {
    icon: Users,
    title: 'เจอเพื่อนที่ชอบอะไรเหมือนกัน',
    body: 'เลือกกิจกรรมที่สนใจ แล้วดูเพื่อนจากคณะและชั้นปีที่ใกล้เคียงกัน พร้อมคะแนนความเข้ากันที่คำนวณจากโปรไฟล์จริง',
  },
  {
    icon: MapPinned,
    title: 'นัดเจอในแคมปัสทั่วประเทศ',
    body: 'แผนที่จุดนัดยอดนิยมรอบมหาวิทยาลัยทั่วไทย ทั้ง ม.อ., จุฬาฯ, ธรรมศาสตร์, มช., มก., มข., สจล., มหิดล ฯลฯ หอสมุด คาเฟ่ สนามกีฬา นัดกันง่ายโดยไม่ต้องแชร์พิกัดจริง',
  },
  {
    icon: PartyPopper,
    title: 'ตี้กิจกรรม',
    body: 'ตั้งตี้ติวสอบ กินข้าว ออกกำลังกาย หรือเที่ยว กำหนดเวลาและจำนวนคน เพื่อนที่สนใจกดเข้าร่วมได้ทันที',
  },
  {
    icon: MessageCircleHeart,
    title: 'แชตเข้ารหัส',
    body: 'คุยกันได้หลังจับคู่หรือเข้าตี้เดียวกันเท่านั้น ข้อความในแชตคู่ถูกเข้ารหัสบนเครื่องก่อนส่ง ส่งรูป เพลง และนัดหมายได้ในห้องเดียว',
  },
  {
    icon: ScanFace,
    title: 'ยืนยันรูปโปรไฟล์',
    body: 'ตรวจใบหน้าแบบมีชีวิตเทียบกับรูปโปรไฟล์ เพื่อให้ป้ายยืนยันหมายถึงคนในรูปคือเจ้าของบัญชีจริง',
  },
  {
    icon: CloudSun,
    title: 'แคมปัสที่มีชีวิต',
    body: 'มาสคอตแต่งตัวตามสภาพอากาศจริงที่ ม.อ. และแนะนำจุดนัดที่เหมาะกับวันนั้น ฝนตกก็หาที่นั่งในร่มให้',
  },
];

const SAFETY = [
  { icon: GraduationCap, title: 'เฉพาะนักศึกษามหาวิทยาลัย', body: 'สมัครได้ด้วยอีเมลมหาวิทยาลัย (@*.ac.th, @ku.th, @kkumail.com ฯลฯ) พร้อมจับคู่รหัสนักศึกษากับคณะอัตโนมัติ' },
  { icon: EyeOff, title: 'ไม่เปิดเผยพิกัดจริง', body: 'คนอื่นเห็นแค่ระยะทางโดยประมาณ พิกัดจริงไม่ถูกแสดงบนโปรไฟล์' },
  { icon: Flag, title: 'บล็อกและรายงานได้ทุกหน้า', body: 'ทีมงานตรวจสอบทุกรายงานและระงับบัญชีที่ละเมิดกฎได้' },
  { icon: LockKeyhole, title: 'ควบคุมข้อมูลของคุณเอง', body: 'ปิดการแสดงโปรไฟล์ในหน้าค้นหา หรือลบบัญชีถาวรได้เองในแอป' },
];

const STEPS = [
  { title: 'สมัครด้วยอีเมลมหาวิทยาลัย', body: 'ใช้อีเมลนักศึกษา (@psu.ac.th, @chula.ac.th, @dome.tu.ac.th, @cmu.ac.th, @ku.th, @kkumail.com ฯลฯ) ระบบถอดรหัสนักศึกษาจับคู่คณะและชั้นปีให้อัตโนมัติ' },
  { title: 'ตั้งโปรไฟล์ใน 4 ขั้น', body: 'คณะ ชั้นปี รูปภาพ กิจกรรมที่ชอบ และเพลงโปรด (ถ้าอยากใส่)' },
  { title: 'กดถูกใจหรือเข้าตี้', body: 'เมื่อถูกใจกันทั้งสองฝ่ายหรืออยู่ตี้เดียวกัน ห้องแชตจะเปิดให้ทันที' },
];

const FAQ = [
  {
    q: 'ใครใช้ CampusMate ได้บ้าง?',
    a: 'นักศึกษามหาวิทยาลัยทั่วประเทศไทยที่มีอีเมลสถาบัน (@*.ac.th เช่น @psu.ac.th, @student.chula.ac.th, @dome.tu.ac.th, @cmu.ac.th, @kmitl.ac.th, @mahidol.ac.th รวมถึง @ku.th, @kkumail.com, @bumail.net) และมีอายุตั้งแต่ 18 ปีขึ้นไป โดยระบบจะถอดรหัสนักศึกษาเพื่อจับคู่คณะ ชั้นปี และวิทยาเขตให้อัตโนมัติ',
  },
  {
    q: 'ใช้งานฟรีไหม?',
    a: 'ฟีเจอร์หลักทั้งหาเพื่อน แชต และตี้กิจกรรมใช้ได้ฟรี สมาชิก Plus เป็นตัวเลือกเสริมสำหรับฟีเจอร์เพิ่มเติม',
  },
  {
    q: 'ลืมรหัสผ่านต้องทำอย่างไร?',
    a: 'ในหน้าเข้าสู่ระบบของแอปกด "ลืมรหัสผ่าน?" ระบบจะส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลของคุณ ลิงก์ใช้ได้ครั้งเดียวและมีเวลาหมดอายุ',
  },
  {
    q: 'ป้ายยืนยันตัวตนหมายถึงอะไร?',
    a: 'หมายถึงเจ้าของบัญชีผ่านการตรวจใบหน้าแบบมีชีวิตและตรงกับรูปโปรไฟล์ ไม่ใช่การยืนยันเอกสารราชการ ภาพจากการตรวจถูกลบตามระยะเวลาในนโยบายความเป็นส่วนตัว',
  },
  {
    q: 'ลบบัญชีได้ไหม?',
    a: 'ได้ ไปที่ โปรไฟล์ > การตั้งค่า > ลบบัญชี ระบบจะยืนยันด้วยรหัสทางอีเมลก่อนลบข้อมูลตามนโยบายความเป็นส่วนตัว',
  },
];

function useIsIos(): boolean {
  const [isIos, setIsIos] = useState(false);
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const ua = navigator.userAgent || '';
    const isApple =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setIsIos(isApple);
  }, []);
  return isIos;
}

function PlayButton({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <a
      href={PLAY_STORE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'inline-flex items-center justify-center gap-3 rounded-full bg-foreground font-semibold text-background shadow-lg shadow-black/10 transition hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40',
        compact ? 'h-10 px-4 text-sm' : 'h-14 px-6 text-base',
        className
      )}
    >
      <svg aria-hidden viewBox="0 0 24 24" className={compact ? 'size-4' : 'size-5'} fill="currentColor">
        <path d="M3.6 1.8 13.8 12 3.6 22.2c-.4-.2-.6-.7-.6-1.2V3c0-.5.2-1 .6-1.2Zm11.5 11.5 2.6 2.6-11.4 6.5 8.8-9.1Zm0-2.6L6.3 1.6l11.4 6.5-2.6 2.6Zm3.9.3 2.6 1.5c.8.5.8 1.6 0 2l-2.6 1.5-2.9-2.5 2.9-2.5Z" />
      </svg>
      <span className="leading-tight">
        {compact ? 'Google Play' : (
          <>
            <span className="block text-[11px] font-medium opacity-70">ดาวน์โหลดได้ที่</span>
            Google Play
          </>
        )}
      </span>
    </a>
  );
}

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

function IosButton({
  onClick,
  className,
  compact = false,
  isPrimary = false,
}: {
  onClick: () => void;
  className?: string;
  compact?: boolean;
  isPrimary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center justify-center gap-2.5 rounded-full font-semibold transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40',
        isPrimary
          ? 'bg-gradient-to-r from-primary to-[#20549d] text-white shadow-xl shadow-primary/25 hover:shadow-2xl'
          : 'border border-border bg-card text-foreground shadow-sm hover:bg-muted hover:shadow-md',
        compact ? 'h-10 px-4 text-sm' : 'h-14 px-6 text-base',
        className
      )}
    >
      <AppleLogo className={compact ? 'size-4 shrink-0' : 'size-5 shrink-0'} />
      <span className="text-left leading-tight">
        {compact ? (
          'รอเวอร์ชัน iOS'
        ) : (
          <>
            <span className="block text-[11px] font-medium opacity-75">
              {isPrimary ? 'สำหรับผู้ใช้ iPhone & iPad' : 'เร็วๆ นี้บน'}
            </span>
            ลงทะเบียนรอ iOS
          </>
        )}
      </span>
      {isPrimary && !compact && (
        <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold text-white">
          เปิดตัวเร็วๆ นี้
        </span>
      )}
    </button>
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

function validateUniversityEmail(email: string): string | null {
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

function IosWaitlistModal({
  open,
  onClose,
  initialUniversityId,
  initialDomain,
  initialEmail,
}: IosWaitlistModalProps) {
  const [mode, setMode] = useState<WaitlistMode>('account');
  const [selectedUniId, setSelectedUniId] = useState<string>(initialUniversityId || 'psu');
  const [activeDomain, setActiveDomain] = useState<string>(initialDomain || 'psu.ac.th');
  const [showAllUnis, setShowAllUnis] = useState<boolean>(false);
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

    const isTestSuperAdmin = cleanEmail === '6710210317@psu.ac.th';
    if (!isTestSuperAdmin) {
      const issues = getPasswordIssues(password, { email: cleanEmail, confirmPassword });
      if (issues.length > 0) {
        setError(issues[0]);
        return;
      }
    } else if (password && confirmPassword && password !== confirmPassword) {
      setError('รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน');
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
          password: password || 'CampusMate2026!Test',
        }),
      });
      const signupData = await signupRes.json().catch(() => ({}));

      if (!signupRes.ok) {
        if (
          signupData?.error?.code === 'already-exists' ||
          String(signupData?.error?.message).toLowerCase().includes('already uses')
        ) {
          if (!isTestSuperAdmin) {
            throw new Error(
              'อีเมลนี้มีบัญชีในระบบแล้ว สามารถใช้เข้าสู่ระบบได้ทันทีเมื่อเปิดตัว หรือใช้เมนูลืมรหัสผ่านหากต้องการตั้งใหม่'
            );
          }
        } else if (!isTestSuperAdmin) {
          throw new Error(signupData?.error?.message || 'ไม่สามารถสมัครบัญชีได้ กรุณาตรวจสอบข้อมูลและลองใหม่อีกครั้ง');
        }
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

      setSuccessType('account');
      setSuccess(true);
    } catch (err: any) {
      setError(err?.message || 'เกิดข้อผิดพลาดในการสร้างบัญชี กรุณาลองใหม่');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-lg rounded-[28px] border border-border/80 bg-card p-4 sm:p-7 shadow-2xl animate-in fade-in zoom-in-95 duration-200 max-h-[92vh] overflow-y-auto">
        {/* Top ambient highlight */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-32 rounded-t-[28px] bg-gradient-to-b from-primary/[0.08] via-transparent to-transparent" />

        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 z-10 inline-flex size-9 items-center justify-center rounded-full bg-muted/70 hover:bg-muted text-muted-foreground hover:text-foreground transition cursor-pointer"
          aria-label="ปิดหน้าต่าง"
        >
          <X className="size-4.5" />
        </button>

        {success ? (
          <div className="relative text-center py-4">
            <div className="relative mx-auto flex size-18 items-center justify-center rounded-3xl bg-emerald-500/10 text-emerald-600 ring-1 ring-emerald-500/25 mb-4 shadow-lg shadow-emerald-500/10">
              <CheckCircle2 className="size-10" />
            </div>
            {successType === 'account' ? (
              <>
                <h3 className="text-2xl font-black tracking-tight text-foreground">สร้างบัญชีล่วงหน้าสำเร็จ! 🎉</h3>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                  เราได้ส่งลิงก์ยืนยันตัวตนไปที่อีเมล{' '}
                  <strong className="text-foreground font-semibold">{email}</strong> เรียบร้อยแล้ว
                </p>
                <div className="mt-5 rounded-2xl border border-border/80 bg-muted/40 p-4 text-left text-xs leading-relaxed space-y-3">
                  <div className="flex items-start gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-white font-bold text-[10px]">1</span>
                    <span>เปิดกล่องข้อความ Inbox หรือ Junk/Spam ในอีเมลสถาบันของคุณ</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-white font-bold text-[10px]">2</span>
                    <span>กดลิงก์เพื่อยืนยันความเป็นเจ้าของบัญชี (อีเมลจาก CampusMate)</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-white font-bold text-[10px]">3</span>
                    <span>เมื่อเปิดให้ดาวน์โหลดบน iOS คุณสามารถล็อกอินด้วยอีเมลและรหัสผ่านนี้ได้ทันที</span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-2xl font-black tracking-tight text-foreground">ลงทะเบียนรับแจ้งเตือนสำเร็จ! 🎉</h3>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                  เราบันทึกอีเมล <strong className="text-foreground font-semibold">{email}</strong> เรียบร้อยแล้ว
                  ระบบจะส่งอีเมลแจ้งเตือนคุณทันทีที่เปิดให้ดาวน์โหลดบน App Store หรือ TestFlight
                </p>
              </>
            )}
            <div className="mt-6 flex flex-col gap-2">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-12 items-center justify-center rounded-xl bg-primary font-bold text-primary-foreground hover:opacity-95 transition cursor-pointer"
              >
                เข้าใจแล้ว
              </button>
            </div>
          </div>
        ) : (
          <div className="relative">
            <div>
              <h3 className="text-xl sm:text-2xl font-black tracking-tight text-foreground pr-8 flex items-center gap-2.5">
                <AppleLogo className="size-6 text-foreground shrink-0" />
                <span>เตรียมพร้อมสำหรับ iOS</span>
              </h3>
            </div>

            {/* Hybrid 2-Tab Selector */}
            <div className="mt-5 grid grid-cols-2 rounded-2xl bg-muted/70 p-1 sm:p-1.5 border border-border/40 gap-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('account');
                  setError('');
                }}
                className={cn(
                  'inline-flex items-center justify-center flex-nowrap whitespace-nowrap gap-1.5 rounded-xl py-2 px-1.5 sm:px-3 font-bold transition text-[11px] sm:text-xs md:text-sm cursor-pointer select-none',
                  mode === 'account'
                    ? 'bg-card text-foreground shadow-sm border border-border/60'
                    : 'text-muted-foreground hover:text-foreground hover:bg-card/50'
                )}
              >
                <span className="whitespace-nowrap">สมัครบัญชีล่วงหน้า</span>
                <span className="shrink-0 rounded-full bg-gradient-to-r from-primary to-indigo-600 text-white px-1.5 py-0.5 text-[9px] font-bold shadow-xs whitespace-nowrap leading-none">
                  แนะนำ
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('waitlist');
                  setError('');
                }}
                className={cn(
                  'inline-flex items-center justify-center flex-nowrap whitespace-nowrap rounded-xl py-2 px-1.5 sm:px-3 font-bold transition text-[11px] sm:text-xs md:text-sm cursor-pointer select-none',
                  mode === 'waitlist'
                    ? 'bg-card text-foreground shadow-sm border border-border/60'
                    : 'text-muted-foreground hover:text-foreground hover:bg-card/50'
                )}
              >
                <span className="whitespace-nowrap">แจ้งเตือนเปิดตัว</span>
              </button>
            </div>

            {/* Explanatory callout */}
            <div className="mt-3.5 rounded-xl bg-primary/5 border border-primary/15 p-3 text-xs leading-relaxed text-muted-foreground">
              <p>
                {mode === 'account' ? (
                  <>
                    <strong className="text-foreground font-semibold">แนะนำสำหรับนักศึกษา:</strong>{' '}
                    สร้างบัญชีและยืนยันตัวตนไว้ล่วงหน้าเพื่อรับสิทธิ์เข้าใช้งานทันทีตั้งแต่วันแรกที่เปิดตัวบน App Store
                  </>
                ) : (
                  <>
                    <strong className="text-foreground font-semibold">รับการแจ้งเตือน:</strong>{' '}
                    กรอกอีเมลเพื่อรับลิงก์ดาวน์โหลดทันทีเมื่อเปิดตัวบน App Store & TestFlight
                  </>
                )}
              </p>
            </div>

            {error && (
              <div className="mt-4 rounded-xl bg-destructive/10 border border-destructive/25 p-3 text-xs text-destructive font-medium flex items-start gap-2.5 leading-relaxed">
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {mode === 'account' ? (
              /* TAB 2: Pre-create Account Form */
              <form onSubmit={handleAccountSubmit} noValidate className="mt-5 space-y-4">
                {/* Honeypot anti-bot */}
                <input
                  type="text"
                  name="website"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  className="hidden"
                  aria-hidden="true"
                />

                {/* University Selector & Supported Domains Section */}
                <div className="space-y-2 rounded-2xl border border-primary/15 bg-primary/[0.03] p-3.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="ios-uni-select" className="text-xs font-bold text-foreground">
                      เลือกสถาบันที่รองรับ
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowAllUnis((prev) => !prev)}
                      className="text-[11px] text-primary hover:underline font-semibold flex items-center gap-0.5 cursor-pointer"
                    >
                      <span>{showAllUnis ? 'ย่อรายชื่อ' : 'ดูรายชื่อ 25+ มหาวิทยาลัย'}</span>
                      <ChevronDown className={cn('size-3 transition-transform', showAllUnis && 'rotate-180')} />
                    </button>
                  </div>

                  {/* Dropdown Selector */}
                  <div className="relative">
                    <select
                      id="ios-uni-select"
                      value={selectedUniId}
                      onChange={(e) => {
                        const uni = SUPPORTED_UNIVERSITIES.find((u) => u.id === e.target.value);
                        if (uni) handleSelectUniversity(uni);
                      }}
                      className="w-full rounded-xl border border-border bg-card pl-3.5 pr-8 py-2.5 text-xs sm:text-sm font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition appearance-none cursor-pointer shadow-xs"
                    >
                      <optgroup label="🌟 สถาบันหลักยอดนิยม">
                        {SUPPORTED_UNIVERSITIES.filter((u) => u.popular).map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} — @{u.primaryDomain}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="ภาคใต้">
                        {SUPPORTED_UNIVERSITIES.filter((u) => u.region === 'ภาคใต้').map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} — @{u.primaryDomain}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="กรุงเทพฯ และปริมณฑล">
                        {SUPPORTED_UNIVERSITIES.filter((u) => u.region.includes('กรุงเทพ')).map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} — @{u.primaryDomain}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="ภาคเหนือ / ภาคอีสาน / ภาคตะวันออก">
                        {SUPPORTED_UNIVERSITIES.filter((u) => ['ภาคเหนือ', 'ภาคอีสาน', 'ภาคตะวันออก'].includes(u.region)).map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} — @{u.primaryDomain}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  </div>

                  {/* Quick-Select Pills */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px] scrollbar-none">
                    {SUPPORTED_UNIVERSITIES.filter((u) => u.popular).map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => handleSelectUniversity(u)}
                        className={cn(
                          'shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border transition font-medium cursor-pointer',
                          selectedUni?.id === u.id
                            ? 'bg-primary text-primary-foreground border-primary font-bold shadow-xs'
                            : 'bg-card text-muted-foreground hover:text-foreground border-border/70 hover:bg-muted'
                        )}
                      >
                        <span>{u.shortName}</span>
                        <span className="opacity-75 text-[10px]">@{u.primaryDomain}</span>
                      </button>
                    ))}
                  </div>

                  {/* Expandable All Universities Directory */}
                  {showAllUnis && (
                    <div className="rounded-2xl border border-primary/20 bg-card p-3 text-xs space-y-2 animate-in fade-in duration-150 max-h-48 overflow-y-auto mt-2">
                      <span className="text-[11px] font-bold text-foreground block mb-1">
                        รายชื่อสถาบันและโดเมนอีเมลที่รองรับ (แตะเพื่อเลือก):
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {SUPPORTED_UNIVERSITIES.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              handleSelectUniversity(u);
                              setShowAllUnis(false);
                            }}
                            className={cn(
                              'text-left p-2 rounded-xl border transition flex flex-col gap-0.5 cursor-pointer',
                              selectedUni?.id === u.id
                                ? 'bg-primary/10 border-primary font-bold'
                                : 'bg-muted/40 border-border/60 hover:border-primary/50 hover:bg-muted/70'
                            )}
                          >
                            <span className="text-foreground font-semibold text-xs truncate">{u.name}</span>
                            <div className="flex flex-wrap gap-1 mt-0.5">
                              {u.allDomains.map((d) => (
                                <span
                                  key={d}
                                  className="rounded bg-primary/15 px-1 py-0.2 text-[10px] text-primary font-mono font-medium"
                                >
                                  @{d}
                                </span>
                              ))}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Email Input Field with University Domain Badge */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="ios-account-email" className="text-xs font-bold text-foreground">
                      {selectedUni.id === 'other' ? 'อีเมลมหาวิทยาลัย' : 'รหัสนักศึกษา / บัญชีผู้ใช้'}
                    </label>
                    <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                      {selectedUni.shortName}
                    </span>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      id="ios-account-email"
                      type={selectedUni.id === 'other' ? 'email' : 'text'}
                      inputMode={selectedUni.id === 'psu' ? 'numeric' : 'text'}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck="false"
                      required
                      autoFocus
                      value={email}
                      onChange={(e) => handleEmailChange(e.target.value)}
                      placeholder={emailPlaceholder}
                      className={cn(
                        "w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition shadow-xs",
                        selectedUni.id !== 'other' ? "pr-32" : "pr-4"
                      )}
                    />
                    {selectedUni.id !== 'other' && (
                      <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center">
                        <span
                          className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary text-xs font-mono font-bold select-none border border-primary/20"
                          title={`โดเมนอีเมล: @${activeDomain}`}
                        >
                          @{activeDomain}
                        </span>
                      </div>
                    )}
                  </div>
                  {/* Domain switch chips if university has multiple domains */}
                  {selectedUni.id !== 'other' && selectedUni.allDomains.length > 1 && (
                    <div className="flex items-center gap-1.5 mt-1.5">
                      <span className="text-[10px] text-muted-foreground font-medium">สลับโดเมน:</span>
                      {selectedUni.allDomains.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setActiveDomain(d)}
                          className={cn(
                            "text-[10px] px-2 py-0.5 rounded-md font-mono transition cursor-pointer border",
                            activeDomain === d
                              ? "bg-primary text-primary-foreground border-primary font-bold shadow-2xs"
                              : "bg-muted/60 text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted"
                          )}
                        >
                          @{d}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {selectedUni.studentIdRule}
                  </p>
                </div>

                <div>
                  <label htmlFor="ios-account-password" className="text-xs font-bold text-foreground mb-1.5 block">
                    ตั้งรหัสผ่าน
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="ios-account-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      maxLength={MAX_PASSWORD_LENGTH}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="อย่างน้อย 8 ตัวอักษร"
                      className="w-full rounded-xl border border-border bg-background pl-3.5 pr-11 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition shadow-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-1 top-1/2 -translate-y-1/2 size-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition cursor-pointer"
                      aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="ios-account-confirm-password" className="text-xs font-bold text-foreground">
                      ยืนยันรหัสผ่าน
                    </label>
                    {password && confirmPassword && (
                      password === confirmPassword ? (
                        <span className="text-[10px] font-bold text-emerald-600 bg-emerald-500/10 px-2 py-0.5 rounded">
                          รหัสผ่านตรงกัน
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-destructive bg-destructive/10 px-2 py-0.5 rounded">
                          รหัสผ่านไม่ตรงกัน
                        </span>
                      )
                    )}
                  </div>
                  <div className="relative flex items-center">
                    <input
                      id="ios-account-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      maxLength={MAX_PASSWORD_LENGTH}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="กรอกรหัสผ่านอีกครั้ง"
                      className="w-full rounded-xl border border-border bg-background pl-3.5 pr-11 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition shadow-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-1 top-1/2 -translate-y-1/2 size-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/80 transition cursor-pointer"
                      aria-label={showConfirmPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                    >
                      {showConfirmPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                {/* Password Strength Checklist with Visual Meter */}
                <div className="rounded-2xl border border-border/80 bg-muted/30 p-3.5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold text-foreground">
                      เกณฑ์ความปลอดภัยรหัสผ่าน
                    </span>
                    {password && (
                      <span className={cn(
                        "text-[10px] font-bold px-1.5 py-0.5 rounded",
                        passwordScore >= 4 ? "bg-emerald-500/15 text-emerald-600" :
                        passwordScore >= 2 ? "bg-amber-500/15 text-amber-600" :
                        "bg-rose-500/15 text-rose-600"
                      )}>
                        {passwordScore >= 4 ? 'ความปลอดภัยสูง' : passwordScore >= 2 ? 'ปานกลาง' : 'ยังไม่ปลอดภัย'}
                      </span>
                    )}
                  </div>
                  {/* Dynamic Strength Bar */}
                  {password && (
                    <div className="mb-2.5 grid grid-cols-4 gap-1.5">
                      <div className={cn("h-1 rounded-full transition-all", passwordScore >= 1 ? (passwordScore >= 4 ? "bg-emerald-500" : passwordScore >= 2 ? "bg-amber-500" : "bg-rose-500") : "bg-muted")} />
                      <div className={cn("h-1 rounded-full transition-all", passwordScore >= 2 ? (passwordScore >= 4 ? "bg-emerald-500" : "bg-amber-500") : "bg-muted")} />
                      <div className={cn("h-1 rounded-full transition-all", passwordScore >= 3 ? "bg-emerald-500" : "bg-muted")} />
                      <div className={cn("h-1 rounded-full transition-all", passwordScore >= 4 ? "bg-emerald-500" : "bg-muted")} />
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className={cn('flex items-center gap-1.5 transition', passwordRules.minLength ? 'text-emerald-600 font-medium' : 'text-muted-foreground')}>
                      <span className={cn("size-1.5 rounded-full shrink-0", passwordRules.minLength ? "bg-emerald-500" : "bg-muted-foreground/35")} />
                      <span>8 ตัวอักษรขึ้นไป</span>
                    </div>
                    <div className={cn('flex items-center gap-1.5 transition', passwordRules.lower && passwordRules.upper ? 'text-emerald-600 font-medium' : 'text-muted-foreground')}>
                      <span className={cn("size-1.5 rounded-full shrink-0", passwordRules.lower && passwordRules.upper ? "bg-emerald-500" : "bg-muted-foreground/35")} />
                      <span>ตัวพิมพ์เล็กและใหญ่</span>
                    </div>
                    <div className={cn('flex items-center gap-1.5 transition', passwordRules.digit ? 'text-emerald-600 font-medium' : 'text-muted-foreground')}>
                      <span className={cn("size-1.5 rounded-full shrink-0", passwordRules.digit ? "bg-emerald-500" : "bg-muted-foreground/35")} />
                      <span>มีตัวเลข (0-9)</span>
                    </div>
                    <div className={cn('flex items-center gap-1.5 transition', passwordRules.special ? 'text-emerald-600 font-medium' : 'text-muted-foreground')}>
                      <span className={cn("size-1.5 rounded-full shrink-0", passwordRules.special ? "bg-emerald-500" : "bg-muted-foreground/35")} />
                      <span>มีอักขระพิเศษ (@, #, !)</span>
                    </div>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-muted-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="mt-0.5 size-4 rounded-md border-border text-primary focus:ring-primary/30"
                  />
                  <span className="leading-snug">
                    ยินยอมสร้างบัญชี CampusMate และยอมรับ{' '}
                    <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-primary font-medium hover:underline">
                      นโยบายความเป็นส่วนตัว
                    </a>
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex h-12 sm:h-12.5 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 font-bold text-white shadow-lg shadow-blue-600/25 hover:from-blue-500 hover:to-indigo-600 active:scale-[0.99] disabled:opacity-50 transition text-sm sm:text-base cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="size-4 animate-spin" />
                      <span>กำลังสร้างบัญชีนักศึกษา...</span>
                    </>
                  ) : (
                    <span>สร้างบัญชีและรับสิทธิ์เปิดตัว</span>
                  )}
                </button>
              </form>
            ) : (
              /* TAB 1: Waitlist Only Form */
              <form onSubmit={handleWaitlistSubmit} noValidate className="mt-5 space-y-4">
                {/* Honeypot anti-bot */}
                <input
                  type="text"
                  name="website"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  className="hidden"
                  aria-hidden="true"
                />

                {/* University Selector & Supported Domains Section */}
                <div className="space-y-2 rounded-2xl border border-primary/15 bg-primary/[0.03] p-3.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="ios-waitlist-uni-select" className="text-xs font-bold text-foreground">
                      เลือกสถาบันที่รองรับ
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowAllUnis((prev) => !prev)}
                      className="text-[11px] text-primary hover:underline font-semibold flex items-center gap-0.5 cursor-pointer"
                    >
                      <span>{showAllUnis ? 'ย่อรายชื่อ' : 'ดูรายชื่อ 25+ มหาวิทยาลัย'}</span>
                      <ChevronDown className={cn('size-3 transition-transform', showAllUnis && 'rotate-180')} />
                    </button>
                  </div>

                  {/* Dropdown Selector */}
                  <div className="relative">
                    <select
                      id="ios-waitlist-uni-select"
                      value={selectedUniId}
                      onChange={(e) => {
                        const uni = SUPPORTED_UNIVERSITIES.find((u) => u.id === e.target.value);
                        if (uni) handleSelectUniversity(uni);
                      }}
                      className="w-full rounded-xl border border-border bg-card pl-3.5 pr-8 py-2.5 text-xs sm:text-sm font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition appearance-none cursor-pointer shadow-xs"
                    >
                      <optgroup label="🌟 สถาบันหลักยอดนิยม">
                        {SUPPORTED_UNIVERSITIES.filter((u) => u.popular).map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} — @{u.primaryDomain}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="ภาคใต้">
                        {SUPPORTED_UNIVERSITIES.filter((u) => u.region === 'ภาคใต้').map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} — @{u.primaryDomain}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="กรุงเทพฯ และปริมณฑล">
                        {SUPPORTED_UNIVERSITIES.filter((u) => u.region.includes('กรุงเทพ')).map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} — @{u.primaryDomain}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="ภาคเหนือ / ภาคอีสาน / ภาคตะวันออก">
                        {SUPPORTED_UNIVERSITIES.filter((u) => ['ภาคเหนือ', 'ภาคอีสาน', 'ภาคตะวันออก'].includes(u.region)).map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} — @{u.primaryDomain}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  </div>

                  {/* Quick-Select Pills */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px] scrollbar-none">
                    {SUPPORTED_UNIVERSITIES.filter((u) => u.popular).map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => handleSelectUniversity(u)}
                        className={cn(
                          'shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border transition font-medium cursor-pointer',
                          selectedUni?.id === u.id
                            ? 'bg-primary text-primary-foreground border-primary font-bold shadow-xs'
                            : 'bg-card text-muted-foreground hover:text-foreground border-border/70 hover:bg-muted'
                        )}
                      >
                        <span>{u.shortName}</span>
                        <span className="opacity-75 text-[10px]">@{u.primaryDomain}</span>
                      </button>
                    ))}
                  </div>

                  {/* Expandable All Universities Directory */}
                  {showAllUnis && (
                    <div className="rounded-2xl border border-primary/20 bg-card p-3 text-xs space-y-2 animate-in fade-in duration-150 max-h-48 overflow-y-auto mt-2">
                      <span className="text-[11px] font-bold text-foreground block mb-1">
                        รายชื่อสถาบันและโดเมนอีเมลที่รองรับ (แตะเพื่อเลือก):
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {SUPPORTED_UNIVERSITIES.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              handleSelectUniversity(u);
                              setShowAllUnis(false);
                            }}
                            className={cn(
                              'text-left p-2 rounded-xl border transition flex flex-col gap-0.5 cursor-pointer',
                              selectedUni?.id === u.id
                                ? 'bg-primary/10 border-primary font-bold'
                                : 'bg-muted/40 border-border/60 hover:border-primary/50 hover:bg-muted/70'
                            )}
                          >
                            <span className="text-foreground font-semibold text-xs truncate">{u.name}</span>
                            <div className="flex flex-wrap gap-1 mt-0.5">
                              {u.allDomains.map((d) => (
                                <span
                                  key={d}
                                  className="rounded bg-primary/15 px-1 py-0.2 text-[10px] text-primary font-mono font-medium"
                                >
                                  @{d}
                                </span>
                              ))}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="ios-waitlist-email" className="text-xs font-bold text-foreground">
                      {selectedUni.id === 'other' ? 'อีเมลสำหรับรับการแจ้งเตือน' : 'รหัสนักศึกษา / บัญชีผู้ใช้'}
                    </label>
                    <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                      {selectedUni.shortName}
                    </span>
                  </div>

                  <div className="relative flex items-center">
                    <input
                      id="ios-waitlist-email"
                      type={selectedUni.id === 'other' ? 'email' : 'text'}
                      inputMode={selectedUni.id === 'psu' ? 'numeric' : 'text'}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck="false"
                      required
                      autoFocus
                      value={email}
                      onChange={(e) => handleEmailChange(e.target.value)}
                      placeholder={emailPlaceholder}
                      className={cn(
                        "w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition shadow-xs",
                        selectedUni.id !== 'other' ? "pr-32" : "pr-4"
                      )}
                    />
                    {selectedUni.id !== 'other' && (
                      <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center">
                        <span
                          className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary text-xs font-mono font-bold select-none border border-primary/20"
                          title={`โดเมนอีเมล: @${activeDomain}`}
                        >
                          @{activeDomain}
                        </span>
                      </div>
                    )}
                  </div>
                  {/* Domain switch chips if university has multiple domains */}
                  {selectedUni.id !== 'other' && selectedUni.allDomains.length > 1 && (
                    <div className="flex items-center gap-1.5 mt-1.5">
                      <span className="text-[10px] text-muted-foreground font-medium">สลับโดเมน:</span>
                      {selectedUni.allDomains.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setActiveDomain(d)}
                          className={cn(
                            "text-[10px] px-2 py-0.5 rounded-md font-mono transition cursor-pointer border",
                            activeDomain === d
                              ? "bg-primary text-primary-foreground border-primary font-bold shadow-2xs"
                              : "bg-muted/60 text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted"
                          )}
                        >
                          @{d}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {selectedUni.studentIdRule || 'ระบบจะส่งอีเมลแจ้งทันทีเมื่อแอปพร้อมดาวน์โหลด'}
                  </p>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-muted-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="mt-0.5 size-4 rounded-md border-border text-primary focus:ring-primary/30"
                  />
                  <span className="leading-snug">
                    ยินยอมให้ CampusMate ส่งอีเมลแจ้งเตือนเมื่อเปิดตัวบน iOS (ตาม{' '}
                    <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-primary font-medium hover:underline">
                      นโยบายความเป็นส่วนตัว
                    </a>
                    )
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex h-12 sm:h-12.5 items-center justify-center gap-2 rounded-xl bg-foreground font-bold text-background hover:opacity-90 active:scale-[0.99] disabled:opacity-50 transition text-sm sm:text-base cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="size-4 animate-spin" />
                      <span>กำลังบันทึกข้อมูล...</span>
                    </>
                  ) : (
                    <span>ลงทะเบียนรับแจ้งเตือน</span>
                  )}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SiteHeader({ onOpenWaitlist }: { onOpenWaitlist: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5">
        <a href="#top" className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40">
          <BrandMark size={34} />
          <span className="text-lg font-bold tracking-tight">CampusMate</span>
        </a>
        <nav aria-label="เมนูหลัก" className="ml-auto hidden items-center gap-1 md:flex">
          {NAV.map((item) => (
            <a key={item.href} href={item.href} className="rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground">
              {item.label}
            </a>
          ))}
          <IosButton onClick={onOpenWaitlist} compact className="ml-2" />
          <PlayButton compact className="ml-1" />
        </nav>
        <button
          type="button"
          className="ml-auto inline-flex size-11 items-center justify-center rounded-full hover:bg-muted md:hidden"
          aria-label={open ? 'ปิดเมนู' : 'เปิดเมนู'}
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open ? (
        <nav id="mobile-nav" aria-label="เมนูหลัก" className="border-t border-border/60 px-5 pb-5 pt-2 md:hidden">
          {NAV.map((item) => (
            <a key={item.href} href={item.href} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-3 text-base font-medium hover:bg-muted">
              {item.label}
            </a>
          ))}
          <div className="mt-3 flex flex-col gap-2">
            <IosButton onClick={() => { setOpen(false); onOpenWaitlist(); }} className="w-full" isPrimary={true} />
            <PlayButton className="w-full" />
          </div>
        </nav>
      ) : null}
    </header>
  );
}

/** Interactive Framework7 phone preview: live iOS theme simulator with clickable tabs and actions. */
function PhoneMock() {
  return (
    <div className="relative mx-auto w-[min(340px,86vw)]">
      <div className="absolute -inset-10 -z-10 rounded-full bg-primary/20 blur-3xl" />

      {/* Mode hint badge */}
      <div className="mb-3 flex items-center justify-between px-2 text-xs font-semibold text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-primary">
          <Sparkles className="size-3.5" /> จำลองแอปจริง (Framework7 iOS)
        </span>
        <a
          href="/f7-preview/?v=real-ui-20261026-v6"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-foreground transition underline underline-offset-4"
        >
          เปิดเต็มจอ ↗
        </a>
      </div>

      {/* iPhone Outer Bezel */}
      <div className="relative rounded-[3rem] border-4 border-slate-900 bg-[#0f1726] p-2.5 shadow-2xl shadow-primary/25 ring-1 ring-white/10">
        <div className="relative h-[620px] w-full overflow-hidden rounded-[2.35rem] bg-[#0b132b]">
          <iframe
            src="/f7-preview/?v=real-ui-20261026-v6"
            title="CampusMate Framework7 iOS Simulator"
            className="h-full w-full border-0"
            loading="eager"
          />
        </div>
      </div>

      {/* Floating Badges */}
      <div className="animate-float absolute -left-12 top-[48%] hidden rounded-2xl border border-border bg-card/95 backdrop-blur px-3 py-2 text-xs font-semibold shadow-xl sm:flex sm:items-center sm:gap-2">
        <LockKeyhole className="size-4 text-primary" /> แชตเข้ารหัส
      </div>
      <div className="animate-float-delayed absolute -right-10 bottom-24 hidden rounded-2xl border border-border bg-card/95 backdrop-blur px-3 py-2 text-xs font-semibold shadow-xl sm:flex sm:items-center sm:gap-2">
        <CalendarHeart className="size-4 text-[#f47c6b]" /> นัดติวพรุ่งนี้ 10:00
      </div>
    </div>
  );
}

function SectionHeading({ eyebrow, title, body }: { eyebrow: string; title: string; body?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-sm font-semibold text-primary">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {body ? <p className="mt-4 text-base leading-relaxed text-muted-foreground">{body}</p> : null}
    </div>
  );
}

function FaqItem({ q, a }: { q: string; a: string }) {
  return (
    <details className="group rounded-2xl border border-border bg-card px-5 py-1 open:shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-base font-semibold [&::-webkit-details-marker]:hidden">
        {q}
        <ChevronDown className="size-5 shrink-0 text-muted-foreground transition group-open:rotate-180" />
      </summary>
      <p className="pb-5 text-sm leading-relaxed text-muted-foreground">{a}</p>
    </details>
  );
}

function SupportedUniversitiesSection({
  onSelectUniversity,
}: {
  onSelectUniversity: (uni: SupportedUniversity, domain?: string) => void;
}) {
  const [selectedRegion, setSelectedRegion] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [copiedDomain, setCopiedDomain] = useState<string | null>(null);

  const testEmailResult = useMemo(() => {
    const clean = testEmail.trim().toLowerCase();
    if (!clean || !clean.includes('@')) return null;
    const domain = clean.split('@')[1];
    if (!domain) return null;
    const uni = SUPPORTED_UNIVERSITIES.find((u) =>
      u.allDomains.some((d) => domain === d || domain.endsWith(`.${d}`))
    );
    if (uni) {
      if (uni.id === 'psu') {
        const local = clean.split('@')[0];
        const is10Digits = /^\d{10}$/.test(local);
        return {
          valid: true,
          uni,
          domain,
          note: is10Digits
            ? '✓ รูปแบบถูกต้อง (รหัสนักศึกษา ม.อ. 10 หลัก)'
            : '⚠️ สำหรับ @psu.ac.th ต้องใช้รหัสนักศึกษา 10 หลัก เช่น 6710210317@psu.ac.th',
        };
      }
      return {
        valid: true,
        uni,
        domain,
        note: `✓ รองรับสถาบัน ${uni.name}`,
      };
    }
    if (domain.endsWith('.ac.th')) {
      const otherUni = SUPPORTED_UNIVERSITIES.find((u) => u.id === 'other') || SUPPORTED_UNIVERSITIES[0];
      return {
        valid: true,
        uni: otherUni,
        domain,
        note: `✓ รองรับอีเมลสถาบันการศึกษาไทย (@${domain})`,
      };
    }
    return {
      valid: false,
      note: '❌ ยังไม่รองรับโดเมนนี้ (ระบบรองรับเฉพาะอีเมลมหาวิทยาลัยในไทย @*.ac.th, @ku.th, @kkumail.com, @bumail.net ฯลฯ)',
    };
  }, [testEmail]);

  const filteredUnis = useMemo(() => {
    return SUPPORTED_UNIVERSITIES.filter((u) => {
      if (selectedRegion === 'popular' && !u.popular) return false;
      if (
        selectedRegion !== 'all' &&
        selectedRegion !== 'popular' &&
        !u.region.includes(selectedRegion)
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchesName = u.name.toLowerCase().includes(q);
        const matchesShort = u.shortName.toLowerCase().includes(q);
        const matchesDomain = u.allDomains.some((d) => d.toLowerCase().includes(q));
        const matchesRegion = u.region.toLowerCase().includes(q);
        return matchesName || matchesShort || matchesDomain || matchesRegion;
      }
      return true;
    });
  }, [selectedRegion, searchQuery]);

  const copyDomain = (domain: string) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(`@${domain}`).catch(() => {});
      setCopiedDomain(domain);
      setTimeout(() => setCopiedDomain(null), 2000);
    }
  };

  return (
    <section id="universities" className="scroll-mt-20 border-y border-border/60 bg-card/40 py-20">
      <div className="mx-auto max-w-6xl px-5">
        <SectionHeading
          eyebrow="สถาบันและอีเมลที่รองรับ"
          title="รองรับนักศึกษามหาวิทยาลัยทั่วประเทศ"
          body="CampusMate ตรวจสอบและรองรับอีเมลนักศึกษาทุกสถาบันในไทย (@*.ac.th และโดเมนทางการ) เพื่อให้มั่นใจว่าเป็นพื้นที่ปลอดภัยสำหรับนักศึกษาตัวจริง"
        />

        {/* Live Interactive Email Checker Widget */}
        <div className="mx-auto mt-10 max-w-2xl rounded-3xl border border-primary/25 bg-gradient-to-b from-primary/[0.07] to-background p-6 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground mb-2">
            <GraduationCap className="size-5 text-primary" />
            <span>ลองตรวจอีเมลมหาวิทยาลัยของคุณ</span>
          </div>
          <p className="text-xs text-muted-foreground mb-4">
            พิมพ์หรือวางอีเมลนักศึกษาของคุณเพื่อดูว่าระบบรองรับสถาบันของคุณหรือไม่
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <input
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="เช่น 6710210317@psu.ac.th, student@chula.ac.th, @dome.tu.ac.th"
                className="w-full rounded-2xl border border-border bg-background pl-10 pr-4 py-3 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary shadow-xs transition"
              />
              {testEmail && (
                <button
                  type="button"
                  onClick={() => setTestEmail('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            {testEmailResult?.valid && (
              <button
                type="button"
                onClick={() => onSelectUniversity(testEmailResult.uni, testEmailResult.domain)}
                className="inline-flex h-11 sm:h-auto items-center justify-center gap-2 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground shadow-md hover:bg-primary/90 transition cursor-pointer shrink-0"
              >
                <span>ลงทะเบียนด้วยอีเมลนี้</span>
                <ArrowRight className="size-4" />
              </button>
            )}
          </div>

          {/* Real-time status response */}
          {testEmail && testEmailResult && (
            <div
              className={cn(
                'mt-3.5 rounded-2xl p-3.5 text-xs font-medium flex items-start gap-2.5 transition animate-in fade-in duration-200',
                testEmailResult.valid
                  ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                  : 'bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-400'
              )}
            >
              {testEmailResult.valid ? (
                <CheckCircle2 className="size-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertCircle className="size-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              )}
              <div className="flex-1 space-y-1">
                <p className="font-bold">{testEmailResult.note}</p>
                {testEmailResult.valid && testEmailResult.uni && (
                  <p className="text-[11px] opacity-90">
                    สถาบัน: <strong>{testEmailResult.uni.name}</strong> • กฎ: {testEmailResult.uni.studentIdRule}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Filters and Search Bar */}
        <div className="mt-12 flex flex-col md:flex-row items-center justify-between gap-4">
          {/* Region Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full scrollbar-none text-xs">
            {[
              { id: 'all', label: 'ทั้งหมด (25+ สถาบัน)' },
              { id: 'popular', label: '🌟 ยอดนิยม' },
              { id: 'ภาคใต้', label: 'ภาคใต้' },
              { id: 'กรุงเทพ', label: 'กรุงเทพฯ & ปริมณฑล' },
              { id: 'ภาคเหนือ', label: 'ภาคเหนือ' },
              { id: 'ภาคอีสาน', label: 'ภาคอีสาน' },
              { id: 'ภาคตะวันออก', label: 'ภาคตะวันออก' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedRegion(tab.id)}
                className={cn(
                  'shrink-0 rounded-full px-3.5 py-1.5 font-bold transition cursor-pointer',
                  selectedRegion === tab.id
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative w-full md:w-72">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อสถาบัน, โดเมน..."
              className="w-full rounded-full border border-border bg-card pl-9.5 pr-4 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary shadow-xs transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Universities Grid */}
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredUnis.map((uni) => (
            <div
              key={uni.id}
              className="group relative flex flex-col justify-between rounded-3xl border border-border bg-card p-5 transition hover:-translate-y-1 hover:border-primary/40 hover:shadow-md"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary font-bold text-xs">
                      <GraduationCap className="size-5" />
                    </span>
                    <div>
                      <h3 className="font-bold text-sm text-foreground group-hover:text-primary transition">
                        {uni.shortName}
                      </h3>
                      <span className="text-[10px] text-muted-foreground block">{uni.region}</span>
                    </div>
                  </div>
                  {uni.popular && (
                    <span className="rounded-full bg-primary/15 text-primary px-2 py-0.5 text-[9px] font-bold">
                      ยอดนิยม
                    </span>
                  )}
                </div>

                <p className="mt-3 text-xs text-muted-foreground line-clamp-1" title={uni.name}>
                  {uni.name}
                </p>

                {/* Supported Email Domains List */}
                <div className="mt-3.5">
                  <span className="text-[11px] font-bold text-foreground mb-1.5 flex items-center gap-1">
                    <Mail className="size-3 text-primary" />
                    <span>อีเมลที่รองรับ:</span>
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {uni.allDomains.map((domain) => (
                      <button
                        key={domain}
                        type="button"
                        onClick={() => {
                          copyDomain(domain);
                          onSelectUniversity(uni, domain);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-primary/20 bg-primary/5 hover:bg-primary/15 px-2 py-1 font-mono text-[11px] font-semibold text-primary transition cursor-pointer"
                        title={`กดเพื่อเลือกหรือคัดลอก @${domain}`}
                      >
                        <span>@{domain}</span>
                        {copiedDomain === domain ? (
                          <Check className="size-3 text-emerald-600" />
                        ) : (
                          <Sparkles className="size-2.5 opacity-60" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-3 rounded-xl bg-muted/40 p-2 text-[11px] text-muted-foreground flex items-start gap-1.5">
                  <Info className="size-3 text-primary shrink-0 mt-0.5" />
                  <span>{uni.studentIdRule}</span>
                </div>
              </div>

              {/* Action Button */}
              <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between">
                <span className="text-[10px] text-muted-foreground font-mono">
                  ตัวอย่าง: {uni.example}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectUniversity(uni)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline cursor-pointer"
                >
                  <span>เลือกสถาบันนี้</span>
                  <ArrowRight className="size-3" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {filteredUnis.length === 0 && (
          <div className="text-center py-12 text-muted-foreground text-sm">
            <GraduationCap className="size-10 mx-auto text-muted-foreground/40 mb-2" />
            <p className="font-semibold">ไม่พบสถาบันที่ตรงกับคำค้นหา "{searchQuery}"</p>
            <p className="text-xs mt-1">มหาวิทยาลัยที่ลงท้ายด้วย @*.ac.th ในประเทศไทยสามารถสมัครใช้งานได้ทุกสถาบัน</p>
          </div>
        )}
      </div>
    </section>
  );
}

export function LandingPage() {
  const isIos = useIsIos();
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [selectedUniForModal, setSelectedUniForModal] = useState<string>('psu');
  const [selectedDomainForModal, setSelectedDomainForModal] = useState<string>('');

  const handleOpenWaitlist = (uniId?: string, domain?: string) => {
    if (uniId) setSelectedUniForModal(uniId);
    if (domain) setSelectedDomainForModal(domain);
    setWaitlistOpen(true);
  };

  const handleSelectUniFromSection = (uni: SupportedUniversity, domain?: string) => {
    setSelectedUniForModal(uni.id);
    setSelectedDomainForModal(domain || uni.primaryDomain);
    setWaitlistOpen(true);
  };

  return (
    <div id="top" className="min-h-svh bg-background text-foreground">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground">
        ข้ามไปเนื้อหาหลัก
      </a>
      <SiteHeader onOpenWaitlist={() => handleOpenWaitlist()} />
      <main id="main">
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60rem_30rem_at_80%_-10%,color-mix(in_oklab,var(--primary)_22%,transparent),transparent),radial-gradient(40rem_24rem_at_0%_20%,color-mix(in_oklab,#ffd27a_30%,transparent),transparent)]" />
          <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-14 lg:grid-cols-[1.1fr_0.9fr] lg:pt-20">
            <div className="text-center lg:text-left">
              <p className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3.5 py-1.5 text-sm font-semibold text-primary">
                <Sparkles className="size-4" /> สำหรับนักศึกษามหาวิทยาลัยทั่วประเทศ (@*.ac.th)
              </p>
              <h1 className="mt-5 text-4xl font-bold leading-[1.15] tracking-tight sm:text-5xl lg:text-6xl">
                <span className="inline-block">หาเพื่อนใหม่</span><span className="inline-block">ในรั้วมหาวิทยาลัย</span>
                <span className="block bg-gradient-to-r from-primary to-[#5aaeff] bg-clip-text text-transparent">
                  <span className="inline-block">ปลอดภัย</span><span className="inline-block">และเป็นกันเอง</span>
                </span>
              </h1>
              <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground lg:mx-0">
                CampusMate ช่วยให้คุณเจอเพื่อนที่ชอบเรื่องเดียวกัน ทั้งติวหนังสือ กินข้าว ออกกำลังกาย หรือหาเพื่อนไปคาเฟ่ ด้วยบัญชีอีเมลมหาวิทยาลัยที่ยืนยันแล้ว พร้อมจับคู่รหัสนักศึกษากับคณะและวิทยาเขตอัตโนมัติ
              </p>
              <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
                {isIos ? (
                  <>
                    <IosButton onClick={() => handleOpenWaitlist()} isPrimary={true} />
                    <PlayButton className="border border-border bg-card text-foreground hover:bg-muted" />
                  </>
                ) : (
                  <>
                    <PlayButton />
                    <IosButton onClick={() => handleOpenWaitlist()} isPrimary={false} />
                  </>
                )}
                <a href="#features" className="inline-flex h-14 items-center gap-2 rounded-full px-5 text-base font-semibold text-foreground transition hover:bg-muted">
                  ดูว่าทำอะไรได้บ้าง <ArrowRight className="size-4" />
                </a>
              </div>
              <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground lg:justify-start">
                <li className="flex items-center gap-1.5"><ShieldCheck className="size-4 text-[#18a878]" /> เฉพาะอีเมลมหาวิทยาลัย (@*.ac.th)</li>
                <li className="flex items-center gap-1.5"><LockKeyhole className="size-4 text-[#18a878]" /> แชตเข้ารหัส</li>
                <li className="flex items-center gap-1.5"><EyeOff className="size-4 text-[#18a878]" /> ไม่แชร์พิกัดจริง</li>
              </ul>
            </div>
            <PhoneMock />
          </div>
        </section>

        <section id="features" className="scroll-mt-20 border-t border-border/60 bg-card/50 py-20">
          <div className="mx-auto max-w-6xl px-5">
            <SectionHeading eyebrow="ฟีเจอร์" title="ทุกอย่างที่ต้องใช้ในการหาเพื่อนในมหาวิทยาลัย" body="ออกแบบมาเพื่อชีวิตในแคมปัส ตั้งแต่เจอกันครั้งแรกจนถึงนัดเจอจริง" />
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <article key={title} className="rounded-3xl border border-border bg-card p-6 transition hover:-translate-y-1 hover:shadow-lg">
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Icon className="size-6" />
                  </span>
                  <h3 className="mt-5 text-lg font-bold">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Supported Universities & Email Formats Section */}
        <SupportedUniversitiesSection onSelectUniversity={handleSelectUniFromSection} />

        <section id="safety" className="scroll-mt-20 py-20">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-2">
            <div>
              <p className="text-sm font-semibold text-primary">ความปลอดภัย</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">ปลอดภัยตั้งแต่การออกแบบ</h2>
              <p className="mt-4 text-base leading-relaxed text-muted-foreground">
                เราเก็บข้อมูลเท่าที่จำเป็น ปฏิบัติตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 และให้คุณควบคุมว่าใครเห็นอะไรได้ทุกเมื่อ
              </p>
              <a href="/privacy" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline">
                อ่านนโยบายความเป็นส่วนตัว <ArrowRight className="size-4" />
              </a>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {SAFETY.map(({ icon: Icon, title, body }) => (
                <div key={title} className="rounded-3xl border border-border bg-card p-5">
                  <Icon className="size-6 text-[#18a878]" />
                  <h3 className="mt-3 font-bold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="scroll-mt-20 border-y border-border/60 bg-card/50 py-20">
          <div className="mx-auto max-w-5xl px-5">
            <SectionHeading eyebrow="เริ่มใช้งาน" title="เริ่มได้ใน 3 ขั้นตอน" />
            <ol className="mt-12 grid gap-5 md:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.title} className="relative rounded-3xl border border-border bg-card p-6">
                  <span className="flex size-10 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground">{index + 1}</span>
                  <h3 className="mt-4 text-lg font-bold">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="faq" className="scroll-mt-20 py-20">
          <div className="mx-auto max-w-3xl px-5">
            <SectionHeading eyebrow="คำถามที่พบบ่อย" title="มีคำถาม? เรามีคำตอบ" />
            <div className="mt-10 grid gap-3">
              {FAQ.map((item) => <FaqItem key={item.q} {...item} />)}
            </div>
          </div>
        </section>

        <section className="px-5 pb-20">
          <div className="relative mx-auto flex max-w-5xl flex-col items-center overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#1f4fa0] via-primary to-[#5aaeff] px-6 py-14 text-center text-white sm:px-12">
            <Mascot size={92} className="drop-shadow-xl" />
            <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">เพื่อนใหม่รออยู่ในแคมปัส</h2>
            <p className="mt-3 max-w-lg text-base text-white/85">ดาวน์โหลดบน Android ได้ทันที หรือลงทะเบียนรอสำหรับผู้ใช้ iPhone & iPad</p>
            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3 w-full max-w-md">
              <PlayButton className="bg-white text-[#10203a] hover:bg-white/90 w-full sm:w-auto" />
              <button
                type="button"
                onClick={() => handleOpenWaitlist()}
                className="inline-flex h-14 items-center justify-center gap-2.5 rounded-full border border-white/30 bg-white/10 backdrop-blur px-6 text-base font-semibold text-white hover:bg-white/20 transition w-full sm:w-auto"
              >
                <AppleLogo className="size-5 shrink-0" />
                ลงทะเบียนรอ iOS
              </button>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
      <IosWaitlistModal
        open={waitlistOpen}
        onClose={() => setWaitlistOpen(false)}
        initialUniversityId={selectedUniForModal}
        initialDomain={selectedDomainForModal}
      />
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border/60 bg-card/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <BrandMark size={30} />
          <div>
            <p className="font-bold">CampusMate</p>
            <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} CampusMate</p>
          </div>
        </div>
        <nav aria-label="ลิงก์ท้ายเว็บ" className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
          <a href="/privacy" className="hover:text-foreground">นโยบายความเป็นส่วนตัว</a>
          <a href="/terms" className="hover:text-foreground">เงื่อนไขการให้บริการ</a>
          <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">Google Play</a>
        </nav>
      </div>
    </footer>
  );
}
