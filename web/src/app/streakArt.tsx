import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { STREAK_PALETTES, type PetMood, type PetStage, type StreakTier } from './chatMobileUtils';

// Web port of the phone app's streak art (src/components/streak/FlameGlyph.js,
// FireSpirit.js, shapes.js, ChatPetSheet.js embers and effects/ParticleBurst.js).
// Same shapes, sizes and motion maths, so the flame, "น้องไฟ" and the feed
// celebration look and move as they do in the app. Everything holds a still
// frame under prefers-reduced-motion.

const TAU = Math.PI * 2;
const FILL: CSSProperties = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 };

/* -------------------------------------------------------------------------- */
/* Motion plumbing                                                            */
/* -------------------------------------------------------------------------- */

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

export function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.(REDUCE_QUERY).matches),
  );
  useEffect(() => {
    const query = window.matchMedia?.(REDUCE_QUERY);
    if (!query) return undefined;
    const update = () => setReduce(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduce;
}

type DrawFn = (now: number) => void;
const drawers = new Set<DrawFn>();
let frameId = 0;

function tick(now: number) {
  drawers.forEach((draw) => draw(now));
  frameId = drawers.size ? requestAnimationFrame(tick) : 0;
}

/**
 * Runs `draw(now)` after every render (the still frame), then on every
 * animation frame while `moving`. All streak art shares one rAF loop, and
 * draws write transforms straight to the DOM instead of re-rendering React.
 */
function useDraw(draw: DrawFn, moving: boolean) {
  const latest = useRef(draw);
  useLayoutEffect(() => {
    latest.current = draw;
    draw(performance.now());
  });
  useEffect(() => {
    if (!moving) return undefined;
    const run: DrawFn = (now) => latest.current(now);
    drawers.add(run);
    if (!frameId) frameId = requestAnimationFrame(tick);
    return () => {
      drawers.delete(run);
    };
  }, [moving]);
}

function setStyle(el: HTMLElement | null, transform: string, opacity?: number) {
  if (!el) return;
  el.style.transform = transform;
  if (opacity !== undefined) el.style.opacity = String(opacity);
}

const outQuad = (t: number) => 1 - (1 - t) * (1 - t);
const inOutQuad = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Reanimated's Easing.bounce. */
function bounce(t: number) {
  if (t < 1 / 2.75) return 7.5625 * t * t;
  if (t < 2 / 2.75) {
    const u = t - 1.5 / 2.75;
    return 7.5625 * u * u + 0.75;
  }
  if (t < 2.5 / 2.75) {
    const u = t - 2.25 / 2.75;
    return 7.5625 * u * u + 0.9375;
  }
  const u = t - 2.625 / 2.75;
  return 7.5625 * u * u + 0.984375;
}

/* -------------------------------------------------------------------------- */
/* Shapes (shapes.js)                                                         */
/* -------------------------------------------------------------------------- */

/**
 * A teardrop pointing up: a square with one sharp corner, turned 45°. The round
 * part is a circle of diameter `size`; colours run from the tip to the base.
 * `transform` (squash, tilt) applies before the 45° turn, as in the app.
 */
function Drop({
  size,
  colors,
  left,
  top,
  transform = '',
  opacity,
}: {
  size: number;
  colors: readonly string[];
  left: number;
  top: number;
  transform?: string;
  opacity?: number;
}) {
  const r = size / 2;
  return (
    <span
      style={{
        position: 'absolute',
        left,
        top,
        width: size,
        height: size,
        borderRadius: `0 ${r}px ${r}px ${r}px`,
        background: `linear-gradient(135deg, ${colors[0]}, ${colors[1]})`,
        opacity,
        transform: `${transform} rotate(45deg)`,
      }}
    />
  );
}

/** Soft round glow made of stacked translucent circles. */
function Glow({ size, color, centerX, centerY, strength = 1 }: { size: number; color: string; centerX: number; centerY: number; strength?: number }) {
  return (
    <>
      {[1, 0.74, 0.5].map((scale, index) => {
        const d = size * scale;
        return (
          <span
            key={scale}
            style={{
              position: 'absolute',
              width: d,
              height: d,
              borderRadius: '50%',
              left: centerX - d / 2,
              top: centerY - d / 2,
              backgroundColor: color,
              opacity: (0.07 + index * 0.05) * strength,
            }}
          />
        );
      })}
    </>
  );
}

/** Four-point twinkle star. */
function Twinkle({ size, color, style }: { size: number; color: string; style?: CSSProperties }) {
  const arm = (w: number, h: number, extra?: CSSProperties): CSSProperties => ({
    position: 'absolute',
    left: (size - w) / 2,
    top: (size - h) / 2,
    width: w,
    height: h,
    borderRadius: size,
    backgroundColor: color,
    ...extra,
  });
  return (
    <span style={{ position: 'relative', display: 'block', width: size, height: size, ...style }}>
      <span style={arm(size * 0.24, size)} />
      <span style={arm(size, size * 0.24)} />
      <span style={arm(size * 0.42, size * 0.42, { borderRadius: size * 0.1, transform: 'rotate(45deg)' })} />
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* FlameGlyph (FlameGlyph.js)                                                 */
/* -------------------------------------------------------------------------- */

/**
 * The streak flame: outer, middle and white-hot core layers plus two side
 * licks, tinted by tier. `animated` adds the app's looping flicker.
 */
export function FlameGlyph({
  size = 16,
  tier = 'orange',
  animated = false,
  glow = false,
  className = '',
}: {
  size?: number;
  tier?: StreakTier;
  animated?: boolean;
  glow?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const palette = STREAK_PALETTES[tier] || STREAK_PALETTES.orange;
  const { outer, mid, core } = palette.flame;
  const moving = animated && !reduce && tier !== 'out';
  const outerRef = useRef<HTMLSpanElement>(null);
  const midRef = useRef<HTMLSpanElement>(null);
  const coreRef = useRef<HTMLSpanElement>(null);
  const start = useRef(0);

  useDraw((now) => {
    if (!start.current) start.current = now;
    const p = moving ? (((now - start.current) % 1600) / 1600) * TAU : 0;
    setStyle(
      outerRef.current,
      `rotate(${2.6 * Math.sin(p)}deg) scaleY(${1 + 0.055 * Math.sin(p * 2) + 0.025 * Math.sin(p * 5)}) scaleX(${1 - 0.03 * Math.sin(p * 2)})`,
    );
    setStyle(midRef.current, `rotate(${-3.2 * Math.sin(p + 1.3)}deg) scaleY(${1 + 0.08 * Math.sin(p * 3 + 0.6)})`);
    setStyle(coreRef.current, `scaleY(${1 + 0.1 * Math.sin(p * 4 + 2)})`, 0.86 + 0.14 * Math.sin(p * 4));
  }, moving);

  const W = size;
  const H = size * 1.25;
  const base = size * 1.2;
  const o = size * 0.82;
  const m = size * 0.56;
  const c = size * 0.3;
  const lickL = size * 0.4;
  const lickR = size * 0.32;
  const layer: CSSProperties = { ...FILL, transformOrigin: '50% 100%' };

  return (
    <span aria-hidden="true" className={`pointer-events-none relative inline-block shrink-0 ${className}`} style={{ width: W, height: H }}>
      {glow && <Glow centerX={W / 2} centerY={base - o * 0.45} color={palette.glow} size={size * 1.5} strength={tier === 'out' ? 0.4 : 1} />}
      <span ref={outerRef} style={layer}>
        <Drop colors={outer} left={W * 0.3 - lickL / 2} size={lickL} top={base - size * 0.16 - lickL} transform="rotate(-28deg)" />
        <Drop colors={outer} left={W * 0.72 - lickR / 2} size={lickR} top={base - size * 0.28 - lickR} transform="rotate(24deg)" />
        <Drop colors={outer} left={(W - o) / 2} size={o} top={base - o} transform="scaleX(0.86)" />
      </span>
      <span ref={midRef} style={layer}>
        <Drop colors={mid} left={(W - m) / 2} size={m} top={base - size * 0.02 - m} transform="scaleX(0.9)" />
      </span>
      <span ref={coreRef} style={layer}>
        <Drop colors={core} left={(W - c) / 2} size={c} top={base - size * 0.05 - c} />
      </span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* FireSpirit, "น้องไฟ" (FireSpirit.js)                                       */
/* -------------------------------------------------------------------------- */

type StageKey = PetStage['key'];

const STAGE_SCALE: Record<StageKey, number> = { egg: 1, spark: 0.7, kid: 0.84, fox: 0.92, wing: 0.96, legend: 1 };
const EYE_SCALE: Partial<Record<StageKey, number>> = { spark: 1.3, kid: 1.12 };
const LOOP_MS: Record<PetMood, number> = { joy: 1500, waiting: 2400, hungry: 2800, weak: 3600, sleep: 3800, idle: 2600, warm: 1900 };
const INK = '#3A1C17';
const INK_SLEEP = '#3A3F48';
const BLUSH = 'rgba(255, 86, 120, 0.42)';
const EGG_SHELL = ['#FFF7E6', '#F4C783'];
const GOLD = ['#FFE58A', '#F0A500'];
const SPARKLE_SPOTS: ReadonlyArray<[number, number]> = [[-0.7, -0.5], [0.66, -0.7], [0.74, 0.12]];
const BLINK_MS = 2980;

/** Half of an outlined ring: `up` draws ∩ (happy closed eye), else ∪. */
function Arc({ size, width, color, up = false }: { size: number; width: number; color: string; up?: boolean }) {
  return (
    <span style={{ display: 'block', width: size, height: size / 2, overflow: 'hidden' }}>
      <span
        style={{
          display: 'block',
          width: size,
          height: size,
          borderRadius: '50%',
          border: `${width}px solid ${color}`,
          boxSizing: 'border-box',
          marginTop: up ? 0 : -size / 2,
        }}
      />
    </span>
  );
}

function Mouth({ mood, b, ink }: { mood: PetMood; b: number; ink: string }) {
  const line = Math.max(1.4, b * 0.04);
  if (mood === 'joy') {
    const w = b * 0.2;
    return (
      <span
        style={{
          display: 'flex',
          width: w,
          height: w / 2,
          borderRadius: `0 0 ${w / 2}px ${w / 2}px`,
          backgroundColor: ink,
          overflow: 'hidden',
          alignItems: 'flex-end',
          justifyContent: 'center',
        }}
      >
        <span style={{ width: w * 0.5, height: w * 0.26, borderRadius: `${w}px ${w}px 0 0`, backgroundColor: '#FF7A8A' }} />
      </span>
    );
  }
  if (mood === 'hungry') return <span style={{ display: 'block', width: b * 0.09, height: b * 0.11, borderRadius: b * 0.06, backgroundColor: ink }} />;
  if (mood === 'sleep') return <span style={{ display: 'block', width: b * 0.06, height: b * 0.05, borderRadius: b * 0.03, backgroundColor: ink }} />;
  if (mood === 'weak') {
    return <span style={{ display: 'block', width: b * 0.13, height: line, borderRadius: line, backgroundColor: ink, transform: 'rotate(-6deg)' }} />;
  }
  return <Arc color={ink} size={b * 0.15} width={line} />;
}

function Crown({ b, left, top }: { b: number; left: number; top: number }) {
  const w = b * 0.44;
  const point = b * 0.13;
  return (
    <span style={{ position: 'absolute', left, top, width: w, height: b * 0.24 }}>
      {[-1, 0, 1].map((side) => (
        <span
          key={side}
          style={{
            position: 'absolute',
            left: w / 2 + side * w * 0.34 - point / 2,
            top: side === 0 ? 0 : b * 0.035,
            width: point,
            height: point,
            borderRadius: point * 0.18,
            background: `linear-gradient(180deg, ${GOLD[0]}, ${GOLD[1]})`,
            transform: 'rotate(45deg)',
          }}
        />
      ))}
      <span
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          width: w,
          height: b * 0.12,
          borderRadius: b * 0.03,
          background: `linear-gradient(180deg, ${GOLD[0]}, ${GOLD[1]})`,
        }}
      />
      <span
        style={{
          position: 'absolute',
          bottom: b * 0.03,
          left: (w - b * 0.07) / 2,
          width: b * 0.07,
          height: b * 0.07,
          borderRadius: b,
          backgroundColor: '#FF4F7A',
        }}
      />
    </span>
  );
}

/**
 * The chat pet: a little fire spirit that grows with the streak (egg, spark,
 * kid, fox ears, neon wings, gold crown). Its face and motion follow `mood`.
 * `size` is the nominal body size in px; the drawing is 2× wide and 1.9× tall.
 * Change `bounceKey` to make it hop.
 */
export function FireSpirit({
  size = 80,
  stage = 'kid',
  mood = 'joy',
  tier = 'orange',
  animated = true,
  bounceKey = 0,
  style,
}: {
  size?: number;
  stage?: StageKey;
  mood?: PetMood;
  tier?: StreakTier;
  animated?: boolean;
  bounceKey?: number;
  style?: CSSProperties;
}) {
  const reduce = useReducedMotion();
  const moving = animated && !reduce;
  const sleeping = mood === 'sleep';
  const isEgg = stage === 'egg';
  const palette = STREAK_PALETTES[sleeping ? 'out' : tier] || STREAK_PALETTES.orange;
  const ink = sleeping ? INK_SLEEP : INK;

  const S = size;
  const CW = S * 2;
  const CH = S * 1.9;
  const cx = CW / 2;
  const ground = CH - S * 0.06;
  const b = S * (STAGE_SCALE[stage] ?? 0.84);
  const headY = ground - b / 2;
  const eye = b * 0.2 * (EYE_SCALE[stage] ?? 1);
  const hasArms = !isEgg && stage !== 'spark';
  const hasEars = stage === 'fox' || stage === 'wing' || stage === 'legend';
  const hasWings = stage === 'wing' || stage === 'legend';
  const originHead = `50% ${((headY / CH) * 100).toFixed(1)}%`;
  const roundEyes = mood !== 'joy' && mood !== 'sleep';

  const bodyRef = useRef<HTMLSpanElement>(null);
  const flickerRef = useRef<HTMLSpanElement>(null);
  const wingRef = useRef<HTMLSpanElement>(null);
  const armLRef = useRef<HTMLSpanElement>(null);
  const armRRef = useRef<HTMLSpanElement>(null);
  const eyesRef = useRef<HTMLSpanElement>(null);
  const pupilRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const sweatRef = useRef<HTMLSpanElement>(null);
  const orbitRef = useRef<HTMLSpanElement>(null);
  const snoreRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const smokeRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const sparkleRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const start = useRef(0);
  const hopAt = useRef(0);

  // The loop restarts whenever the mood changes, as the app's shared value does.
  useLayoutEffect(() => {
    start.current = performance.now();
  }, [mood, moving]);

  useEffect(() => {
    if (bounceKey && moving) hopAt.current = performance.now();
  }, [bounceKey, moving]);

  useDraw((now) => {
    const elapsed = now - start.current;
    const loop = LOOP_MS[mood] || 2400;
    const k = moving ? (elapsed % loop) / loop : 0;
    const p = k * TAU;

    let hop = 0;
    if (moving && hopAt.current) {
      const dt = now - hopAt.current;
      const peak = -b * 0.34;
      if (dt < 210) hop = peak * outQuad(dt / 210);
      else if (dt < 730) hop = peak - peak * bounce((dt - 210) / 520);
      else hopAt.current = 0;
    }

    let blink = 1;
    if (moving) {
      const c = elapsed % BLINK_MS;
      if (c >= 2870) blink = 0.1 + 0.9 * inOutQuad((c - 2870) / 110);
      else if (c >= 2800) blink = 1 - 0.9 * inOutQuad((c - 2800) / 70);
    }

    let x = 0;
    let y = 0;
    let rot = 0;
    let sx = 1;
    let sy = 1;
    if (mood === 'joy') {
      const up = Math.max(0, Math.sin(p));
      const land = Math.max(0, -Math.sin(p));
      y = -up * b * 0.14;
      sy = 1 + up * 0.04 - land * 0.07;
      sx = 1 + land * 0.06;
    } else if (mood === 'waiting') {
      y = -b * 0.03 * Math.sin(p);
      rot = 3 * Math.sin(p);
    } else if (mood === 'hungry') {
      y = -b * 0.02 * Math.sin(p);
      if (k > 0.76) x = b * 0.035 * Math.sin(((k - 0.76) / 0.24) * Math.PI * 6);
    } else if (mood === 'weak') {
      sy = 0.95 + 0.025 * Math.sin(p);
      rot = -5 + 2 * Math.sin(p);
    } else if (mood === 'sleep') {
      sy = 1 + 0.035 * Math.sin(p);
      sx = 1 - 0.015 * Math.sin(p);
    } else {
      const span = mood === 'warm' ? 0.55 : 0.32;
      rot = k < span ? (mood === 'warm' ? 9 : 5) * Math.sin((k / span) * Math.PI * 4) : 0;
    }
    setStyle(bodyRef.current, `translateX(${x}px) translateY(${y + hop}px) rotate(${rot}deg) scaleX(${sx}) scaleY(${sy})`);

    setStyle(
      flickerRef.current,
      sleeping ? 'scaleY(1)' : `scaleY(${1 + 0.045 * Math.sin(p * 3) + 0.02 * Math.sin(p * 7)}) rotate(${1.8 * Math.sin(p * 2)}deg)`,
    );
    setStyle(wingRef.current, `scaleX(${(sleeping ? 0.86 : 0.94) + (sleeping ? 0 : 0.12 * Math.sin(p * 2))})`);

    const wave = mood === 'joy' ? 14 * Math.sin(p * 2) : mood === 'sleep' || mood === 'weak' ? 0 : 5 * Math.sin(p);
    setStyle(armLRef.current, `rotate(${wave}deg)`);
    setStyle(armRRef.current, `rotate(${wave}deg)`);

    if (roundEyes) setStyle(eyesRef.current, `scaleY(${blink})`);
    const look = mood === 'waiting' ? Math.sin(p) * eye * 0.16 : 0;
    pupilRefs.current.forEach((el) => setStyle(el, `translateX(${look}px) translateY(${mood === 'weak' ? eye * 0.08 : 0}px)`));

    setStyle(sweatRef.current, `translateY(${k * b * 0.12}px)`, 1 - k * 0.8);
    setStyle(orbitRef.current, `rotate(${k * 360}deg)`);

    snoreRefs.current.forEach((el, i) => {
      const q = (k + i / 3) % 1;
      setStyle(el, `translateY(${-q * b * 0.55}px) translateX(${q * b * 0.18}px)`, Math.sin(q * Math.PI));
    });
    smokeRefs.current.forEach((el, i) => {
      const q = (k + i / 2) % 1;
      setStyle(el, `translateY(${-q * b * 0.5}px) scale(${0.7 + q * 0.9})`, 0.4 * (1 - q));
    });
    sparkleRefs.current.forEach((el, i) => {
      const s = Math.max(0, Math.sin(k * TAU * 2 + i * 2.1));
      setStyle(el, `scale(${0.3 + s * 0.8})`, s);
    });
  }, moving);

  const frame: CSSProperties = { position: 'relative', display: 'block', width: CW, height: CH, pointerEvents: 'none', ...style };

  if (isEgg) {
    const d = S * 0.74;
    const cy = ground - S * 0.47;
    const spot = S * 0.14;
    return (
      <span aria-hidden="true" style={frame}>
        <Glow centerX={cx} centerY={ground - S * 0.45} color={palette.glow} size={S * 1.5} strength={mood === 'warm' ? 1.5 : 0.7} />
        <span ref={bodyRef} style={{ ...FILL, transformOrigin: '50% 100%' }}>
          <span
            style={{
              position: 'absolute',
              left: cx - d / 2,
              top: cy - d / 2,
              width: d,
              height: d,
              borderRadius: '50%',
              overflow: 'hidden',
              transform: 'scaleY(1.24)',
              background: `linear-gradient(158deg, ${EGG_SHELL[0]}, ${EGG_SHELL[1]})`,
            }}
          >
            <span
              style={{
                position: 'absolute',
                left: d * 0.18,
                top: d * 0.12,
                width: d * 0.22,
                height: d * 0.3,
                borderRadius: d,
                backgroundColor: 'rgba(255,255,255,0.7)',
                transform: 'rotate(24deg)',
              }}
            />
          </span>
          <Drop colors={palette.flame.outer} left={cx - S * 0.2 - spot / 2} size={spot} top={cy + S * 0.02} transform="rotate(-14deg)" />
          <Drop colors={palette.flame.mid} left={cx + S * 0.12 - spot * 0.4} size={spot * 0.8} top={cy + S * 0.16} transform="rotate(10deg)" />
          <Drop colors={palette.flame.outer} left={cx + S * 0.06 - spot * 0.35} size={spot * 0.7} top={cy - S * 0.2} />
          {mood === 'warm' && (
            <span
              style={{
                position: 'absolute',
                left: cx - S * 0.2,
                top: cy - S * 0.1,
                width: S * 0.4,
                height: S * 0.1,
                display: 'flex',
                alignItems: 'center',
              }}
            >
              {[38, -38, 38, -38].map((angle, i) => (
                <span
                  key={i}
                  style={{
                    flex: 'none',
                    width: S * 0.11,
                    height: Math.max(1.4, S * 0.022),
                    backgroundColor: '#B9773A',
                    borderRadius: 2,
                    marginLeft: i ? -S * 0.012 : 0,
                    transform: `rotate(${angle}deg)`,
                  }}
                />
              ))}
            </span>
          )}
        </span>
      </span>
    );
  }

  const tipY = ground - b * 1.207;
  const pupil = eye * 0.62;
  const gap = b * 0.38;
  const eyeLine = Math.max(1.4, b * 0.045);
  const squint = mood === 'weak' ? 0.62 : 1;
  const oneEye = (index: number): ReactNode => {
    if (mood === 'joy') return <Arc color={ink} size={eye * 1.05} up width={eyeLine} />;
    if (mood === 'sleep') return <Arc color={ink} size={eye * 1.05} width={eyeLine} />;
    return (
      <span
        style={{
          display: 'flex',
          width: eye,
          height: eye * squint,
          borderRadius: eye / 2,
          backgroundColor: '#FFFFFF',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <span
          ref={(el) => {
            pupilRefs.current[index] = el;
          }}
          style={{ position: 'relative', flex: 'none', width: pupil, height: pupil, borderRadius: pupil / 2, backgroundColor: ink }}
        >
          <span
            style={{
              position: 'absolute',
              top: pupil * 0.14,
              right: pupil * 0.14,
              width: pupil * 0.36,
              height: pupil * 0.36,
              borderRadius: pupil,
              backgroundColor: '#FFFFFF',
            }}
          />
        </span>
      </span>
    );
  };
  const blush = sleeping ? 'rgba(255,255,255,0.12)' : BLUSH;

  return (
    <span aria-hidden="true" style={frame}>
      {!sleeping && <Glow centerX={cx} centerY={headY} color={palette.glow} size={b * 1.9} strength={mood === 'weak' ? 0.5 : 1} />}

      {stage === 'legend' && !sleeping && (
        <span ref={orbitRef} style={{ ...FILL, transformOrigin: originHead }}>
          {[0, 1, 2].map((i) => {
            const a = (i / 3) * TAU;
            const r = b * 0.86;
            const star = b * 0.14;
            return (
              <Twinkle
                key={i}
                color={i === 1 ? GOLD[0] : '#FFFFFF'}
                size={star}
                style={{ position: 'absolute', left: cx + Math.cos(a) * r - star / 2, top: headY + Math.sin(a) * r - star / 2 }}
              />
            );
          })}
        </span>
      )}

      <span ref={bodyRef} style={{ ...FILL, transformOrigin: '50% 100%' }}>
        {hasWings && (
          <span ref={wingRef} style={{ ...FILL, transformOrigin: originHead }}>
            <Drop
              colors={palette.flame.mid}
              left={cx - b * 0.56 - b * 0.31}
              opacity={0.92}
              size={b * 0.62}
              top={headY - b * 0.2 - b * 0.31}
              transform="rotate(-64deg) scaleY(0.8)"
            />
            <Drop
              colors={palette.flame.mid}
              left={cx + b * 0.56 - b * 0.31}
              opacity={0.92}
              size={b * 0.62}
              top={headY - b * 0.2 - b * 0.31}
              transform="rotate(64deg) scaleY(0.8)"
            />
          </span>
        )}

        <span ref={flickerRef} style={{ ...FILL, transformOrigin: '50% 100%' }}>
          {hasEars && (
            <>
              <Drop colors={palette.flame.outer} left={cx - b * 0.3 - b * 0.19} size={b * 0.38} top={ground - b * 0.98 - b * 0.19} transform="rotate(-34deg)" />
              <Drop colors={palette.flame.outer} left={cx + b * 0.3 - b * 0.19} size={b * 0.38} top={ground - b * 0.98 - b * 0.19} transform="rotate(34deg)" />
            </>
          )}
          <Drop colors={palette.flame.outer} left={cx - b / 2} size={b} top={ground - b} transform="scaleX(0.95)" />
          <Drop colors={palette.flame.mid} left={cx - b * 0.17} opacity={0.75} size={b * 0.34} top={ground - b * 0.98} transform="rotate(8deg)" />
        </span>

        <span
          style={{
            position: 'absolute',
            left: cx - b * 0.29,
            top: ground - b * 0.46,
            width: b * 0.58,
            height: b * 0.42,
            borderRadius: b,
            overflow: 'hidden',
            opacity: sleeping ? 0.55 : 0.95,
            background: `linear-gradient(180deg, ${palette.flame.core[0]}, ${palette.flame.core[1]})`,
          }}
        />

        {hasArms && (
          <>
            <span
              ref={armLRef}
              style={{ position: 'absolute', left: cx - b * 0.6, top: headY + b * 0.02, width: b * 0.26, height: b * 0.26, transformOrigin: '100% 50%' }}
            >
              <Drop colors={palette.flame.mid} left={0} size={b * 0.24} top={0} transform="rotate(-112deg)" />
            </span>
            <span
              ref={armRRef}
              style={{ position: 'absolute', left: cx + b * 0.34, top: headY + b * 0.02, width: b * 0.26, height: b * 0.26, transformOrigin: '0% 50%' }}
            >
              <Drop colors={palette.flame.mid} left={0} size={b * 0.24} top={0} transform="rotate(112deg)" />
            </span>
          </>
        )}

        {stage === 'legend' && <Crown b={b} left={cx - b * 0.22} top={ground - b * 1.06} />}

        <span
          style={{
            position: 'absolute',
            left: cx - b * 0.4,
            top: headY - b * 0.16,
            width: b * 0.8,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <span
            ref={eyesRef}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: gap + eye, transform: roundEyes ? undefined : 'none' }}
          >
            {oneEye(0)}
            {oneEye(1)}
          </span>
          <span style={{ display: 'flex', justifyContent: 'space-between', width: b * 0.7, marginTop: b * 0.01 }}>
            <span style={{ width: b * 0.16, height: b * 0.08, borderRadius: b, backgroundColor: blush }} />
            <span style={{ width: b * 0.16, height: b * 0.08, borderRadius: b, backgroundColor: blush }} />
          </span>
          <span style={{ marginTop: -b * 0.04 }}>
            <Mouth b={b} ink={ink} mood={mood} />
          </span>
        </span>

        {mood === 'weak' && (
          <span ref={sweatRef} style={{ position: 'absolute', left: cx + b * 0.32, top: headY - b * 0.4, width: b * 0.13, height: b * 0.13 }}>
            <Drop colors={['#D7F0FF', '#7CC4FF']} left={0} size={b * 0.13} top={0} />
          </span>
        )}
      </span>

      {sleeping &&
        [0, 1].map((i) => (
          <span
            key={`smoke-${i}`}
            ref={(el) => {
              smokeRefs.current[i] = el;
            }}
            style={{
              position: 'absolute',
              left: cx - b * 0.08,
              top: tipY - b * 0.05,
              width: b * 0.16,
              height: b * 0.16,
              borderRadius: b,
              backgroundColor: '#AEB4BE',
            }}
          />
        ))}
      {sleeping &&
        [0, 1, 2].map((i) => (
          <span
            key={`z-${i}`}
            ref={(el) => {
              snoreRefs.current[i] = el;
            }}
            style={{
              position: 'absolute',
              left: cx + b * 0.32,
              top: headY - b * 0.42,
              color: '#C9D2DE',
              fontSize: b * (0.15 + i * 0.05),
              fontWeight: 900,
              lineHeight: 1,
            }}
          >
            z
          </span>
        ))}

      {mood === 'joy' &&
        SPARKLE_SPOTS.map(([dx, dy], i) => {
          const star = b * (i === 1 ? 0.2 : 0.15);
          return (
            <span
              key={`sparkle-${i}`}
              ref={(el) => {
                sparkleRefs.current[i] = el;
              }}
              style={{ position: 'absolute', left: cx + dx * b - star / 2, top: headY + dy * b - star / 2 }}
            >
              <Twinkle color="#FFF3B0" size={star} />
            </span>
          );
        })}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* ParticleBurst (effects/ParticleBurst.js)                                   */
/* -------------------------------------------------------------------------- */

const BURST_COUNT = 10;

function HeartIcon({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill={color}
        d="M12 21.35 10.55 20.03C5.4 15.36 2 12.27 2 8.5 2 5.41 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.08C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.41 22 8.5c0 3.77-3.4 6.86-8.55 11.53L12 21.35Z"
      />
    </svg>
  );
}

function SparkleIcon({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill={color} d="M12 1.5c.6 5.2 4.3 9 10.5 10.5C16.3 13.5 12.6 17.3 12 22.5 11.4 17.3 7.7 13.5 1.5 12 7.7 10.5 11.4 6.7 12 1.5Z" />
    </svg>
  );
}

/**
 * Burst of little hearts and stars from the centre of its parent (which needs
 * `position: relative`). Bump `burstKey` to fire again.
 */
export function ParticleBurst({ burstKey = 0, color = '#FF5A7A', distance = 46 }: { burstKey?: number; color?: string; distance?: number }) {
  const reduce = useReducedMotion();
  const [visibleKey, setVisibleKey] = useState(0);
  useEffect(() => {
    if (!burstKey || reduce) return undefined;
    setVisibleKey(burstKey);
    const timer = window.setTimeout(() => setVisibleKey(0), 800);
    return () => window.clearTimeout(timer);
  }, [burstKey, reduce]);
  if (!visibleKey) return null;
  return (
    <span key={visibleKey} aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible">
      {Array.from({ length: BURST_COUNT }, (_, index) => {
        const angle = (TAU * index) / BURST_COUNT + (index % 2 ? 0.25 : -0.15);
        const reach = distance * (0.7 + (index % 3) * 0.18);
        const star = index % 3 === 0;
        return (
          <span
            key={index}
            className="cm-pet-burst absolute"
            style={
              {
                '--dx': `${Math.cos(angle) * reach}px`,
                '--dy': `${Math.sin(angle) * reach - 10}px`,
                '--spin': `${120 * (index % 2 ? 1 : -1)}deg`,
                animationDelay: `${index * 12}ms`,
              } as CSSProperties
            }
          >
            {star ? <SparkleIcon size={10} color="#FFC23D" /> : <HeartIcon size={13} color={color} />}
          </span>
        );
      })}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Ember (ChatPetSheet.js)                                                    */
/* -------------------------------------------------------------------------- */

/** One spark drifting up from the campfire in the pet scene. */
export function Ember({ index, color }: { index: number; color: string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const start = useRef(0);
  const moving = !reduce;
  const drift = (index % 2 ? 1 : -1) * (8 + (index % 3) * 6);
  const duration = 2600 + (index % 3) * 500;

  useDraw((now) => {
    if (!start.current) start.current = now;
    const elapsed = now - start.current - index * 520;
    if (!moving || elapsed < 0) {
      setStyle(ref.current, 'none', 0);
      return;
    }
    const k = outQuad((elapsed % duration) / duration);
    setStyle(
      ref.current,
      `translateY(${-k * 120}px) translateX(${Math.sin(k * Math.PI * 2) * drift}px) scale(${1 - k * 0.6})`,
      k === 0 ? 0 : Math.sin(k * Math.PI) * 0.95,
    );
  }, moving);

  const size = 3 + (index % 3);
  return (
    <span
      ref={ref}
      aria-hidden="true"
      style={{
        position: 'absolute',
        bottom: 44,
        left: `calc(50% - 26px + ${(index * 37) % 52}px)`,
        width: size,
        height: size,
        borderRadius: size,
        backgroundColor: color,
        opacity: 0,
        pointerEvents: 'none',
      }}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Presence (Reanimated entering / exiting)                                   */
/* -------------------------------------------------------------------------- */

/**
 * Keeps something mounted for `exitMs` after `visible` turns false, so it can
 * play an exit animation. Returns whether to render it and whether it is leaving.
 */
export function usePresence(visible: boolean, exitMs: number) {
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      return undefined;
    }
    const timer = window.setTimeout(() => setMounted(false), exitMs);
    return () => window.clearTimeout(timer);
  }, [visible, exitMs]);
  return { render: visible || mounted, leaving: !visible && mounted };
}
