import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { selectCampusTab } from '../src/utils/campusTabNavigation.js';
const require = createRequire(import.meta.url);
const { TabRouter } = require('../node_modules/expo-router/build/react-navigation/routers/TabRouter.js');
const chatState = { key: 'chat-stack', index: 1, routes: [{ name: 'index', key: 'list' }, { name: 'room', key: 'room', params: { id: 'test-room' } }] };
const initial = { key: 'tabs', type: 'tab', index: 0, routeNames: ['home', 'discover', 'chat', 'meetup', 'me'],
  routes: ['home', 'discover', 'chat', 'meetup', 'me'].map(name => ({ name, key: name, ...(name === 'chat' ? { state: chatState } : {}) })) };
test('switching to chat and away preserves the nested stack using the installed Router', () => {
  const router = TabRouter({ initialRouteName: 'home', backBehavior: 'history' });
  let state = initial;
  const navigation = { emit: () => ({ defaultPrevented: false }), dispatch: action => {
    assert.equal(action.target, 'tabs');
    const result = router.getStateForAction(state, action, { routeGetIdList: {}, routeParamList: {} });
    state = result?.state || result || state;
  } };
  for (const tab of ['chat', 'me', 'chat']) {
    selectCampusTab(state, navigation, tab);
    assert.equal(state.routes[state.index].name, tab);
    assert.deepEqual(state.routes.find(r => r.name === 'chat').state, chatState);
  }
  const backResult = router.getStateForAction(state, { type: 'GO_BACK' }, { routeGetIdList: {}, routeParamList: {} });
  state = backResult?.state || backResult || state;
  assert.equal(state.routes[state.index].name, 'me');
});
test('cancelled and selected-tab presses emit but do not navigate; unknown tabs are ignored', () => {
  const events = [], actions = [];
  const navigation = { emit: event => { events.push(event); return { defaultPrevented: true }; }, dispatch: a => actions.push(a) };
  selectCampusTab(initial, navigation, 'chat');
  selectCampusTab(initial, navigation, 'home');
  selectCampusTab(initial, navigation, 'unknown');
  assert.equal(events.length, 2); assert.equal(actions.length, 0);
  assert.deepEqual(events[0], { type: 'tabPress', target: 'chat', canPreventDefault: true });
});
test('reselecting the focused tab emits tabPress for nested pop-to-top listeners', () => {
  let events = 0;
  selectCampusTab(initial, { emit: () => { events++; return { defaultPrevented: false }; }, dispatch: () => assert.fail('unexpected navigation') }, 'home');
  assert.equal(events, 1);
});
test('Expo Go never attempts to load an unavailable native view', () => {
  const babel = require('@babel/core'), pr = createRequire(require.resolve('babel-preset-expo'));
  const code = babel.transformSync(readFileSync('modules/campus-tab-bar/index.ios.js', 'utf8'), {
    configFile: false, babelrc: false, plugins: [pr('@babel/plugin-transform-modules-commonjs')],
  }).code;
  for (const available of [false, true]) {
    let loads = 0;
    const module = { exports: {} };
    vm.runInNewContext(code, { module, exports: module.exports, require: () => ({
      requireOptionalNativeModule: () => available ? { isSupported: () => true } : null,
      requireNativeView: () => { loads++; return 'UIKitView'; },
    }) });
    assert.equal(loads, available ? 1 : 0);
    assert.equal(module.exports.default, available ? 'UIKitView' : null);
  }
});
test('UIKit module avoids KVC, full-image decoding and SwiftUI/view-shot dependencies', () => {
  const swift = readFileSync('modules/campus-tab-bar/ios/CampusTabBarView.swift', 'utf8');
  const module = readFileSync('modules/campus-tab-bar/ios/CampusTabBarModule.swift', 'utf8');
  assert.doesNotMatch(swift + module, /value\(forKey:|UIImage\(data:|import SwiftUI|ExpoUI|view-shot/);
  assert.match(swift, /CGImageSourceCreateThumbnailAtIndex/);
  assert.match(swift, /generation == requestGeneration/);
  assert.match(swift, /URLSessionConfiguration.ephemeral/);
  assert.match(swift, /setAvatarImage\(nil\)/);
});
test('CampusUIKitTabBar provides safe fallback on non-iOS/mocked environments', () => {
  const jsModule = require('../src/components/CampusUIKitTabBar.js');
  assert.equal(jsModule.isCampusUIKitTabBarAvailable, false);
  assert.equal(jsModule.default(), null);
});
