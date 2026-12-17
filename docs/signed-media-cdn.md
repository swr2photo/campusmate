# CampusMate Signed Media CDN & On-the-Fly Image Transformation (`cm-cdn-v1`)

CampusMate delivers R2 media through Cloudflare Workers using an Instagram-style signed URL protocol (`cm-cdn-v1`) with edge caching, hexadecimal expiration timestamps (`oe`), HMAC-SHA256 signatures (`oh`), and signed on-the-fly image transformations (`stp`, powered by Cloudflare Workers `IMAGES` binding).

## Architecture Overview

| Domain | Cloudflare Worker | R2 Bucket | Signed URL (`oe`/`oh`) | Image Transform (`stp` + `env.IMAGES`) |
| --- | --- | --- | --- | --- |
| `images.getcampusmate.app` | `campusmate-images-guard` (`images-guard-worker/`) | `campusmate-avatars` | Enforced (`403` when missing/invalid/expired) | WebP, AVIF, JPG, `auto`, width/height/fit/quality/dpr |
| `media.getcampusmate.app` | `campusmate-media` (`r2-worker/`) | `campusmate-chat-media` | Enforced (`403` on GET/HEAD) + upload/moderation tickets | Disabled (`400` on `stp=` — E2EE `.enc` ciphertext must stay untouched) |
| `photos.getcampusmate.app` | `campusmate-place-photos` (`places-worker/`) | `campusmate-public-images` | Enforced (`403` when missing/invalid/expired) | WebP, AVIF, JPG, `auto`, width/height/fit/quality/dpr |

## URL Structure

```text
https://images.getcampusmate.app/v/t1.avatar/users/<uid>/avatar.jpg?stp=dst-webp_w512_q82&ccb=1-0&efg=<base64url>&v=<rev>&oe=6942A100&oh=<64-hex-hmac-sha256>
```

- **Edge Domain**: Cloudflare Anycast automatically serves Thai users from the nearest PoP (e.g., `BKK`), exposed via `X-CampusMate-Edge`.
- **Path (`/v/<tier>/<object_key>`)**:
  - `t1.avatar` → `users/<uid>/avatar.<ext>`
  - `t1.gallery` → `profile_gallery/<uid>/<uuid>.<ext>`
  - `t2.chat` → `chat_media/<room>/<ts>_<uuid>.enc`
  - `t3.place` → `places/spot-<slug>/<sha256>[-320].webp`
- **Query Parameters**:
  - `stp` — Signed Transformation Policy: `dst-<webp|avif|jpg|auto>[_w<32..2048>][_h<32..2048>][_f<sd|cv|ct|cr|pd>][_q<35..95>][_dpr<1..3>]` (also accepts Instagram-style `e<35..95>` quality and `tt<n>` hints).
  - `ccb` — Cache Control Behavior (`1-0` edge cacheable, `1-1` short 5-minute TTL).
  - `efg` — Optional Base64URL-encoded JSON file guide metadata (signed inside `oh`).
  - `v` — Optional asset revision for overwritten avatars (preserved in both signature and cache key).
  - `oe` — Origin Expiration: uppercase hexadecimal Unix timestamp in seconds (e.g. `6942A100`).
  - `oh` — Origin Hash: lowercase 64-char hex HMAC-SHA256 verified with constant-time Web Crypto (`crypto.subtle.verify`).

## Canonical Signing String (`cm-cdn-v1`)

Identical across Cloudflare Workers (`cdn-signer.js`), Rust (`rust-backend/src/media_sign.rs`), and Node.js (`functions/mediaSigner.js`):

```text
cm-cdn-v1
<pathname>
stp=<stp_or_empty>
ccb=<ccb_or_empty>
efg=<efg_or_empty>
v=<v_or_empty>
oe=<UPPERCASE_HEX_EXP>
```

## Shared Edge Cache Without Token Fragmentation

1. Worker verifies `oe` (unexpired) and `oh` (valid HMAC-SHA256) first — invalid/expired/tampered requests return `403` with `Cache-Control: no-store, private`.
2. After verification, Worker strips `oe` and `oh` and computes the Cloudflare Edge Cache key solely from `(objectKey, resolvedFormat, width, height, fit, quality, dpr, v)`.
3. Different users holding distinct expiring signatures for the same image + transform share **one** cached transformed image at the edge (`X-CampusMate-Cache: HIT`), avoiding duplicate R2 reads and duplicate Cloudflare Images transformations.
4. Client `Cache-Control` is clamped to `private, max-age=<min(remaining_oe_ttl, policy_max_age)>`.

## Presets & Signing API

Authenticated clients can request fresh signed URLs or specific format/size variants via:
- **Rust Backend**: `POST /v1/media/sign` or `POST /v1/rpc/signMediaUrls` (outbound JSON responses are also auto-signed by `sign_media_responses` middleware, while inbound profile/identity writes strip signed params so DB storage stays canonical).
- **Firebase Cloud Functions**: Callable `signMediaUrls` (`asia-southeast1`).
- **Access Control**: Signing `chat_media/<room>/<file>.enc` requires verified active membership in `<room>` (direct conversation or `group-<partyId>`).

Built-in presets:
- `avatar_sm` → `dst-webp_w256_h256_fcv_q80`
- `avatar_md` → `dst-webp_w512_q82`
- `card` → `dst-webp_w720_q80`
- `full` → `dst-webp_w1080_q85`
- `place_thumb` → `dst-webp_w480_q78`
- `place_full` → `dst-webp_w1080_q82`
- `avif_card` → `dst-avif_w720_q75`
- `avif_full` → `dst-avif_w1080_q78`
- `jpg_full` → `dst-jpg_w1080_q85`
- `auto_card` → `dst-auto_w720_q80`

## Secrets Synchronization

All 3 Workers (`campusmate-images-guard`, `campusmate-media`, `campusmate-place-photos`), `rust-backend`, and Firebase Functions read `MEDIA_SIGNING_KEY` (falling back to `R2_UPLOAD_SIGNING_KEY` when `MEDIA_SIGNING_KEY` is unset). Never commit secrets to git; provision via Wrangler secrets / Fly.io secrets / Firebase Secret Manager.
