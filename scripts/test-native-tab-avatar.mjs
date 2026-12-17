// Run: node --test scripts/test-native-tab-avatar.mjs
// Drives the real iOS profile-tab avatar producer (hook + offscreen rasterizer)
// with a minimal hook runtime, a fake clock and fake native modules. It checks
// the launch-safety contract; it does not prove UIKit rendering on a device.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const presetRequire = createRequire(require.resolve('babel-preset-expo'));
const transform = (file) => babel.transformSync(readFileSync(file, 'utf8'), {
  configFile: false, babelrc: false,
  plugins: [presetRequire('@babel/plugin-transform-react-jsx'), presetRequire('@babel/plugin-transform-modules-commonjs')],
}).code;
const UTILS_CODE = transform('src/utils/nativeTabAvatar.js');
const HOOK_CODE = transform('src/components/NativeTabAvatar.ios.js');

function createClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  const setTimeout = (fn, delay = 0) => { const id = nextId++; timers.set(id, { fn, at: now + Math.max(0, delay) }); return id; };
  const clearTimeout = (id) => { timers.delete(id); };
  async function settle() { for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve)); }
  async function advance(ms) {
    const end = now + ms;
    for (;;) {
      await settle();
      const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].fn();
    }
    now = end;
    await settle();
  }
  return { setTimeout, clearTimeout, advance, settle };
}

function loadUtils(clock) {
  const module = { exports: {} };
  vm.runInNewContext(UTILS_CODE, { module, exports: module.exports, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, Promise });
  return module.exports;
}

// Minimal hook runtime: one instance per component, effects flushed after each
// render, state updates re-render on a microtask.
function createRuntime() {
  let current = null;
  class Instance {
    constructor(fn, props) { this.fn = fn; this.props = props; this.hooks = []; this.effects = []; this.mounted = true; this.queued = false; }
    render() {
      if (!this.mounted) return this.output;
      current = this; this.index = 0;
      try { this.output = this.fn(this.props); } finally { current = null; }
      const effects = this.effects; this.effects = [];
      for (const hook of effects) { hook.cleanup?.(); hook.cleanup = hook.create() || undefined; }
      this.onRender?.(this.output);
      return this.output;
    }
    schedule() {
      if (this.queued || !this.mounted) return;
      this.queued = true;
      queueMicrotask(() => { this.queued = false; this.render(); });
    }
    unmount() { this.mounted = false; for (const hook of this.hooks) if (hook?.kind === 'effect') hook.cleanup?.(); }
  }
  const slot = (init) => { const inst = current; const index = inst.index++; if (!(index in inst.hooks)) inst.hooks[index] = init(); return [inst, inst.hooks[index]]; };
  const depsChanged = (prev, next) => !prev || !next || prev.length !== next.length || next.some((value, index) => !Object.is(value, prev[index]));
  const React = {
    createElement(type, props, ...children) {
      const { key, ...rest } = props || {};
      return { type, key: key ?? null, props: { ...rest, children: children.length <= 1 ? children[0] : children } };
    },
    useState(initial) {
      const [inst, hook] = slot(() => ({ kind: 'state', value: typeof initial === 'function' ? initial() : initial }));
      if (!hook.set) hook.set = (value) => {
        const next = typeof value === 'function' ? value(hook.value) : value;
        if (Object.is(next, hook.value)) return;
        hook.value = next; inst.schedule();
      };
      return [hook.value, hook.set];
    },
    useRef(initial) { return slot(() => ({ kind: 'ref', current: initial }))[1]; },
    useCallback(fn, deps) {
      const [, hook] = slot(() => ({ kind: 'memo' }));
      if (depsChanged(hook.deps, deps)) { hook.deps = deps; hook.value = fn; }
      return hook.value;
    },
    useEffect(create, deps) {
      const [inst, hook] = slot(() => ({ kind: 'effect' }));
      if (depsChanged(hook.deps, deps)) { hook.deps = deps; hook.create = create; inst.effects.push(hook); }
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      const [inst, hook] = slot(() => ({ kind: 'store' }));
      if (!hook.unsubscribe) hook.unsubscribe = subscribe(() => inst.schedule());
      return getSnapshot();
    },
  };
  return { React, Instance };
}

