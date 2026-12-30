# pigeon

pigeon is a personal web app that keeps what Muse (Meta's AI assistant) collects — news, research, price drops, anything — and shows each item as a rich page. Muse saves an item and a JSON component tree through an MCP tool; pigeon validates and stores both, then renders the stored tree with assistant-ui's generative UI components. Viewing an item never calls an LLM.

See the [design doc](docs/superpowers/specs/2026-11-15-pigeon-design.md).

## How it works

```
Muse ──MCP save_feed_item──► backend /mcp ──► validate item + UI tree ──► Firestore
                                                                            │
browser ◄── React page ◄── renderGenerativeUI(guarded tree) ◄── REST /api ◄─┘
```

Muse sends one item (its write-up, sources, optional products with prices) plus a JSON component tree, through the `save_feed_item` MCP tool. The backend checks the item strictly and the tree against an allowlist of assistant-ui components and limits. An invalid tree never loses the item: it's saved without a tree, and the tool returns the problems so Muse can fix them. Firestore stores the item, its tree (as JSON text), one price observation per product per item, and a count per item type. The React app reads items over a REST API that only the signed-in owner can use. It checks each stored tree again and renders it with `renderGenerativeUI` from `@assistant-ui/generative-ui`. The page frame around the tree is always pigeon's own: title, "Written by Muse", type, date and a Sources footer. Viewing an item never calls an LLM.

Search on the feed (`?q=`) is done by the backend: it reads the newest items in order (up to 500 per request) and keeps the ones whose title, summary, write-up, layout text, source titles or product names contain every word typed, after folding case and full-/half-width characters. Nothing is indexed and no text leaves Firestore and Cloud Run.

An image Muse has as a file (for example a generated hero illustration) is uploaded first: `create_image_upload` returns a one-time link, Muse PUTs the file there, and the backend checks it and stores it in Firestore. The returned `https://<frontend host>/images/<sha256>.<ext>` URL goes into an `Image` node like any other image; Firebase Hosting routes `/images/**` to the backend, which serves it.

## Major files

| Path | What it does |
| --- | --- |
| `backend/src/mcp/server.ts`, `guide.ts` | The MCP server: `save_feed_item`, `delete_feed_item`, `create_image_upload`, `get_ui_guide`, server instructions, per-call rate limit |
| `backend/src/items/input.ts` | `save_feed_item` input schema (published to Muse) and parsing: slugs, URLs, prices, dedupe key, content hash |
| `backend/src/ui/library.ts`, `validate.ts`, `limits.ts` | UI tree allowlist (official assistant-ui schemas, made strict, plus pigeon's caps) and validation |
| `backend/src/images/`, `routes/images.ts`, `routes/uploads.ts` | Image upload: byte checks (type sniffing, 800 KB cap), one-time upload links, Firestore storage and public serving |
| `backend/src/urls.ts` | Link/image URL safety and the generic product identity (`productKey` or canonical URL) |
| `backend/src/items/store.ts` | The save transaction: full replace on re-save, observations, product fields, stored price change, type counts |
| `backend/src/items/read.ts`, `routes/items.ts` | Feed, type list and item detail (history up to the item's own observation) over REST |
| `backend/src/items/search.ts` | Feed search: the searchable text of an item, folding, matching, snippets and the bounded scan |
| `backend/src/items/trash.ts`, `effects.ts`, `routes/trash.ts` | Trash: moving an item to `trash/{id}` and back (undoing and redoing its prices and type count), the Trash list, and finding the item Muse names |
| `backend/src/middleware/` | Firebase sign-in + `ALLOWED_EMAILS`, MCP Bearer token (hashed constant-time compare), HTTPS, rate limiter |
| `frontend/src/generative-ui/` | pigeon's component library, safe Markdown, render guard, fallback tree, `PriceHistory`, vendored CSS |
| `frontend/src/components/ItemRenderer.tsx` | Migrate → guard → render, with the fallback and an error boundary |
| `frontend/src/pages/` | Sign-in, feed (search, type filter, Unread, Load more), item (with Move to Trash) and Trash pages |
| `frontend/src/pages/ReaderLayout.tsx`, `frontend/src/useWideLayout.ts` | Two panes from 1024 px wide: the feed on the left, the open item on the right |
| `frontend/src/search/` | Search term folding and highlighting in feed rows |
| `fixtures/` | Sample `save_feed_item` inputs shared by every test layer |
| `e2e/` | Playwright tests of the whole flow against the emulators |
| `scripts/` | Node pin check, CSS vendoring, local seeding |

## Local development

Everything runs locally against the Firebase emulators; no cloud project is needed.

**Prerequisites:** Node 26.15.1 (pinned with [Volta](https://volta.sh)) and Java 25 for the Firebase emulators.

```sh
# 1. Install
(cd backend && npm ci) && (cd frontend && npm ci)

# 2. Start the Auth and Firestore emulators (ports 9199 and 8181; leave running)
cd backend && npx firebase emulators:start --project demo-pigeon --only auth,firestore

# 3. Backend on http://127.0.0.1:8180 (in another terminal)
cd backend
cp .env.example .env
# set PIGEON_MCP_TOKEN in .env to a dev token, e.g. the output of: openssl rand -hex 32
npm run dev

# 4. Frontend on http://localhost:5180 (in another terminal)
cd frontend && cp .env.example .env && npm run dev

# 5. Save the sample items through the MCP tool, as Muse would (in another terminal)
cd backend && PIGEON_MCP_TOKEN=<the token from .env> npm run seed
```

Sign in through the Auth emulator's Google popup with any account whose email is `dev@example.com` (the `ALLOWED_EMAILS` in `backend/.env.example`). Running `npm run seed` again reports `unchanged` for every item.

## Tests

```sh
cd backend && npm test          # unit tests (Vitest)
cd backend && npm run test:db   # Firestore emulator tests (Java 25)
cd frontend && npm test         # component tests (Vitest + Testing Library)
cd e2e && npm ci && npx playwright install chromium && CI=1 npm test   # full flow, starts its own servers
cd e2e && npm run test:servers-stopped                                  # nothing left listening
scripts/check-node-pins.sh                                                       # every Node pin is 26.15.1 (Dockerfile base digest-pinned)
python3 .github/scripts/check_action_pins.py .github/workflows                   # every GitHub Action is pinned by commit SHA (needs PyYAML from .github/scripts/requirements-pins.txt)
node scripts/node-security.mjs --current "$(node --version)" --index index.json  # deployed Node is not behind a security release
```

Each package also has `npm run lint`, `npm run format:check` and `npx tsc --noEmit`. CI runs all of these on every push to `main` (and on Dependabot pull requests) and deploys only when they pass.

## MCP server

- **URL:** `<BACKEND_URL>/mcp` (Streamable HTTP, stateless). Locally `http://127.0.0.1:8180/mcp`.
- **Auth:** `Authorization: Bearer <PIGEON_MCP_TOKEN>`. Missing or wrong tokens get `401` before the body is read. The token is never logged.
- **Tools:**
  - `save_feed_item` saves one item. Saving again with the same `dedupeKey` replaces it (`updated`), or does nothing if nothing changed (`unchanged`). It returns `{ id, status, uiStatus, uiIssues?, url }`.
  - `delete_feed_item` moves one item to the Trash, only when the owner asks. It names the item by `dedupeKey`, or by `title` with an optional `type` and `day` (`YYYY-MM-DD`, Tokyo; without it any day matches). It returns `{ status: "trashed", … }`, `{ status: "no_match" }` or, when several items match, `{ status: "ambiguous", matches }` without deleting anything.
  - `create_image_upload` returns a one-time link for an image the client has as a file: `{ uploadUrl, method: "PUT", headers, maxBytes, expiresAt }`. The client PUTs the raw bytes to `uploadUrl` with that `Content-Type` within 10 minutes (`curl -sS --fail -X PUT -H 'Content-Type: image/webp' --data-binary @hero.webp "<uploadUrl>"`) and gets `{ url, sha256, contentType, bytes, status }` back. The link works once, even when the upload fails. The same bytes always give the same `url` (`status: "unchanged"` the second time).
  - `get_ui_guide` (read-only) returns the allowed components, limits, examples, a JSON Schema and the item types already in use.
- **Limits:**
  - 120 tool calls per hour per instance.
  - Request body up to 512 KB.
  - Images: PNG, JPEG or WebP (checked from the bytes, and must match the declared type), up to 800 KB (800,000 bytes). A bigger file gets `413` with `Image too large: the limit is 800 KB (800000 bytes)`; SVG and other types get `415`.
  - UI tree up to 200 KB, 400 nodes, 12 levels and 30 images.
  - Items: up to 30 sources (zero is fine; a source's url is optional) and 20 products. Prices are whole yen.
- **Errors:** schema errors come back as the SDK's `Input validation error: …`. pigeon's own checks (a future `observedAt`, a duplicate product) come back as `Invalid input: <field>: <message>`. Both have `isError: true`.

## Sample data

`npm run seed` in `backend` saves the four fixtures (news, research, price drop, broken tree) through the real MCP tool, plus an earlier observation of the same products, so the price chart has two points. See "Local development".

## Decisions

- **Tree format:** assistant-ui's own wire format (`_type`, `schemaVersion: 1`) with an allowlist of 19 components, so the stored tree renders with the library as is.
- **Validation happens twice:** the backend checks every tree against assistant-ui's prop schemas, made strict, and the frontend guards it again before rendering, so a bad node becomes a small notice instead of breaking the page, and an unusable tree falls back to a layout built from the saved content.
- **Content is the record;** the tree is only presentation. A re-save fully replaces the item, so an old tree never shows outdated text.
- **Uploaded images live in Firestore** (`images/{sha256}`), served at `/images/<sha256>.<ext>` on the frontend domain, so no Cloud Storage bucket or IAM change is needed. See the [image upload design](docs/superpowers/specs/2026-12-13-image-upload-design.md).

The rest of the reasoning (open item types, price identity, the tree as JSON text) is in the [design doc](docs/superpowers/specs/2026-11-15-pigeon-design.md).

## Known limitations and future work

- As of 2026-12-29, whether Muse **scheduled tasks** can call custom MCP tools is not verified (Bearer auth from a chat is verified), and the Muse setup guide and prompts (Phase 4) aren't written.
- No editing in the web app. Move to Trash (in the item's More menu on a phone, the button above the item on desktop) or Muse's `delete_feed_item` moves an item to the Trash. It stays there until it is restored: nothing deletes it for good, and there is no "empty trash" button.
- Product identity is a `productKey` or a generic canonical URL. A shop that puts session IDs in its URLs splits history unless Muse sends a key.
- If an observation is saved later with an earlier date, already-saved items keep their stored price change.
- No image proxy: images load straight from their (https) hosts, with no referrer.
- Uploaded image URLs work without sign-in: anyone who has a URL can load that image. They can't be guessed or listed, but moving an item to the Trash doesn't revoke them, and someone who already has the exact same file can compute its URL.
- Uploaded images are never deleted, including ones no item uses. Pixel dimensions aren't checked.
- Locally, uploaded image URLs point at `http://localhost`, which the `Image` rule rejects, so they can't be shown in a tree; e2e sets `IMAGE_BASE_URL` to a fake `https` host and routes it to the backend. `IMAGE_BASE_URL` defaults to `FRONTEND_URL`.
- The rate limit is in memory, so it's per Cloud Run instance.
- `@assistant-ui/generative-ui` is pre-1.0 (pinned at 0.0.11). The vendored CSS must be regenerated by hand (`scripts/vendor-aui-css.mjs`).
- The frontend bundle isn't code-split.

## Deploy

Pushes to `main` deploy through `backend.yml`, `frontend.yml` and `firestore-rules.yml`. Each one runs only when its own files change, and can also be run by hand. The `/images/**` Hosting rewrite in `firebase.json` deploys with `frontend.yml`. Rebuilding the project or rotating the MCP token: [docs/deploy.md](docs/deploy.md).
