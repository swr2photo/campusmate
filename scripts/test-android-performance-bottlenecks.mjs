// Run: node --test scripts/test-android-performance-bottlenecks.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const expoRequire = createRequire(require.resolve('babel-preset-expo/package.json'));

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

function compileModule(file, mockRequire) {
  const source = read(file);
  const { code } = babel.transformSync(source, {
    configFile: false,
    babelrc: false,
    plugins: [
      expoRequire.resolve('@babel/plugin-transform-react-jsx'),
      expoRequire.resolve('@babel/plugin-transform-modules-commonjs'),
    ],
  });
  const mod = { exports: {} };
  const ctx = vm.createContext({
    exports: mod.exports,
    module: mod,
    require: mockRequire,
    console,
    setTimeout,
    clearTimeout,
    process,
  });
  vm.runInContext(code, ctx);
  return mod.exports;
}

function collectNodes(node, predicate, out = []) {
  if (!node) return out;
  if (Array.isArray(node)) {
    node.forEach((child) => collectNodes(child, predicate, out));
    return out;
  }
  if (typeof node === 'object') {
    if (predicate(node)) out.push(node);
    if (node.props?.children) collectNodes(node.props.children, predicate, out);
  }
  return out;
}

test('Bottleneck #1: ProfilePhotoCarousel windows 6-photo slides and eliminates triple-image MaskedView blur on Android LOW/MID', () => {
  const ReactMock = {
    __esModule: true,
    Fragment: 'Fragment',
    createElement: (type, props, ...children) => ({
      type,
      props: { ...(props || {}), children: children.flat() },
    }),
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useRef: (value) => ({ current: value }),
    useEffect: () => {},
  };
  ReactMock.default = ReactMock;

  const renderCarousel = (androidTier) => {
    const exports = compileModule('src/components/ProfilePhotoCarousel.js', (id) => {
      if (id === 'react') return ReactMock;
      if (id === 'react-native') {
        return {
          __esModule: true,
          Platform: { OS: 'android' },
          ScrollView: 'ScrollView',
          View: 'View',
          StyleSheet: { create: (s) => s, absoluteFill: { position: 'absolute' } },
        };
      }
      if (id === './NativePressable') return { __esModule: true, Pressable: 'Pressable' };
      if (id === 'expo-blur') return { __esModule: true, BlurView: 'BlurView' };
      if (id === 'expo-linear-gradient') return { __esModule: true, LinearGradient: 'LinearGradient' };
      if (id === '@react-native-masked-view/masked-view') return { __esModule: true, default: 'MaskedView' };
      if (id === './AppText') return { __esModule: true, default: 'Text' };
      if (id === './CachedImage') return { __esModule: true, default: 'CachedImage' };
      if (id === './illustrations') return { __esModule: true, EmptyPhotoScene: 'EmptyPhotoScene' };
      if (id === '../utils/useRemoteImage') return { __esModule: true, getImageRequestUri: (u) => u };
      if (id === '../utils/discoveryPresentation') {
        return { __esModule: true, getProfilePhotos: (p) => p.gallery || [] };
      }
      if (id === '../utils/deviceTier') {
        return {
          __esModule: true,
          getMediaPerformanceConfig: () => ({
            carouselRenderRadius: 1,
            enableTopPhotoBlur: false,
            enableFooterPhotoBlur: androidTier === 'high',
            footerBlurRadius: androidTier === 'high' ? 24 : 0,
            neighborImagePriority: 'low',
          }),
        };
      }
      if (id === './LikesSkeleton') return { __esModule: true, SkeletonBox: 'SkeletonBox' };
      return { __esModule: true };
    });

    const expand = (node) => {
      if (!node) return null;
      if (Array.isArray(node)) return node.map(expand);
      if (typeof node !== 'object') return node;
      if (typeof node.type === 'function') {
        return expand(node.type(node.props));
      }
      return {
        ...node,
        props: {
          ...node.props,
          children: node.props?.children ? expand(node.props.children) : undefined,
        },
      };
    };

    const sixPhotos = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
    return expand(
      ReactMock.createElement(exports.default, {
        profile: { id: 'u1', gallery: sixPhotos },
        width: 390,
        height: 620,
        footerBlurHeight: 200,
      }),
    );
  };

  // On Android MID/LOW: 6 photos -> only 2 slides mounted at index 0 (0 and 1),
  // 1 CachedImage per mounted slide (total 2, down from 18!), 0 MaskedViews!
  const midTree = renderCarousel('mid');
  const midImages = collectNodes(midTree, (n) => n.type === 'CachedImage');
  const midMasks = collectNodes(midTree, (n) => n.type === 'MaskedView');
  assert.equal(midImages.length, 2, '6-photo Android MID carousel must render only 2 windowed images, not 18');
  assert.equal(midMasks.length, 0, 'Android MID carousel must use zero MaskedView offscreen buffers');
  assert.equal(midImages[0].props.priority, 'high');
  assert.equal(midImages[1].props.priority, 'low');

  // On Android HIGH (8GB+): still windowed (2 slides), NO top MaskedView, only active slide blurs footer (1 MaskedView total)
  const highTree = renderCarousel('high');
  const highImages = collectNodes(highTree, (n) => n.type === 'CachedImage');
  const highMasks = collectNodes(highTree, (n) => n.type === 'MaskedView');
  assert.equal(highMasks.length, 1, 'Android HIGH carousel blurs only active slide footer, never top or offscreen slides');
  assert.equal(highImages.length, 3, '2 main windowed slides + 1 active footer blur only');
});

