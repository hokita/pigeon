# Image upload for MCP clients: design

Status: draft, waiting for the owner's review. Open questions are listed at the end; nothing in
them is decided yet.

## Why

A daily "IT news" page built outside pigeon has an AI-generated hero illustration, a WebP file
that the page bundles as a local asset. When that page is saved to pigeon through the MCP, the
image is lost: a ui `Image` node only takes an `https` URL, and the MCP has no way to receive
image bytes. The goal is an upload path that stores an image and returns a stable `https` URL
that the existing `Image` node accepts and the pigeon frontend shows. The daily save can then
upload its hero WebP first and use the returned URL in its tree.

## How things work today (origin/main, 0b0928f)

- **MCP server:** `backend/src/mcp/server.ts`, mounted at `POST /mcp` in `backend/src/app.ts`.
  Streamable HTTP, stateless, on Cloud Run (`asia-northeast1`, `--allow-unauthenticated`,
  min 0 / max 2 instances, deployed by `.github/workflows/backend.yml` on `backend/**` changes).
  Clients authenticate with `Authorization: Bearer <PIGEON_MCP_TOKEN>`, checked by
  `middleware/apiToken.ts` before the body is read.
- **Tools:** `save_feed_item`, `delete_feed_item`, `get_ui_guide`. All share one in-memory rate
  limit of 120 calls per hour per instance.
- **Size limits:** `express.json({ limit: '512kb' })` on `/mcp` (base64 inflates by 4/3, so a
  tool argument can carry at most about 370 KB of image). Cloud Run itself accepts request
  bodies up to 32 MiB, so the 512 KB cap is pigeon's own. UI trees are capped at 200 KB, 400
  nodes and 30 images (`ui/limits.ts`).
- **Image node validation:** `ui/library.ts` checks `Image.src` with `checkImageUrl`
  (`backend/src/urls.ts`): `https` only, at most 2048 characters, no credentials, and the host
  must be a public domain name (no `localhost`, no IP literal, must contain a dot). There is no
  host allowlist. The frontend checks the same rule again (`generative-ui/safeUrl.ts`) and shows
  the alt text instead of a blocked image.
