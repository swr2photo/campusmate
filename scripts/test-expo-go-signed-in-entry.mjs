import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(relPath) {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

test('expoGoRuntime detects only Expo store-client markers', () => {
  const source = read('src/utils/expoGoRuntime.js');
  assert.match(source, /appOwnership === 'expo'/);
  assert.match(source, /executionEnvironment === 'storeClient'/);
  assert.doesNotMatch(source, /__DEV__/);
});

test('HomeScreenEntry isolates SwiftUI home scene in Expo Go while installed builds retain it', () => {
  const source = read('src/screens/HomeScreenEntry.js');
  assert.match(source, /USE_EXPO_GO_HOME = isExpoGoRuntime\(\)/);
  assert.match(source, /campusmate-exact\/\.\/HomeScreen\.js/);
  assert.doesNotMatch(source, /__DEV__/);
});

test('iOS uses the native tabs layout; JS tabs stay on Android/web', () => {
  const source = read('app/(tabs)/_layout.ios.js');
  // Explicit .ios: the route context bundles this file for Android as well.
  assert.match(source, /from '\.\.\/\.\.\/src\/components\/NativeTabsLayout\.ios'/);
  assert.doesNotMatch(source, /JsTabsLayout/);
  assert.match(read('app/(tabs)/_layout.js'), /JsTabsLayout/);
});

test('Expo Go isolates only the Worklets launch scene while installed builds retain it', () => {
  const source = read('src/components/launch/LaunchOverlay.ios.js');
  assert.match(source, /staticLaunch = isExpoGoRuntime\(\)/);
  assert.match(source, /require\('\.\/ExpoGoLaunchBootstrap'\)/);
  assert.doesNotMatch(source, /import Overlay from/);
  assert.match(source, /campusmate-exact\/\.\/LaunchOverlay\.js/);
  assert.ok(fs.existsSync(path.join(root, 'src/components/launch/ExpoGoLaunchBootstrap.js')));
});

test('chat/meetup/discover load native platform screens in Expo Go', () => {
  assert.match(read('app/(tabs)/chat/index.ios.js'), /import ChatScreen from '.*ChatScreen\.ios'/);
  assert.match(read('app/(tabs)/meetup/index.ios.js'), /import MeetupScreen from '.*MeetupScreen\.ios'/);
  assert.match(read('app/(tabs)/discover/index.js'), /import LikesScreen from '.*LikesScreen'/);
  for (const route of ['chat/index.ios.js', 'meetup/index.ios.js', 'discover/index.js']) {
    assert.doesNotMatch(read(`app/(tabs)/${route}`), /isExpoGoRuntime|campusmate-exact/);
  }
});

test('metro resolves campusmate-exact without platform variants', () => {
  const source = read('metro.config.js');
  assert.match(source, /campusmate-exact\//);
  assert.match(source, /skip platform variants/);
});
