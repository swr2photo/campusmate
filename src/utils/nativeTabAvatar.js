// The iOS native tab bar (UITabBarItem) draws whatever bitmap it is handed at
// that bitmap's own size, and react-native-screens reloads image icons on every
// tab-bar appearance update. Handing it the account photo directly (a remote URL
// or a full-size cached file) puts a decode of a large image on the launch path
// and can ask UIKit to lay out a photo-sized icon inside the Liquid Glass bar.
//
// These helpers keep that out of the tab bar: the profile tab only ever gets
// nothing (SF Symbol fallback) or a small, square, local PNG with an explicit
// 26pt size, generated after launch and cached on disk per account + avatar
// revision so later launches reuse it.

export const TAB_AVATAR_POINTS = 26;
const CACHE_FOLDER = 'tab-avatar/';
const CACHE_VERSION = 2;

// Bumped whenever the private image caches are cleared (account change, Plus
// downgrade, Settings > clear cache). The profile tab drops back to the SF
// Symbol for the old generation and a late capture is not written back.
let clearGeneration = 0;
const clearListeners = new Set();
export const getTabAvatarClearGeneration = () => clearGeneration;
export function subscribeTabAvatarClears(listener) {
  clearListeners.add(listener);
  return () => clearListeners.delete(listener);
}
export async function clearTabAvatarFiles(fs) {
  clearGeneration += 1;
  clearListeners.forEach((listener) => listener());
  const directory = tabAvatarDirectory(fs?.cacheDirectory);
  if (directory) await Promise.resolve(fs.deleteAsync(directory, { idempotent: true })).catch(() => {});
}

const isUsableAvatarUri = (uri) => typeof uri === 'string' && /^(https?:\/\/|file:\/\/)/i.test(uri);

/** Same precedence as the rest of the app: profile photo, then account photos. */
export function pickTabAvatarUri(profile, user) {
  return [profile?.avatarUri, profile?.photoURL, user?.photoURL].find(isUsableAvatarUri) || null;
}

export function getTabAvatarIdentity({ uid, profileId, uri, revision }) {
  if (!isUsableAvatarUri(uri)) return null;
  return JSON.stringify([uid || '', profileId || '', uri, revision ?? '']);
}

export function clampTabAvatarScale(pixelRatio) {
  const value = Math.round(Number(pixelRatio) || 0);
  return Math.min(3, Math.max(1, value || 1));
}

// FNV-1a over UTF-16 code units, twice with different seeds: a stable,
// filesystem-safe name that does not expose the photo URL or account id.
function fnv1a(text, seed) {
  let hash = seed >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function hashTabAvatarIdentity(identity) {
  const text = String(identity);
  return `${fnv1a(text, 0x811c9dc5)}${fnv1a(text, 0x01000193 ^ text.length)}`;
}

export function tabAvatarDirectory(cacheDirectory) {
  if (typeof cacheDirectory !== 'string' || !cacheDirectory.startsWith('file://')) return null;
  return `${cacheDirectory.endsWith('/') ? cacheDirectory : `${cacheDirectory}/`}${CACHE_FOLDER}`;
}

export function tabAvatarFileUri(cacheDirectory, identity, scale) {
  const directory = tabAvatarDirectory(cacheDirectory);
  if (!directory || !identity) return null;
  // Bump CACHE_VERSION to redraw every cached tab avatar once.
  return `${directory}${hashTabAvatarIdentity(`${CACHE_VERSION}|${identity}`)}@${clampTabAvatarScale(scale)}x.png`;
}

/**
 * The only shape the profile tab icon is ever given. The explicit size makes
 * the native image loader scale the bitmap to 26pt even if the file is larger.
 */
export function buildTabAvatarSource(fileUri, scale) {
  if (typeof fileUri !== 'string' || !fileUri.startsWith('file://')) return null;
  return Object.freeze({
    uri: fileUri,
    width: TAB_AVATAR_POINTS,
    height: TAB_AVATAR_POINTS,
    scale: clampTabAvatarScale(scale),
  });
}

export function withTimeout(promise, ms, label = 'operation') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
  });
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
}

async function pruneTabAvatars(fs, directory, keepFileUri) {
  const names = await Promise.resolve(fs.readDirectoryAsync(directory)).catch(() => []);
  const keep = keepFileUri.slice(directory.length);
  await Promise.all((Array.isArray(names) ? names : [])
    .filter((name) => typeof name === 'string' && name && name !== keep && !name.includes('/'))
    .map((name) => Promise.resolve(fs.deleteAsync(`${directory}${name}`, { idempotent: true })).catch(() => {})));
}

/**
 * Decides what the profile tab needs next, off the launch path:
 * - `{ cached: true, fileUri }` when this account/revision was already rendered;
 * - `{ cached: false, fileUri, input }` with a local file to rasterize;
 * - `null` when there is nothing usable (the SF Symbol stays).
 * Remote photos are resolved through the shared image cache and never reach
 * the tab bar themselves.
 */
export async function prepareTabAvatarJob({ identity, uri, revision, scale, fs, prefetch, timeoutMs = 20000 }) {
  const directory = tabAvatarDirectory(fs?.cacheDirectory);
  const fileUri = tabAvatarFileUri(fs?.cacheDirectory, identity, scale);
  if (!directory || !fileUri || !isUsableAvatarUri(uri)) return null;

  // The tab already shows the SF Symbol for this identity, so files left by an
  // earlier avatar or account are no longer referenced by the tab bar.
  await pruneTabAvatars(fs, directory, fileUri);

  const info = await Promise.resolve(fs.getInfoAsync(fileUri)).catch(() => null);
  if (info?.exists && !info.isDirectory && (info.size == null || info.size > 0)) {
    return { cached: true, fileUri };
  }

  let input = null;
  if (/^file:\/\//i.test(uri)) {
    input = uri;
  } else {
    input = await withTimeout(prefetch(uri, revision), timeoutMs, 'tab avatar download').catch(() => null);
  }
  if (typeof input !== 'string' || !input.startsWith('file://')) return null;
  return { cached: false, fileUri, input };
}

/** Moves a view-shot temp capture to the persistent per-identity file. */
export async function persistTabAvatarCapture({ capturedPath, fileUri, fs, release }) {
  if (typeof capturedPath !== 'string' || !capturedPath || typeof fileUri !== 'string') {
    throw new Error('Missing tab avatar capture');
  }
  const directory = fileUri.slice(0, fileUri.lastIndexOf('/') + 1);
  const from = capturedPath.startsWith('file://') ? capturedPath : `file://${capturedPath}`;
  const generation = clearGeneration;
  try {
    await Promise.resolve(fs.makeDirectoryAsync(directory, { intermediates: true })).catch(() => {});
    await Promise.resolve(fs.deleteAsync(fileUri, { idempotent: true })).catch(() => {});
    await fs.copyAsync({ from, to: fileUri });
  } finally {
    try { release?.(capturedPath); } catch { /* temp files are also purged by iOS */ }
  }
  if (generation !== clearGeneration) {
    await Promise.resolve(fs.deleteAsync(fileUri, { idempotent: true })).catch(() => {});
    throw new Error('Image caches were cleared during the tab avatar capture');
  }
  return fileUri;
}
