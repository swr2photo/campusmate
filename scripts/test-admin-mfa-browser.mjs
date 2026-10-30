import { createRequire } from 'node:module';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire('C:/Users/This PC/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const { chromium } = require('playwright');
const SITE = 'https://getcampusmate.app', API = 'https://campusmate-backend-502731779521.fly.dev';
const OUT = path.resolve('artifacts/admin-mfa-20261025');
const KEY = 'campusmate_admin_rust_session', principal = { uid: 'qa-admin', email: 'qa-admin@example.test', emailVerified: true, role: 'admin' };
const ticket = 'a'.repeat(64), code = 'b'.repeat(64), token = 'c'.repeat(64);
const session = { accessToken: token, refreshToken: 'd'.repeat(64), expiresIn: 900, user: principal };
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const results = [];
async function fixture({ blocked = false, viewport = { width: 1280, height: 900 } } = {}) {
  const context = await browser.newContext({ viewport, locale: 'th-TH' }), requests = [], errors = [];
  await context.addInitScript(({ site, api, key, blocked }) => {
    if (location.origin === site) {
      sessionStorage.setItem(key, JSON.stringify({ accessToken: '', refreshToken: '', expiresAt: 0, user: { uid: 'old' } }));
      if (blocked) window.open = () => null;
    }
    if (location.origin === api) Object.defineProperty(navigator, 'credentials', { value: { get: async ({ publicKey }) => {
      if (publicKey.challenge[0] !== 1 || publicKey.userVerification !== 'required') throw Error('bad challenge options');
      const bytes = new Uint8Array([1, 2, 3]).buffer;
      return { id: 'AQID', rawId: bytes, type: 'public-key', getClientExtensionResults: () => ({}), response: { clientDataJSON: bytes, authenticatorData: bytes, signature: bytes, userHandle: null } };
    } } });
  }, { site: SITE, api: API, key: KEY, blocked });
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    const cors = { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'POST,OPTIONS', 'cache-control': 'no-store' };
    if (url.origin === SITE) {
      const relative = url.pathname === '/admin' ? 'admin.html' : decodeURIComponent(url.pathname.slice(1));
      const file = path.resolve('public', relative);
      if (!file.startsWith(path.resolve('public') + path.sep)) return route.abort();
      if (!existsSync(file)) return route.fulfill({ status: 204 });
      const contentType = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : file.endsWith('.png') ? 'image/png' : 'application/octet-stream';
      return route.fulfill({ status: 200, body: readFileSync(file), contentType, headers: { 'cross-origin-opener-policy': 'same-origin-allow-popups' } });
    }
    if (url.origin === API) {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (url.pathname === '/v1/mfa/page') {
        const nonce = 'f'.repeat(64), html = readFileSync('rust-backend/web/mfa.html', 'utf8').replaceAll('{{NONCE}}', nonce).replace('{{WEB_ORIGINS}}', JSON.stringify([SITE]));
        return route.fulfill({ status: 200, body: html, contentType: 'text/html', headers: { 'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'` } });
      }
      const body = request.postDataJSON(); requests.push({ path: url.pathname, body });
      let value = {};
      if (url.pathname === '/v1/auth/login') value = { accessToken: '', refreshToken: '', expiresIn: 0, user: principal, mfa: { required: true, ticket, kind: 'login', expiresIn: 300, url: `${API}/v1/mfa/page` } };
      else if (url.pathname === '/v1/mfa/ceremony/start') value = { kind: 'login', options: { publicKey: { challenge: 'AQID', rpId: new URL(API).hostname, userVerification: 'required', allowCredentials: [{ type: 'public-key', id: 'AQID' }] } } };
      else if (url.pathname === '/v1/mfa/ceremony/finish') value = { code };
      else if (url.pathname === '/v1/mfa/ceremony/recover') {
        if (body.recoveryCode !== 'C'.repeat(32)) return route.fulfill({ status: 403, headers: cors, json: { error: { code: 'permission-denied', message: 'รหัสกู้คืนไม่ถูกต้องหรือใช้ไปแล้ว' } } });
        value = { code };
      } else if (url.pathname === '/v1/mfa/exchange') value = session;
      else if (url.pathname === '/v1/rpc/adminConsole') value = { result: { userCount: 1, counts: [], rows: [] } };
      return route.fulfill({ status: 200, headers: cors, json: value });
    }
    return route.fulfill({ status: 200, json: {} });
  });
  const page = await context.newPage();
  await page.goto(`${SITE}/admin`);
  await page.getByRole('heading', { name: 'พื้นที่สำหรับผู้ดูแล' }).waitFor();
  assert.equal(await page.evaluate(key => sessionStorage.getItem(key), KEY), null);
  await page.getByLabel('อีเมล', { exact: true }).fill('qa-admin@example.test');
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill('fake-qa-password');
  await page.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(key => sessionStorage.getItem(key), KEY), null);
  assert.equal(requests.some(r => r.path.endsWith('/refresh')), false);
  return { page, context, requests, errors };
}
try {
  const f = await fixture();
  await f.page.keyboard.press('Tab');
  assert.equal(await f.page.evaluate(() => !!document.activeElement.closest('dialog')), true);
  await f.page.screenshot({ path: path.join(OUT, 'mfa-desktop.png'), fullPage: true });
  const opened = f.context.waitForEvent('page');
  await f.page.getByRole('button', { name: 'ยืนยันด้วย passkey', exact: true }).click();
  const popup = await opened; await popup.getByRole('button', { name: 'ยืนยันด้วย passkey' }).waitFor();
  await popup.getByRole('button', { name: 'ยืนยันด้วย passkey' }).click();
  await f.page.waitForFunction(key => JSON.parse(sessionStorage.getItem(key) || 'null')?.accessToken === 'c'.repeat(64), KEY);
  await f.page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(f.requests.filter(r => r.path.endsWith('/exchange')).length, 1);
  assert.equal(f.requests.some(r => r.path.endsWith('/refresh')), false); assert.deepEqual(f.errors, []);
  results.push('PASS: cross-origin popup relay, PKCE exchange, no empty refresh, keyboard focus trap');
  await f.context.close();

  const recovery = await fixture({ blocked: true, viewport: { width: 360, height: 800 } });
  await recovery.page.getByRole('button', { name: 'ยืนยันด้วย passkey', exact: true }).click();
  await recovery.page.getByRole('alert').filter({ hasText: 'pop-up' }).waitFor();
  await recovery.page.locator('.admin-mfa-recovery summary').click();
  await recovery.page.getByLabel('รหัสกู้คืนหนึ่งชุด').fill('WRONG');
  await recovery.page.getByRole('button', { name: 'ยืนยันด้วยรหัสกู้คืน' }).click();
  await recovery.page.getByRole('alert').filter({ hasText: 'รหัสกู้คืนไม่ถูกต้อง' }).waitFor();
  assert.equal(await recovery.page.getByLabel('รหัสกู้คืนหนึ่งชุด').getAttribute('aria-invalid'), 'true');
  assert.equal(await recovery.page.evaluate(key => sessionStorage.getItem(key), KEY), null);
  const dialogBox = await recovery.page.getByRole('dialog').boundingBox(); assert.ok(dialogBox.width <= 328);
  await recovery.page.screenshot({ path: path.join(OUT, 'mfa-mobile-recovery.png'), fullPage: true });
  await recovery.page.getByLabel('รหัสกู้คืนหนึ่งชุด').fill('C'.repeat(32));
  await recovery.page.getByRole('button', { name: 'ยืนยันด้วยรหัสกู้คืน' }).click();
  await recovery.page.waitForFunction(key => JSON.parse(sessionStorage.getItem(key) || 'null')?.accessToken === 'c'.repeat(64), KEY);
  assert.deepEqual(recovery.errors, []); results.push('PASS: blocked popup, invalid/valid recovery, accessible field error, 360px responsive dialog');
  await recovery.context.close();

  const cancel = await fixture(); await cancel.page.keyboard.press('Escape');
  await cancel.page.getByRole('dialog').waitFor({ state: 'hidden' });
  await cancel.page.getByRole('heading', { name: 'พื้นที่สำหรับผู้ดูแล' }).waitFor();
  await cancel.page.waitForFunction(() => document.activeElement.getAttribute('autocomplete') === 'username');
  assert.equal(await cancel.page.evaluate(key => sessionStorage.getItem(key), KEY), null);
  assert.equal(cancel.requests.some(r => r.path.endsWith('/refresh')), false); assert.deepEqual(cancel.errors, []);
  results.push('PASS: Escape cancellation returns to login without storing a session'); await cancel.context.close();
  writeFileSync(path.join(OUT, 'browser-results.json'), JSON.stringify(results, null, 2)); console.log(results.join('\n'));
} finally { await browser.close(); }
