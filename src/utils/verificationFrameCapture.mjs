export const FRAME_EDGE = 640;
export const FRAME_BASE64_LIMIT = 300 * 1024;
const cancelled = () => Object.assign(new Error('Capture cancelled'), { code: 'CANCELLED' });

/** Smallest supported still that keeps enough face detail; never invent a size. */
export function selectVerificationPictureSize(sizes) {
  const candidates = (Array.isArray(sizes) ? sizes : []).flatMap((value) => {
    const match = typeof value === 'string' && value.match(/^(\d+)x(\d+)$/);
    if (!match) return [];
    const width = Number(match[1]), height = Number(match[2]);
    return width > 0 && height > 0 ? [{ value, edge: Math.max(width, height), area: width * height, short: Math.min(width, height) }] : [];
  }).sort((a, b) => a.area - b.area);
  return (candidates.find(size => size.edge >= FRAME_EDGE && size.short >= 360) || candidates.at(-1))?.value;
}

/** Own exactly one capture's files/SharedObjects; failure also releases them. */
export async function captureVerificationFrame({ takePicture, manipulate, deleteFile, cacheDirectory, signal }) {
  let photo, context, image, saved;
  const check = () => { if (signal?.aborted) throw cancelled(); };
  try {
    check();
    photo = await takePicture();
    check();
    if (!photo?.uri) throw Object.assign(new Error('Frame unavailable'), { code: 'CAPTURE_FAILED' });
    // The load bound prevents decoding a multi-megapixel still into a full bitmap.
    context = manipulate(photo.uri, { maxWidth: FRAME_EDGE, maxHeight: FRAME_EDGE });
    image = await context.renderAsync();
    check();
    saved = await image.saveAsync({ compress: 0.6, format: 'jpeg', base64: true });
    check();
    if (typeof saved?.base64 !== 'string' || !saved.base64 || saved.base64.length > FRAME_BASE64_LIMIT) {
      throw Object.assign(new Error('Frame too large or unavailable'), { code: 'FRAME_UNUSABLE' });
    }
    return { base64: saved.base64 };
  } finally {
    // release() is independent of file deletion and runs for render/save errors.
    try { image?.release(); } catch { /* File cleanup must still run. */ }
    try { context?.release(); } catch { /* Never retain temporary files on release errors. */ }
    const uris = [...new Set([photo?.uri, saved?.uri])].filter(uri =>
      typeof cacheDirectory === 'string' && cacheDirectory && typeof uri === 'string' && uri.startsWith(cacheDirectory));
    await Promise.all(uris.map(uri => Promise.resolve().then(() => deleteFile(uri)).catch(() => {})));
  }
}
