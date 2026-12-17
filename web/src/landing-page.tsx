import { startTransition, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Heart, LockKeyhole, LogIn, MapPin, Menu, ShieldCheck, Smartphone, X } from 'lucide-react';
import '@fontsource-variable/anuphan';
import './landing/landing.css';
import { IosWaitlistModal, PLAY_STORE_URL, type SupportedUniversity } from './landing/ios-waitlist';
import { webAnalyticsManager } from './lib/analytics-manager';
import { initGa4IfConsented, trackGa4PageView } from './lib/ga4';
import { DiscoverScreen, Phone } from './landing/phone';
import {
  ChatScene,
  DiscoverScene,
  FaqSection,
  HowSection,
  Manifesto,
  MeetupScene,
  PlusSection,
  SafetySection,
  UniversitiesSection,
  WeatherScene,
} from './landing/sections';
import type { HeroScene } from './landing/hero-scene';

export { PLAY_STORE_URL };

const NAV = [
  { href: '#features', label: 'ฟีเจอร์' },
  { href: '#safety', label: 'ความปลอดภัย' },
  { href: '#universities', label: 'สถาบันที่รองรับ' },
  { href: '#plus', label: 'Plus' },
  { href: '#faq', label: 'คำถามที่พบบ่อย' },
];

function useIsIos() {
  const [isIos, setIsIos] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent || '';
    setIsIos(/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  }, []);
  return isIos;
}

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return matches;
}

/** mount.tsx sets .dark once at load; keep it in step with the system. */
function useDarkMode() {
  const dark = useMedia('(prefers-color-scheme: dark)');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);
  return dark;
}

/** Hardware WebGL only: software renderers would make the 3D crawl. */
function webglAvailable() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
  } catch {
    return false;
  }
}

function hasWebSession() {
  try {
    return Boolean(JSON.parse(localStorage.getItem('campusmate_web_session') || 'null')?.accessToken);
  } catch {
    return false;
  }
}

function AppLoginLink({ variant = 'blue', small = false }: { variant?: 'blue' | 'ghost'; small?: boolean }) {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => setSignedIn(hasWebSession()), []);
  return (
    <a
      href="/app"
      onClick={() =>
        webAnalyticsManager.track(
          'landing_app_login_click',
          { signed_in: signedIn, placement: small ? 'header' : 'cta' },
          'landing',
        )
      }
      className={`lp-btn lp-btn--${variant}${small ? ' lp-btn--sm' : ''}`}
    >
      <LogIn size={small ? 16 : 22} aria-hidden />
      {signedIn ? 'เข้าใช้งานต่อ' : 'เข้าสู่ระบบ'}
    </a>
  );
}

function PlayIcon({ size = 22 }: { size?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
      <path d="M3.6 1.8 13.8 12 3.6 22.2c-.4-.2-.6-.7-.6-1.2V3c0-.5.2-1 .6-1.2Zm11.5 11.5 2.6 2.6-11.4 6.5 8.8-9.1Zm0-2.6L6.3 1.6l11.4 6.5-2.6 2.6Zm3.9.3 2.6 1.5c.8.5.8 1.6 0 2l-2.6 1.5-2.9-2.5 2.9-2.5Z" />
    </svg>
  );
}

function PlayButton({ variant = 'solid', small = false }: { variant?: 'solid' | 'light' | 'ghost'; small?: boolean }) {
  return (
    <a
      href={PLAY_STORE_URL}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() =>
        webAnalyticsManager.track(
          'landing_play_store_click',
          { variant, placement: small ? 'header' : 'cta' },
          'landing',
        )
      }
      className={`lp-btn lp-btn--${variant}${small ? ' lp-btn--sm' : ''}`}
    >
      <PlayIcon size={small ? 16 : 22} />
      {small ? 'Google Play' : (
        <span className="lp-btn__text">
          <span className="lp-btn__small">ดาวน์โหลดบน</span>
          Google Play
        </span>
      )}
    </a>
  );
}

