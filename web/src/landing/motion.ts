import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

// Scroll choreography for the home page, loaded after first paint.
//
// GSAP ScrollTrigger drives scrubbed timelines on top of native scrolling:
// no scroll-jacking, so touch scrolling and the browser's own momentum stay
// as they are on mid-range Android. Pinning is plain CSS position: sticky
// (see .lp-motion in landing.css); each scene's timeline runs 0..1 over the
// scene's height. Everything animated is transform or opacity.

gsap.registerPlugin(ScrollTrigger);

const all = <T extends Element = HTMLElement>(root: ParentNode, selector: string) =>
  Array.from(root.querySelectorAll<T & Element>(selector)) as unknown as T[];
const one = <T extends Element = HTMLElement>(root: ParentNode, selector: string) =>
  root.querySelector(selector) as T | null;

function sceneTimeline(scene: Element, scrub: number | boolean = 0.6) {
  const tl = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: scene,
      start: 'top top',
      end: 'bottom bottom',
      scrub,
      invalidateOnRefresh: true,
    },
  });
  return tl;
}

/** Cross-fade a stack of captions at the given timeline positions. */
function steps(tl: gsap.core.Timeline, items: HTMLElement[], at: number[], bars: HTMLElement[]) {
  items.forEach((item, index) => {
    if (index === 0) return;
    const t = at[index - 1];
    tl.fromTo(items[index - 1], { opacity: 1, y: 0 }, { opacity: 0, y: -24, duration: 0.05, immediateRender: false }, t - 0.03);
    tl.fromTo(item, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.05 }, t);
  });
  bars.forEach((bar, index) => {
    const from = index === 0 ? 0 : at[index - 1];
    const to = at[index] ?? 1;
    tl.fromTo(bar, { '--p': 0 }, { '--p': 1, duration: to - from }, from);
  });
}

function hero(root: HTMLElement) {
  const scene = one(root, '[data-scene="hero"]');
  if (!scene) return;
  const stage = one(scene, '.lp-stick')!;
  const copy = one(scene, '.lp-hero__copy');
  const phone = one(scene, '.lp-hero__device .lp-phone');
  const floats = all(scene, '.lp-hero__float');
  const words = all(scene, '.lp-hero__tagline span');
  const cue = one(scene, '.lp-hero__cue');
  if (!phone || !copy) return;

  const metrics = () => {
    const device = phone.parentElement as HTMLElement;
    const startH = phone.offsetHeight || 1;
    const startCy = device.offsetTop + phone.offsetTop + startH / 2;
    const stageH = stage.clientHeight;
    const mobile = window.innerWidth < 900;
    const endH = Math.min(stageH * (mobile ? 0.6 : 0.62), 660);
    return { dy: stageH * 0.6 - startCy, scale: endH / startH };
  };

  gsap.set(phone, { transformPerspective: 1400, rotationX: 22, rotationY: -22, rotationZ: 4 });
  const tl = sceneTimeline(scene, 0.5);
  tl.fromTo(copy, { y: 0, opacity: 1, scale: 1 }, { y: -90, opacity: 0, scale: 0.96, duration: 0.3 }, 0);
  if (cue) tl.fromTo(cue, { opacity: 1 }, { opacity: 0, duration: 0.08 }, 0);
  tl.fromTo(
    phone,
    { rotationX: 22, rotationY: -22, rotationZ: 4, y: 0, scale: 1 },
    {
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      y: () => metrics().dy,
      scale: () => metrics().scale,
      duration: 0.72,
      ease: 'power1.inOut',
    },
    0
  );
  floats.forEach((el, i) => {
    tl.fromTo(el, { x: 0, opacity: 1 }, { x: i % 2 ? 90 : -90, opacity: 0, duration: 0.4 }, 0.05);
  });
  tl.fromTo(words, { opacity: 0, y: 36 }, { opacity: 1, y: 0, duration: 0.12, stagger: 0.07 }, 0.56);
  tl.set({}, {}, 1);
}

