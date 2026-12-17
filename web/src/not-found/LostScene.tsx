import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Heart } from 'lucide-react';

// Colours of the CampusMate mascot (see components/mascot.tsx).
const INK = '#1C1C22';
const BODY = '#5AAEFF';
const BLUSH = '#FF9F7A';
const HEART = '#FFA866';

const HEART_PATH = 'M0 -3c-1.6-2.8-6-2.4-6 1.2 0 2.8 3.6 4.8 6 6.8 2.4-2 6-4 6-6.8 0-3.6-4.4-4-6-1.2Z';
const STAR_PATH = 'M0 -8 L1.9 -1.9 L8 0 L1.9 1.9 L0 8 L-1.9 1.9 L-8 0 L-1.9 -1.9Z';
const CLOUD_PATH = 'M-22 6a9 9 0 0 1 3-17 13 13 0 0 1 24-3 10 10 0 0 1 17 8 7 7 0 0 1 0 12Z';

const LINES = [
  'สวัสดี! น้องก็กำลังตามหาหน้านี้อยู่เหมือนกัน',
  'ลองกลับหน้าหลักหรือเปิดเว็บแอปด้วยกันไหม',
  'หน้าที่ใช้บ่อยอยู่ด้านล่างเลยนะ',
  'ขอบคุณที่แวะมาทักทาย!',
];

type Vars = CSSProperties & Record<`--${string}`, string | number>;

function usePointerParallax(ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    const onMove = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      const x = clamp((event.clientX - (box.left + box.width / 2)) / (window.innerWidth / 2));
      const y = clamp((event.clientY - (box.top + box.height / 2)) / (window.innerHeight / 2));
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.setProperty('--px', x.toFixed(3));
        el.style.setProperty('--py', y.toFixed(3));
      });
    };
    const reset = () => {
      el.style.setProperty('--px', '0');
      el.style.setProperty('--py', '0');
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', reset);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', reset);
    };
  }, [ref]);
}

function Digit({ x, delay, floatDelay, tilt }: { x: number; delay: string; floatDelay: string; tilt: string }) {
  const text = {
    x,
    y: 170,
    textAnchor: 'middle' as const,
    fontSize: 148,
    fontWeight: 800,
    style: { fontFamily: 'var(--font-sans)' },
  };
  return (
    <g className="nf-layer" style={{ '--depth': 7 } as Vars}>
      <g className="nf-drop" style={{ animationDelay: delay }}>
        <g className="nf-digit-float" style={{ animationDelay: floatDelay, '--tilt': tilt } as Vars}>
          <text {...text} x={x + 5} y={176} style={{ ...text.style, fill: INK, opacity: 0.14 }}>4</text>
          <text
            {...text}
            stroke="var(--background)"
            strokeWidth={14}
            strokeLinejoin="round"
            style={{ ...text.style, fill: 'var(--background)', stroke: 'var(--background)' }}
          >
            4
          </text>
          <text {...text} stroke={INK} strokeWidth={3.5} strokeLinejoin="round" paintOrder="stroke" fill="url(#nf-digit)">
            4
          </text>
        </g>
      </g>
    </g>
  );
}

function Sparkle({ x, y, size = 1, delay, color }: { x: number; y: number; size?: number; delay: string; color: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <g className="nf-twinkle" style={{ animationDelay: delay }}>
        <path d={STAR_PATH} fill={color} />
      </g>
    </g>
  );
}

function FloatHeart({ x, y, delay, size = 1 }: { x: number; y: number; delay: string; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <g className="nf-float-heart" style={{ animationDelay: delay }}>
        <path d={HEART_PATH} fill={BLUSH} stroke={INK} strokeWidth={1.2} />
      </g>
    </g>
  );
}

/**
 * The 404 illustration: the CampusMate mascot lost between two 4s, searching
 * with a magnifier. Eyes follow the pointer, and a tap makes it jump and throw
 * hearts. Purely decorative apart from the tap button and its caption.
 */
