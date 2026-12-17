import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  TorusGeometry,
  WebGLRenderer,
  type BufferGeometry,
  type Object3D,
  type Texture,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// The hero's 3D phone. Loaded on demand; the page shows the CSS phone until
// this is ready and keeps it if WebGL is missing or the context is lost.
//
// The phone starts where the CSS phone sits (same tilt and size) and turns to
// face the viewer as the hero scene is scrolled. Progress is read from the
// scroll position directly so it works without the GSAP chunk.

export interface HeroSceneOptions {
  canvas: HTMLCanvasElement;
  stage: HTMLElement;
  scene: HTMLElement;
  anchor: HTMLElement;
  dark: boolean;
  /** Context lost, or the device renders too slowly: show the CSS phone. */
  onLost: () => void;
}

export interface HeroScene {
  setDark(dark: boolean): void;
  dispose(): void;
}

const PHONE_W = 1;
const PHONE_H = 2.1;
const PHONE_D = 0.11;
const CORNER = 0.155;
const SCREEN_INSET = 0.032;
const SCREEN_RADIUS = 0.125;
const TEX_W = 720;
const TEX_H = Math.round(TEX_W * (PHONE_H - 2 * SCREEN_INSET) / (PHONE_W - 2 * SCREEN_INSET));
const FOV = 30;
const DEG = Math.PI / 180;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function roundedRect(w: number, h: number, r: number) {
  const s = new Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** ShapeGeometry UVs are in shape units; map them to 0..1 over the bounds. */
function planarUv(geometry: BufferGeometry, w: number, h: number) {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i += 1) {
    uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  }
  uv.needsUpdate = true;
  return geometry;
}

function canvasRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const FONT = '"Anuphan Variable", "Leelawadee UI", "Noto Sans Thai", sans-serif';

