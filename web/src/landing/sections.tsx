import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  CircleAlert,
  Coffee,
  Dumbbell,
  EyeOff,
  Fingerprint,
  Flag,
  GraduationCap,
  Heart,
  ImageIcon,
  LockKeyhole,
  Mail,
  MapPin,
  Moon,
  Phone as PhoneIcon,
  Plus,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Sun,
  CloudRain,
  Trees,
  UserRoundCheck,
  Utensils,
  Video,
} from 'lucide-react';
import { Mascot } from '@/components/mascot';
import { ChatScreen, DiscoverScreen, Phone } from './phone';
import { SUPPORTED_UNIVERSITIES, type SupportedUniversity } from './ios-waitlist';

const len = (value: number) => ({ '--len': value }) as CSSProperties;

/* ------------------------------------------------------------------ */
/* Manifesto: the words light up as you scroll                        */

// "|" marks word boundaries for the highlight, "*" marks an accent word.
const MANIFESTO =
  'CampusMate |ไม่ใช่|แอป|หาคู่|ทั่วไป |แต่คือ|พื้นที่|ของ|*นักศึกษาตัวจริง |ทุกบัญชี|ยืนยัน|ด้วย|*อีเมลมหาวิทยาลัย |เพื่อให้|การเจอ|เพื่อนใหม่ |ในคณะ |ในชมรม |หรือ|ในโรงอาหาร |เป็นเรื่อง|ง่าย |และ|*ปลอดภัย';

