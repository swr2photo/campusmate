import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(new URL('../web/package.json', import.meta.url));
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const source = readFileSync(new URL('../web/src/admin-observability.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;

function render(panels) {
  let index = 0;
  const localRequire = name => {
    if (name === 'react') return { ...React, useState: () => [panels[index++], () => {}] };
    if (name === './components/EChart') return { EChart: () => React.createElement('div', { 'data-chart': true }) };
    if (name === './admin-analytics-settings') return { AdminAnalyticsSettings: () => null };
    if (name.endsWith('.css')) return {};
    if (name.includes('observability-polling')) return { createObservabilityPoller: () => assert.fail('SSR must not start network polling') };
    return require(name);
  };
  const mod = { exports: {} };
  vm.runInNewContext(`(function(require,exports){${compiled}\n})`, {})(localRequire, mod.exports);
  return renderToStaticMarkup(React.createElement(mod.exports.AdminMetrics, { api: () => assert.fail(), busy: false, onError: () => {}, onNotice: () => {} }));
}
const panel = data => ({ data, error: '', fetching: false });

test('initial loading is not rendered as zero users or healthy services', () => {
  const html = render([panel(null), panel(null), panel(null)]);
  assert.match(html, /กำลังตรวจการเชื่อมต่อ/);
  assert.match(html, /กำลังสรุปข้อมูลการใช้งาน/);
  assert.doesNotMatch(html, /<strong>0<\/strong>/);
  assert.doesNotMatch(html, /ทุกระบบทำงานปกติ/);
});

test('real zero counts differ from unknown metrics and stale data survives a refresh error', () => {
  const html = render([
    panel({ health: { overall: 'partial', services: [{ id: 'firestore', name: 'Firestore', status: 'unknown', detail: 'ไม่ได้ตรวจ' }] } }),
    { data: { summary: { users: 0, dau: 0, plus: 0 }, days: [], features: [] }, error: 'offline', fetching: false },
    panel({ status: 'unconfigured', issues: [], detail: 'ยังไม่เชื่อมต่อ' }),
  ]);
  assert.match(html, /กำลังแสดงข้อมูลครั้งก่อน/);
  assert.match(html, /<strong>0<\/strong>/);
  assert.match(html, /ยังยืนยันไม่ได้/);
  assert.match(html, /ยังไม่มีบันทึกการใช้ฟีเจอร์/);
  assert.match(html, /Crash-free sessions ยังไม่มีข้อมูล/);
});

test('provider fields are escaped rather than interpreted as HTML', () => {
  const html = render([panel(null), panel({ summary: {}, days: [], features: [{ action: '<img src=x onerror=alert(1)>', requests: 3 }] }), panel({ status: 'connected', issues: [{ id: 'one', shortId: '<script>bad</script>', events: '2', affectedUsers: '1', level: 'error' }] })]);
  assert.match(html, /&lt;script&gt;bad&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>bad/);
  assert.doesNotMatch(html, /<img src=x/);
});