/** Paints the Discover screen, matching the CSS mock-up, onto a canvas. */
function paintScreen(canvas: HTMLCanvasElement, dark: boolean, photo: HTMLImageElement | null) {
  const ctx = canvas.getContext('2d')!;
  const s = TEX_W / 360;
  const H = TEX_H / s;
  const ink = dark ? '#eef2f8' : '#0f1a2c';
  const muted = dark ? '#8f9aad' : '#6b7486';
  const card = dark ? '#171d28' : '#ffffff';
  ctx.setTransform(s, 0, 0, s, 0, 0);
  ctx.fillStyle = dark ? '#0c1018' : '#f3f5f9';
  ctx.fillRect(0, 0, 360, H);

  // status bar + island
  ctx.fillStyle = ink;
  ctx.font = `650 15px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('10:24', 30, 30);
  [5, 8, 11, 14].forEach((h, i) => ctx.fillRect(282 + i * 5, 36 - h, 3, h));
  canvasRoundRect(ctx, 306, 24, 24, 12, 3);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillRect(308.5, 26.5, 15, 7);
  ctx.fillStyle = '#000';
  canvasRoundRect(ctx, 128, 13, 104, 30, 15);
  ctx.fill();

  // title row
  ctx.fillStyle = ink;
  ctx.font = `700 31px ${FONT}`;
  ctx.fillText('หาเพื่อน', 20, 86);
  ctx.fillStyle = card;
  ctx.beginPath();
  ctx.arc(320, 86, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  [[-7, 3], [-2, -3], [5, 1]].forEach(([dx, dy], i) => {
    const y = 80 + i * 6;
    ctx.beginPath();
    ctx.moveTo(311, y);
    ctx.lineTo(329, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(320 + dx, y + dy * 0, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = card;
    ctx.fill();
    ctx.stroke();
  });

  // card stack
  const cx = 16;
  const cy = 112;
  const cw = 328;
  const ch = H - 112 - 170;
  const grad = ctx.createLinearGradient(0, cy, 0, cy + ch);
  grad.addColorStop(0, '#2a4a78');
  grad.addColorStop(1, '#152947');
  ctx.fillStyle = grad;
  canvasRoundRect(ctx, cx + 16, cy + 20, cw - 32, ch, 26);
  ctx.fill();
  ctx.fillStyle = dark ? '#242c3a' : '#d2d8e2';
  canvasRoundRect(ctx, cx + 8, cy + 10, cw - 16, ch, 27);
  ctx.fill();

  ctx.save();
  canvasRoundRect(ctx, cx, cy, cw, ch, 28);
  ctx.clip();
  ctx.fillStyle = '#1f2633';
  ctx.fillRect(cx, cy, cw, ch);
  if (photo) {
    const scale = Math.max(cw / photo.naturalWidth, ch / photo.naturalHeight);
    const w = photo.naturalWidth * scale;
    const h = photo.naturalHeight * scale;
    ctx.drawImage(photo, cx + (cw - w) / 2, cy + (ch - h) / 2, w, h);
  }
  const shade = ctx.createLinearGradient(0, cy + ch * 0.45, 0, cy + ch);
  shade.addColorStop(0, 'rgba(9,13,20,0)');
  shade.addColorStop(1, 'rgba(9,13,20,0.84)');
  ctx.fillStyle = shade;
  ctx.fillRect(cx, cy, cw, ch);
  ctx.restore();

  ctx.font = `700 13px ${FONT}`;
  const pill = 'เข้ากัน 92%';
  const pw = ctx.measureText(pill).width + 22;
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  canvasRoundRect(ctx, cx + 14, cy + 14, pw, 26, 13);
  ctx.fill();
  ctx.fillStyle = '#111318';
  ctx.fillText('เข้ากัน', cx + 25, cy + 27.5);
  ctx.fillStyle = '#1b365d';
  ctx.fillText('92%', cx + 25 + ctx.measureText('เข้ากัน ').width, cy + 27.5);

  const by = cy + ch;
  ctx.fillStyle = '#fff';
  ctx.font = `700 29px ${FONT}`;
  ctx.fillText('ภูมิ, 21', cx + 18, by - 86);
  const nameW = ctx.measureText('ภูมิ, 21').width;
  ctx.fillStyle = '#1b365d';
  ctx.beginPath();
  ctx.arc(cx + 18 + nameW + 14, by - 87, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx + 18 + nameW + 10, by - 87);
  ctx.lineTo(cx + 18 + nameW + 13, by - 84);
  ctx.lineTo(cx + 18 + nameW + 18, by - 90);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = `500 14px ${FONT}`;
  ctx.fillText('คณะวิศวกรรมศาสตร์ · ปี 3', cx + 18, by - 58);
  let tx = cx + 18;
  ctx.font = `600 12px ${FONT}`;
  ['บาสเกตบอล', 'ติวสอบ', 'เกม'].forEach((tag) => {
    const w = ctx.measureText(tag).width + 20;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    canvasRoundRect(ctx, tx, by - 40, w, 24, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(tag, tx + 10, by - 27.5);
    tx += w + 6;
  });

  // action buttons
  const ay = by + 52;
  ctx.fillStyle = card;
  ctx.shadowColor = 'rgba(15,23,42,0.16)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  ctx.arc(130, ay, 29, 0, Math.PI * 2);
  ctx.fill();
  const likeGrad = ctx.createLinearGradient(194, ay - 36, 266, ay + 36);
  likeGrad.addColorStop(0, '#274978');
  likeGrad.addColorStop(1, '#162d50');
  ctx.fillStyle = likeGrad;
  ctx.shadowColor = 'rgba(22,45,80,0.42)';
  ctx.beginPath();
  ctx.arc(230, ay, 35, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(121, ay - 9);
  ctx.lineTo(139, ay + 9);
  ctx.moveTo(139, ay - 9);
  ctx.lineTo(121, ay + 9);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(230, ay + 12);
  ctx.bezierCurveTo(212, ay, 214, ay - 15, 223, ay - 15);
  ctx.bezierCurveTo(227, ay - 15, 229, ay - 12, 230, ay - 9);
  ctx.bezierCurveTo(231, ay - 12, 233, ay - 15, 237, ay - 15);
  ctx.bezierCurveTo(246, ay - 15, 248, ay, 230, ay + 12);
  ctx.fill();

  // tab bar
  const ty = H - 82;
  ctx.fillStyle = card;
  ctx.fillRect(0, ty, 360, 82);
  ctx.fillStyle = dark ? '#252c38' : '#e4e6eb';
  ctx.fillRect(0, ty, 360, 1);
  const labels = ['ถูกใจ', 'แชต', 'หาเพื่อน', 'กิจกรรม', 'โปรไฟล์'];
  ctx.font = `500 11px ${FONT}`;
  ctx.textAlign = 'center';
  labels.forEach((label, i) => {
    const x = 36 + i * 72;
    const center = i === 2;
    ctx.fillStyle = center ? (dark ? '#8eb4e6' : '#1b365d') : muted;
    if (center) {
      const g = ctx.createLinearGradient(x - 26, ty - 22, x + 26, ty + 30);
      g.addColorStop(0, '#274978');
      g.addColorStop(1, '#162d50');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, ty + 6, 25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x - 5, ty + 1, 5, 0, Math.PI * 2);
      ctx.arc(x + 6, ty + 2, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x - 5, ty + 14, 9, 5, 0, Math.PI, 0);
      ctx.ellipse(x + 7, ty + 14, 7, 4, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = dark ? '#8eb4e6' : '#1b365d';
      ctx.font = `700 11px ${FONT}`;
    } else {
      ctx.strokeStyle = muted;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(x, ty + 22, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = `500 11px ${FONT}`;
    }
    ctx.fillText(label, x, ty + 46);
  });
  ctx.textAlign = 'start';
  ctx.fillStyle = ink;
  canvasRoundRect(ctx, 125, H - 14, 110, 5, 2.5);
  ctx.fill();
}

function satin(color: string, metalness = 0.08, roughness = 0.36) {
  return new MeshPhysicalMaterial({
    color,
    roughness,
    metalness,
    clearcoat: 0.35,
    clearcoatRoughness: 0.28,
  });
}

function brushedMetal(color: string, roughness = 0.26) {
  return new MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.88,
    clearcoat: 0.3,
    clearcoatRoughness: 0.24,
  });
}

function heartGeometry() {
  const s = new Shape();
  s.moveTo(0, 0.18);
  s.bezierCurveTo(0, 0.34, -0.3, 0.38, -0.3, 0.14);
  s.bezierCurveTo(-0.3, -0.04, -0.1, -0.16, 0, -0.3);
  s.bezierCurveTo(0.1, -0.16, 0.3, -0.04, 0.3, 0.14);
  s.bezierCurveTo(0.3, 0.38, 0, 0.34, 0, 0.18);
  const g = new ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 6, curveSegments: 24 });
  g.center();
  return g;
}

export async function createHeroScene(opts: HeroSceneOptions): Promise<HeroScene> {
  const { canvas, stage, scene: sceneEl, anchor } = opts;
  let dark = opts.dark;
  const mobile = window.matchMedia('(max-width: 899px)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;

  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: window.devicePixelRatio < 2,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.75 : 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 60);
  camera.position.set(0, 0, 8);

  const pmrem = new PMREMGenerator(renderer);
  const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTexture;
  pmrem.dispose();

  scene.add(new AmbientLight(0xffffff, 0.36));
  const key = new DirectionalLight(0xffffff, 1.55);
  key.position.set(3, 4, 5);
  scene.add(key);
  const rim = new DirectionalLight(0x8eaad4, 0.85);
  rim.position.set(-4, 1.5, -3);
  scene.add(rim);

  const disposables: { dispose(): void }[] = [envTexture];
  const keep = <T extends { dispose(): void }>(item: T) => {
    disposables.push(item);
    return item;
  };

  // ---- textures
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = TEX_W;
  screenCanvas.height = TEX_H;
  const screenTexture = keep(new CanvasTexture(screenCanvas));
  screenTexture.colorSpace = SRGBColorSpace;
  screenTexture.anisotropy = 4;

  const photo = new Image();
  photo.decoding = 'async';
  photo.src = '/landing/profile-1.webp';
  await Promise.all([
    photo.decode().catch(() => undefined),
    document.fonts?.load(`700 30px ${FONT}`, 'หาเพื่อน').catch(() => undefined),
  ]);
  const paint = () => {
    paintScreen(screenCanvas, dark, photo.complete && photo.naturalWidth ? photo : null);
    screenTexture.needsUpdate = true;
  };
  paint();

  const logo: Texture = keep(new TextureLoader().load('/brand-icon.png'));
  logo.colorSpace = SRGBColorSpace;

  // ---- phone
  const phone = new Group();
  const bevel = 0.028;
  const bodyGeo = keep(new ExtrudeGeometry(roundedRect(PHONE_W - bevel * 2, PHONE_H - bevel * 2, CORNER - bevel), {
    depth: PHONE_D - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 5,
    curveSegments: 28,
  }));
  bodyGeo.translate(0, 0, -(PHONE_D - bevel * 2) / 2);
  const frameMat = keep(new MeshPhysicalMaterial({ color: '#232b38', metalness: 0.92, roughness: 0.24, clearcoat: 0.45, clearcoatRoughness: 0.2 }));
  phone.add(new Mesh(bodyGeo, frameMat));

  const glassGeo = keep(new ShapeGeometry(roundedRect(PHONE_W - 0.018, PHONE_H - 0.018, CORNER - 0.01), 28));
  const glassMat = keep(new MeshPhysicalMaterial({ color: '#05070a', roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04 }));
  const glass = new Mesh(glassGeo, glassMat);
  glass.position.z = PHONE_D / 2 + 0.0015;
  phone.add(glass);

  const sw = PHONE_W - SCREEN_INSET * 2;
  const sh = PHONE_H - SCREEN_INSET * 2;
  const screenGeo = keep(planarUv(new ShapeGeometry(roundedRect(sw, sh, SCREEN_RADIUS), 28), sw, sh));
  const screenMat = keep(new MeshBasicMaterial({ map: screenTexture, toneMapped: false }));
  const screen = new Mesh(screenGeo, screenMat);
  screen.position.z = PHONE_D / 2 + 0.003;
  phone.add(screen);

  const backGeo = keep(new ShapeGeometry(roundedRect(PHONE_W - 0.03, PHONE_H - 0.03, CORNER - 0.015), 28));
  const backMat = keep(new MeshPhysicalMaterial({ color: '#142138', roughness: 0.42, metalness: 0.18, clearcoat: 0.72, clearcoatRoughness: 0.34 }));
  const back = new Mesh(backGeo, backMat);
  back.rotation.y = Math.PI;
  back.position.z = -PHONE_D / 2 - 0.0015;
  phone.add(back);

  const logoGeo = keep(new ShapeGeometry(roundedRect(0.3, 0.3, 0.08), 12));
  planarUv(logoGeo, 0.3, 0.3);
  const logoMat = keep(new MeshBasicMaterial({ map: logo, transparent: true, toneMapped: false }));
  const logoMesh = new Mesh(logoGeo, logoMat);
  logoMesh.rotation.y = Math.PI;
  logoMesh.position.set(0, -0.05, -PHONE_D / 2 - 0.004);
  phone.add(logoMesh);

  const bumpGeo = keep(new ExtrudeGeometry(roundedRect(0.4, 0.42, 0.11), { depth: 0.012, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 16 }));
  const bump = new Mesh(bumpGeo, backMat);
  bump.rotation.y = Math.PI;
  bump.position.set(0.24, 0.74, -PHONE_D / 2 - 0.004);
  phone.add(bump);
  const lensGeo = keep(new CylinderGeometry(0.075, 0.075, 0.03, 40));
  const ringGeo = keep(new TorusGeometry(0.078, 0.012, 12, 40));
  const lensMat = keep(new MeshPhysicalMaterial({ color: '#05070b', roughness: 0.05, metalness: 0.2, clearcoat: 1 }));
  const ringMat = keep(new MeshPhysicalMaterial({ color: '#b8c3d4', roughness: 0.22, metalness: 1 }));
  [0.84, 0.64].forEach((y) => {
    const lens = new Mesh(lensGeo, lensMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0.31, y, -PHONE_D / 2 - 0.035);
    const ring = new Mesh(ringGeo, ringMat);
    ring.position.set(0.31, y, -PHONE_D / 2 - 0.05);
    phone.add(lens, ring);
  });

  const buttonGeo = keep(new BoxGeometry(0.02, 0.2, 0.045));
  [[PHONE_W / 2 + 0.006, 0.42, 0.2], [-PHONE_W / 2 - 0.006, 0.5, 0.14], [-PHONE_W / 2 - 0.006, 0.26, 0.14]].forEach(([x, y, h]) => {
    const b = new Mesh(buttonGeo, frameMat);
    b.scale.y = h / 0.2;
    b.position.set(x, y, 0);
    phone.add(b);
  });
  scene.add(phone);

  // ---- floating architectural emblems around the phone (Monochrome & Deep Navy)
  const cloud = new Group();
  scene.add(cloud);
  type Floater = { obj: Object3D; base: [number, number, number]; spin: number; phase: number };
  const floaters: Floater[] = [];
  const addFloater = (obj: Object3D, base: [number, number, number], spin = 0.28) => {
    floaters.push({ obj, base, spin, phase: Math.random() * Math.PI * 2 });
    cloud.add(obj);
  };

  const deepNavy = keep(satin('#1b365d', 0.18, 0.34));
  const steelNavy = keep(satin('#31517d', 0.22, 0.32));
  const obsidian = keep(satin('#171c24', 0.24, 0.38));
  const graphite = keep(satin('#4b5565', 0.2, 0.38));
  const pearl = keep(satin('#f1f3f7', 0.04, 0.32));
  const silver = keep(brushedMetal('#c2cbd8', 0.24));

  const heart = new Mesh(keep(heartGeometry()), deepNavy);
  heart.scale.setScalar(0.84);
  addFloater(heart, [-1.08, 0.62, 0.35], 0.32);

  const pin = new Group();
  const pinHead = new Mesh(keep(new SphereGeometry(0.17, 32, 24)), obsidian);
  pinHead.position.y = 0.1;
  const pinTip = new Mesh(keep(new ConeGeometry(0.135, 0.3, 32)), obsidian);
  pinTip.rotation.x = Math.PI;
  pinTip.position.y = -0.12;
  const pinDot = new Mesh(keep(new SphereGeometry(0.065, 20, 16)), pearl);
  pinDot.position.set(0, 0.11, 0.14);
  pin.add(pinHead, pinTip, pinDot);
  addFloater(pin, [1.1, 0.28, 0.3], 0.36);

  const bubble = new Group();
  const bubbleBody = new Mesh(keep(new ExtrudeGeometry(roundedRect(0.56, 0.4, 0.17), { depth: 0.06, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 5, curveSegments: 18 })), pearl);
  bubbleBody.geometry.center();
  const tail = new Mesh(keep(new ConeGeometry(0.08, 0.16, 16)), pearl);
  tail.position.set(-0.17, -0.23, 0);
  tail.rotation.z = -0.5;
  const dotGeo = keep(new SphereGeometry(0.042, 16, 12));
  [-0.13, 0, 0.13].forEach((x) => {
    const dot = new Mesh(dotGeo, deepNavy);
    dot.position.set(x, 0, 0.1);
    bubble.add(dot);
  });
  bubble.add(bubbleBody, tail);
  addFloater(bubble, [-0.98, -0.5, 0.45], 0.24);

  const lock = new Group();
  const lockBody = new Mesh(keep(new ExtrudeGeometry(roundedRect(0.36, 0.3, 0.07), { depth: 0.1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 4, curveSegments: 12 })), steelNavy);
  lockBody.geometry.center();
  const shackle = new Mesh(keep(new TorusGeometry(0.11, 0.035, 14, 32, Math.PI)), silver);
  shackle.position.y = 0.15;
  const keyhole = new Mesh(keep(new CylinderGeometry(0.035, 0.035, 0.03, 16)), obsidian);
  keyhole.rotation.x = Math.PI / 2;
  keyhole.position.z = 0.09;
  lock.add(lockBody, shackle, keyhole);
  addFloater(lock, [1.0, -0.66, 0.25], 0.28);

  const cap = new Group();
  const board = new Mesh(keep(new BoxGeometry(0.46, 0.035, 0.46)), obsidian);
  board.rotation.y = Math.PI / 4;
  board.position.y = 0.08;
  const crown = new Mesh(keep(new CylinderGeometry(0.16, 0.18, 0.15, 32)), obsidian);
  const tassel = new Mesh(keep(new SphereGeometry(0.035, 12, 10)), silver);
  tassel.position.set(0.2, -0.04, 0.12);
  cap.add(board, crown, tassel);
  cap.rotation.x = 0.35;
  addFloater(cap, [0.82, 1.08, -0.3], 0.22);

  const ballGeo = keep(new SphereGeometry(1, 28, 20));
  ([
    [silver, 0.085, [-0.62, 1.16, -0.45]],
    [deepNavy, 0.068, [0.58, -1.16, 0.5]],
    [pearl, 0.095, [-1.38, 0.06, -0.6]],
    [graphite, 0.072, [1.42, 0.8, -0.7]],
  ] as const).forEach(([mat, r, pos]) => {
    const ball = new Mesh(ballGeo, mat);
    ball.scale.setScalar(r);
    addFloater(ball, [...pos] as [number, number, number], 0);
  });

  // ---- layout: where the phone starts (CSS anchor) and ends
  let stageW = 1;
  let stageH = 1;
  let sceneTop = 0;
  let sceneLen = 1;
  const start = { x: 0, y: 0, h: 1 };
  const end = { x: 0, y: 0, h: 1 };
  const measure = () => {
    stageW = stage.clientWidth || 1;
    stageH = stage.clientHeight || 1;
    renderer.setSize(stageW, stageH, false);
    camera.aspect = stageW / stageH;
    camera.updateProjectionMatrix();
    let left = 0;
    let top = 0;
    let el: HTMLElement | null = anchor;
    while (el && el !== stage) {
      left += el.offsetLeft;
      top += el.offsetTop;
      el = el.offsetParent as HTMLElement | null;
    }
    start.h = anchor.offsetHeight;
    start.x = left + anchor.offsetWidth / 2;
    start.y = top + start.h / 2;
    end.h = Math.min(stageH * (mobile ? 0.6 : 0.62), 660);
    end.x = stageW / 2;
    end.y = stageH * 0.6;
    const rect = sceneEl.getBoundingClientRect();
    sceneTop = rect.top + window.scrollY;
    sceneLen = Math.max(1, sceneEl.offsetHeight - window.innerHeight);
  };
  measure();
  const resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(stage);
  resizeObserver.observe(sceneEl);
  document.fonts?.ready.then(measure).catch(() => undefined);

  // world units per CSS pixel on the z = 0 plane
  const worldPerPx = () => (2 * camera.position.z * Math.tan((FOV * DEG) / 2)) / stageH;

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const onPointer = (event: PointerEvent) => {
    pointer.tx = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.ty = (event.clientY / window.innerHeight) * 2 - 1;
  };
  if (finePointer) window.addEventListener('pointermove', onPointer, { passive: true });

  let progress = 0;
  let last = performance.now();
  let raf = 0;
  let running = false;
  // Frame-time check over the first visible second or so (after shaders
  // warm up). Below ~28 fps the 3D costs more than it adds.
  let sampled = 0;
  let sampledTime = 0;
  let judged = false;

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const rawDt = (now - last) / 1000;
    const dt = Math.min(0.05, rawDt);
    last = now;
    if (!judged) {
      sampled += 1;
      if (sampled > 12) sampledTime += rawDt;
      if (sampled >= 72) {
        judged = true;
        if (sampledTime / (sampled - 12) > 1 / 28) {
          stopLoop();
          opts.onLost();
          return;
        }
      }
    }
    const t = now / 1000;
    const target = clamp01((window.scrollY - sceneTop) / sceneLen);
    progress += (target - progress) * (1 - Math.exp(-dt * 9));
    pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-dt * 4));
    pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-dt * 4));

    const k = smooth(0, 0.72, progress);
    const unit = worldPerPx();
    const hPx = lerp(start.h, end.h, k);
    const cxPx = lerp(start.x, end.x, k);
    const cyPx = lerp(start.y, end.y, k);
    const scale = (hPx * unit) / PHONE_H;
    const idle = 1 - k * 0.6;
    phone.scale.setScalar(scale);
    phone.position.set((cxPx - stageW / 2) * unit, -(cyPx - stageH / 2) * unit + Math.sin(t * 1.1) * 0.02 * idle, 0);
    // Matches the CSS phone's rotateX(22deg) rotateY(-22deg) rotateZ(4deg).
    phone.rotation.set(
      lerp(-22 * DEG, 0, k) + pointer.y * 0.08,
      lerp(-22 * DEG, 0, k) + Math.sin(t * 0.6) * 0.05 * idle + pointer.x * 0.14,
      lerp(-4 * DEG, 0, k),
    );

    const spread = Math.min(1, Math.max(0.55, (stageW / Math.max(1, end.h)) * 0.42));
    const out = smooth(0.08, 0.85, progress);
    const fade = 1 - smooth(0.62, 0.92, progress);
    const cloudScale = (Math.max(start.h, end.h * 0.8) * unit) / PHONE_H;
    cloud.position.set(phone.position.x * (1 - k * 0.4), phone.position.y, 0);
    cloud.visible = fade > 0.001;
    floaters.forEach(({ obj, base, spin, phase }) => {
      const [bx, by, bz] = base;
      obj.position.set(
        (bx * spread * PHONE_H * (1 + out * 0.9)) * cloudScale * 0.5 + pointer.x * 0.06 * bz,
        (by * PHONE_H * (1 + out * 0.35)) * cloudScale * 0.5 + Math.sin(t * 0.65 + phase) * 0.032,
        (bz + out * 2.2) * cloudScale,
      );
      const s = cloudScale * fade * 0.6;
      if (spin) {
        obj.rotation.y = Math.sin(t * spin + phase) * 0.42 + out * 1.1;
        obj.rotation.z = Math.cos(t * spin * 0.65 + phase) * 0.1;
      }
      obj.userData.s ??= obj.scale.x;
      obj.scale.setScalar(obj.userData.s * s);
    });

    renderer.render(scene, camera);
  };

  const startLoop = () => {
    if (running) return;
    running = true;
    last = performance.now();
    if (!judged) {
      sampled = 0;
      sampledTime = 0;
    }
    raf = requestAnimationFrame(frame);
  };
  const stopLoop = () => {
    running = false;
    cancelAnimationFrame(raf);
  };

  const visibility = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting) startLoop();
    else stopLoop();
  });
  visibility.observe(stage);

  const onLost = (event: Event) => {
    event.preventDefault();
    stopLoop();
    opts.onLost();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  const onScrollEnd = () => measure();
  window.addEventListener('load', onScrollEnd);

  return {
    setDark(next: boolean) {
      if (next === dark) return;
      dark = next;
      paint();
    },
    dispose() {
      stopLoop();
      visibility.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('load', onScrollEnd);
      canvas.removeEventListener('webglcontextlost', onLost);
      disposables.forEach((item) => item.dispose());
      scene.environment = null;
      renderer.dispose();
    },
  };
}
