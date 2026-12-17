import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const babel = createRequire(import.meta.url)('@babel/core');
const source = readFileSync('src/screens/ProfileScreen.js', 'utf8');
const ast = babel.parseSync(source, { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] } });
let handler, press;
function visit(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'VariableDeclarator' && node.id.name === 'handleSave') handler = source.slice(node.init.start, node.init.end);
  if (node.type === 'JSXOpeningElement' && node.name.name === 'PrimaryButton'
    && node.attributes.some(a => a.name?.name === 'loading' && a.value?.expression?.name === 'saving')) {
    const value = node.attributes.find(a => a.name?.name === 'onPress')?.value?.expression;
    if (value) press = source.slice(value.start, value.end);
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') visit(value);
  }
}
visit(ast);
assert.ok(handler && press, 'actual profile save handler and button must exist');
function fixture(fail = false) {
  const payloads = [], savingStates = [], toasts = []; let closes = 0;
  const context = vm.createContext({
    saving: false, isProcessingImage: false, setSaving: value => savingStates.push(value),
    avatarUri: 'https://images.example.test/avatar.jpg', getValidationError: () => null,
    name: 'Student', faculty: '', studentId: '', year: '', age: '21', gender: '',
    interests: ['reading'], activityDetails: {}, ACTIVITY_CATEGORIES: [],
    sanitizeActivityDetails: () => ({}), getRunningPace: () => '', skill: '', bio: 'Draft bio',
    favoriteTracks: [], gallery: [], uniqueProfileGallery: () => [], discoverable: true,
    notifications: true, privacy: {}, safeProfile: { matchingPreferences: {} }, overrideSave: null,
    saveProfile: async value => { payloads.push(value); if (fail) throw Error('server rejected'); },
    onClose: () => { closes++; }, onToast: (...args) => toasts.push(args), setTimeout: fn => fn(),
    console: { error() {} }, showImageModeration() {},
  });
  vm.runInContext(`const handleSave = ${handler}; const press = ${press}; globalThis.api = { handleSave, press };`, context);
  return { ...context.api, payloads, savingStates, toasts, closes: () => closes };
}
test('native button presses never become profile override fields', async () => {
  const f = fixture();
  await f.press({ nativeEvent: { target: 42 }, target: 42, _dispatchListeners() {} });
  assert.equal(f.payloads.length, 1);
  assert.equal(f.payloads[0].name, 'Student');
  for (const key of ['nativeEvent', 'target', '_dispatchListeners']) assert.equal(Object.hasOwn(f.payloads[0], key), false);
  assert.equal(f.closes(), 1); assert.deepEqual(f.savingStates, [true, false]);
});
test('a rejected save keeps the editor open and reports the failure without losing the draft', async () => {
  const f = fixture(true);
  assert.equal(await f.press({ nativeEvent: {} }), false);
  assert.equal(f.closes(), 0); assert.equal(f.payloads[0].bio, 'Draft bio');
  assert.equal(f.toasts[0][0], 'server rejected'); assert.deepEqual(f.savingStates, [true, false]);
});
test('programmatic overrides still save but editor-control fields are never sent to the backend', async () => {
  const f = fixture();
  assert.equal(await f.handleSave({ bio: 'Updated bio', keepOpen: true, successMessage: 'Saved' }), true);
  assert.equal(f.payloads[0].bio, 'Updated bio'); assert.equal(f.closes(), 0);
  assert.equal(Object.hasOwn(f.payloads[0], 'keepOpen'), false);
  assert.equal(Object.hasOwn(f.payloads[0], 'successMessage'), false);
  assert.equal(f.toasts[0][0], 'Saved');
});