const CACHED_PHOTO = 'file:///app/Caches/com.hackemist.SDImageCache/default/abc';

function setup({ profile = { id: 'p1', avatarUri: 'https://cdn.example/a.jpg', avatarRevision: 2 }, user = { uid: 'u1' },
  launchFinished = true, cachedFiles = [], prefetch, captureRef } = {}) {
  const clock = createClock();
  const { React, Instance } = createRuntime();
  const utils = loadUtils(clock);
  const files = new Map(cachedFiles.map((uri) => [uri, 100]));
  const calls = { prefetch: [], capture: [], release: [], copy: [], marks: [] };
  const fs = {
    __esModule: true, // `import * as FileSystem` then sees this object, not a copy
    cacheDirectory: 'file:///app/Caches/',
    async getInfoAsync(uri) { return files.has(uri) ? { exists: true, isDirectory: false, size: files.get(uri) } : { exists: false }; },
    async makeDirectoryAsync() {},
    async deleteAsync(uri) { for (const key of [...files.keys()]) if (key === uri || (uri.endsWith('/') && key.startsWith(uri))) files.delete(key); },
    async copyAsync({ from, to }) { calls.copy.push({ from, to }); files.set(to, 100); },
    async readDirectoryAsync(directory) { return [...files.keys()].filter((uri) => uri.startsWith(directory)).map((uri) => uri.slice(directory.length)); },
  };
  const state = { profile, user, launchFinished };
  const imports = {
    react: React,
    'react-native': { Image: 'Image', View: 'View', PixelRatio: { get: () => 3 }, StyleSheet: { create: (styles) => styles } },
    'expo-file-system/legacy': fs,
    'react-native-view-shot': {
      captureRef: (ref, options) => {
        calls.capture.push({ ref, options });
        return (captureRef || (async () => '/private/var/tmp/ReactNative/shot.png'))(ref, options);
      },
      releaseCapture: (path) => { calls.release.push(path); },
    },
    '../context/AppContext': { useAppProfile: () => ({ profile: state.profile }) },
    '../context/AuthContext': { useAuth: () => ({ user: state.user }) },
    './launch/launchState': { useLaunchFinished: () => state.launchFinished },
    '../utils/useRemoteImage': {
      prefetchRemoteImage: (uri, revision) => { calls.prefetch.push([uri, revision]); return (prefetch || (async () => CACHED_PHOTO))(uri, revision); },
    },
    '../utils/scheduleDeferredTask': {
      scheduleDeferredTask(callback, delay) { const id = clock.setTimeout(callback, delay); return { cancel: () => clock.clearTimeout(id) }; },
    },
    '../utils/nativeTabAvatar': utils,
    '../utils/startupDiagnostics': { recordStartupPhase: (phase, meta) => { calls.marks.push(meta.step); } },
  };
  const module = { exports: {} };
  vm.runInNewContext(HOOK_CODE, {
    module, exports: module.exports, Promise, queueMicrotask,
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    requestAnimationFrame: (fn) => clock.setTimeout(fn, 16), cancelAnimationFrame: clock.clearTimeout,
    require: (name) => { assert.ok(name in imports, `unexpected dependency: ${name}`); return imports[name]; },
  });
  const { useNativeTabAvatar } = module.exports;
  let child = null;
  const host = new Instance(() => useNativeTabAvatar(), {});
  host.onRender = (output) => {
    const element = output.rasterizer;
    if (child && (!element || element.key !== child.key)) { child.unmount(); child = null; }
    if (element && !child) { child = new Instance(element.type, element.props); child.key = element.key; child.render(); }
    else if (element && child) { child.props = element.props; child.render(); }
  };
  host.render();
  const rasterizerTree = () => child?.output;
  return {
    clock, calls, files, state, utils, fs,
    get output() { return host.output; },
    rerender() { host.render(); },
    rasterizerTree,
    layoutAndLoad() {
      const circle = rasterizerTree().props.children;
      circle.props.onLayout();
      circle.props.children.props.onLoad();
    },
  };
}

