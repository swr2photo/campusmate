import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDisplayPath, suggestRouteForPath } from './not-found-routes.mjs';

test('suggestRouteForPath suggests /app for single-char typo /appd and nested /app/* paths', () => {
  assert.equal(suggestRouteForPath('/appd')?.path, '/app');
  assert.equal(suggestRouteForPath('/apps')?.path, '/app');
  assert.equal(suggestRouteForPath('/app/chat')?.path, '/app');
  assert.equal(suggestRouteForPath('/login')?.path, '/app');
});

test('suggestRouteForPath suggests legal, promo, and account routes for typos and aliases', () => {
  assert.equal(suggestRouteForPath('/privcy')?.path, '/privacy');
  assert.equal(suggestRouteForPath('/privacy-policy')?.path, '/privacy');
  assert.equal(suggestRouteForPath('/trms')?.path, '/terms');
  assert.equal(suggestRouteForPath('/prmo')?.path, '/promo');
  assert.equal(suggestRouteForPath('/forgot-password')?.path, '/reset');
  assert.equal(suggestRouteForPath('/verify')?.path, '/email-verified');
});

test('suggestRouteForPath returns null for unrelated paths and never exposes /admin', () => {
  assert.equal(suggestRouteForPath('/completely-unknown-xyz-123'), null);
  assert.equal(suggestRouteForPath('/admn'), null);
  assert.equal(suggestRouteForPath('/admin-panel'), null);
});

test('formatDisplayPath removes query strings and truncates long paths safely', () => {
  assert.equal(formatDisplayPath('/appd?token=secret#hash'), '/appd');
  const longPath = `/${'a'.repeat(100)}`;
  assert.equal(formatDisplayPath(longPath, 32).length, 32);
  assert.ok(formatDisplayPath(longPath, 32).endsWith('…'));
});