function IosButton({ onClick, variant = 'ghost', small = false }: { onClick: () => void; variant?: 'ghost' | 'blue' | 'glass'; small?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`lp-btn lp-btn--${variant}${small ? ' lp-btn--sm' : ''}`}>
      <Smartphone size={small ? 16 : 22} aria-hidden />
      {small ? 'รอ iOS' : (
        <span className="lp-btn__text">
          <span className="lp-btn__small">iPhone และ iPad</span>
          ลงทะเบียนรอ iOS
        </span>
      )}
    </button>
  );
}

function SiteHeader({ onWaitlist }: { onWaitlist: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <header className="lp-header">
        <div className="lp-wrap lp-header__row">
          <a href="#top" className="lp-brand" onClick={() => setOpen(false)}>
            <img src="/brand-icon.png" alt="" width={32} height={32} />
            CampusMate
          </a>
          <nav className="lp-nav" aria-label="เมนูหลัก">
            {NAV.map((item) => <a key={item.href} href={item.href}>{item.label}</a>)}
          </nav>
          <div className="lp-header__cta">
            <AppLoginLink small />
            <IosButton onClick={onWaitlist} small />
            <PlayButton small />
          </div>
          <button
            type="button"
            className="lp-menu-btn"
            aria-label={open ? 'ปิดเมนู' : 'เปิดเมนู'}
            aria-expanded={open}
            aria-controls="lp-mobile-nav"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </header>
      {open ? (
        <nav id="lp-mobile-nav" className="lp-mobile-nav" aria-label="เมนูหลัก">
          {NAV.map((item) => (
            <a key={item.href} href={item.href} className="lp-mobile-nav__link" onClick={() => setOpen(false)}>{item.label}</a>
          ))}
          <div className="lp-mobile-nav__cta">
            <AppLoginLink />
            <PlayButton />
            <IosButton onClick={() => { setOpen(false); onWaitlist(); }} />
          </div>
        </nav>
      ) : null}
    </>
  );
}

type GlState = 'off' | 'loading' | 'ready';

