import { rpc } from './api';

export type LocationPermission = 'unsupported' | 'prompt' | 'granted' | 'denied';

const CACHE_PREFIX = 'campusmate_web_location:';
// Same threshold as the phone app (~200 m): smaller moves are not re-saved.
const MOVE_THRESHOLD_DEG = 0.002;

export async function locationPermission(): Promise<LocationPermission> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return 'unsupported';
  try {
    const status = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
    if (status?.state === 'granted' || status?.state === 'denied') return status.state;
  } catch {
    // Some browsers cannot query geolocation; asking still works.
  }
  return 'prompt';
}

function currentPosition(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      (error) => reject(error),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 10 * 60_000 },
    );
  });
}

function readCache(uid: string): { latitude: number; longitude: number } | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + uid);
    const value = raw ? (JSON.parse(raw) as { latitude: number; longitude: number }) : null;
    return value && Number.isFinite(value.latitude) && Number.isFinite(value.longitude) ? value : null;
  } catch {
    return null;
  }
}

function writeCache(uid: string, coords: { latitude: number; longitude: number }) {
  try {
    localStorage.setItem(CACHE_PREFIX + uid, JSON.stringify({ ...coords, at: Date.now() }));
  } catch {}
}

/**
 * Reads the browser position and stores it on the profile, which is what the
 * server uses for distances in discovery (like the phone app's GPS refresh).
 * `enable` also turns location sharing back on. Calling this may show the
 * browser's permission prompt, so only do that from a user action.
 */
export async function syncLocation(uid: string, { enable = false } = {}): Promise<{ saved: boolean; error?: string; latitude?: number; longitude?: number }> {
  if (!('geolocation' in navigator)) return { saved: false, error: 'เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง' };
  let coords: { latitude: number; longitude: number };
  try {
    coords = await currentPosition();
  } catch (failure) {
    const code = (failure as GeolocationPositionError)?.code;
    return {
      saved: false,
      error: code === 1 ? 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง เปิดได้ที่การตั้งค่าเว็บไซต์ของเบราว์เซอร์' : 'ระบุตำแหน่งไม่สำเร็จ ลองอีกครั้ง',
    };
  }
  const previous = readCache(uid);
  const moved =
    !previous ||
    Math.hypot(previous.latitude - coords.latitude, previous.longitude - coords.longitude) > MOVE_THRESHOLD_DEG;
  const latitude = Number(coords.latitude.toFixed(6));
  const longitude = Number(coords.longitude.toFixed(6));
  if (!moved && !enable) return { saved: false };
  const patch: Record<string, unknown> = { latitude, longitude };
  if (enable) patch.locationEnabled = true;
  await rpc('saveMyProfile', { patch });
  writeCache(uid, coords);
  return { saved: true, latitude, longitude };
}
