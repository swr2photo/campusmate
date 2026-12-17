// Run: node --test scripts/test-place-change-motion.mjs
// Changing an appointment's place must not bounce: no springified entrances
// keyed to the place, no under-damped springs, and Reduce Motion respected.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const PICKER = 'src/components/AppointmentPlacePicker.js';
const COMPOSER = 'src/components/meetup/MeetupComposer.js';
const CHIPS = 'src/components/activities/ActivityCategoryChips.js';

test('the calm spring is critically damped and short', () => {
  const motion = read('src/components/activities/motion.js');
  const config = motion.match(/export const CALM_SPRING = (\{[^}]*\});/);
  assert.ok(config, 'CALM_SPRING is exported');
  const value = vm.runInNewContext(`(${config[1]})`);
  assert.ok(value.dampingRatio >= 1, 'no overshoot');
  assert.ok(value.duration <= 320, 'settles quickly');
});

test('place picker: the confirm bar is not re-sprung for every place', () => {
  const source = read(PICKER);
  assert.doesNotMatch(source, /springify|SlideInDown/);
  const bar = source.slice(source.indexOf('{selection ? ('), source.indexOf('styles.bottom'));
  assert.doesNotMatch(bar, /key=\{selection\.id\}/, 'bar container is not keyed by the place');
  assert.match(source, /key=\{selection\.id\} style=\{styles\.selectedRow\}/, 'only the row crossfades');
  assert.match(source, /reduceMotion \? 0 : CAMERA_MS/);
});

test('composer: place card, mascot and chips use calm motion', () => {
  const source = read(COMPOSER);
  assert.doesNotMatch(source, /springify|motion\.spring\.bouncy/);
  assert.match(source, /<View style=\{\[styles\.place,/, 'place card stays mounted when the place changes');
  assert.match(source, /withSpring\(1, CALM_SPRING\)/);
});

test('category chips glide without overshoot', () => {
  const source = read(CHIPS);
  assert.doesNotMatch(source, /motion\.spring\.(snappy|bouncy)/);
  assert.match(source, /withSpring\(layout\.x, CALM_SPRING\)/);
});

test('every entrance in these files is skipped with Reduce Motion', () => {
  for (const file of [PICKER, COMPOSER]) {
    for (const match of read(file).matchAll(/entering=\{([^}]*)\}/g)) {
      assert.match(match[1], /reduceMotion/, `${file}: ${match[0]}`);
    }
  }
});

test('list rows round only the outer corners of their group', () => {
  const source = read('src/components/activities/PlaceListRow.js');
  const fn = source.match(/export function rowPosition[\s\S]*?\n\}/)[0].replace('export ', '');
  const rowPosition = vm.runInNewContext(`${fn}; rowPosition`);
  assert.deepEqual([0, 1, 2].map((i) => rowPosition(i, 3)), ['first', 'middle', 'last']);
  assert.equal(rowPosition(0, 1), 'single');
  assert.deepEqual([0, 1].map((i) => rowPosition(i, 2)), ['first', 'last']);
});

test('place picker: the category row keeps its height instead of growing into the panel', () => {
  const source = read(PICKER);
  assert.match(source, /horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator=\{false\} style=\{styles\.filterScroll\}/);
  assert.match(source, /filterScroll: \{ flexGrow: 0, flexShrink: 0 \}/);
});

test('place picker: bottom sheet can be dragged up and down with CALM_SPRING', () => {
  const source = read(PICKER);
  assert.match(source, /PanResponder\.create/);
  assert.match(source, /\.\.\.sheetPanResponder\.panHandlers/);
  assert.match(source, /withSpring\(target, CALM_SPRING\)/);
  assert.match(source, /nestedScrollEnabled/);
});
