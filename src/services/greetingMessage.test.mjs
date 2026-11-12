import assert from 'node:assert/strict';
import test from 'node:test';
import { GREETING_MAX_LENGTH, createGreetingDraft, normalizeGreeting, takeGreetingFor } from './greetingMessage.mjs';

test('normalize collapses whitespace and trims', () => {
  assert.equal(normalizeGreeting('  สวัสดี\n\n  ครับ   😊 '), 'สวัสดี ครับ 😊');
});

test('normalize ignores non-string input', () => {
  assert.equal(normalizeGreeting(undefined), '');
  assert.equal(normalizeGreeting(42), '');
});

test('normalize caps length by code point so emoji and Thai are not split', () => {
  const text = normalizeGreeting('😊'.repeat(GREETING_MAX_LENGTH + 5));
  assert.equal(Array.from(text).length, GREETING_MAX_LENGTH);
  assert.equal(text, '😊'.repeat(GREETING_MAX_LENGTH));
});

test('empty greeting creates no draft', () => {
  assert.equal(createGreetingDraft('u1', '   '), null);
  assert.equal(createGreetingDraft('', 'hi'), null);
});

test('draft is consumed only by its own candidate', () => {
  const draft = createGreetingDraft('u1', 'hi');
  const other = takeGreetingFor(draft, 'u2');
  assert.equal(other.text, '');
  assert.equal(other.rest, draft);
  const mine = takeGreetingFor(other.rest, 'u1');
  assert.equal(mine.text, 'hi');
  assert.equal(mine.rest, null);
});

test('taking with no draft returns empty text', () => {
  assert.deepEqual(takeGreetingFor(null, 'u1'), { text: '', rest: null });
});