function manifesto(root: HTMLElement) {
  const block = one(root, '[data-manifesto]');
  if (!block) return;
  const words = all(block, '.w');
  gsap.fromTo(
    words,
    { opacity: 0.16 },
    {
      opacity: 1,
      ease: 'none',
      stagger: 0.12,
      scrollTrigger: { trigger: block, start: 'top 78%', end: 'bottom 42%', scrub: 0.4 },
    }
  );
}

function discover(root: HTMLElement) {
  const scene = one(root, '[data-scene="discover"]');
  if (!scene) return;
  const phone = one(scene, '.lp-phone');
  const card1 = one(scene, '[data-card="1"]');
  const card2 = one(scene, '[data-card="2"]');
  const card3 = one(scene, '[data-card="3"]');
  const match = one(scene, '[data-match]');
  const pass = one(scene, '.scr__act--pass');
  const like = one(scene, '.scr__act--like');
  if (!phone || !card1 || !card2 || !card3 || !match) return;

  const tl = sceneTimeline(scene);
  tl.fromTo(phone, { rotationY: -32, rotationX: 12, y: 70 }, { rotationY: -14, rotationX: 6, y: 0, duration: 0.16 }, 0);
  tl.to(phone, { rotationY: 10, rotationX: 0, duration: 0.84 }, 0.16);

  // pass on the first profile
  tl.fromTo(one(card1, '.scr-card__stamp--pass'), { opacity: 0, scale: 1.4 }, { opacity: 1, scale: 1, duration: 0.05 }, 0.2);
  if (pass) tl.fromTo(pass, { scale: 1 }, { scale: 1.18, duration: 0.05, yoyo: true, repeat: 1 }, 0.2);
  tl.fromTo(card1, { xPercent: 0, rotation: 0 }, { xPercent: -135, rotation: -18, duration: 0.16 }, 0.24);
  tl.fromTo(card2, { yPercent: 2.2, scale: 0.95 }, { yPercent: 0, scale: 1, duration: 0.12 }, 0.28);
  tl.fromTo(card3, { yPercent: 4.4, scale: 0.9 }, { yPercent: 2.2, scale: 0.95, duration: 0.12 }, 0.28);

  // like the second one
  tl.fromTo(one(card2, '.scr-card__stamp--like'), { opacity: 0, scale: 1.4 }, { opacity: 1, scale: 1, duration: 0.05 }, 0.5);
  if (like) tl.fromTo(like, { scale: 1 }, { scale: 1.18, duration: 0.05, yoyo: true, repeat: 1 }, 0.5);
  tl.fromTo(card2, { xPercent: 0, rotation: 0 }, { xPercent: 135, rotation: 18, duration: 0.16, immediateRender: false }, 0.54);

  // it's a match
  tl.fromTo(match, { autoAlpha: 0, scale: 1.08 }, { autoAlpha: 1, scale: 1, duration: 0.08 }, 0.7);
  tl.fromTo(all(match, ':scope > *'), { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.08, stagger: 0.02 }, 0.72);

  steps(tl, all(scene, '.lp-step'), [0.22, 0.68], all(scene, '.lp-progress i'));
  tl.set({}, {}, 1);
}

function chat(root: HTMLElement) {
  const scene = one(root, '[data-scene="chat"]');
  if (!scene) return;
  const phone = one(scene, '.lp-phone');
  const msgs = all(scene, '[data-msg]');
  const calls = all(scene, '.lp-call');
  const head = one(scene, '.lp-chat__head');
  if (!phone) return;

  const tl = sceneTimeline(scene);
  if (head) tl.fromTo(head, { y: 40, opacity: 0.2 }, { y: 0, opacity: 1, duration: 0.12 }, 0);
  tl.fromTo(phone, { rotationX: 28, y: 140, scale: 0.92 }, { rotationX: 0, y: 0, scale: 1, duration: 0.24, ease: 'power2.out' }, 0);
  msgs.forEach((msg, i) => {
    const at = 0.18 + i * 0.1;
    tl.fromTo(msg, { opacity: 0, y: 18, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.05 }, at);
    const cipher = one(msg, '.scr-msg__cipher');
    const plain = one(msg, '.scr-msg__plain');
    if (cipher && plain) {
      tl.fromTo(plain, { opacity: 0 }, { opacity: 1, duration: 0.05 }, at + 0.06);
      tl.fromTo(cipher, { opacity: 1 }, { opacity: 0, duration: 0.05 }, at + 0.05);
    }
  });
  calls.forEach((card, i) => {
    const dir = i === 0 ? -1 : 1;
    tl.fromTo(
      card,
      { x: 160 * dir, rotationY: -40 * dir, opacity: 0 },
      { x: 0, rotationY: -12 * dir, opacity: 1, duration: 0.14, ease: 'power2.out' },
      0.7 + i * 0.06
    );
  });
  tl.set({}, {}, 1);
}