test('Bottleneck #2: CachedImage uses a single lazy shared AppState hub (0 listeners when healthy, max 1 when failed)', () => {
  let appStateAddCount = 0;
  let appStateRemoveCount = 0;
  let activeListener = null;

  const instances = [];
  const createHookEnv = () => {
    let stateVal = 0;
    const refs = [];
    let refCursor = 0;
    const cleanups = [];
    let attempts = 0;
    return {
      render(CachedImage, source) {
        refCursor = 0;
        const ReactMock = {
          createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }),
          useState: (init) => {
            if (attempts === 0) stateVal = typeof init === 'function' ? init() : init;
            return [stateVal, (updater) => { stateVal = typeof updater === 'function' ? updater(stateVal) : updater; attempts += 1; }];
          },
          useRef: (init) => {
            if (refs[refCursor] === undefined) refs[refCursor] = { current: init };
            return refs[refCursor++];
          },
          useEffect: (fn) => {
            if (cleanups.length === 0) {
              const cleanup = fn();
              if (typeof cleanup === 'function') cleanups.push(cleanup);
            }
          },
        };
        return { ReactMock, attempts: () => attempts, unmount: () => cleanups.forEach((c) => c()) };
      },
    };
  };

  let currentReact = { createElement: () => null, useState: (i) => [i, () => {}], useRef: (i) => ({ current: i }), useEffect: () => {} };
  const reactProxy = new Proxy({}, {
    get: (_t, prop) => {
      if (prop === '__esModule') return true;
      if (prop === 'default') return reactProxy;
      return currentReact[prop];
    },
  });

  const mod = compileModule('src/components/CachedImage.js', (id) => {
    if (id === 'react') return reactProxy;
    if (id === 'react-native') {
      return {
        __esModule: true,
        AppState: {
          addEventListener: (_event, cb) => {
            appStateAddCount += 1;
            activeListener = cb;
            return {
              remove: () => {
                appStateRemoveCount += 1;
                if (activeListener === cb) activeListener = null;
              },
            };
          },
        },
      };
    }
    if (id === 'expo-image') return { __esModule: true, Image: 'ExpoImage' };
    if (id === 'expo-constants') return { __esModule: true, default: { expoConfig: { extra: {} } } };
    if (id === '../utils/useRemoteImage') return { __esModule: true, clearRemoteImageReferences: async () => {} };
    return { __esModule: true };
  });

  // Mount 40 CachedImage instances
  for (let i = 0; i < 40; i += 1) {
    const env = createHookEnv();
    const runner = env.render(mod.default, { uri: `https://example.test/${i}.jpg` });
    currentReact = runner.ReactMock;
    const outer = mod.default({ source: { uri: `https://example.test/${i}.jpg` } });
    const inner = outer.type(outer.props);
    instances.push({ inner, runner });
  }

  // Healthy state: 40 mounted images => 0 AppState listeners!
  assert.equal(appStateAddCount, 0, 'Healthy CachedImages must not register any AppState listener');
  assert.deepEqual({ ...mod.getCachedImageRetryHubStats() }, { pendingRetries: 0, hasAppStateListener: false });

  // 15 images fail => STILL strictly 1 shared AppState listener!
  for (let i = 0; i < 15; i += 1) {
    instances[i].inner.props.onError({});
  }
  assert.equal(appStateAddCount, 1, '15 failed images must share exactly 1 AppState listener');
  assert.deepEqual({ ...mod.getCachedImageRetryHubStats() }, { pendingRetries: 15, hasAppStateListener: true });

  // 5 images recover on retry -> still 10 pending, 1 listener
  for (let i = 0; i < 5; i += 1) {
    instances[i].inner.props.onLoad({ cacheType: 'network' });
  }
  assert.deepEqual({ ...mod.getCachedImageRetryHubStats() }, { pendingRetries: 10, hasAppStateListener: true });

  // App returns to active -> remaining 10 retry and shared listener unsubscribes automatically
  assert.ok(activeListener);
  activeListener('active');
  assert.equal(appStateRemoveCount, 1, 'Shared AppState listener must unsubscribe once queue drains');
  assert.deepEqual({ ...mod.getCachedImageRetryHubStats() }, { pendingRetries: 0, hasAppStateListener: false });

  // Clean up all timers/unmounts
  instances.forEach(({ runner }) => runner.unmount());
});

