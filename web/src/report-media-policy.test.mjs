import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {reportMediaSource} from './report-media-policy.mjs';
test('does not attempt to render ciphertext including Storage encoded paths',()=>{
  assert.equal(reportMediaSource('https://pub-50c04ae03d1b4222b7402a2b1ff02c62.r2.dev/chat_media/image.enc?token=abc').state,'encrypted');
  assert.equal(reportMediaSource('https://firebasestorage.googleapis.com/v0/b/bucket/o/chat%2Fimage%2Eenc?alt=media').state,'encrypted');
});
test('renders supported image without altering signed query strings',()=>{
  const url='https://firebasestorage.googleapis.com/v0/b/bucket/o/chat%2Fimage.jpg?alt=media&token=abc';
  assert.deepEqual(reportMediaSource(url),{state:'image',url});
});
test('rejects untrusted URLs, injected schemes and unsupported media',()=>{
  for(const url of ['javascript:alert(1)','file:///tmp/image.jpg','data:image/svg+xml;base64,aaaa','https://evil.example/image.jpg','https://x@y@storage.googleapis.com/file.jpg','https://storage.googleapis.com:8443/file.jpg'])assert.notEqual(reportMediaSource(url).state,'image');
  assert.equal(reportMediaSource('https://storage.googleapis.com/video.mp4').state,'not-image');
});

test('allows the production profile CDN in the renderer and Hosting image policy', () => {
  const backend = readFileSync(new URL('../../rust-backend/fly.toml', import.meta.url), 'utf8');
  const origin = backend.match(/^\s*PROFILE_MEDIA_ORIGIN\s*=\s*"([^"]+)"/m)?.[1];
  assert.ok(origin);
  const url = `${origin}/profile_gallery/example/22d8f775-30f7-43e0-90be-56ecf1e711a9.jpg?v=7`;
  assert.deepEqual(reportMediaSource(url), { state: 'image', url });
  assert.equal(reportMediaSource(url.replace('getcampusmate.app', 'getcampusmate.app.example.com')).state, 'unsupported');
  const { hosting } = JSON.parse(readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8'));
  const hostingConfigs = Array.isArray(hosting) ? hosting : [hosting];
  for (const target of hostingConfigs) {
    const policy = target.headers?.find(rule => rule.source === '**')?.headers?.find(header => header.key === 'Content-Security-Policy')?.value;
    assert.ok(policy?.split(';').find(directive => directive.trim().startsWith('img-src '))?.trim().split(/\s+/).includes(origin));
  }
});