function meetup(root: HTMLElement) {
  const scene = one(root, '[data-scene="meetup"]');
  if (!scene) return;
  const map = one(scene, '.lp-map');
  if (!map) return;
  const pinsIn = all(scene, '.lp-pin--in');
  const pinsOut = all(scene, '.lp-pin--out');
  const ring = one(scene, '.lp-map__ring');
  const city = one(scene, '.lp-map__city');
  const cards = all(scene, '.lp-meetcard');
  const knob = one(scene, '.lp-toggle__knob');

  const tl = sceneTimeline(scene);
  tl.fromTo(map, { '--rx': '6deg', '--rz': '0deg', '--zoom': 0.84 }, { '--rx': '50deg', '--rz': '-24deg', '--zoom': 1, duration: 0.24, ease: 'power1.inOut' }, 0);
  tl.fromTo(pinsIn, { '--drop': '-180px', opacity: 0 }, { '--drop': '0px', opacity: 1, duration: 0.08, stagger: 0.04, ease: 'bounce.out' }, 0.16);
  if (cards[0]) tl.fromTo(cards[0], { y: 50, opacity: 0 }, { y: 0, opacity: 1, duration: 0.08 }, 0.36);

  // switch to off-campus mode
  if (knob) tl.fromTo(knob, { xPercent: 0 }, { xPercent: 100, duration: 0.06 }, 0.56);
  tl.to(map, { '--zoom': 0.56, '--rz': '-10deg', duration: 0.18, ease: 'power1.inOut' }, 0.58);
  if (city) tl.fromTo(city, { opacity: 0 }, { opacity: 1, duration: 0.12 }, 0.6);
  if (ring) tl.fromTo(ring, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.12 }, 0.64);
  tl.to(pinsIn, { opacity: 0.35, duration: 0.08 }, 0.62);
  tl.fromTo(pinsOut, { '--drop': '-180px', opacity: 0 }, { '--drop': '0px', opacity: 1, duration: 0.08, stagger: 0.04, ease: 'bounce.out' }, 0.7);
  if (cards[1]) {
    tl.to(cards[0], { y: -20, opacity: 0, duration: 0.06 }, 0.66);
    tl.fromTo(cards[1], { y: 50, opacity: 0 }, { y: 0, opacity: 1, duration: 0.08 }, 0.72);
  }
  steps(tl, all(scene, '.lp-step'), [0.56], all(scene, '.lp-progress i'));
  tl.set({}, {}, 1);
}

