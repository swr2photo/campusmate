const GOOGLE_JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let cachedJwks = null;
let jwksExpiry = 0;

function decodeBase64Url(value) {
  if (!value || typeof value !== 'string') return null;
  try {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const binary = atob(padded);
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

export function base64UrlEncode(bytes) {
  const binary = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function createHmacToken({ path, secret, ttlSeconds = 3600, uid, now = Date.now() }) {
  const exp = Math.floor(now / 1000) + ttlSeconds;
  const payloadObj = { v: 1, path, exp, ...(uid && { uid }) };
  const payloadStr = JSON.stringify(payloadObj);
  const payloadBytes = new TextEncoder().encode(payloadStr);
  const payloadBase64 = base64UrlEncode(payloadBytes);

  const hmacKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret.trim()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signatureBytes = await crypto.subtle.sign(
    'HMAC',
    hmacKey,
    new TextEncoder().encode(payloadBase64)
  );
  const signatureBase64 = base64UrlEncode(new Uint8Array(signatureBytes));
  return `${payloadBase64}.${signatureBase64}`;
}

export async function verifyHmacToken(token, expectedPath, secret, now = Date.now()) {
  try {
    if (!token || typeof token !== 'string' || !secret) return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;

    const [payloadB64, sigB64] = parts;
    const sigBytes = decodeBase64Url(sigB64);
    if (!sigBytes) return null;

    const hmacKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret.trim()),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const validSig = await crypto.subtle.verify(
      'HMAC',
      hmacKey,
      sigBytes,
      new TextEncoder().encode(payloadB64)
    );
    if (!validSig) return null;

    const payloadBytes = decodeBase64Url(payloadB64);
    if (!payloadBytes) return null;
    const claims = JSON.parse(new TextDecoder().decode(payloadBytes));

    const seconds = Math.floor(now / 1000);
    if (claims.v !== 1 || !claims.exp || claims.exp <= seconds) return null;
    if (typeof claims.path !== 'string' || !claims.path || claims.path !== expectedPath) return null;

    return claims;
  } catch {
    return null;
  }
}

async function getGoogleJwks() {
  const now = Date.now();
  if (cachedJwks && now < jwksExpiry) return cachedJwks;

  const res = await fetch(GOOGLE_JWKS_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return null;

  const data = await res.json();
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttl = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) * 1000 : 3600_000;

  cachedJwks = data.keys || [];
  jwksExpiry = now + ttl;
  return cachedJwks;
}

export async function verifyFirebaseJwt(jwt, projectId = 'campusmate-7f1ab', now = Date.now()) {
  try {
    if (!jwt || typeof jwt !== 'string') return null;
    const parts = jwt.split('.');
    if (parts.length !== 3) return null;

    const [headerB64, payloadB64, sigB64] = parts;
    const headerBytes = decodeBase64Url(headerB64);
    const payloadBytes = decodeBase64Url(payloadB64);
    const sigBytes = decodeBase64Url(sigB64);
    if (!headerBytes || !payloadBytes || !sigBytes) return null;

    const header = JSON.parse(new TextDecoder().decode(headerBytes));
    const payload = JSON.parse(new TextDecoder().decode(payloadBytes));

    // Basic structural and expiry checks
    const seconds = Math.floor(now / 1000);
    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;
    if (!payload.exp || payload.exp <= seconds) return null;

    // Cryptographic signature check against Google JWKS
    const keys = await getGoogleJwks();
    if (!keys || !keys.length) return null;

    const keyData = keys.find((k) => k.kid === header.kid);
    if (!keyData) return null;

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      keyData,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const dataToVerify = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      sigBytes,
      dataToVerify
    );

    return valid ? payload : null;
  } catch {
    return null;
  }
}

export async function verifyMediaAuth(request, url, env, now = Date.now()) {
  const tokenParam = url.searchParams.get('token') || url.searchParams.get('auth');
  const authHeader = request.headers.get('Authorization');
  const bearerToken = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const token = tokenParam || bearerToken;

  if (!token) return null;

  // 1. Try HMAC Signed Token (Fast path: uses local secret)
  const secret = env.MEDIA_SIGNING_KEY || env.R2_UPLOAD_SIGNING_KEY;
  if (secret) {
    const hmacClaims = await verifyHmacToken(token, url.pathname, secret, now);
    if (hmacClaims) return { type: 'hmac', claims: hmacClaims, uid: hmacClaims.uid || null };
  }

  // 2. Try Firebase Auth ID Token (JWT)
  const projectId = env.FIREBASE_PROJECT_ID || 'campusmate-7f1ab';
  const jwtPayload = await verifyFirebaseJwt(token, projectId, now);
  if (jwtPayload) return { type: 'firebase', claims: jwtPayload, uid: jwtPayload.sub || null };

  return null;
}
