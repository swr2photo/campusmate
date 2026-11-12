const PHASES = new Set(['bundle-loaded', 'root-mounted', 'root-unmounted', 'auth-state', 'profile-state', 'launch-state', 'startup-ui', 'route-state', 'tabs-mounted', 'home-mounted', 'app-state', 'heartbeat', 'frame', 'js-error', 'react-error', 'capture-ended', 'tab-avatar']);
// Steps of the iOS profile-tab avatar pipeline (NativeTabAvatar.ios.js).
const TAB_AVATAR_STEPS = new Set(['scheduled', 'cached', 'input-ready', 'no-input', 'image-loaded', 'capture-start', 'captured', 'persisted', 'icon-set', 'failed']);
function redact(value, limit = 1800) {
  return String(value || '').slice(0, limit)
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/Basic\s+[A-Za-z0-9+/=]+/gi, 'Basic [redacted]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[redacted token]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted email]')
    .replace(/https?:\/\/[^\s)]+/gi, url => {
      const position = url.match(/:\d+:\d+$/)?.[0] || '';
      return url.split('?')[0].replace(/\/\/[^/]+/, '//<server>') + (url.includes('?') ? position : '');
    })
    .replace(/(["']?(?:password|accessToken|refreshToken|ticket|secret|apiKey|authorization)["']?\s*[=:]\s*["']?)[^"'\s,;}]+/gi, '$1[redacted]');
}
function sanitizeEvent(input) {
  if (!input || !PHASES.has(input.phase)) return null;
  const event = { phase: input.phase };
  if (Number.isFinite(input.elapsedMs)) event.elapsedMs = Math.max(0, Math.min(600000, Math.round(input.elapsedMs)));
  const meta = input.meta || {};
  event.meta = {};
  for (const key of ['ready', 'signedIn', 'profileReady', 'finished', 'framePending', 'native', 'animatedLaunch']) if (typeof meta[key] === 'boolean') event.meta[key] = meta[key];
  for (const key of ['lagMs', 'holds']) if (Number.isFinite(meta[key])) event.meta[key] = Math.max(0, Math.min(600000, Math.round(meta[key])));
  for (const key of ['sdk', 'expoGo', 'os', 'workletsJS', 'workletsCPP', 'reanimatedJS', 'reanimatedCPP']) if (typeof meta[key] === 'string' && /^\d+(?:\.\d+){0,3}$/.test(meta[key])) event.meta[key] = meta[key];
  if (['active', 'inactive', 'background', 'unknown', 'extension'].includes(meta.appState)) event.meta.appState = meta.appState;
  if (['login', 'home', 'chat', 'discover', 'meetup', 'me', 'setup', 'verify', 'other'].includes(meta.screen)) event.meta.screen = meta.screen;
  if (TAB_AVATAR_STEPS.has(meta.step)) event.meta.step = meta.step;
  if (input.error && ['js-error', 'react-error'].includes(input.phase)) {
    event.error = { name: redact(input.error.name, 80), message: redact(input.error.message, 600), stack: redact(input.error.stack, 2400) };
  }
  return event;
}
module.exports = { PHASES, redact, sanitizeEvent };
