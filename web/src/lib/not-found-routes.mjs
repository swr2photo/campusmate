export const PUBLIC_WEB_ROUTES = [
  {
    path: '/',
    label: 'หน้าหลัก CampusMate',
    description: 'ข้อมูลแอป ฟีเจอร์ ความปลอดภัย และสถาบันที่รองรับ',
    aliases: ['/home-landing', '/landing', '/index', '/welcome'],
  },
  {
    path: '/app',
    label: 'เว็บแอป CampusMate',
    description: 'เข้าสู่ระบบ ค้นหาเพื่อน แชต และนัดหมายผ่านเบราว์เซอร์',
    aliases: ['/login', '/signin', '/sign-in', '/signup', '/sign-up', '/register', '/home', '/discover', '/chat', '/chats', '/likes', '/profile', '/settings', '/meetup', '/places', '/webapp', '/web'],
  },
  {
    path: '/promo',
    label: 'โปรโมชั่น & คำเชิญเพื่อน',
    description: 'รับสิทธิ์ CampusMate Plus จากคิวอาร์หรือรหัสคำเชิญ',
    aliases: ['/promotion', '/promotions', '/invite', '/ref', '/referral', '/plus', '/code'],
  },
  {
    path: '/privacy',
    label: 'นโยบายความเป็นส่วนตัว',
    description: 'รายละเอียดการคุ้มครองข้อมูลส่วนบุคคลตาม PDPA',
    aliases: ['/privacy-policy', '/pdpa'],
  },
  {
    path: '/terms',
    label: 'เงื่อนไขการให้บริการ',
    description: 'ข้อตกลงและแนวทางการใช้งานชุมชน CampusMate',
    aliases: ['/tos', '/terms-of-service', '/rules', '/guidelines'],
  },
  {
    path: '/reset',
    label: 'ตั้งรหัสผ่านใหม่',
    description: 'สำหรับลิงก์รีเซ็ตรหัสผ่านจากอีเมลของระบบ',
    aliases: ['/forgot', '/forgot-password', '/reset-password', '/auth/reset-password'],
  },
  {
    path: '/email-verified',
    label: 'สถานะยืนยันอีเมล',
    description: 'ตรวจสอบผลการยืนยันอีเมลมหาวิทยาลัย',
    aliases: ['/verify', '/verify-email', '/auth/verify-email'],
  },
];

function normalizePath(rawPathname) {
  const value = String(rawPathname || '/').split(/[?#]/)[0].trim().toLowerCase();
  if (!value || value === '/') return '/';
  const collapsed = `/${value.replace(/^\/+/, '').replace(/\/+/g, '/')}`.replace(/\/+$/, '');
  return collapsed.replace(/\.html?$/, '') || '/';
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array(n + 1);
  const curr = new Array(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return prev[n];
}

export function formatDisplayPath(rawPathname, maxLength = 64) {
  const clean = String(rawPathname || '/').split(/[?#]/)[0].trim() || '/';
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength - 1)}…`;
}

/**
 * Suggests the most likely valid public CampusMate route for a mistyped URL
 * (e.g. "/appd" -> "/app", "/privcy" -> "/privacy", "/app/chat" -> "/app").
 */
export function suggestRouteForPath(rawPathname) {
  const normalized = normalizePath(rawPathname);
  if (normalized === '/') return null;

  // 1. Subpath under a known root (e.g. /app/something, /promo/abc)
  const firstSegment = `/${normalized.slice(1).split('/')[0]}`;
  for (const route of PUBLIC_WEB_ROUTES) {
    if (route.path === '/') continue;
    if (normalized === route.path || normalized.startsWith(`${route.path}/`)) {
      return route;
    }
    if (route.aliases.includes(normalized) || route.aliases.includes(firstSegment)) {
      return route;
    }
  }

  // 2. Fuzzy typo match against first path segment (e.g. /appd -> /app)
  const seg = firstSegment.slice(1);
  if (!seg || seg.length > 24) return null;

  let bestRoute = null;
  let bestDistance = Infinity;
  for (const route of PUBLIC_WEB_ROUTES) {
    if (route.path === '/') continue;
    const candidates = [route.path.slice(1), ...route.aliases.map((a) => a.replace(/^\//, ''))];
    for (const candidate of candidates) {
      if (!candidate || candidate.includes('/')) continue;
      const dist = levenshtein(seg, candidate);
      const maxAllowed = candidate.length <= 4 ? 1 : 2;
      if (dist <= maxAllowed && dist < bestDistance) {
        bestDistance = dist;
        bestRoute = route;
      }
    }
  }
  return bestRoute;
}