export function LostScene() {
  const sceneRef = useRef<HTMLDivElement>(null);
  const [jumpKey, setJumpKey] = useState(0);
  const [happy, setHappy] = useState(false);
  const [bursts, setBursts] = useState<number[]>([]);
  const [taps, setTaps] = useState(0);
  const timers = useRef<number[]>([]);
  usePointerParallax(sceneRef);

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  function cheer() {
    const id = Date.now();
    setTaps((count) => count + 1);
    setJumpKey((key) => key + 1);
    setHappy(true);
    setBursts((list) => [...list.slice(-2), id]);
    timers.current.push(
      window.setTimeout(() => setHappy(false), 1100),
      window.setTimeout(() => setBursts((list) => list.filter((item) => item !== id)), 1000),
    );
  }

  return (
    <div className="grid justify-items-center gap-3">
      <div ref={sceneRef} className="nf-scene">
        <svg viewBox="0 0 360 232" aria-hidden focusable="false">
          <defs>
            <linearGradient id="nf-digit" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: '#9fd0ff' }} />
              <stop offset="0.55" style={{ stopColor: '#5aaeff' }} />
              <stop offset="1" style={{ stopColor: 'var(--primary)' }} />
            </linearGradient>
            <radialGradient id="nf-halo" cx="0.5" cy="0.5" r="0.5">
              <stop offset="0" style={{ stopColor: 'var(--primary)', stopOpacity: 0.28 }} />
              <stop offset="1" style={{ stopColor: 'var(--primary)', stopOpacity: 0 }} />
            </radialGradient>
          </defs>

          {/* Sky: clouds and sparkles, the deepest layer. */}
          <g className="nf-layer" style={{ '--depth': -6 } as Vars}>
            <g transform="translate(62 34)">
              <g className="nf-cloud">
                <path d={CLOUD_PATH} style={{ fill: 'color-mix(in oklab, var(--primary) 14%, transparent)' }} />
              </g>
            </g>
            <g transform="translate(300 26) scale(0.8)">
              <g className="nf-cloud nf-cloud--slow">
                <path d={CLOUD_PATH} style={{ fill: 'color-mix(in oklab, var(--primary) 11%, transparent)' }} />
              </g>
            </g>
            <Sparkle x={26} y={86} delay="0.2s" color={HEART} />
            <Sparkle x={336} y={92} size={0.8} delay="1.1s" color="#5aaeff" />
            <Sparkle x={124} y={20} size={0.65} delay="1.8s" color="#5aaeff" />
            <Sparkle x={250} y={14} size={0.9} delay="0.7s" color={HEART} />
            <Sparkle x={346} y={168} size={0.6} delay="2.2s" color={BLUSH} />
            <Sparkle x={14} y={176} size={0.7} delay="1.5s" color="#5aaeff" />
          </g>

          {/* Radar rings and glow behind the mascot. */}
          <g className="nf-layer" style={{ '--depth': 4 } as Vars}>
            <g className="nf-halo">
              <circle cx="180" cy="114" r="92" fill="url(#nf-halo)" />
            </g>
            {['0s', '1.3s', '2.6s'].map((delay) => (
              <g key={delay} className="nf-ring" style={{ animationDelay: delay }}>
                <circle
                  cx="180"
                  cy="114"
                  r="84"
                  fill="none"
                  strokeWidth="2"
                  style={{ stroke: 'color-mix(in oklab, var(--primary) 40%, transparent)' }}
                />
              </g>
            ))}
          </g>

          {/* Ground: shadows, the dotted trail and the map pin it never reaches. */}
          <g className="nf-layer" style={{ '--depth': 3 } as Vars}>
            {[70, 290].map((cx) => (
              <g key={cx} className="nf-digit-shadow">
                <ellipse cx={cx} cy="192" rx="42" ry="5.5" fill={INK} />
              </g>
            ))}
            <g className="nf-shadow">
              <ellipse cx="180" cy="194" rx="38" ry="6.5" fill={INK} />
            </g>
            <path
              className="nf-march"
              d="M14 216 C 64 200, 104 226, 156 214 S 252 202, 302 212"
              fill="none"
              strokeWidth="3.2"
              strokeLinecap="round"
              style={{ stroke: 'color-mix(in oklab, var(--primary) 55%, transparent)' }}
            />
            <circle cx="14" cy="216" r="4" fill={HEART} stroke={INK} strokeWidth="1.6" />
            <g className="nf-pin-shadow">
              <ellipse cx="322" cy="214" rx="9" ry="2.6" fill={INK} />
            </g>
            <g transform="translate(322 212)">
              <g className="nf-pin">
                <path
                  d="M0 0 C -2 -6, -11 -11, -11 -20 A 11 11 0 0 1 11 -20 C 11 -11, 2 -6, 0 0 Z"
                  fill={BLUSH}
                  stroke={INK}
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
                <text
                  x="0"
                  y="-15.5"
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight="800"
                  fill={INK}
                  style={{ fontFamily: 'var(--font-sans)' }}
                >
                  ?
                </text>
              </g>
            </g>
          </g>

          <Digit x={70} delay="80ms" floatDelay="0s" tilt="-3deg" />
          <Digit x={290} delay="220ms" floatDelay="-2.2s" tilt="3deg" />

          {/* The mascot: the "0" of 404. */}
          <g className="nf-layer" style={{ '--depth': 12 } as Vars}>
            <g className="nf-pop-in nf-ink-glow">
              <g className="nf-bob">
                <g transform="translate(120 50)">
                  <g key={jumpKey} className={jumpKey ? 'nf-jump' : undefined}>
                    <g className="nf-heart-beat">
                      <path
                        d="M60 12c-4-7-15-6-15 3 0 7 9 12 15 17 6-5 15-10 15-17 0-9-11-10-15-3Z"
                        fill={HEART}
                        stroke={INK}
                        strokeWidth="3"
                        strokeLinejoin="round"
                      />
                    </g>
                    <ellipse cx="18" cy="90" rx="9" ry="13" fill={BODY} stroke={INK} strokeWidth="3.5" transform="rotate(24 18 90)" />
                    <path
                      d="M60 30c30 0 44 22 44 52 0 30-18 44-44 44S16 112 16 82c0-30 14-52 44-52Z"
                      fill={BODY}
                      stroke={INK}
                      strokeWidth="4"
                    />
                    <path d="M34 50q10-11 24-12" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.5" />
                    <ellipse cx="36" cy="94" rx="8" ry="4.5" fill={BLUSH} opacity={happy ? 1 : 0.85} />
                    <ellipse cx="84" cy="94" rx="8" ry="4.5" fill={BLUSH} opacity={happy ? 1 : 0.85} />

                    {happy ? (
                      <g fill="none" stroke={INK} strokeWidth="3.6" strokeLinecap="round">
                        <path d="M37 76q9-10 18 0" />
                        <path d="M65 76q9-10 18 0" />
                      </g>
                    ) : (
                      <g className="nf-blink">
                        <circle cx="46" cy="74" r="10.5" fill="#fff" stroke={INK} strokeWidth="3" />
                        <circle cx="74" cy="74" r="10.5" fill="#fff" stroke={INK} strokeWidth="3" />
                        <g className="nf-follow">
                          <g className="nf-look">
                            {[46, 74].map((cx) => (
                              <g key={cx}>
                                <circle cx={cx} cy="75" r="5.6" fill={INK} />
                                <circle cx={cx + 2} cy="72.4" r="1.9" fill="#fff" />
                              </g>
                            ))}
                          </g>
                        </g>
                      </g>
                    )}

                    {happy ? (
                      <path d="M48 92q12 15 24 0Z" fill={INK} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
                    ) : (
                      <ellipse cx="60" cy="97" rx="4.2" ry="5.2" fill={INK} />
                    )}

                    {/* Raised arm with a magnifier, sweeping as it searches. */}
                    <g className="nf-scan">
                      <ellipse cx="104" cy="80" rx="9" ry="13" fill={BODY} stroke={INK} strokeWidth="3.5" transform="rotate(-38 104 80)" />
                      <path d="M110 70 L118 58" stroke={INK} strokeWidth="5" strokeLinecap="round" />
                      <circle cx="125" cy="46" r="13" strokeWidth="3.5" stroke={INK} fill="#eaf5ff" fillOpacity={0.8} />
                      <g className="nf-glint">
                        <path d="M118 42q3-6 9-7" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
                      </g>
                    </g>
                  </g>
                </g>
              </g>
            </g>
          </g>

          {/* Little hearts drifting up beside the mascot. */}
          <g className="nf-layer" style={{ '--depth': 9 } as Vars}>
            <FloatHeart x={130} y={120} delay="0.6s" />
            <FloatHeart x={236} y={132} delay="2.3s" size={0.8} />
            <FloatHeart x={150} y={150} delay="3.4s" size={0.7} />
          </g>

          {/* Thought bubble: "?" while lost, a heart after a tap. */}
          <g className="nf-layer" style={{ '--depth': 14 } as Vars}>
            <g transform="translate(232 40)">
              <g className="nf-bubble-in nf-ink-glow">
                <g className="nf-wobble">
                  <circle cx="-14" cy="22" r="3" fill="#ffffff" stroke={INK} strokeWidth="2" />
                  <circle cx="0" cy="0" r="16" fill="#ffffff" stroke={INK} strokeWidth="2.6" />
                  {happy ? (
                    <path d={HEART_PATH} transform="translate(0 0) scale(1.5)" fill={BLUSH} stroke={INK} strokeWidth="1" />
                  ) : (
                    <text
                      x="0"
                      y="6.5"
                      textAnchor="middle"
                      fontSize="19"
                      fontWeight="800"
                      style={{ fontFamily: 'var(--font-sans)', fill: 'var(--primary)' }}
                    >
                      ?
                    </text>
                  )}
                </g>
              </g>
            </g>
          </g>
        </svg>

        {bursts.map((id) =>
          Array.from({ length: 9 }, (_, index) => (
            <span
              key={`${id}-${index}`}
              className="nf-burst"
              style={{ '--a': `${index * 40}deg`, '--dist': `${-70 - (index % 3) * 16}px` } as Vars}
            >
              <Heart
                className="size-4"
                strokeWidth={2.4}
                style={{ color: index % 2 ? BLUSH : 'var(--primary)', fill: 'currentColor' }}
                aria-hidden
              />
            </span>
          )),
        )}

        <button
          type="button"
          onClick={cheer}
          aria-label="ทักทายน้อง CampusMate"
          className="absolute left-[33%] top-[16%] h-[66%] w-[34%] cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40"
        />
      </div>

      <p
        key={taps}
        aria-live="polite"
        className="nf-caption inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/80 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur"
      >
        <Heart className="size-3.5 text-[#ff9f7a]" style={{ fill: 'currentColor' }} aria-hidden />
        {taps === 0 ? 'แตะน้อง CampusMate เพื่อทักทาย' : LINES[(taps - 1) % LINES.length]}
      </p>
    </div>
  );
}