test('Bottleneck #3: dead .bak files removed, Firestore init is lazy on RUST_BACKEND, AppSync isolated, and ChatRoomScreen avoids JSON.stringify per row', () => {
  const screenFiles = fs.readdirSync(new URL('../src/screens', import.meta.url));
  assert.deepEqual(
    screenFiles.filter((name) => name.endsWith('.bak')),
    [],
    'Dead .bak files must be removed from src/screens',
  );

  // dbService lazy Firestore check on RUST_BACKEND
  let firestoreInitCalls = 0;
  const origBackend = process.env.EXPO_PUBLIC_BACKEND;
  process.env.EXPO_PUBLIC_BACKEND = 'rust';
  try {
    const dbService = compileModule('src/services/dbService.js', (id) => {
      if (id === 'firebase/app') return { initializeApp: () => ({}), getApp: () => ({}), getApps: () => [{}] };
      if (id === 'firebase/firestore') {
        return {
          initializeFirestore: () => { firestoreInitCalls += 1; return { __mockDb: true }; },
          getFirestore: () => { firestoreInitCalls += 1; return { __mockDb: true }; },
          setLogLevel: () => {},
        };
      }
      if (id === 'react-native') return { Platform: { select: (o) => o.android || o.default } };
      if (id === 'expo-constants') return { default: { expoConfig: { extra: {} } } };
      if (id === '../../google-services.json') {
        return {
          project_info: { project_id: 'p', project_number: '1' },
          client: [{ client_info: { mobilesdk_app_id: 'a', android_client_info: { package_name: 'com.campusmate.app' } }, api_key: [{ current_key: 'k' }] }],
        };
      }
      return {};
    });
    assert.equal(firestoreInitCalls, 0, 'RUST_BACKEND must not eagerly initialize firebase/firestore at module load');
    assert.equal(dbService.db, null);
    assert.ok(dbService.requireFirebase().db.__mockDb);
    assert.equal(firestoreInitCalls, 1, 'Lazy requireFirebase initializes Firestore only on demand');
  } finally {
    if (origBackend === undefined) delete process.env.EXPO_PUBLIC_BACKEND;
    else process.env.EXPO_PUBLIC_BACKEND = origBackend;
  }

  // AuthContext does not wake Firestore on RUST_BACKEND
  const authCtx = read('src/context/AuthContext.js');
  assert.match(authCtx, /import \{ getDb \} from '\.\.\/services\/dbService';/);
  assert.match(authCtx, /if \(!user\?\.id \|\| \(!RUST_BACKEND && !getDb\(\)\)\) return;/);

  // ProfilePhotosScreen no longer subscribes to monolithic useApp()
  const photosScreen = read('src/screens/ProfilePhotosScreen.js');
  assert.doesNotMatch(photosScreen, /\buseApp\(\)/);
  assert.match(photosScreen, /const \{ profile, user \} = useAppProfile\(\);/);

  // AppContext isolates sync state into AppSyncProvider and overlays into AppConsentHost / AppBlockingErrorView
  const appCtx = read('src/context/AppContext.js');
  assert.match(appCtx, /<AppSyncProvider>\s*<AppCoreProvider>/);
  assert.match(appCtx, /useAppSyncBridge\(\)/);
  assert.match(appCtx, /<AppConsentHost/);
  assert.match(appCtx, /<AppBlockingErrorView/);

  // ChatRoomScreen replaces 4x JSON.stringify per row with zero-allocation comparators
  const chatRoom = read('src/screens/ChatRoomScreen.js');
  const eqBlock = chatRoom.slice(
    chatRoom.indexOf('function areChatMessageItemPropsEqual'),
    chatRoom.indexOf('const createStyles'),
  );
  assert.doesNotMatch(eqBlock, /JSON\.stringify/, 'areChatMessageItemPropsEqual must not call JSON.stringify per row');
  assert.match(eqBlock, /sameStringArray/);
  assert.match(eqBlock, /sameShallowRecord/);
  assert.match(eqBlock, /sameReply/);
});