function Hero({ motion, dark, isIos, showHomeHint, onWaitlist }: { motion: boolean; dark: boolean; isIos: boolean; showHomeHint: boolean; onWaitlist: () => void }) {
  const sceneRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<HeroScene | null>(null);
  const darkRef = useRef(dark);
  const [gl, setGl] = useState<GlState>('off');
  darkRef.current = dark;

  // The 3D phone is fetched on the visitor's first scroll, touch, key or
  // mouse move, so it never competes with the first paint. It needs motion
  // allowed, hardware WebGL and no data-saver; otherwise the CSS phone stays.
  useEffect(() => {
    if (!motion) return;
    const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
    if (nav.connection?.saveData || (nav.deviceMemory !== undefined && nav.deviceMemory < 2)) return;
    let cancelled = false;
    let started = false;
    const triggers = ['pointermove', 'pointerdown', 'wheel', 'scroll', 'touchstart', 'keydown'] as const;
    const fallBack = () => {
      apiRef.current?.dispose();
      apiRef.current = null;
      setGl('off');
    };
    const begin = () => {
      if (started || cancelled) return;
      started = true;
      triggers.forEach((type) => window.removeEventListener(type, begin));
      const canvas = canvasRef.current;
      const stage = stageRef.current;
      const scene = sceneRef.current;
      const anchor = anchorRef.current?.querySelector<HTMLElement>('.lp-phone');
      if (!canvas || !stage || !scene || !anchor || !webglAvailable()) return;
      setGl('loading');
      import('./landing/hero-scene')
        .then(({ createHeroScene }) =>
          createHeroScene({ canvas, stage, scene, anchor, dark: darkRef.current, onLost: () => queueMicrotask(fallBack) })
        )
        .then((api) => {
          if (cancelled) {
            api.dispose();
            return;
          }
          apiRef.current = api;
          setGl('ready');
        })
        .catch(() => setGl('off'));
    };
    triggers.forEach((type) => window.addEventListener(type, begin, { passive: true }));
    return () => {
      cancelled = true;
      triggers.forEach((type) => window.removeEventListener(type, begin));
      apiRef.current?.dispose();
      apiRef.current = null;
      setGl('off');
    };
  }, [motion]);

  useEffect(() => {
    apiRef.current?.setDark(dark);
  }, [dark]);

  return (
    <section ref={sceneRef} id="top" className="lp-scene lp-hero" data-scene="hero" data-webgl={gl} style={{ '--len': 2.4 } as CSSProperties} aria-labelledby="hero-title">
      <div ref={stageRef} className="lp-stick">
        <div className="lp-hero__bg" aria-hidden />
        <div className="lp-hero__grid" aria-hidden />
        <div className="lp-hero__rings" aria-hidden />
        <canvas ref={canvasRef} className="lp-hero__canvas" aria-hidden />
        <div className="lp-hero__copy">
          <span className="lp-pill">
            <span className="lp-pill__dot"><ShieldCheck size={14} /></span>
            สำหรับนักศึกษามหาวิทยาลัยทั่วประเทศ
          </span>
          <h1 className="lp-display" id="hero-title">
            เพื่อนใหม่<br />
            <span className="lp-grad-text">อยู่ในรั้วเดียวกัน</span>
          </h1>
          <p className="lp-lead lp-hero__lead">
            CampusMate แอปหาเพื่อนสำหรับนักศึกษาไทย ยืนยันด้วยอีเมลมหาวิทยาลัย ปัดหาเพื่อนในแคมปัส แชตแบบเข้ารหัส แล้วนัดเจอกันอย่างปลอดภัย
          </p>
          <div className="lp-hero__cta">
            <AppLoginLink />
            {isIos ? (
              <>
                <IosButton onClick={onWaitlist} variant="blue" />
                <PlayButton variant="ghost" />
              </>
            ) : (
              <>
                <PlayButton />
                <IosButton onClick={onWaitlist} />
              </>
            )}
          </div>
          {showHomeHint ? (
            <aside className="lp-ios-web" aria-label="เข้าใช้งานบน iPhone">
              <a className="lp-btn lp-btn--blue" href="/app">เข้าใช้งานบนเว็บ (สำหรับ iOS / เบราว์เซอร์)</a>
              <small>เพิ่มไปยังหน้าจอโฮม: กดปุ่มแชร์ใน Safari แล้วเลือก &quot;เพิ่มไปยังหน้าจอโฮม&quot;</small>
            </aside>
          ) : null}
        </div>
        <div ref={anchorRef} className="lp-hero__device">
          <Phone label="แอป CampusMate หน้าหาเพื่อน">
            <DiscoverScreen eager />
          </Phone>
          <span className="lp-hero__float lp-hero__float--a" aria-hidden><Heart size={24} fill="currentColor" /></span>
          <span className="lp-hero__float lp-hero__float--b" aria-hidden><MapPin size={24} /></span>
          <span className="lp-hero__float lp-hero__float--c" aria-hidden><LockKeyhole size={24} /></span>
        </div>
        <p className="lp-hero__tagline" aria-hidden>
          <span>ปัด</span><span>แมตช์</span><span className="lp-grad-text">นัดเจอ</span>
        </p>
      </div>
    </section>
  );
}

