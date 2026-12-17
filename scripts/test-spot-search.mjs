import test from 'node:test';
import assert from 'node:assert/strict';
import {filterActivitySpots, spotUsageCount} from '../src/utils/spotSearch.mjs';
import {countByCategory} from '../src/components/activities/categories.js';

const spots = [
  {id:'near', name:'คาเฟ่ ใกล้', category:'cafe', distanceKm:0.1, usageCount30d:2},
  {id:'used', name:'สนามกีฬา ม.อ.', universityName:'มหาวิทยาลัยสงขลานครินทร์', category:'sports', distanceKm:2, usageCount30d:8},
  {id:'zero', name:'คาเฟ่ คะแนนสูง', category:'cafe', rating:5, isPopular:true, usageCount:999},
];
test('popular uses global 30-day counts, not distance, rating or arbitrary legacy flags', () => {
  assert.deepEqual(filterActivitySpots(spots, {category:'popular'}).map(s=>s.id), ['used','near']);
  assert.deepEqual(countByCategory(spots), {all:3,popular:2,canteen_and_market:2,sport:1});
  assert.deepEqual(spots.map(s=>s.id), ['near','used','zero']);
});
test('search works across university names and reordered words, within the selected category', () => {
  assert.deepEqual(filterActivitySpots(spots, {query:' สงขลา  กีฬา ', category:'popular'}).map(s=>s.id), ['used']);
  assert.deepEqual(filterActivitySpots(spots, {query:'สนามกีฬา', category:'cafe'}), []);
  assert.equal(filterActivitySpots(spots, {query:'คาเฟ่'}).length, 2);
});
test('empty or invalid counts never fabricate a popular ranking', () => {
  for (const count of [undefined, -1, 0, NaN, Infinity, '8', 1.5]) assert.equal(spotUsageCount({usageCount30d:count}), 0);
  assert.deepEqual(filterActivitySpots([spots[2]], {category:'popular'}), []);
});
test('ties use distance then name with deterministic order', () => {
  assert.deepEqual(filterActivitySpots([{id:'far',usageCount30d:2,distanceKm:2},spots[0]], {category:'popular'}).map(s=>s.id), ['near','far']);
});

test('highlightSegments marks every query word, merges touching runs and round-trips the text', async () => {
  const { highlightSegments } = await import('../src/utils/spotSearch.mjs');
  const name = 'สนามกีฬา ม.อ. Sport Hall';
  const parts = highlightSegments(name, ' กีฬา  sport ');
  assert.equal(parts.map(p => p.text).join(''), name);
  assert.deepEqual(parts.filter(p => p.match).map(p => p.text), ['กีฬา', 'Sport']);
  assert.deepEqual(highlightSegments('abcabc', 'bc ab'), [{ text: 'abcabc', match: true }]);
  assert.deepEqual(highlightSegments('ห้องสมุด', ''), [{ text: 'ห้องสมุด', match: false }]);
  assert.deepEqual(highlightSegments('', 'x'), []);
  assert.deepEqual(highlightSegments(null, 'x'), []);
});
