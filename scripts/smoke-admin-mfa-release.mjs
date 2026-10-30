import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
const SITE = 'https://getcampusmate.app', API = 'https://campusmate-backend-502731779521.fly.dev';
const stage = path.resolve('artifacts/admin-mfa-20261025/hosting/public'), results = {};
const digest = data => createHash('sha256').update(data).digest('hex');
async function read(url, options) {
  const response = await fetch(url, { ...options, cache: 'no-store', signal: AbortSignal.timeout(20000) });
  assert.equal(new URL(response.url).origin, new URL(url).origin);
  return response;
}
const admin = await read(`${SITE}/admin`); assert.equal(admin.status, 200);
assert.equal(admin.headers.get('cache-control'), 'no-store');
assert.equal(admin.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
const html = await admin.text(); assert.equal(digest(html), digest(readFileSync(path.join(stage, 'admin.html'))));
const entry = html.match(/src="(\/hosted-assets\/admin-[^"]+\.js)"/)?.[1]; assert.ok(entry);
const script = await read(`${SITE}${entry}`); assert.equal(script.status, 200);
const js = await script.text(); assert.equal(digest(js), digest(readFileSync(path.join(stage, entry.slice(1)))));
assert.ok(js.includes('campusmate:mfa-result')); assert.ok(js.includes('/v1/mfa/exchange'));
results.admin = { cache: 'no-store', coop: 'same-origin-allow-popups', entry, assetMatchesBuild: true };
for (const file of ['index.html', 'reset.html', 'email-verified.html', 'auth-action.html']) {
  const response = await read(`${SITE}/${file}`); assert.equal(response.status, 200);
  assert.equal(digest(await response.text()), digest(readFileSync(path.join(stage, file))), file);
}
results.preservedPages = '4 live pages match deployment snapshot';
for (const route of ['/livez', '/healthz']) { const response = await read(API + route); assert.equal(response.status, 200); results[route] = 200; }
const page = await read(`${API}/v1/mfa/page`), body = await page.text(); assert.equal(page.status, 200);
assert.equal(page.headers.get('cache-control'), 'no-store'); assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
const allowed = JSON.parse(body.match(/const webOrigins=(\[[^\n]*\]);/)?.[1] || 'null'); assert.ok(allowed.includes(SITE));
assert.ok(body.includes('campusmate:mfa-result')); assert.equal(body.includes('{{WEB_ORIGINS}}'), false);
const nonce = body.match(/<script nonce="([0-9a-f]{64})"/)?.[1]; assert.ok(nonce); assert.ok(page.headers.get('content-security-policy').includes(`'nonce-${nonce}'`));
results.broker = { trustedAdminOrigin: true, nonceCsp: true, noStore: true };
const denied = await read(`${API}/v1/mfa/exchange`, { method: 'POST', headers: { Origin: SITE, 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'invalid', verifier: 'invalid' }) });
assert.equal(denied.status, 403); assert.equal(denied.headers.get('access-control-allow-origin'), SITE); results.invalidExchange = 403;
writeFileSync('artifacts/admin-mfa-20261025/live-smoke.json', JSON.stringify({ time: new Date().toISOString(), results }, null, 2));
console.log(JSON.stringify(results));
