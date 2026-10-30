import test from 'node:test';
import assert from 'node:assert/strict';
import { captureVerificationFrame, FRAME_BASE64_LIMIT, FRAME_EDGE, selectVerificationPictureSize } from '../src/utils/verificationFrameCapture.mjs';
import { createNativeLivenessBridge } from '../src/services/nativeLivenessBridge.mjs';
import { createGestureRunner } from '../src/utils/faceGestureRunner.mjs';

const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
function frameFixture({ renderFailure = false, saveFailure = false, outsideCache = false } = {}) {
  const events = [], deleted = [];
  const image = { release: () => events.push('image-released'), saveAsync: async options => {
    events.push(['save', options]); if (saveFailure) throw Error('Save failed');
    return { uri: 'file:///cache/frame.jpg', base64: 'small-jpeg' };
  } };
  const context = { release: () => events.push('context-released'), renderAsync: async () => {
    if (renderFailure) throw Error('Render failed'); return image;
  } };
  const options = {
    cacheDirectory: 'file:///cache/',
    takePicture: async () => ({ uri: outsideCache ? 'file:///documents/profile.jpg' : 'file:///cache/photo.jpg', width: 8000, height: 6000 }),
    manipulate: (_, options) => { events.push(['load', options]); return context; },
    deleteFile: async uri => { deleted.push(uri); },
  };
  return { options, events, deleted, context, image };
}

test('large stills are bounded while decoding, both native objects and only owned cache files are released', async () => {
  const f = frameFixture();
  assert.deepEqual(await captureVerificationFrame(f.options), { base64: 'small-jpeg' });
  assert.deepEqual(f.events[0], ['load', { maxWidth: FRAME_EDGE, maxHeight: FRAME_EDGE }]);
  assert.deepEqual(f.events.slice(-2), ['image-released', 'context-released']);
  assert.deepEqual(f.deleted, ['file:///cache/photo.jpg', 'file:///cache/frame.jpg']);
  const permanent = frameFixture({ outsideCache: true });
  await captureVerificationFrame(permanent.options);
  assert.deepEqual(permanent.deleted, ['file:///cache/frame.jpg']);
});

test('render/save failures release shared objects and clean the original capture before retry', async () => {
  for (const failure of [{ renderFailure: true }, { saveFailure: true }]) {
    const f = frameFixture(failure);
    await assert.rejects(captureVerificationFrame(f.options));
    assert.ok(f.events.includes('context-released'));
    if (failure.saveFailure) assert.ok(f.events.includes('image-released'));
    assert.deepEqual(f.deleted, ['file:///cache/photo.jpg']);
  }
});

test('cancellation during native rendering never saves or uploads the frame and still releases it', async () => {
  const f = frameFixture(), controller = new AbortController(), rendered = deferred();
  f.context.renderAsync = () => rendered.promise;
  const capture = captureVerificationFrame({ ...f.options, signal: controller.signal });
  await flush(); controller.abort(); rendered.resolve(f.image);
  await assert.rejects(capture, { code: 'CANCELLED' });
  assert.equal(f.events.some(e => Array.isArray(e) && e[0] === 'save'), false);
  assert.deepEqual(f.events.slice(-2), ['image-released', 'context-released']);
  assert.deepEqual(f.deleted, ['file:///cache/photo.jpg']);
});

test('oversized frames and cleanup errors do not retain a capture or delete general cache directories', async () => {
  const f = frameFixture();
  f.image.saveAsync = async () => ({ uri: 'file:///cache/frame.jpg', base64: 'a'.repeat(FRAME_BASE64_LIMIT + 1) });
  f.image.release = () => { throw Error('Already released'); };
  f.options.deleteFile = async uri => { f.deleted.push(uri); throw Error('File already gone'); };
  await assert.rejects(captureVerificationFrame(f.options), { code: 'FRAME_UNUSABLE' });
  assert.deepEqual(f.deleted, ['file:///cache/photo.jpg', 'file:///cache/frame.jpg']);
  assert.ok(f.events.includes('context-released'));
});

test('picture selection uses only supported sizes and avoids multi-megapixel defaults', () => {
  assert.equal(selectVerificationPictureSize(['4000x3000', '1920x1080', '640x480', '320x240']), '640x480');
  assert.equal(selectVerificationPictureSize(['1280x720', '1920x1080']), '1280x720');
  assert.equal(selectVerificationPictureSize(['320x240', '480x360']), '480x360');
  assert.equal(selectVerificationPictureSize(['invalid']), undefined);
});

test('aborting a native scan cancels only its session, ignores late completion and removes abort listeners', async () => {
  const nativeResult = deferred(), controller = new AbortController(), cancelled = [];
  let received, added = 0, removed = 0;
  const add = controller.signal.addEventListener.bind(controller.signal), remove = controller.signal.removeEventListener.bind(controller.signal);
  controller.signal.addEventListener = (...args) => { added++; return add(...args); };
  controller.signal.removeEventListener = (...args) => { removed++; return remove(...args); };
  const bridge = createNativeLivenessBridge({ present: options => { received = options; return nativeResult.promise; }, cancel: id => cancelled.push(id) });
  const scan = bridge.present({ sessionId: 'synthetic-session-A', region: 'ap-southeast-7', credentials: {}, signal: controller.signal });
  await flush(); controller.abort();
  await assert.rejects(scan, { code: 'CANCELLED' });
  assert.deepEqual(cancelled, ['synthetic-session-A']);
  assert.equal('signal' in received, false);
  assert.equal(added, removed);
  nativeResult.resolve({ streamCompleted: true }); await flush();
  assert.deepEqual(cancelled, ['synthetic-session-A']);
});

test('a pre-cancelled presentation opens no camera and successful completion leaves no abort hook', async () => {
  let opened = 0, cancelled = 0;
  const bridge = createNativeLivenessBridge({ present: async () => { opened++; return { streamCompleted: true }; }, cancel: () => cancelled++ });
  const before = new AbortController(); before.abort();
  await assert.rejects(bridge.present({ signal: before.signal }), { code: 'CANCELLED' });
  assert.equal(opened, 0);
  const active = new AbortController();
  assert.deepEqual(await bridge.present({ sessionId: 'synthetic-session-B', signal: active.signal }), { streamCompleted: true });
  active.abort(); assert.equal(cancelled, 0);
});

test('disposing the runner aborts an in-flight capture before any upload and removes timers', async () => {
  const result = deferred(); let signal, uploads = 0;
  const timers = new Set();
  const runner = createGestureRunner({ gestures: ['CENTER'], nativeTracking: false,
    capture: (_, options) => { signal = options.signal; return result.promise; }, submit: async () => { uploads++; },
    onChange: () => {}, schedule: fn => { timers.add(fn); return fn; }, unschedule: fn => timers.delete(fn) });
  runner.setActive(true); runner.cameraReady(); await flush(); runner.dispose();
  assert.equal(signal.aborted, true);
  result.resolve({ base64: 'late-frame' }); await flush();
  assert.equal(uploads, 0); assert.equal(timers.size, 0);
});