test('identity, file naming and source shape only ever describe a small local PNG', () => {
  const utils = loadUtils(createClock());
  assert.equal(utils.pickTabAvatarUri({ avatarUri: '🙂', photoURL: 'https://x/p.jpg' }, null), 'https://x/p.jpg');
  assert.equal(utils.pickTabAvatarUri({ avatarUri: '' }, { photoURL: 'content://x' }), null);
  assert.equal(utils.getTabAvatarIdentity({ uid: 'u', profileId: 'p', uri: null, revision: 1 }), null);
  const identity = utils.getTabAvatarIdentity({ uid: 'u', profileId: 'p', uri: 'https://x/a.jpg?token=secret', revision: 3 });
  const fileUri = utils.tabAvatarFileUri('file:///app/Caches', identity, 3);
  assert.match(fileUri, /^file:\/\/\/app\/Caches\/tab-avatar\/[0-9a-f]{16}@3x\.png$/);
  assert.doesNotMatch(fileUri, /secret|https/);
  assert.equal(utils.tabAvatarFileUri('file:///app/Caches/', identity, 3), fileUri, 'stable across launches');
  const nextRevision = utils.getTabAvatarIdentity({ uid: 'u', profileId: 'p', uri: 'https://x/a.jpg?token=secret', revision: 4 });
  assert.notEqual(utils.tabAvatarFileUri('file:///app/Caches/', nextRevision, 3), fileUri, 'a new revision gets a new file');
  assert.equal(utils.buildTabAvatarSource('https://x/a.jpg', 3), null, 'a remote photo never becomes the tab icon');
  assert.deepEqual({ ...utils.buildTabAvatarSource(fileUri, 7) }, { uri: fileUri, width: 26, height: 26, scale: 3 });
  assert.equal(utils.tabAvatarFileUri(null, identity, 3), null);
});

test('prepare: cache hit skips the download; a miss resolves a local file; remote or stalled inputs give up', async () => {
  const clock = createClock();
  const utils = loadUtils(clock);
  const identity = utils.getTabAvatarIdentity({ uid: 'u', profileId: 'p', uri: 'https://x/a.jpg', revision: 1 });
  const target = utils.tabAvatarFileUri('file:///c/', identity, 3);
  const files = new Map([[target, 10], ['file:///c/tab-avatar/old@3x.png', 10]]);
  const fs = {
    cacheDirectory: 'file:///c/',
    getInfoAsync: async (uri) => ({ exists: files.has(uri), size: files.get(uri) }),
    readDirectoryAsync: async () => [...files.keys()].filter((uri) => uri.startsWith('file:///c/tab-avatar/')).map((uri) => uri.slice('file:///c/tab-avatar/'.length)),
    deleteAsync: async (uri) => { files.delete(uri); },
  };
  const base = { identity, uri: 'https://x/a.jpg', revision: 1, scale: 3, fs };
  let downloads = 0;
  const hit = await utils.prepareTabAvatarJob({ ...base, prefetch: async () => { downloads += 1; return 'file:///x'; } });
  assert.deepEqual({ ...hit }, { cached: true, fileUri: target });
  assert.equal(downloads, 0);
  assert.deepEqual([...files.keys()], [target], 'older avatars are pruned, the current one kept');

  files.clear();
  const miss = await utils.prepareTabAvatarJob({ ...base, prefetch: async (uri, revision) => `file:///img/${revision}` });
  assert.deepEqual({ ...miss }, { cached: false, fileUri: target, input: 'file:///img/1' });
  assert.equal(await utils.prepareTabAvatarJob({ ...base, prefetch: async () => 'https://x/a.jpg' }), null);
  assert.equal(await utils.prepareTabAvatarJob({ ...base, prefetch: async () => { throw new Error('offline'); } }), null);
  const stalled = utils.prepareTabAvatarJob({ ...base, prefetch: () => new Promise(() => {}), timeoutMs: 500 });
  await clock.advance(600);
  assert.equal(await stalled, null, 'a download that never finishes is abandoned');
});