export function Manifesto() {
  return (
    <section className="lp-manifesto" aria-label="CampusMate คืออะไร">
      <div className="lp-wrap" style={{ maxWidth: 1080 }}>
        <p data-manifesto>
          {MANIFESTO.split('|').map((word, index) =>
            word.startsWith('*') ? (
              <span key={index} className="w w--accent">{word.slice(1)}</span>
            ) : (
              <span key={index} className="w">{word}</span>
            )
          )}
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Story helpers                                                       */

function Step({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <div className="lp-step">
      <span className="lp-step__num">{n}</span>
      <h3 className="lp-h3">{title}</h3>
      <p className="lp-lead">{children}</p>
    </div>
  );
}

function Progress({ count }: { count: number }) {
  return (
    <div className="lp-progress" aria-hidden>
      {Array.from({ length: count }, (_, i) => <i key={i} />)}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Discover + match                                                    */

export function DiscoverScene() {
  return (
    <section id="features" className="lp-scene lp-story lp-discover" data-scene="discover" style={len(3.4)} aria-labelledby="discover-title">
      <div className="lp-stick">
        <div className="lp-wrap lp-story__grid">
          <div className="lp-story__copy">
            <h2 className="lp-eyebrow" id="discover-title">หาเพื่อนและจับคู่</h2>
            <div className="lp-steps">
              <Step n="01" title="เจอเพื่อนจากแคมปัสเดียวกัน">
                โปรไฟล์จากคณะและชั้นปีใกล้กัน พร้อมคะแนนความเข้ากันจากความสนใจจริง ทั้งติวสอบ กินข้าว ออกกำลังกาย หรือไปคาเฟ่
              </Step>
              <Step n="02" title="ปัดขวาถ้าสนใจ ปัดซ้ายถ้ายังก่อน">
                ดูโปรไฟล์ทีละคนในจังหวะของคุณ สมาชิก Plus ย้อนกลับไปดูคนที่เพิ่งปัดผ่านได้ไม่จำกัด
              </Step>
              <Step n="03" title="ถูกใจกันทั้งสองฝ่าย ก็จับคู่ทันที">
                เมื่อต่างฝ่ายต่างถูกใจ ห้องแชตจะเปิดให้คุยกันได้เลย ไม่ต้องแลกช่องทางติดต่ออื่น
              </Step>
            </div>
            <Progress count={3} />
          </div>
          <div className="lp-story__visual">
            <Phone label="หน้าหาเพื่อนในแอป CampusMate แสดงการ์ดโปรไฟล์นักศึกษาที่ปัดซ้ายขวาได้">
              <DiscoverScreen />
            </Phone>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Encrypted chat + calls (always on a dark stage)                    */

export function ChatScene() {
  return (
    <section id="chat" className="lp-scene lp-chat lp-dark-stage" data-scene="chat" style={len(2.8)} aria-labelledby="chat-title">
      <div className="lp-stick">
        <div className="lp-chat__glow" aria-hidden />
        <div className="lp-chat__head">
          <span className="lp-chat__lock" aria-hidden><LockKeyhole size={26} /></span>
          <p className="lp-eyebrow" style={{ color: '#3fd3a4' }}>แชต โทร และวิดีโอคอล</p>
          <h2 className="lp-h2" id="chat-title">
            คุยกันได้สบายใจ <span className="lp-nowrap">ทุกข้อความเข้ารหัส</span>
          </h2>
          <p className="lp-lead" style={{ maxWidth: '40rem' }}>
            ข้อความในแชตคู่ถูกเข้ารหัสบนเครื่องก่อนส่ง มีแค่คุณกับเพื่อนที่อ่านได้ โทรด้วยเสียงหรือวิดีโอคอลในแอปได้เลย ไม่ต้องแลกเบอร์
          </p>
          <ul className="lp-chat__list">
            <li>คุยได้เมื่อจับคู่หรืออยู่ตี้เดียวกันเท่านั้น</li>
            <li>ส่งรูป เพลง และนัดหมายได้ในห้องเดียว</li>
            <li>โทรด้วยเสียงและวิดีโอคอลในแอป</li>
          </ul>
        </div>
        <div className="lp-chat__stage">
          <Phone label="ห้องแชตในแอป CampusMate ที่ข้อความเข้ารหัสต้นทางถึงปลายทาง พร้อมปุ่มโทรและวิดีโอคอล">
            <ChatScreen />
          </Phone>
          <div className="lp-call lp-call--voice" aria-hidden>
            <i><PhoneIcon size={22} /></i>
            <span><b>โทรด้วยเสียง</b><small>คุยกันในแอป ไม่ต้องแลกเบอร์</small></span>
          </div>
          <div className="lp-call lp-call--video" aria-hidden>
            <i><Video size={22} /></i>
            <span><b>วิดีโอคอล</b><small>เห็นหน้ากันก่อนนัดเจอจริง</small></span>
          </div>
        </div>
        <div className="lp-chat__points" aria-hidden>
          <span><ShieldCheck size={16} />คุยได้เมื่อจับคู่หรืออยู่ตี้เดียวกัน</span>
          <span><ImageIcon size={16} />ส่งรูป เพลง และนัดหมาย</span>
          <span><LockKeyhole size={16} />เข้ารหัสต้นทางถึงปลายทาง</span>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Meetups on a tilted 3D campus map                                   */

const PINS_IN = [
  { label: 'หอสมุด', x: 30, y: 24, icon: BookOpen },
  { label: 'โรงอาหาร', x: 68, y: 34, icon: Utensils },
  { label: 'สนามกีฬา', x: 24, y: 72, icon: Dumbbell },
  { label: 'คาเฟ่', x: 70, y: 74, icon: Coffee },
];

const PINS_OUT = [
  { label: 'ร้านกาแฟ', x: -24, y: 34, icon: Coffee },
  { label: 'ห้างสรรพสินค้า', x: 122, y: 18, icon: ShoppingBag },
  { label: 'สวนสาธารณะ', x: 112, y: 104, icon: Trees },
];

function CampusMap() {
  return (
    <svg viewBox="0 0 400 400" aria-hidden>
      <rect width="400" height="400" fill="var(--map-ground)" />
      <rect x="18" y="232" width="140" height="150" rx="26" fill="var(--map-park)" />
      <circle cx="318" cy="86" r="74" fill="var(--map-park)" />
      <ellipse cx="300" cy="302" rx="74" ry="48" fill="var(--map-water)" />
      <g fill="none" stroke="var(--map-road)" strokeLinecap="round">
        <path d="M0 196 H400" strokeWidth="16" />
        <path d="M196 0 V400" strokeWidth="16" />
        <path d="M40 0 C70 110 120 160 196 196" strokeWidth="10" />
        <path d="M196 196 C260 236 330 226 400 252" strokeWidth="10" />
        <path d="M0 120 H120" strokeWidth="8" />
        <path d="M260 196 V140 H400" strokeWidth="8" />
      </g>
      <g fill="var(--map-building)">
        <rect x="36" y="36" width="64" height="42" rx="8" />
        <rect x="112" y="24" width="56" height="64" rx="8" />
        <rect x="222" y="30" width="46" height="56" rx="8" />
        <rect x="34" y="138" width="78" height="44" rx="8" />
        <rect x="128" y="132" width="44" height="40" rx="8" />
        <rect x="216" y="214" width="54" height="50" rx="8" />
        <rect x="290" y="160" width="70" height="26" rx="8" />
        <rect x="214" y="290" width="40" height="70" rx="8" />
      </g>
      <g fill="var(--map-park)" opacity="0.9">
        {[[60, 100], [150, 110], [250, 110], [180, 300], [350, 360], [120, 220]].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="10" />
        ))}
      </g>
    </svg>
  );
}

function Pin({ label, x, y, icon: Icon, out }: { label: string; x: number; y: number; icon: typeof MapPin; out?: boolean }) {
  return (
    <span className={out ? 'lp-pin lp-pin--out' : 'lp-pin lp-pin--in'} style={{ left: `${x}%`, top: `${y}%`, ...(out ? { opacity: 0 } : null) }}>
      <span className="lp-pin__inner">
        <span className="lp-pin__label">{label}</span>
        <span className="lp-pin__head"><Icon /></span>
      </span>
    </span>
  );
}

export function MeetupScene() {
  return (
    <section id="meetup" className="lp-scene lp-story lp-meet" data-scene="meetup" style={len(3.2)} aria-labelledby="meet-title">
      <div className="lp-stick">
        <div className="lp-wrap lp-story__grid lp-story__grid--flip">
          <div className="lp-story__copy">
            <h2 className="lp-eyebrow" id="meet-title">นัดเจอและตี้กิจกรรม</h2>
            <div className="lp-steps">
              <Step n="01" title="นัดเจอในที่ที่ทุกคนรู้จัก">
                เลือกจุดนัดในวิทยาเขต ทั้งหอสมุด โรงอาหาร สนามกีฬา หรือคาเฟ่ ตั้งตี้ติวสอบ กินข้าว หรือออกกำลังกาย กำหนดเวลาและจำนวนคนได้เอง
              </Step>
              <Step n="02" title="อยากนัดนอกมหาวิทยาลัยก็ได้">
                สลับเป็นโหมดนอกมหาวิทยาลัย แล้วเลือกสถานที่สาธารณะในรัศมี 10 กม. รอบวิทยาเขต นัดเพื่อนต่างมหาวิทยาลัยได้โดยไม่ต้องเปลี่ยนวิทยาเขต
              </Step>
            </div>
            <Progress count={2} />
          </div>
          <div className="lp-story__visual" role="img" aria-label="แผนที่วิทยาเขตแบบสามมิติพร้อมหมุดจุดนัด และโหมดนัดนอกมหาวิทยาลัยในรัศมี 10 กิโลเมตร">
            <div className="lp-toggle" aria-hidden>
              <span className="lp-toggle__knob" />
              <span className="lp-toggle__in">ในวิทยาเขต</span>
              <span className="lp-toggle__out">นอกมหาวิทยาลัย</span>
            </div>
            <div className="lp-map">
              <div className="lp-map__city" aria-hidden />
              <div className="lp-map__ring"><span>สถานที่สาธารณะในรัศมี 10 กม.</span></div>
              <div className="lp-map__plane"><CampusMap /></div>
              {PINS_IN.map((pin) => <Pin key={pin.label} {...pin} />)}
              {PINS_OUT.map((pin) => <Pin key={pin.label} {...pin} out />)}
            </div>
            <div className="lp-meetcards" aria-hidden>
              <div className="lp-meetcard">
                <div className="lp-meetcard__row">
                  <span className="lp-meetcard__icon"><BookOpen size={22} /></span>
                  <span>
                    <b>ติวแคลคูลัสก่อนสอบ</b>
                    <small>หอสมุด · พรุ่งนี้ 14:00–16:00</small>
                  </span>
                </div>
                <div className="lp-meetcard__foot">
                  <span className="lp-meetcard__faces">
                    <img src="/landing/avatar-1.webp" alt="" width={144} height={144} loading="lazy" />
                    <img src="/landing/avatar-3.webp" alt="" width={144} height={144} loading="lazy" />
                  </span>
                  <span>2/4 คน</span>
                  <span className="lp-meetcard__join">เข้าร่วม</span>
                </div>
              </div>
              <div className="lp-meetcard" style={{ opacity: 0 }}>
                <div className="lp-meetcard__row">
                  <span className="lp-meetcard__icon" style={{ background: 'rgba(255,127,102,.16)', color: '#e2553f' }}><Coffee size={22} /></span>
                  <span>
                    <b>นั่งคาเฟ่หลังเลิกเรียน</b>
                    <small>นอกมหาวิทยาลัย · 2.4 กม. · ศุกร์ 17:30</small>
                  </span>
                </div>
                <div className="lp-meetcard__foot">
                  <span className="lp-meetcard__faces">
                    <img src="/landing/avatar-2.webp" alt="" width={144} height={144} loading="lazy" />
                    <img src="/landing/avatar-1.webp" alt="" width={144} height={144} loading="lazy" />
                    <img src="/landing/avatar-3.webp" alt="" width={144} height={144} loading="lazy" />
                  </span>
                  <span>3/5 คน</span>
                  <span className="lp-meetcard__join">เข้าร่วม</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Live campus weather                                                  */

function Shades() {
  return (
    <svg className="lp-acc lp-acc--shades" viewBox="0 0 120 132" aria-hidden>
      <g stroke="#1C1C22" strokeWidth="3" strokeLinejoin="round">
        <path d="M20 70 H34 M86 70 H100 M58 71 Q60 68 62 71" fill="none" />
        <rect x="33" y="64" width="26" height="18" rx="7" fill="#11151d" />
        <rect x="61" y="64" width="26" height="18" rx="7" fill="#11151d" />
      </g>
      <path d="M38 68 L46 68 M66 68 L74 68" stroke="#7fd0ff" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function Umbrella() {
  return (
    <svg className="lp-acc lp-acc--umbrella" viewBox="0 0 120 132" aria-hidden>
      <path d="M82 -2 L104 84 Q106 92 99 92" fill="none" stroke="#1C1C22" strokeWidth="3.5" strokeLinecap="round" />
      <g transform="translate(22 -30) rotate(14 60 22)" stroke="#1C1C22" strokeWidth="3" strokeLinejoin="round">
        <path d="M6 26 Q60 -36 114 26 Q105 18 96 26 Q87 18 78 26 Q69 18 60 26 Q51 18 42 26 Q33 18 24 26 Q15 18 6 26 Z" fill="#ff7f66" />
        <path d="M60 26 Q60 -2 60 -6 M42 26 Q48 0 60 -6 M78 26 Q72 0 60 -6" fill="none" strokeWidth="2" />
      </g>
    </svg>
  );
}

function NightCap() {
  return (
    <svg className="lp-acc lp-acc--cap" viewBox="0 0 120 132" aria-hidden>
      <g stroke="#1C1C22" strokeWidth="3" strokeLinejoin="round">
        <path d="M24 44 Q58 18 98 38 Q104 20 116 6 Q80 2 44 22 Q32 30 24 44 Z" fill="#3c4fa8" />
        <path d="M22 48 Q60 26 100 40 L100 50 Q60 36 22 58 Z" fill="#ffffff" />
        <circle cx="116" cy="6" r="7" fill="#ffffff" />
      </g>
      <path d="M58 26 l2 4 4 1 -3 3 1 4 -4-2 -4 2 1-4 -3-3 4-1 z" fill="#ffd45c" />
    </svg>
  );
}

const WEATHER = [
  { icon: Sun, temp: '33°', title: 'แดดจัด', tip: 'แนะนำ: ลานกิจกรรมใต้ร่มไม้' },
  { icon: CloudRain, temp: '28°', title: 'ฝนตก · โอกาสฝน 80%', tip: 'แนะนำ: หอสมุด นั่งในร่ม' },
  { icon: Moon, temp: '25°', title: 'ฟ้าโปร่งยามค่ำ', tip: 'แนะนำ: ลานกิจกรรมยามเย็น' },
];

export function WeatherScene({ motion }: { motion: boolean }) {
  return (
    <section id="map" className="lp-scene lp-weather" data-scene="weather" style={len(2.6)} aria-labelledby="weather-title">
      <div className="lp-stick">
        <div className="lp-sky lp-sky--sun" aria-hidden />
        <div className="lp-sky lp-sky--rain" aria-hidden />
        <div className="lp-sky lp-sky--night" aria-hidden />
        <div className="lp-sun" aria-hidden />
        <div className="lp-moon" aria-hidden />
        <div className="lp-cloud lp-cloud--1" aria-hidden />
        <div className="lp-cloud lp-cloud--2" aria-hidden />
        <div className="lp-cloud lp-cloud--3" aria-hidden />
        <div className="lp-rain" aria-hidden />
        <div className="lp-weather__inner">
          <p className="lp-eyebrow">แผนที่แคมปัสและสภาพอากาศสด</p>
          <h2 className="lp-h2" id="weather-title">แคมปัสที่มีชีวิต</h2>
          <p className="lp-lead">
            แผนที่วิทยาเขตพร้อมสภาพอากาศสดของแคมปัสที่คุณเลือก มาสคอตเปลี่ยนชุดตามฟ้าฝน และแนะนำจุดนัดที่เหมาะกับวันนั้น ฝนตกก็หาที่นั่งในร่มให้
          </p>
          <div className="lp-weather__mascot" aria-hidden>
            <Mascot size={200} />
            <Shades />
            <Umbrella />
            <NightCap />
          </div>
          <div className={motion ? 'lp-wchip-wrap' : 'lp-wchip-wrap lp-wchip-wrap--static'}>
            {WEATHER.map(({ icon: Icon, temp, title, tip }) => (
              <div key={temp} className="lp-wchip">
                <i><Icon size={20} /></i>
                <span>
                  <b>{temp} {title}</b>
                  <small>{tip}</small>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Safety bento                                                        */

function useTyping(text: string, enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(enabled ? 0 : text.length);
  useEffect(() => {
    if (!enabled || !ref.current) {
      setCount(text.length);
      return;
    }
    let timer = 0;
    let index = 0;
    const tick = () => {
      index = index >= text.length + 14 ? 0 : index + 1;
      setCount(Math.min(index, text.length));
      timer = window.setTimeout(tick, index === 0 ? 400 : 110);
    };
    const observer = new IntersectionObserver(([entry]) => {
      window.clearTimeout(timer);
      if (entry?.isIntersecting) tick();
    });
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [text, enabled]);
  return { ref, typed: text.slice(0, count), done: count >= text.length };
}

const SAFETY = [
  { icon: Fingerprint, color: 'linear-gradient(140deg,#8d7bff,#5b48d6)', title: 'ยืนยัน 2 ขั้นตอนด้วย Passkey', body: 'สแกนใบหน้าหรือลายนิ้วมือบนเครื่องก่อนเข้าสู่ระบบ พร้อมรหัสสำรองเผื่อเปลี่ยนเครื่อง ข้อมูลชีวมิติไม่ถูกส่งให้แอป' },
  { icon: ScanFace, color: 'linear-gradient(140deg,#5aaeff,#2869c7)', title: 'ป้ายยืนยันใบหน้า', body: 'ตรวจใบหน้าแบบมีชีวิตเทียบกับรูปโปรไฟล์ ป้ายยืนยันจึงหมายถึงคนในรูปคือเจ้าของบัญชีจริง' },
  { icon: EyeOff, color: 'linear-gradient(140deg,#3fd3a4,#0f8c66)', title: 'ไม่เปิดเผยพิกัดจริง', body: 'คนอื่นเห็นแค่ระยะทางโดยประมาณ พิกัดจริงไม่แสดงบนโปรไฟล์' },
  { icon: Flag, color: 'linear-gradient(140deg,#ff9a80,#e2553f)', title: 'บล็อกและรายงานได้ทุกหน้า', body: 'ทีมงานตรวจสอบทุกรายงาน และระงับบัญชีที่ละเมิดกฎได้ทันที' },
  { icon: UserRoundCheck, color: 'linear-gradient(140deg,#f7d257,#c99406)', title: 'ข้อมูลของคุณ คุณควบคุม', body: 'ปิดการแสดงโปรไฟล์ในหน้าค้นหา หรือลบบัญชีถาวรได้เองในแอป ตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล' },
];

export function SafetySection({ motion }: { motion: boolean }) {
  const { ref, typed, done } = useTyping('6710210xxx', motion);
  return (
    <section id="safety" className="lp-section" style={{ scrollMarginTop: 60 }} aria-labelledby="safety-title">
      <div className="lp-wrap">
        <div className="lp-section__head" data-reveal>
          <p className="lp-eyebrow">ความปลอดภัย</p>
          <h2 className="lp-h2" id="safety-title">ปลอดภัยตั้งแต่การออกแบบ</h2>
          <p className="lp-lead">
            เก็บข้อมูลเท่าที่จำเป็น ปฏิบัติตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 และให้คุณเลือกเองว่าใครเห็นอะไร{' '}
            <a href="/privacy" style={{ color: 'var(--lp-blue)', fontWeight: 650 }}>อ่านนโยบายความเป็นส่วนตัว</a>
          </p>
        </div>
        <div className="lp-bento">
          <article className="lp-tile lp-tile--wide" data-reveal>
            <span className="lp-tile__icon"><GraduationCap size={26} /></span>
            <h3>เฉพาะนักศึกษา ยืนยันด้วยอีเมลมหาวิทยาลัย</h3>
            <p>สมัครด้วยอีเมลนักศึกษา แล้วยืนยันผ่านลิงก์ในอีเมล ระบบอ่านรหัสนักศึกษาเพื่อจับคู่คณะ ชั้นปี และวิทยาเขตให้อัตโนมัติ</p>
            <div className="lp-email" ref={ref} aria-hidden>
              <div className="lp-email__field">
                <Mail size={18} style={{ color: 'var(--lp-muted)' }} />
                <span className="lp-email__typed">{typed}{!done && <span className="lp-email__caret" />}</span>
                <span className="lp-email__domain">@psu.ac.th</span>
              </div>
              <span className="lp-email__ok" style={{ opacity: done ? 1 : 0.25, transition: 'opacity .3s' }}>
                <CheckCircle2 size={16} /> อีเมลมหาวิทยาลัย ยืนยันแล้ว
              </span>
            </div>
          </article>
          {SAFETY.map(({ icon: Icon, color, title, body }) => (
            <article key={title} className="lp-tile" data-reveal>
              <span className="lp-tile__icon" style={{ '--tile': color } as CSSProperties}><Icon size={26} /></span>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Universities                                                         */

function useEmailCheck(value: string) {
  return useMemo(() => {
    const clean = value.trim().toLowerCase();
    if (!clean || !clean.includes('@')) return null;
    const domain = clean.split('@')[1];
    if (!domain) return null;
    const uni = SUPPORTED_UNIVERSITIES.find((u) => u.allDomains.some((d) => domain === d || domain.endsWith(`.${d}`)));
    if (uni && uni.id !== 'other') {
      if (uni.id === 'psu' && !/^\d{10}$/.test(clean.split('@')[0])) {
        return { ok: true as const, uni, domain, note: 'รองรับ ม.อ. แต่ต้องใช้อีเมลรหัสนักศึกษา 10 หลัก เช่น 6710xxxxxx@psu.ac.th' };
      }
      return { ok: true as const, uni, domain, note: `รองรับ ${uni.name}` };
    }
    if (domain.endsWith('.ac.th')) {
      const other = SUPPORTED_UNIVERSITIES.find((u) => u.id === 'other')!;
      return { ok: true as const, uni: other, domain, note: `รองรับอีเมลสถาบันการศึกษาไทย (@${domain})` };
    }
    return { ok: false as const, note: 'ยังไม่รองรับโดเมนนี้ ใช้ได้กับอีเมลมหาวิทยาลัยไทย เช่น @*.ac.th, @ku.th, @kkumail.com, @mahidol.edu' };
  }, [value]);
}

export function UniversitiesSection({ onPick }: { onPick: (uni: SupportedUniversity, domain?: string) => void }) {
  const [email, setEmail] = useState('');
  const result = useEmailCheck(email);
  const unis = SUPPORTED_UNIVERSITIES.filter((u) => u.id !== 'other');
  const rows = [unis.slice(0, Math.ceil(unis.length / 2)), unis.slice(Math.ceil(unis.length / 2))];
  return (
    <section id="universities" className="lp-unis" style={{ scrollMarginTop: 60 }} aria-labelledby="unis-title">
      <div className="lp-wrap">
        <div className="lp-section__head" data-reveal>
          <p className="lp-eyebrow">สถาบันที่รองรับ</p>
          <h2 className="lp-h2" id="unis-title">นักศึกษา 25+ สถาบันทั่วประเทศ</h2>
          <p className="lp-lead">ใช้ได้กับอีเมลมหาวิทยาลัยไทย @*.ac.th และโดเมนทางการ เช่น @ku.th, @kkumail.com, @mahidol.edu</p>
        </div>
      </div>
      <div className="lp-unis__rows">
        {rows.map((row, r) => (
          <div key={r} className={r ? 'lp-marquee lp-marquee--rev' : 'lp-marquee'}>
            {[0, 1].map((copy) =>
              row.map((u) => (
                <span key={`${copy}-${u.id}`} className="lp-uni" aria-hidden={copy === 1 ? true : undefined}>
                  <i><GraduationCap size={16} /></i>
                  {u.shortName}
                  <small>@{u.primaryDomain}</small>
                </span>
              ))
            )}
          </div>
        ))}
      </div>
      <form className="lp-checker" data-reveal onSubmit={(e) => { e.preventDefault(); if (result?.ok) onPick(result.uni, result.domain); }}>
        <label htmlFor="lp-check-email">ลองเช็กอีเมลมหาวิทยาลัยของคุณ</label>
        <div className="lp-checker__row">
          <input
            id="lp-check-email"
            type="email"
            inputMode="email"
            autoComplete="off"
            placeholder="เช่น 6710xxxxxx@psu.ac.th"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {result?.ok ? (
            <button type="submit" className="lp-btn lp-btn--blue">
              ลงทะเบียนรอ iOS <ArrowRight size={18} />
            </button>
          ) : null}
        </div>
        <div aria-live="polite">
          {result ? (
            <div className={result.ok ? 'lp-checker__result lp-checker__result--ok' : 'lp-checker__result lp-checker__result--bad'}>
              {result.ok ? <CheckCircle2 size={18} /> : <CircleAlert size={18} />}
              <span>
                {result.note}
                {result.ok ? <small>{result.uni.studentIdRule} · ผู้ใช้ Android ดาวน์โหลดแล้วสมัครในแอปได้เลย</small> : null}
              </span>
            </div>
          ) : null}
        </div>
      </form>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Plus                                                                */

const PLUS = [
  { icon: Sparkles, title: 'ใช้งานโดยไม่มีโฆษณา', body: 'สนุกกับการหาเพื่อนและกิจกรรมได้อย่างต่อเนื่อง' },
  { icon: SlidersHorizontal, title: 'ตัวกรองคณะ ชั้นปี เวลาและจังหวะกิจกรรม', body: 'เลือกเพื่อนที่มีความสนใจและเวลาว่างตรงกับคุณ' },
  { icon: Heart, title: 'ดูว่าใครกดถูกใจคุณ', body: 'เห็นคนที่สนใจคุณ แล้วเลือกทำความรู้จักได้ทันที' },
  { icon: RotateCcw, title: 'ย้อนกลับคนที่กดไม่เลือกได้ไม่จำกัด', body: 'เปลี่ยนใจได้ กลับไปดูคนที่คุณเพิ่งข้ามหรือถูกใจ' },
  { icon: EyeOff, title: 'โหมดไม่ระบุตัวตน', body: 'ให้เฉพาะคนที่คุณถูกใจและคนที่จับคู่แล้วเห็นโปรไฟล์' },
];

export function PlusSection() {
  return (
    <section id="plus" className="lp-plus" style={{ scrollMarginTop: 60 }} aria-labelledby="plus-title">
      <div className="lp-wrap lp-plus__grid">
        <div className="lp-plus__card-wrap" aria-hidden>
          <div className="lp-plus__card">
            <div className="lp-plus__card-top">
              <span className="lp-plus__card-brand">
                <img src="/brand-icon.png" alt="" width={34} height={34} loading="lazy" />
                CampusMate
              </span>
              <span className="lp-plus__card-chip" />
            </div>
            <span className="lp-plus__card-big">Plus</span>
          </div>
        </div>
        <div>
          <div style={{ display: 'grid', gap: 14 }} data-reveal>
            <p className="lp-eyebrow">CampusMate Plus</p>
            <h2 className="lp-h2" id="plus-title">อยากได้มากกว่า มี Plus</h2>
            <p className="lp-lead">
              ฟีเจอร์หลักทั้งหาเพื่อน แชต และตี้กิจกรรมใช้ได้ฟรี Plus คือตัวเลือกเสริมสำหรับคนที่อยากได้มากขึ้น สมัครและจัดการได้ในแอป
            </p>
          </div>
          <ul className="lp-plus__list">
            {PLUS.map(({ icon: Icon, title, body }) => (
              <li key={title} data-reveal>
                <span aria-hidden><Icon size={18} /></span>
                <span><b>{title}</b><small>{body}</small></span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* How to start + FAQ                                                  */

const HOW = [
  { title: 'สมัครด้วยอีเมลมหาวิทยาลัย', body: 'ใช้อีเมลนักศึกษา แล้วกดลิงก์ยืนยันในอีเมล ระบบอ่านรหัสนักศึกษาเพื่อจับคู่คณะและชั้นปีให้อัตโนมัติ' },
  { title: 'ตั้งโปรไฟล์ใน 4 ขั้น', body: 'คณะ ชั้นปี รูปภาพ กิจกรรมที่ชอบ และเพลงโปรด (ถ้าอยากใส่)' },
  { title: 'ปัดหาเพื่อนหรือเข้าตี้', body: 'เมื่อถูกใจกันทั้งสองฝ่ายหรืออยู่ตี้เดียวกัน ห้องแชตจะเปิดให้ทันที' },
];

export function HowSection() {
  return (
    <section id="how" className="lp-section" style={{ scrollMarginTop: 60, paddingTop: 'clamp(70px, 12svh, 130px)' }} aria-labelledby="how-title">
      <div className="lp-wrap">
        <div className="lp-section__head" data-reveal>
          <p className="lp-eyebrow">เริ่มใช้งาน</p>
          <h2 className="lp-h2" id="how-title">เริ่มได้ใน 3 ขั้นตอน</h2>
        </div>
        <ol className="lp-how">
          {HOW.map((step, index) => (
            <li key={step.title} data-reveal>
              <span className="lp-how__n lp-grad-text">0{index + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const FAQ = [
  {
    q: 'ใครใช้ CampusMate ได้บ้าง?',
    a: 'นักศึกษามหาวิทยาลัยทั่วประเทศไทยที่มีอีเมลสถาบัน (@*.ac.th เช่น @psu.ac.th, @student.chula.ac.th, @dome.tu.ac.th, @cmu.ac.th รวมถึง @ku.th, @kkumail.com, @mahidol.edu) และมีอายุตั้งแต่ 18 ปีขึ้นไป',
  },
  {
    q: 'มีบน iPhone ไหม?',
    a: 'ตอนนี้ดาวน์โหลดได้บน Android ผ่าน Google Play สำหรับ iPhone ลงทะเบียนรอไว้ได้ เราจะแจ้งทางอีเมลทันทีที่เปิดตัว และถ้าสร้างบัญชีล่วงหน้าไว้ก็เข้าใช้ได้ตั้งแต่วันแรก',
  },
  {
    q: 'ใช้งานฟรีไหม?',
    a: 'ฟีเจอร์หลักทั้งหาเพื่อน แชต และตี้กิจกรรมใช้ได้ฟรี CampusMate Plus เป็นตัวเลือกเสริม เช่น ไม่มีโฆษณา ตัวกรองเพิ่มเติม และดูว่าใครถูกใจคุณ',
  },
  {
    q: 'แชตปลอดภัยแค่ไหน?',
    a: 'ข้อความในแชตคู่ถูกเข้ารหัสบนเครื่องก่อนส่ง (เข้ารหัสต้นทางถึงปลายทาง) และคุยได้เฉพาะคนที่จับคู่กันหรืออยู่ตี้เดียวกันเท่านั้น',
  },
  {
    q: 'ป้ายยืนยันตัวตนหมายถึงอะไร?',
    a: 'หมายถึงเจ้าของบัญชีผ่านการตรวจใบหน้าแบบมีชีวิตและตรงกับรูปโปรไฟล์ ไม่ใช่การยืนยันเอกสารราชการ ภาพจากการตรวจถูกลบตามระยะเวลาในนโยบายความเป็นส่วนตัว',
  },
  {
    q: 'ลืมรหัสผ่านต้องทำอย่างไร?',
    a: 'ในหน้าเข้าสู่ระบบของแอปกด "ลืมรหัสผ่าน?" ระบบจะส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลของคุณ ลิงก์ใช้ได้ครั้งเดียวและมีเวลาหมดอายุ',
  },
  {
    q: 'ลบบัญชีได้ไหม?',
    a: 'ได้ ไปที่ โปรไฟล์ > การตั้งค่า > ลบบัญชี ระบบจะยืนยันด้วยรหัสทางอีเมลก่อนลบข้อมูลตามนโยบายความเป็นส่วนตัว',
  },
];

export function FaqSection() {
  return (
    <section id="faq" className="lp-section" style={{ scrollMarginTop: 60, paddingTop: 0 }} aria-labelledby="faq-title">
      <div className="lp-wrap">
        <div className="lp-section__head" data-reveal>
          <p className="lp-eyebrow">คำถามที่พบบ่อย</p>
          <h2 className="lp-h2" id="faq-title">มีคำถาม? เรามีคำตอบ</h2>
        </div>
        <div className="lp-faq">
          {FAQ.map(({ q, a }) => (
            <details key={q} data-reveal>
              <summary>{q}<Plus size={20} /></summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

