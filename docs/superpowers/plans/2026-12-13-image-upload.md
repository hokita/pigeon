# Image Upload Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An MCP client with the pigeon token can upload a PNG, JPEG or WebP and get back a stable `https` URL that a ui `Image` node accepts and the frontend renders.

**Architecture:** Image bytes are stored in Firestore as `images/{sha256}` and served publicly by the backend at `GET /images/<sha256>.<ext>`, reached through a Firebase Hosting rewrite on the frontend domain. Clients upload either with `upload_image` (base64 in the tool call) or with `create_image_upload`, which returns a single-use `PUT /uploads/<token>` URL for the raw file. Both paths share one checker (size, magic-byte sniffing, declared type) and one store.

**Tech Stack:** Express 5 + firebase-admin Firestore, `@modelcontextprotocol/server` + zod, Vitest (+ Firestore emulator for `*.db.test.ts`), supertest, Playwright against the emulators.

**Spec:** `docs/superpowers/specs/2026-12-13-image-upload-design.md`

This plan assumes the spec's recommendations. If the owner's answers to the spec's open questions differ, update the plan before Task 1 (for example: only one transport → drop Task 6's other tool or Task 5; `run.app` host → drop the rewrite in Task 8 and default `IMAGE_BASE_URL` to the backend origin).

## Global Constraints

- Red/green TDD for every task: failing test, run it red, minimal code, run it green, commit.
- No code comments. No `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, or rule changes; fix the code.
- No new dependencies (`node:crypto` for hashes and tokens; `express.raw` for the PUT body).
- Allowed types: `image/png`, `image/jpeg`, `image/webp` only, sniffed from magic bytes; the sniffed type must equal the declared one. SVG, GIF, AVIF, HEIC rejected.
- `MAX_IMAGE_BYTES = 800_000`. Upload token: 32 random bytes, base64url, stored as its SHA-256 hex, expires after 10 minutes, single use.
- Image id: lowercase hex SHA-256 of the bytes; extension `png` / `jpg` / `webp`; URL `${IMAGE_BASE_URL}/images/<sha256>.<ext>`, `IMAGE_BASE_URL` defaulting to `FRONTEND_URL`.
- Serving headers: `Content-Type` (stored), `Cache-Control: public, max-age=31536000, immutable`, `ETag: "<sha256>"`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy: cross-origin`. 404: `Cache-Control: public, max-age=60`.
- No change to `checkImageUrl` / `safeImageUrl` and no CSP change.
- No gcloud/firebase command that changes cloud resources. The `firebase.json` rewrite is committed only; it deploys when the owner merges.
- Never commit project IDs, bucket names, emails, tokens, local paths or item data. Tests use fixtures and `example.com` hosts.
- Java isn't installed locally: `*.db.test.ts` and e2e run in CI only; say so in the PR.
- Copy (tool and HTTP errors): `Unsupported image type: send PNG, JPEG or WebP`, `Image type does not match contentType (got <sniffed>)`, `Image too large (max 800000 bytes)`, `Image is empty`, `Upload link is invalid, used or expired; call create_image_upload again`.

## Review Focus

- A PUT with a valid token but a bad body (SVG, too big, type mismatch): rejected, the token is spent, and a second PUT with that token is `404` (Task 5).
- The same bytes uploaded twice, once by `upload_image` and once by PUT: one doc, same URL, second result `unchanged` (Tasks 3, 6).
- `GET /images/<sha>.png` for an image stored as WebP, or an upper-case hash: `404`, never the bytes under the wrong type (Task 4).
- A WebP-looking file cut short (`RIFF` but under 12 bytes) or `RIFF….AVI `: rejected, no crash (Task 1).
- `upload_image` with invalid base64 (spaces, `data:` prefix): a clear tool error, nothing stored (Task 6).

---

### Task 0: Rebase and baseline