test('Bottleneck #4: Native Android module exposes ActivityManager RAM and low-RAM probe for deviceTier', () => {
  const kt = read('modules/system-navigation-bar/android/src/main/java/expo/modules/systemnavigationbar/SystemNavigationBarModule.kt');
  assert.match(kt, /Function\("getDeviceHardwareInfo"\)/);
  assert.match(kt, /ActivityManager\.MemoryInfo/);
  assert.match(kt, /"totalMemoryBytes"/);
  assert.match(kt, /"isLowRamDevice"/);
  assert.match(kt, /"cpuCores"/);
});

test('All relative imports in extracted performance modules resolve to existing files', async () => {
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = fileURLToPath(new URL('..', import.meta.url));
  const files = [
    'src/components/chat/chatRoomPrimitives.js',
    'src/components/chat/chatRoomStyles.js',
    'src/context/appContextHelpers.js',
    'src/context/AppSyncProvider.js',
    'src/components/AppBlockingErrorView.js',
    'src/context/AppContext.js',
    'src/context/AuthContext.js',
    'src/services/dbService.js',
    'src/screens/ChatRoomScreen.js',
    'src/screens/ProfilePhotosScreen.js',
    'src/components/ProfilePhotoCarousel.js',
    'src/components/CachedImage.js',
    'src/utils/deviceTier.js',
  ];
  const exts = ['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.json'];
  for (const relFile of files) {
    const absFile = path.join(root, relFile);
    const src = fs.readFileSync(absFile, 'utf8');
    for (const match of src.matchAll(/(?:from|require\()\s*['"](\.[^'"]+)['"]/g)) {
      const target = match[1];
      const base = path.resolve(path.dirname(absFile), target);
      const exists = exts.some((ext) => fs.existsSync(base + ext))
        || exts.some((ext) => fs.existsSync(path.join(base, 'index' + ext)));
      assert.ok(exists, `Broken relative import in ${relFile}: ${target}`);
    }
  }
});