function FinalCta({ isIos, onWaitlist }: { isIos: boolean; onWaitlist: () => void }) {
  return (
    <section className="lp-final" aria-labelledby="final-title">
      <div className="lp-final__bg" aria-hidden />
      <div className="lp-final__inner">
        <img className="lp-final__mascots" src="/landing/mascots-waiting.webp" alt="" width={640} height={415} loading="lazy" decoding="async" />
        <h2 className="lp-h2" id="final-title">เพื่อนใหม่ รออยู่ในแคมปัส</h2>
        <p className="lp-lead" style={{ maxWidth: '34rem' }}>
          ดาวน์โหลดบน Android ได้แล้ววันนี้ ผู้ใช้ iPhone ลงทะเบียนรอไว้ แล้วเราจะแจ้งทันทีที่เปิดตัว
        </p>
        <div className="lp-hero__cta">
          {isIos ? (
            <>
              <IosButton onClick={onWaitlist} variant="blue" />
              <PlayButton variant="light" />
            </>
          ) : (
            <>
              <PlayButton variant="light" />
              <IosButton onClick={onWaitlist} variant="glass" />
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function SiteFooter() {
  return (
    <footer className="lp-footer">
      <div className="lp-wrap lp-footer__row">
        <div className="lp-brand">
          <img src="/brand-icon.png" alt="" width={30} height={30} loading="lazy" />
          <span>
            CampusMate
            <small style={{ display: 'block', fontWeight: 500 }}>© {new Date().getFullYear()} CampusMate</small>
          </span>
        </div>
        <nav aria-label="ลิงก์ท้ายเว็บ">
          <a href="/privacy">นโยบายความเป็นส่วนตัว</a>
          <a href="/terms">เงื่อนไขการให้บริการ</a>
          <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">Google Play</a>
        </nav>
      </div>
    </footer>
  );
}

export function LandingPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const isIos = useIsIos();
  const dark = useDarkMode();
  const motion = useMedia('(prefers-reduced-motion: no-preference)');
  const [full, setFull] = useState(false);
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [uniId, setUniId] = useState('psu');
  const [domain, setDomain] = useState('');

  // First paint is the hero alone; the rest renders in a transition, which
  // React time-slices, so the main thread stays free for input.
  useEffect(() => {
    const timer = window.setTimeout(() => startTransition(() => setFull(true)), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!full || !window.location.hash) return;
    document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView({ behavior: 'instant' });
  }, [full]);

  useEffect(() => {
    if (!motion || !full || !rootRef.current) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    import('./landing/motion').then(({ initMotion }) => {
      if (!cancelled && rootRef.current) cleanup = initMotion(rootRef.current);
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [motion, full]);

  useEffect(() => {
    if (initGa4IfConsented()) {
      trackGa4PageView('/', document.title);
    }
  }, []);

  const openWaitlist = () => {
    webAnalyticsManager.track('ios_waitlist_opened', { source: 'landing_cta' }, 'landing');
    setWaitlistOpen(true);
  };
  const [showHomeHint, setShowHomeHint] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setShowHomeHint(isIos && !standalone);
  }, [isIos]);
  const pickUniversity = (uni: SupportedUniversity, picked?: string) => {
    webAnalyticsManager.track('ios_waitlist_opened', { source: 'university_picker', university_id: uni.id }, 'landing');
    setUniId(uni.id);
    setDomain(picked || uni.primaryDomain);
    setWaitlistOpen(true);
  };

  return (
    <div ref={rootRef} className={motion ? 'lp lp-motion' : 'lp'}>
      <a href="#main" className="lp-skip">ข้ามไปเนื้อหาหลัก</a>
      <SiteHeader onWaitlist={openWaitlist} />
      <main id="main">
        <Hero motion={motion} dark={dark} isIos={isIos} showHomeHint={showHomeHint} onWaitlist={openWaitlist} />
        {full ? (
          <>
            <Manifesto />
            <DiscoverScene />
            <ChatScene />
            <MeetupScene />
            <WeatherScene motion={motion} />
            <SafetySection motion={motion} />
            <UniversitiesSection onPick={pickUniversity} />
            <PlusSection />
            <HowSection />
            <FaqSection />
            <FinalCta isIos={isIos} onWaitlist={openWaitlist} />
          </>
        ) : null}
      </main>
      {full ? <SiteFooter /> : null}
      <IosWaitlistModal
        open={waitlistOpen}
        onClose={() => setWaitlistOpen(false)}
        initialUniversityId={uniId}
        initialDomain={domain}
      />
    </div>
  );
}