- [ ] **Step 1:** After the owner approves, `git fetch origin && git rebase origin/main` (PR #27 has probably merged; resolve conflicts keeping both sides, most likely in `README.md`).
- [ ] **Step 2:** `npm ci` in `backend/`, `frontend/`, `e2e/`. Then in `backend/` and `frontend/`: `npm test && npm run lint && npm run format:check && npx tsc --noEmit`. Expected: all green before any change.

### Task 1: Check image bytes

**Files:**
- Create: `backend/src/images/check.ts`
- Test: `backend/src/images/check.test.ts`

**Interfaces:**
- Produces:
  - `export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const`; `export type ImageType = (typeof IMAGE_TYPES)[number]`
  - `export const MAX_IMAGE_BYTES = 800_000`
  - `export function sniffImageType(bytes: Uint8Array): ImageType | null`
  - `export function extensionFor(type: ImageType): 'png' | 'jpg' | 'webp'`
  - `export type CheckedImage = { sha256: string; contentType: ImageType; ext: 'png' | 'jpg' | 'webp'; bytes: Buffer }`
  - `export type ImageCheckError = { code: 'empty' | 'too_large' | 'unsupported' | 'mismatch'; message: string }`
  - `export function checkImage(bytes: Buffer, declared: ImageType): { ok: true; image: CheckedImage } | { ok: false; error: ImageCheckError }`

- [ ] **Step 1: Write the failing tests** (build byte fixtures inline with `Buffer.from([...])`)
  - `sniffImageType`: PNG signature → `'image/png'`; `FF D8 FF E0` → `'image/jpeg'`; `RIFF` + 4 bytes + `WEBP` → `'image/webp'`; `RIFF` + 4 bytes + `AVI ` → `null`; `RIFF` with 8 bytes total → `null`; `<svg xmlns=…>` → `null`; `GIF89a` → `null`; empty → `null`.
  - `checkImage`: empty → `{ code: 'empty', message: 'Image is empty' }`; `MAX_IMAGE_BYTES + 1` bytes starting with the PNG signature → `too_large` with `'Image too large (max 800000 bytes)'`; SVG declared `image/png` → `unsupported`; PNG bytes declared `image/webp` → `mismatch` with `'Image type does not match contentType (got image/png)'`; valid WebP → `ok`, `ext: 'webp'`, `sha256` equals `createHash('sha256').update(bytes).digest('hex')` and matches `/^[0-9a-f]{64}$/`; JPEG → `ext: 'jpg'`.
- [ ] **Step 2:** `cd backend && npx vitest run src/images/check.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement in `backend/src/images/check.ts`. Size check before sniffing.
- [ ] **Step 4:** Same command. Expected: PASS.
- [ ] **Step 5:** `git add backend/src/images/check*.ts && git commit -m "feat(backend): check uploaded image bytes"`

### Task 2: Image URLs

**Files:**
- Create: `backend/src/images/url.ts`
- Test: `backend/src/images/url.test.ts`

**Interfaces:**
- Consumes: `CheckedImage['ext']` (Task 1); `checkImageUrl` from `backend/src/urls.ts`.
- Produces:
  - `export function imageUrl(base: string, sha256: string, ext: string): string` → `` `${base.replace(/\/+$/, '')}/images/${sha256}.${ext}` ``
  - `export const IMAGE_FILE = /^([0-9a-f]{64})\.(png|jpg|webp)$/`

- [ ] **Step 1: Write the failing tests:** `imageUrl('https://pigeon.example.com/', 'a'.repeat(64), 'webp')` equals `https://pigeon.example.com/images/${'a'.repeat(64)}.webp`; `checkImageUrl` of that URL is `null`; `IMAGE_FILE` matches `${'a'.repeat(64)}.jpg` and rejects `${'A'.repeat(64)}.jpg`, `${'a'.repeat(63)}.jpg`, `${'a'.repeat(64)}.svg`, `${'a'.repeat(64)}.webp.png`.
- [ ] **Step 2:** `npx vitest run src/images/url.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Expected: PASS. Also add to `frontend/src/generative-ui/safeUrl.test.ts` one case: `safeImageUrl('https://pigeon.example.com/images/' + 'a'.repeat(64) + '.webp')` returns the URL; `cd frontend && npx vitest run src/generative-ui/safeUrl.test.ts` passes (no frontend code change).
- [ ] **Step 5:** Commit `feat(backend): build image URLs`.

### Task 3: Store and read images in Firestore

**Files:**
- Create: `backend/src/images/store.ts`
- Test: `backend/src/images/store.db.test.ts`

**Interfaces:**
- Consumes: `CheckedImage`, `ImageType` (Task 1).
- Produces:
  - `export async function saveImage(image: CheckedImage, now?: Date): Promise<'created' | 'unchanged'>` — `images/{sha256}` = `{ data: Buffer, contentType, bytes: number, createdAt: Timestamp }` with `create()`; an `ALREADY_EXISTS` error (gRPC code 6) means `'unchanged'`.
  - `export async function readImage(sha256: string): Promise<{ data: Buffer; contentType: ImageType } | null>`

- [ ] **Step 1: Write the failing tests:** first `saveImage` → `'created'`, second with the same image → `'unchanged'` and `createdAt` unchanged; `readImage(sha)` returns equal bytes and the type; `readImage('f'.repeat(64))` → `null`.
- [ ] **Step 2:** `npm run test:db -- src/images/store.db.test.ts` needs Java: not runnable locally. Run `npx tsc --noEmit` and expect it to fail (module missing); the red/green run of this file happens in CI. Record that in the PR.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npx tsc --noEmit && npm run lint` pass.
- [ ] **Step 5:** Commit `feat(backend): store images in Firestore`.

### Task 4: Serve images

**Files:**
- Create: `backend/src/routes/images.ts`
- Test: `backend/src/routes/images.test.ts` (supertest; `vi.mock('../images/store.js')`)

**Interfaces:**
- Consumes: `readImage` (Task 3), `IMAGE_FILE` (Task 2), `extensionFor` (Task 1).
- Produces: `export function createImagesRouter(): Router` handling `GET /:file`, mounted at `/images` in Task 7.

- [ ] **Step 1: Write the failing tests:**
  - stored WebP, `GET /<sha>.webp` → 200, body equals the bytes, and every serving header from Global Constraints.
  - `GET /<sha>.png` for that WebP → 404 with `Cache-Control: public, max-age=60`.
  - `GET /<SHA upper-case>.webp`, `GET /x.webp`, `GET /<sha>.svg` → 404 and `readImage` not called.
  - `readImage` → `null` → 404.
  - `readImage` throws → 500 `{ error: 'Internal error' }`, no stack in the body.
- [ ] **Step 2:** `npx vitest run src/routes/images.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Expected: PASS.
- [ ] **Step 5:** Commit `feat(backend): serve stored images`.

### Task 5: Single-use upload links and the PUT endpoint

**Files:**
- Create: `backend/src/images/uploads.ts`, `backend/src/routes/uploads.ts`
- Test: `backend/src/images/uploads.db.test.ts`, `backend/src/routes/uploads.test.ts` (supertest; mock `../images/uploads.js` and `../images/store.js`)

**Interfaces:**
- Consumes: `checkImage`, `MAX_IMAGE_BYTES`, `ImageType` (Task 1); `imageUrl` (Task 2); `saveImage` (Task 3).
- Produces:
  - `export const UPLOAD_TTL_MS = 10 * 60 * 1000`
  - `export async function createUploadToken(contentType: ImageType, now?: Date): Promise<{ token: string; expiresAt: Date }>` — writes `imageUploads/{sha256(token)}` = `{ contentType, expiresAt }` and deletes docs with `expiresAt < now`.
  - `export async function consumeUploadToken(token: string, now?: Date): Promise<ImageType | null>` — transaction: read, delete, return the type if not expired.
  - `export type ImageUploadResult = { url: string; sha256: string; contentType: ImageType; bytes: number; status: 'created' | 'unchanged' }`
  - `export async function storeImage(bytes: Buffer, declared: ImageType, imageBaseUrl: string): Promise<{ ok: true; result: ImageUploadResult } | { ok: false; error: ImageCheckError }>` in `backend/src/images/uploads.ts` (check + save + URL; Task 6 reuses it).
  - `export function createUploadsRouter({ imageBaseUrl }: { imageBaseUrl: string }): Router` handling `PUT /:token` with `express.raw({ type: () => true, limit: MAX_IMAGE_BYTES + 1024 })`.

- [ ] **Step 1: Write the failing db tests:** a fresh token consumes once to its type, then `null`; a token consumed at `now + UPLOAD_TTL_MS + 1` → `null`; the stored doc id is not the token itself; creating a token deletes an expired one.
- [ ] **Step 2: Write the failing route tests:**
  - token consumed as `'image/webp'`, WebP body → 200 JSON `ImageUploadResult` with `url` `https://pigeon.example.com/images/<sha>.webp`, `status: 'created'`.
  - `consumeUploadToken` → `null` → 404 `{ error: 'Upload link is invalid, used or expired; call create_image_upload again' }`, `saveImage` not called.
  - SVG body → 415 `Unsupported image type: send PNG, JPEG or WebP`; PNG body on a WebP token → 415 mismatch message; empty → 400; body over `MAX_IMAGE_BYTES` → 413. In every failure case `consumeUploadToken` was called once (token spent).
  - the token appears in no `console.error` / `console.log` call (spy on both).
- [ ] **Step 3:** Run both test files: route tests FAIL locally; db tests are CI-only (typecheck fails until implemented).
- [ ] **Step 4:** Implement. Order in the route: consume the token, then check the body, then save. Map errors to status: `empty` 400, `too_large` 413 (also the raw parser's own 413), `unsupported`/`mismatch` 415.
- [ ] **Step 5:** `npx vitest run src/routes/uploads.test.ts && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 6:** Commit `feat(backend): single-use upload links for images`.

### Task 6: MCP tools `create_image_upload` and `upload_image`

**Files:**
- Modify: `backend/src/mcp/server.ts`, `backend/src/mcp/guide.ts`
- Test: `backend/src/mcp/server.test.ts`, `backend/src/mcp/guide.test.ts`

**Interfaces:**
- Consumes: `createUploadToken`, `storeImage`, `ImageUploadResult` (Task 5); `IMAGE_TYPES`, `MAX_IMAGE_BYTES` (Task 1).
- Produces: `createPigeonMcpServer({ limiter, frontendUrl, imageBaseUrl, uploadOrigin, now })` and `createMcpRequestHandler({ limiter, frontendUrl, imageBaseUrl })`. The handler derives `uploadOrigin` per request: `` `${req.get('x-forwarded-proto') ?? req.protocol}://${req.get('host')}` ``.

- [ ] **Step 1: Write the failing tests** (mock `../images/uploads.js`; the test server is started as today, with `imageBaseUrl: 'https://pigeon.example.com'`):
  - `create_image_upload { contentType: 'image/webp' }` → JSON `{ uploadUrl, method: 'PUT', headers: { 'Content-Type': 'image/webp' }, maxBytes: 800000, expiresAt }` where `uploadUrl` is `` `${url.origin}/uploads/<token>` `` (the origin the client called).
  - `create_image_upload { contentType: 'image/svg+xml' }` → `isError` with the SDK's input validation error.
  - `upload_image { contentType: 'image/webp', data: <base64 of a WebP> }` → `storeImage` called with the decoded bytes; returns its result JSON.
  - `upload_image` with `data: 'data:image/webp;base64,…'` or with spaces → tool error `Invalid input: data: Send plain base64`, `storeImage` not called. (Validate with `/^[A-Za-z0-9+/]+={0,2}$/` and `length % 4 === 0`.)
  - `upload_image` with a `storeImage` failure → tool error with that message.
  - both tools count against the rate limit (limit 1: the second call returns `Rate limit reached`).
  - `SERVER_INSTRUCTIONS` and `uiGuideText([])` contain `create_image_upload` and `use the returned url as the Image node's src`.
- [ ] **Step 2:** `npx vitest run src/mcp`. Expected: FAIL.
- [ ] **Step 3:** Implement. Descriptions: `create_image_upload` says to PUT the raw file to `uploadUrl` with the given header within 10 minutes and use the returned `url` unchanged; `upload_image` says it's for small images (under about 370 KB) and that files should use `create_image_upload`. `upload_image`'s `data` max length is `Math.ceil(MAX_IMAGE_BYTES / 3) * 4`. Annotations: `create_image_upload` `{ destructiveHint: false, idempotentHint: false }`, `upload_image` `{ destructiveHint: false, idempotentHint: true }`. Add the guide rule line next to `- Images must be https.`
- [ ] **Step 4:** Expected: PASS (existing tests unchanged).
- [ ] **Step 5:** Commit `feat(backend): image upload tools for MCP clients`.

### Task 7: Wire routes into the app

**Files:**
- Modify: `backend/src/app.ts`, `backend/src/index.ts`, `backend/.env.e2e`
- Test: `backend/src/app.test.ts`

**Interfaces:**
- Consumes: `createImagesRouter` (Task 4), `createUploadsRouter` (Task 5), `createMcpRequestHandler` (Task 6).
- Produces: `AppDeps = { mcpToken?: string; frontendUrl?: string; imageBaseUrl?: string }`; `imageBaseUrl` defaults to `frontendUrl`, then `http://localhost:5180`. `index.ts` passes `process.env.IMAGE_BASE_URL`. `.env.e2e` gains `IMAGE_BASE_URL=https://images.pigeon-e2e.example.com`. `.env.example` is unchanged; the README documents the optional variable.

- [ ] **Step 1: Write the failing tests** (existing `app.test.ts` style, store modules mocked): `GET /images/<sha>.webp` without any auth → not 401; `PUT /uploads/x` without auth → 404 from the route (not 401); `POST /mcp` without a token → still 401; `/api/items` still needs user auth.
- [ ] **Step 2:** `npx vitest run src/app.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement: mount `/images` and `/uploads` before the `/mcp` handler; the `/mcp` JSON limit stays `512kb`.
- [ ] **Step 4:** Expected: PASS; then full `npm test && npm run lint && npm run format:check && npx tsc --noEmit` in `backend/`.
- [ ] **Step 5:** Commit `feat(backend): mount image routes`.

### Task 8: Hosting rewrite

**Files:**
- Modify: `firebase.json`
- Test: `frontend/src/hosting.test.ts` (new; reads `../firebase.json` like `csp.test.ts`)

- [ ] **Step 1: Write the failing test:** `hosting.rewrites[0]` deep-equals `{ source: '/images/**', run: { serviceId: 'pigeon-backend', region: 'asia-northeast1' } }` and the last rewrite is still `{ source: '**', destination: '/index.html' }`.
- [ ] **Step 2:** `cd frontend && npx vitest run src/hosting.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Add the rewrite before the SPA rewrite. Do not deploy.
- [ ] **Step 4:** Expected: PASS; `npx prettier --check ../firebase.json` passes.
- [ ] **Step 5:** Commit `feat(hosting): route /images to the backend`.

### Task 9: End-to-end

**Files:**
- Modify: `e2e/fixtures/mcp.ts` (export `callTool` as `callMcpTool`)
- Create: `e2e/tests/image-upload.spec.ts`

- [ ] **Step 1: Write the test:** read `e2e/assets/sample.png`; `create_image_upload { contentType: 'image/png' }`; `request.put(uploadUrl, { data: bytes, headers })` → 200 and `url` starts with `https://images.pigeon-e2e.example.com/images/`; a second PUT to the same link → 404; `upload_image` with the same bytes as base64 → same `url`, `status: 'unchanged'`; `page.route('https://images.pigeon-e2e.example.com/**', …)` fulfils from `http://127.0.0.1:8190` + the path (checking `content-type: image/png`); save a `sample-news` fixture with `RUN` in the title and an `Image` node whose `src` is `url` → `uiStatus: 'valid'`; open the item page; the image's `naturalWidth` is greater than 0.
- [ ] **Step 2:** Needs Java: not runnable locally. Run `cd e2e && npx tsc --noEmit && npx prettier --check .` (e2e has no lint or format scripts); the run happens in CI.
- [ ] **Step 3:** Commit `test(e2e): upload an image and show it on an item`.

### Task 10: Docs and final checks

- [ ] **Step 1:** README: tools list (`create_image_upload`, `upload_image`), limits (800 KB, PNG/JPEG/WebP), the upload flow in the "How it works" diagram notes, a Decisions line (Firestore storage, content-addressed public URLs, the privacy note), Known limitations (image URLs are public capability URLs and aren't revoked by Trash; images are never deleted; no pixel-size check; local dev can't render uploaded images because `http://localhost` URLs are rejected), and the deploy note that the Hosting rewrite deploys with `frontend.yml`.
- [ ] **Step 2:** All checks: in `backend/` and `frontend/`: `npm test && npm run lint && npm run format:check && npx tsc --noEmit`; in `e2e/`: `npx tsc --noEmit && npx prettier --check .`; `scripts/check-node-pins.sh`. Expected: all green. `npm run test:db` and Playwright: CI only (no Java), stated in the PR.
- [ ] **Step 3:** Read the whole `git diff origin/main` and confirm it adds no project ID, project number, bucket name, email, token, username or local path (the only hosts in new code and tests are `*.example.com` and `127.0.0.1`).
- [ ] **Step 4:** Commit `docs: image upload`, push `feat/image-upload`, open a PR to `main` in English ending with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Never merge.
