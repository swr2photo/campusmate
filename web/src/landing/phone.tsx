import type { CSSProperties, ReactNode } from 'react';
import {
  BadgeCheck,
  CalendarDays,
  ChevronLeft,
  Heart,
  LockKeyhole,
  MessageCircle,
  Mic,
  Phone as PhoneIcon,
  SlidersHorizontal,
  User,
  Users,
  Video,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

// Drawn mock-ups of the CampusMate app screens. They are pictures, so the
// whole phone is one labelled image for screen readers.

export function Phone({
  label,
  className,
  style,
  children,
}: {
  label: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div className={cn('lp-phone', className)} style={style} role="img" aria-label={label}>
      <div className="lp-phone__body">
        <div className="lp-phone__screen">{children}</div>
        <span className="lp-phone__glare" />
        <span className="lp-phone__island" />
      </div>
    </div>
  );
}

function StatusBar() {
  return (
    <div className="scr__status">
      <span>10:24</span>
      <span className="scr__status-icons">
        <span className="scr__bars">
          <i style={{ height: '35%' }} />
          <i style={{ height: '55%' }} />
          <i style={{ height: '75%' }} />
          <i style={{ height: '100%' }} />
        </span>
        <span className="scr__battery" />
      </span>
    </div>
  );
}

function TabBar({ active }: { active: 'discover' | 'chat' }) {
  return (
    <div className="scr__tabs">
      <span><Heart />ถูกใจ</span>
      <span className={active === 'chat' ? 'is-on' : undefined}><MessageCircle />แชต</span>
      <span className={cn('is-center', active === 'discover' && 'is-on')}><i><Users /></i>หาเพื่อน</span>
      <span><CalendarDays />กิจกรรม</span>
      <span><User />โปรไฟล์</span>
    </div>
  );
}

const PROFILES = [
  {
    id: '1',
    photo: '/landing/profile-1.webp',
    name: 'ภูมิ, 21',
    meta: 'คณะวิศวกรรมศาสตร์ · ปี 3',
    tags: ['บาสเกตบอล', 'ติวสอบ', 'เกม'],
    match: 92,
  },
  {
    id: '2',
    photo: '/landing/profile-2.webp',
    name: 'มายด์, 20',
    meta: 'คณะมนุษยศาสตร์ · ปี 2',
    tags: ['คาเฟ่', 'ดนตรี', 'ติวสอบ'],
    match: 89,
  },
];

export function DiscoverScreen({ eager = false }: { eager?: boolean }) {
  return (
    <div className="scr" data-screen="discover">
      <StatusBar />
      <div className="scr__top">
        <span className="scr__title">หาเพื่อน</span>
        <span className="scr__iconbtn"><SlidersHorizontal /></span>
      </div>
      <div className="scr__stack">
        <div className="scr-card" data-card="3" />
        {[...PROFILES].reverse().map((profile) => (
          <div key={profile.id} className="scr-card" data-card={profile.id}>
            <img
              src={profile.photo}
              alt=""
              width={560}
              height={700}
              loading={eager ? 'eager' : 'lazy'}
              decoding="async"
            />
            <div className="scr-card__shade" />
            <span className="scr-card__match">เข้ากัน <b>{profile.match}%</b></span>
            <span className="scr-card__stamp scr-card__stamp--like">ถูกใจ</span>
            <span className="scr-card__stamp scr-card__stamp--pass">ข้าม</span>
            <div className="scr-card__info">
              <div className="scr-card__name">{profile.name}<BadgeCheck /></div>
              <div className="scr-card__meta">{profile.meta}</div>
              <div className="scr-card__tags">
                {profile.tags.map((tag) => <span key={tag}>{tag}</span>)}
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="scr__actions">
        <span className="scr__act scr__act--pass"><X strokeWidth={3} /></span>
        <span className="scr__act scr__act--like"><Heart fill="currentColor" /></span>
      </div>
      <TabBar active="discover" />
      <div className="scr__match" data-match>
        <img src="/landing/mascots-matched.webp" alt="" width={640} height={436} loading="lazy" decoding="async" />
        <div className="scr__match-title">จับคู่สำเร็จ!</div>
        <div className="scr__match-sub">คุณกับมายด์ถูกใจกันและกัน</div>
        <div className="scr__match-faces">
          <img src="/landing/avatar-3.webp" alt="" width={144} height={144} loading="lazy" />
          <img src="/landing/avatar-1.webp" alt="" width={144} height={144} loading="lazy" />
        </div>
        <span className="scr__match-btn">ส่งข้อความ</span>
      </div>
    </div>
  );
}

// Ciphertext shown before each bubble "decrypts". Fixed strings keep the
// server render and the client render identical.
const CHAT = [
  { who: 'them', text: 'ว่างไปติวแคลพรุ่งนี้ไหม 📚', cipher: 'x9Fq2LmZ0vR8tK3wPa7Ye1Nc' },
  { who: 'me', text: 'ว่าง! หอสมุดชั้น 3 นะ', cipher: 'Qs4Hb8nV2xLc7Jr0Tz' },
  { who: 'them', text: 'โอเค เจอกันบ่ายสองนะ', cipher: 'mK1pW6dE9sA3gY5uB2' },
  { who: 'plan' },
  { who: 'me', text: 'แล้วเจอกัน 👋', cipher: 'Rv7Nq0Lx3Fc' },
] as const;

export function ChatScreen() {
  return (
    <div className="scr" data-screen="chat">
      <StatusBar />
      <div className="scr__chat-head">
        <ChevronLeft style={{ width: '1.5em', height: '1.5em' }} />
        <img src="/landing/avatar-1.webp" alt="" width={144} height={144} loading="lazy" decoding="async" />
        <div className="scr__chat-who">
          <b>มายด์</b>
          <small>ออนไลน์</small>
        </div>
        <div className="scr__chat-calls">
          <i><PhoneIcon /></i>
          <i><Video /></i>
        </div>
      </div>
      <span className="scr__e2ee"><LockKeyhole />เข้ารหัสต้นทางถึงปลายทาง</span>
      <div className="scr__msgs">
        {CHAT.map((message, index) =>
          message.who === 'plan' ? (
            <div key={index} className="scr-msg scr-msg--plan" data-msg>
              <i><CalendarDays /></i>
              <span>
                <b>ติวแคลคูลัส</b>
                <small>พรุ่งนี้ 14:00–16:00 · หอสมุด</small>
              </span>
            </div>
          ) : (
            <div key={index} className={cn('scr-msg', `scr-msg--${message.who}`)} data-msg>
              <span className="scr-msg__plain">{message.text}</span>
              <span className="scr-msg__cipher" aria-hidden>{message.cipher}</span>
            </div>
          )
        )}
      </div>
      <div className="scr__composer">
        <span>พิมพ์ข้อความ…</span>
        <i><Mic /></i>
      </div>
    </div>
  );
}