test('persist copies the bare view-shot path into the cache and always releases the temp file', async () => {
  const utils = loadUtils(createClock());
  const released = [];
  const copies = [];
  const fs = { makeDirectoryAsync: async () => {}, deleteAsync: async () => {}, copyAsync: async (args) => { copies.push(args); } };
  const fileUri = 'file:///c/tab-avatar/h@3x.png';
  const out = await utils.persistTabAvatarCapture({ capturedPath: '/tmp/ReactNative/a.png', fileUri, fs, release: (p) => released.push(p) });
  assert.equal(out, fileUri);
  assert.deepEqual(copies.map((copy) => ({ ...copy })), [{ from: 'file:///tmp/ReactNative/a.png', to: fileUri }]);
  const broken = { ...fs, copyAsync: async () => { throw new Error('disk full'); } };
  await assert.rejects(utils.persistTabAvatarCapture({ capturedPath: '/tmp/ReactNative/b.png', fileUri, fs: broken, release: (p) => released.push(p) }));
  assert.deepEqual(released, ['/tmp/ReactNative/a.png', '/tmp/ReactNative/b.png']);
});

test('nothing runs during launch; afterwards one capture produces a stable 26pt local icon', async () => {
  const app = setup({ launchFinished: false });
  await app.clock.advance(5000);
  assert.equal(app.output.source, null);
  assert.equal(app.output.rasterizer, null);
  assert.equal(app.calls.prefetch.length, 0, 'no download or decode while the launch is in progress');

  app.state.launchFinished = true;
  app.rerender();
  await app.clock.advance(1000);
  assert.equal(app.calls.prefetch.length, 0, 'still waiting for the first frames to settle');
  await app.clock.advance(600);
  assert.deepEqual(app.calls.prefetch, [['https://cdn.example/a.jpg', 2]]);
  assert.equal(app.output.source, null, 'SF Symbol until the bitmap exists');
  assert.ok(app.output.rasterizer, 'offscreen rasterizer mounted');
  const image = app.rasterizerTree().props.children.props.children;
  assert.equal(image.props.source.uri, CACHED_PHOTO, 'rasterizer draws the cached local file, not the URL');
  assert.equal(app.rasterizerTree().props.pointerEvents, 'none');

  app.layoutAndLoad();
  await app.clock.advance(100);
  assert.equal(app.calls.capture.length, 1);
  assert.deepEqual({ ...app.calls.capture[0].options }, { format: 'png', result: 'tmpfile', useRenderInContext: true });
  const source = app.output.source;
  assert.match(source.uri, /^file:\/\/\/app\/Caches\/tab-avatar\/[0-9a-f]{16}@3x\.png$/);
  assert.equal(source.width, 26);
  assert.equal(source.height, 26);
  assert.equal(source.scale, 3);
  assert.deepEqual(app.calls.release, ['/private/var/tmp/ReactNative/shot.png']);
  assert.equal(app.output.rasterizer, null, 'rasterizer unmounts when done');
  assert.deepEqual([...app.calls.marks], ['scheduled', 'input-ready', 'image-loaded', 'capture-start', 'captured', 'persisted', 'icon-set']);

  for (let i = 0; i < 5; i += 1) app.rerender();
  await app.clock.advance(60000);
  assert.equal(app.output.source, source, 'icon source object is referentially stable across renders');
  assert.equal(app.calls.capture.length, 1);
  assert.equal(app.calls.prefetch.length, 1);
});

test('a later launch reuses the cached PNG without downloading or capturing', async () => {
  const first = setup();
  await first.clock.advance(1600);
  first.layoutAndLoad();
  await first.clock.advance(100);
  const fileUri = first.output.source.uri;

  const second = setup({ cachedFiles: [fileUri] });
  await second.clock.advance(1600);
  assert.equal(second.output.source.uri, fileUri);
  assert.equal(second.output.rasterizer, null);
  assert.equal(second.calls.prefetch.length, 0);
  assert.equal(second.calls.capture.length, 0);
});