- **Frontend rendering:** `generative-ui/library.tsx` renders assistant-ui's `Image` straight
  from `src`. There is no image proxy. Hosting headers in `firebase.json`: CSP
  `img-src 'self' https: data:`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options:
  nosniff`. So any `https` image already loads; no CSP change is needed for any approach below.
- **Firebase/GCP today:** Firestore (rules deny everything; only the Admin SDK in the backend
  reads and writes) and Hosting. No Cloud Storage: no `storage` section in `firebase.json`, no
  `storage.rules`, and the README's one-time setup grants the runtime service account only
  `roles/datastore.user` and the Secret Manager accessor. The deploy service account has
  `run.admin`, `artifactregistry.writer`, `firebasehosting.admin`,
  `serviceusage.serviceUsageViewer`, `firebaserules.admin`, `datastore.indexAdmin`.
  `frontend.yml` deploys Hosting when `frontend/**`, `firebase.json` or `.firebaserc` change;
  `firestore-rules.yml` deploys rules and indexes when `firestore.rules`,
  `firestore.indexes.json` or `firebase.json` change.
- **Deleting items:** nothing is ever deleted for good. `delete_feed_item` and the item page move
  an item to `trash/{id}`, and it stays there until it is restored (owner, 2026-12-01). So an
  uploaded image must outlive a trashed item, or restoring would bring back a broken image.
- **Tests:** `mcp/server.test.ts` runs the real MCP client against the handler with the store
  mocked; `ui/validate.test.ts` and `urls.test.ts` cover the URL rules; `*.db.test.ts` run
  against the Firestore emulator (Java, CI only); `e2e/` runs Playwright against the emulators
  and already reroutes `https://*.example.com` images to a local PNG (`e2e/fixtures/auth.ts`).

## Goals

- An MCP client with the pigeon token can upload a PNG, JPEG or WebP and get back an `https`
  URL that passes `checkImageUrl` unchanged and renders in the item page.
- The URL is stable: the same bytes always give the same URL, and it keeps working for as long
  as any item (live or in the Trash) might use it.
- Uploading the same image twice stores it once.
- No new Google Cloud resources and no IAM changes, if the owner agrees with the recommended
  approach.

## Non-goals

- Fetching an image from a URL the client gives (pigeon does no outbound fetches today, and that
  would add SSRF risk).
- Resizing, re-encoding or thumbnails.
- An upload button in the web app.
- Changing what the `Image` node accepts (any public `https` host stays allowed).

## Anti-goals

- Image URLs that can be enumerated or guessed from nothing.
- Serving anything the browser could run as script (SVG, HTML) from a pigeon origin.
- Exposing the long-lived MCP token to a shell or a URL.

## Approaches considered

### Where the bytes live and who can read them

1. **Firebase Storage with download-token URLs.** The backend writes the object with the Admin
   SDK and sets a random `firebaseStorageDownloadTokens` value; the URL is
   `https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<path>?alt=media&token=<uuid>`.
   Unauthenticated but unguessable (the token is a random UUID), served by Google with no load
   on Cloud Run, and it already passes `checkImageUrl`. Costs: a default bucket must be created
   (Blaze is already on; new default buckets are `<project>.firebasestorage.app`, and the
   bucket's region is permanent; the no-cost tier only covers some US regions, so an
   `asia-northeast1` bucket is billed from the first byte, though at this volume it is a few yen
   a year), the runtime service account needs a Storage role on the bucket, `storage.rules` and
   a `storage` section in `firebase.json` should be added (deny all), the Storage emulator joins
   the test setup, and CI deploys rules for a new product.
2. **A public-read bucket path** (`https://storage.googleapis.com/<bucket>/images/<sha256>.webp`).
   Simplest URLs, but it needs `allUsers` read on the bucket. The usual role,
   `roles/storage.objectViewer`, includes `storage.objects.list`, which makes every image
   enumerable; avoiding that needs a legacy role and care forever. **Rejected:** a bigger and
   riskier IAM change than approach 1 for no gain.
3. **Bytes in Firestore, served by the pigeon backend (recommended).** Each image is one
   Firestore document `images/{sha256}` holding the bytes (Firestore allows up to 1 MiB per
   document). The backend serves `GET /images/<sha256>.<ext>` without auth, with
   `Cache-Control: public, max-age=31536000, immutable`. The name is the SHA-256 of the bytes,
   so it cannot be guessed without already having the exact image, and identical uploads dedupe
   for free. No new cloud resources: Firestore is already set up, the runtime service account
   already has `datastore.user`, and the deny-all rules already cover the new collections. Costs:
   images are capped below 1 MiB (proposed 800 KB, which covers a hero WebP comfortably), and an
   uncached view costs one Cloud Run request plus one Firestore read. Putting the route behind a
   Firebase Hosting rewrite (below) lets Hosting's CDN cache it, so repeat views don't reach
   Cloud Run at all.

   A variant, **3b, images only for the signed-in owner**, is possible: an `<img>` can't send
   the Firebase ID token, so the frontend would fetch each pigeon image with the token, show it
   through a `blob:` URL (CSP `img-src` gains `blob:`), and render pigeon images with a custom
   `Image` component. It makes images as private as items, at the cost of no CDN caching, more
   frontend code and a dependency on the API for every image. Not recommended now: see the
   privacy note and open question 2.

### How the bytes get from the client to pigeon

- **A. Base64 in a tool call** (`upload_image { contentType, data }`). One call, works for any
  MCP client, but the base64 travels inside the JSON-RPC body, so it is limited by the 512 KB
  `/mcp` cap (about 370 KB of image), and an LLM agent would have to write the whole base64
  string out as tokens, which is slow, expensive and error-prone beyond a few KB. Good for
  scripts that use an MCP SDK.
- **B. A one-time upload URL** (`create_image_upload { contentType }` returns a URL; the client
  PUTs the raw file to it). The bytes never pass through the model or the MCP body; an agent with
  a shell runs one `curl`. The URL carries a random single-use token that expires after 10
  minutes and is stored hashed, so the long-lived MCP token never reaches the shell. The PUT
  goes to the pigeon backend (not a GCS signed URL), so the backend checks the bytes before
  storing them, the same way for both A and B.

### Recommendation

**Approach 3 with both A and B**, sharing one `storeImage(bytes, declaredType)` core. B is the
path for files (the daily IT news hero); A is a small convenience for clients that can only make
MCP calls. If the owner confirms the caller can make an HTTP PUT, A can be dropped
(open question 1). Approach 1 is the fallback if the owner would rather keep binary data out of
Firestore or expects images near or above 1 MiB (open question 7).

## Design (approach 3, A + B)

### MCP tools

- `create_image_upload { contentType: 'image/png' | 'image/jpeg' | 'image/webp' }` returns
  `{ uploadUrl, method: 'PUT', headers: { 'Content-Type': contentType }, maxBytes, expiresAt }`.
  `uploadUrl` is `<origin of the MCP request>/uploads/<token>`; the origin comes from the
  request's Host and `X-Forwarded-Proto` (so it is the backend URL the client already uses).
  Counts against the shared MCP rate limit.
- `upload_image { contentType, data }` (base64, at most the base64 length of `maxBytes`) stores
  the image directly and returns the same result as the PUT.
- Result (PUT response body and `upload_image`):
  `{ url, sha256, contentType, bytes, status: 'created' | 'unchanged' }`.
- Server instructions and the UI guide gain one line: to show an image you have as a file,
  upload it with `create_image_upload` (or `upload_image` for small images) and use the
  returned `url` as the `Image` node's `src`, unchanged.

### Upload endpoint

- `PUT /uploads/:token`, raw body (`express.raw`, limit `maxBytes` + a little), no MCP token.
  The token is 32 random bytes, base64url; Firestore stores only its SHA-256 in
  `imageUploads/{hash}` with `contentType` and `expiresAt`.
- The token is consumed in a transaction before the body is checked, so it works exactly once,
  even when the upload fails; the error says to call `create_image_upload` again. Unknown,
  used or expired token: `404`, with no detail about which.
- Expired tokens are deleted when a new one is created (a small query on `expiresAt`), so the
  collection stays tiny without a Firestore TTL policy.

### Checks on the bytes (`backend/src/images/`)

- Non-empty and at most `maxBytes` (proposed 800,000; open question 4). Too big: `413` / tool
  error.
- The type is sniffed from magic bytes, not trusted: PNG (`89 50 4E 47 0D 0A 1A 0A`), JPEG
  (`FF D8 FF`), WebP (`RIFF` + 4 bytes + `WEBP`). Anything else, including SVG, GIF, AVIF and
  HEIC, is rejected (`415`). SVG is rejected on purpose: opened directly it runs script on the
  serving origin. The sniffed type must equal the declared `contentType` (the token's type for
  the PUT); a mismatch is rejected rather than silently corrected, so a client bug shows up.
- The id is the hex SHA-256 of the bytes; the extension follows the sniffed type (`png`, `jpg`,
  `webp`).
- No decoding or pixel-size check (no new dependency). A huge-dimension image is still at most
  800 KB on the wire; this is noted as a known limitation.

### Storage

- `images/{sha256}`: `{ data: Bytes, contentType, bytes, createdAt }`. Saved with `create`
  semantics: if the doc exists, the result is `unchanged` and nothing is written.
- Nothing else references images; items keep using plain URLs in their trees.

### Serving

- `GET /images/:file` where `:file` must match `^[0-9a-f]{64}\.(png|jpg|webp)$` (anything else is
  `404` without touching Firestore), and the extension must match the stored type.
- Headers: the stored `Content-Type`, `Cache-Control: public, max-age=31536000, immutable`,
  `ETag` (the hash), `X-Content-Type-Options: nosniff`,
  `Content-Security-Policy: default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy:
  cross-origin`. `404`s get `Cache-Control: public, max-age=60` so a CDN doesn't keep a miss for
  Hosting's default 10 minutes.
- **Public URL host (open question 3).** Recommended: `https://<frontend host>/images/<file>`
  through a Firebase Hosting rewrite in `firebase.json`
  (`{ "source": "/images/**", "run": { "serviceId": "pigeon-backend", "region":
  "asia-northeast1" } }`, placed before the SPA `**` rewrite). The URL then lives on the app's own
  domain, survives a backend rename or move, and is cached by Hosting's CDN. The backend builds
  URLs from `IMAGE_BASE_URL`, defaulting to `FRONTEND_URL`, so production needs no new
  setting. The alternative is the backend's own `run.app` URL: no `firebase.json` change, but the
  stored URLs then depend on the Cloud Run service's name and region forever.
- Locally the frontend runs on `http://localhost`, which `checkImageUrl` rejects, so a local
  upload's URL can't be used in a tree. e2e sets `IMAGE_BASE_URL` to a fake `https` host and
  reroutes that host to the backend in Playwright, which tests the whole path without loosening
  the URL rule.

### Validation and frontend

- No change to `checkImageUrl` or `safeImageUrl`: the new URLs are ordinary public `https` URLs.
  Unit tests pin that a `https://<frontend host>/images/<sha>.webp` URL passes both.
- No CSP change: `img-src 'self' https:` already covers both the same-origin and the `run.app`
  form.

### Privacy, said plainly

- Image URLs are **unauthenticated capability URLs**: anyone who has the URL can load the image,
  without signing in. They are not guessable or enumerable (a 256-bit content hash; there is no
  listing endpoint), but someone who already has the exact same file can compute its URL and
  confirm it is stored in pigeon.
- A URL can leak wherever it is copied: the MCP client's conversation logs, the item JSON (which
  is itself private), screenshots. `Referrer-Policy: no-referrer` keeps it out of Referer headers.
- Moving an item to the Trash, or replacing its tree, does not revoke the image URL.
- This exposes only the image itself, never the item, its text or other images. For a news hero
  illustration that is low risk; for private screenshots it would not be, which is why variant 3b
  is listed (open question 2).

### Lifecycle

- Images are kept forever, like trashed items. That is required for Restore to bring back a
  working page, and the volume is tiny (one hero a day at a few hundred KB is about 100 MB a
  year).
- Orphans (uploaded but never used, or dropped by a re-save) are accepted for now. A later
  cleanup could list image hashes referenced by `items` and `trash` trees and delete the rest
  after a grace period; it is out of scope (open question 5).

### Cost

- Firestore storage and writes: negligible (about 100 MB a year). Reads: one per uncached view,
  far inside the free daily quota.
- Hosting CDN egress for repeat views; Cloud Run only for the first view per edge. The owner's
  ¥100 budget alert is unlikely to notice.

### Abuse limits

- Uploads need the MCP token (directly, or through a token minted with it), and minting counts
  against the 120 calls per hour limit.
- `GET /images` is public. Malformed names never reach Firestore; misses are cached for 60 s at
  the CDN; Cloud Run's max of 2 instances caps the worst case.

## Changes outside the code that need the owner's explicit OK

None of these are done by the implementer; each is listed for approval.

**Recommended approach (3):**

1. `firebase.json`: add the `/images/**` → Cloud Run `pigeon-backend` rewrite. It is a repo
   change, but merging it makes `frontend.yml` deploy a new Hosting config that routes a path of
   the public site to Cloud Run. The deploy service account already has `run.admin`, which
   covers the service lookup the Firebase CLI does for run rewrites; no IAM change is expected.
   If the first deploy fails on permissions, that is a stop-and-ask, not something to fix
   silently. (Only if the owner picks the `run.app` host instead, this item disappears.)
2. New Firestore collections `images` and `imageUploads`: no rules change (deny-all already
   covers them) and no composite index (single-field queries only).
3. No GCP resource, API or IAM change.

**Only if the owner picks approach 1 (Firebase Storage) instead:**

1. Create the default Storage bucket (choose its region; permanent).
2. Enable the Cloud Storage for Firebase API if it isn't on.
3. Grant the Cloud Run runtime service account `roles/storage.objectAdmin` (or
   `objectCreator` + `objectViewer`) on that bucket only.
4. Add `storage.rules` (deny all) and a `storage` section to `firebase.json`, and let a workflow
   deploy them (the deploy service account may need a Storage role to read the bucket).
5. CORS on the bucket: not needed for `<img>`.

## How the daily IT news save would call it

The caller lives outside this repo and is not changed here. With approach 3:

1. `create_image_upload { "contentType": "image/webp" }` → `{ "uploadUrl": "https://…/uploads/<token>", … }`
2. `curl -sS --fail -X PUT -H 'Content-Type: image/webp' --data-binary @hero.webp "<uploadUrl>"`
   → `{ "url": "https://<frontend host>/images/<sha256>.webp", "status": "created", … }`
3. `save_feed_item` with the tree's first node
   `{ "_type": "Image", "src": "<url>", "alt": "<short description of the illustration>" }`.

Re-running the same day with the same file returns the same `url` with `status: "unchanged"`.
A client without a shell or HTTP access would instead call
`upload_image { "contentType": "image/webp", "data": "<base64>" }` (images up to about 370 KB
under the current body cap).

## Left to the builder

- How the MCP handler learns the request origin (build the handler per request, or
  AsyncLocalStorage); tests pin that `uploadUrl` starts with the origin the client called.
- Exact error wording, kept in the style of the existing tool errors.
- README updates (tools, limits, decisions, known limitations).

## Open questions for the owner

1. **Who uploads?** Is the daily IT news caller Muse, Claude Code, or a script, and can it run an
   HTTP PUT (for example `curl`)? This decides whether both transports ship or only one.
2. **Is an unauthenticated (but unguessable) image URL acceptable,** or must images be visible
   only to the signed-in owner (variant 3b)?
3. **URL host:** the frontend domain through a Hosting rewrite (recommended), or the backend's
   `run.app` URL (no `firebase.json` change)?
4. **Size and types:** an 800 KB cap and PNG/JPEG/WebP only? Should GIF or AVIF be allowed?
5. **Orphans:** keep every uploaded image forever (recommended for now), or plan a cleanup?
6. **OK to deploy the `firebase.json` rewrite** through the normal `frontend.yml` run on merge?
7. **Firestore or Firebase Storage** for the bytes: is storing images in Firestore fine, or would
   the owner rather create a Storage bucket (approach 1, needs the cloud changes listed above)?