function weather(root: HTMLElement) {
  const scene = one(root, '[data-scene="weather"]');
  if (!scene) return;
  const tl = sceneTimeline(scene);
  const q = (s: string) => one(scene, s);
  const chips = all(scene, '.lp-wchip');

  tl.fromTo(all(scene, '.lp-cloud'), { x: -60 }, { x: 80, duration: 1 }, 0);
  tl.fromTo(q('.lp-sun'), { y: 0, opacity: 1 }, { y: 140, opacity: 0, duration: 0.3 }, 0.12);
  tl.fromTo(q('.lp-sky--rain'), { opacity: 0 }, { opacity: 1, duration: 0.12 }, 0.26);
  tl.fromTo(q('.lp-rain'), { opacity: 0 }, { opacity: 1, duration: 0.1 }, 0.3);
  tl.fromTo(q('.lp-acc--shades'), { opacity: 1, y: 0 }, { opacity: 0, y: -10, duration: 0.06 }, 0.28);
  tl.fromTo(q('.lp-acc--umbrella'), { opacity: 0, y: -30 }, { opacity: 1, y: 0, duration: 0.08 }, 0.32);

  tl.to(q('.lp-rain'), { opacity: 0, duration: 0.08 }, 0.6);
  tl.to(q('.lp-acc--umbrella'), { opacity: 0, y: -30, duration: 0.06 }, 0.6);
  tl.fromTo(q('.lp-sky--night'), { opacity: 0 }, { opacity: 1, duration: 0.12 }, 0.6);
  tl.to(all(scene, '.lp-cloud'), { opacity: 0.25, duration: 0.1 }, 0.62);
  tl.fromTo(q('.lp-moon'), { opacity: 0, y: 60 }, { opacity: 1, y: 0, duration: 0.14 }, 0.66);
  tl.fromTo(q('.lp-acc--cap'), { opacity: 0, y: -24 }, { opacity: 1, y: 0, duration: 0.08 }, 0.68);

  chips.forEach((chip, index) => {
    if (index === 0) return;
    const at = index === 1 ? 0.32 : 0.66;
    tl.fromTo(chips[index - 1], { opacity: 1, y: 0 }, { opacity: 0, y: -14, duration: 0.05, immediateRender: false }, at - 0.03);
    tl.fromTo(chip, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.05 }, at);
  });
  tl.set({}, {}, 1);
}

function reveals(root: HTMLElement) {
  const items = all(root, '[data-reveal]');
  gsap.set(items, { opacity: 0, y: 48, rotationX: -10, transformPerspective: 1200 });
  ScrollTrigger.batch(items, {
    start: 'top 88%',
    once: true,
    onEnter: (batch) =>
      gsap.to(batch, {
        opacity: 1,
        y: 0,
        rotationX: 0,
        duration: 0.9,
        ease: 'power3.out',
        stagger: 0.08,
        overwrite: true,
        clearProps: 'transform',
      }),
  });
}

function plus(root: HTMLElement) {
  const card = one(root, '.lp-plus__card');
  if (!card) return;
  gsap.fromTo(
    card,
    { rotationY: -38, rotationX: 24, y: 60, '--shine': '-80%' },
    {
      rotationY: 14,
      rotationX: -6,
      y: -20,
      '--shine': '90%',
      ease: 'none',
      scrollTrigger: { trigger: card, start: 'top bottom', end: 'bottom top', scrub: 0.6 },
    }
  );
}

function finale(root: HTMLElement) {
  const section = one(root, '.lp-final');
  if (!section) return;
  const bg = one(section, '.lp-final__bg');
  const mascots = one(section, '.lp-final__mascots');
  const trigger = { trigger: section, start: 'top bottom', end: 'bottom top', scrub: 0.6 };
  if (bg) gsap.fromTo(bg, { yPercent: -8 }, { yPercent: 6, ease: 'none', scrollTrigger: trigger });
  if (mascots) gsap.fromTo(mascots, { y: 80, rotation: -4 }, { y: -20, rotation: 2, ease: 'none', scrollTrigger: trigger });
}

const yieldToMain = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Builds the timelines one scene per task so no single long task blocks
 * input on slower phones. Returns a cleanup that also stops a build still
 * in progress.
 */
export function initMotion(root: HTMLElement) {
  ScrollTrigger.config({ ignoreMobileResize: true });
  const ctx = gsap.context(() => undefined, root);
  let stopped = false;
  let refreshTimer = 0;
  const refresh = () => {
    window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => ScrollTrigger.refresh(), 150);
  };
  // Fonts, lazy images and content-visibility sections change the page
  // height after setup; keep the trigger positions in step.
  const resizeObserver = new ResizeObserver(refresh);

  (async () => {
    for (const build of [hero, manifesto, discover, chat, meetup, weather, reveals, plus, finale]) {
      if (stopped) return;
      ctx.add(() => build(root));
      await yieldToMain();
    }
    if (stopped) return;
    ScrollTrigger.refresh();
    resizeObserver.observe(root);
  })();

  return () => {
    stopped = true;
    window.clearTimeout(refreshTimer);
    resizeObserver.disconnect();
    ctx.revert();
  };
}