test('an image that never loads, or a capture that hangs, ends the job and keeps the SF Symbol without retrying', async () => {
  const neverLoads = setup();
  await neverLoads.clock.advance(1600);
  assert.ok(neverLoads.output.rasterizer);
  await neverLoads.clock.advance(15000);
  assert.equal(neverLoads.output.rasterizer, null);
  assert.equal(neverLoads.output.source, null);
  neverLoads.rerender();
  await neverLoads.clock.advance(60000);
  assert.equal(neverLoads.calls.prefetch.length, 1, 'no retry loop for the same avatar');

  let resolveLate;
  const hangs = setup({ captureRef: () => new Promise((resolve) => { resolveLate = resolve; }) });
  await hangs.clock.advance(1600);
  hangs.layoutAndLoad();
  await hangs.clock.advance(6000);
  assert.equal(hangs.output.rasterizer, null);
  assert.equal(hangs.output.source, null);
  resolveLate('/private/var/tmp/ReactNative/late.png');
  await hangs.clock.settle();
  assert.deepEqual(hangs.calls.release, ['/private/var/tmp/ReactNative/late.png'], 'late snapshot is released, not used');
  assert.equal(hangs.output.source, null);

  const fails = setup({ prefetch: async () => null });
  await fails.clock.advance(1600);
  assert.equal(fails.output.rasterizer, null);
  assert.equal(fails.output.source, null);
});

test('a new avatar revision or account drops back to the SF Symbol at once, then renders the new icon', async () => {
  const app = setup();
  await app.clock.advance(1600);
  app.layoutAndLoad();
  await app.clock.advance(100);
  const firstUri = app.output.source.uri;

  app.state.profile = { ...app.state.profile, avatarRevision: 3 };
  app.rerender();
  assert.equal(app.output.source, null, 'the previous photo is not shown for the new revision');
  await app.clock.advance(1600);
  app.layoutAndLoad();
  await app.clock.advance(100);
  assert.ok(app.output.source);
  assert.notEqual(app.output.source.uri, firstUri);
  assert.equal(app.files.has(firstUri), false, 'superseded avatar file pruned');

  app.state.user = null;
  app.state.profile = null;
  app.rerender();
  await app.clock.settle();
  assert.equal(app.output.source, null);
  assert.equal(app.output.rasterizer, null);
  assert.equal([...app.files.keys()].some((uri) => uri.includes('/tab-avatar/')), false, 'logout removes the account tab avatar');
});

test('a cold start that renders signed-out first does not wipe the cached avatar', async () => {
  const warm = setup();
  await warm.clock.advance(1600);
  warm.layoutAndLoad();
  await warm.clock.advance(100);
  const fileUri = warm.output.source.uri;

  const cold = setup({ user: null, profile: null, cachedFiles: [fileUri] });
  await cold.clock.advance(100);
  cold.state.user = { uid: 'u1' };
  cold.state.profile = { id: 'p1', avatarUri: 'https://cdn.example/a.jpg', avatarRevision: 2 };
  cold.rerender();
  await cold.clock.advance(1600);
  assert.equal(cold.output.source?.uri, fileUri);
  assert.equal(cold.calls.capture.length, 0);
});

test('clearing tab avatar files removes the file, shows the SF Symbol, then redraws; a capture racing the clear is not kept', async () => {
  const app = setup();
  await app.clock.advance(1600);
  app.layoutAndLoad();
  await app.clock.advance(100);
  const fileUri = app.output.source.uri;

  await app.utils.clearTabAvatarFiles(app.fs);
  await app.clock.settle();
  assert.equal(app.output.source, null, 'no icon points at a deleted file');
  assert.equal(app.files.has(fileUri), false);
  await app.clock.advance(1600);
  app.layoutAndLoad();
  await app.clock.advance(100);
  assert.equal(app.output.source.uri, fileUri, 'same account and revision redraw to the same file');

  let finishCapture;
  const racing = setup({ captureRef: () => new Promise((resolve) => { finishCapture = resolve; }) });
  await racing.clock.advance(1600);
  racing.layoutAndLoad();
  await racing.clock.advance(20);
  const copyAsync = racing.fs.copyAsync;
  racing.fs.copyAsync = async (args) => { await racing.utils.clearTabAvatarFiles(racing.fs); return copyAsync(args); };
  finishCapture('/private/var/tmp/ReactNative/race.png');
  await racing.clock.settle();
  assert.equal(racing.output.source, null);
  assert.equal([...racing.files.keys()].some((uri) => uri.includes('/tab-avatar/')), false, 'late capture deleted after the clear');
});
