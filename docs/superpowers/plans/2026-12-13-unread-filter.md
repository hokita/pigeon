# Unread Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An "Unread" toggle on the feed that lists only unread items, server-side, combinable with the type chips, kept in the URL as `unread=1`.

**Architecture:** `GET /api/items?unread=1` adds `where('unread', '==', true)` to the existing feed query (same ordering and cursor), backed by two new composite indexes. The frontend route gains `unread?: true`; `FeedPage` passes it to every `listItems` call and renders one toggle chip next to the heading.

**Tech Stack:** Express 5 + firebase-admin Firestore, Vitest (+ Firestore emulator for `*.db.test.ts`), supertest; React 19 + Vite + Tailwind v4, Testing Library; Playwright against the emulators.

**Spec:** `docs/superpowers/specs/2026-12-13-unread-filter-design.md`

## Global Constraints

- Red/green TDD for every task: failing test, run it red, minimal code, run it green, commit.
- No code comments. No `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, or rule changes.
- No new dependencies. No global installs.
- Query parameter is exactly `unread=1`; any other value of `unread` answers `400`.
- Docs without the `unread` field count as read (the Firestore equality filter already excludes them).
- Copy: toggle label `Unread`; unread empty state `No unread items.`; the default empty text stays `Nothing yet. Items Muse saves show up here.`
- Never commit secrets, project IDs, emails, paths or real item data; tests use fixtures and `RUN`-suffixed titles.
- Java is not installed locally: `npm run test:db` and e2e run in CI only. Write them, run everything else locally, and say so in the PR.
- Open questions 1–5 in the spec must be answered before Task 6; Task 6 runs only if the owner approves question 1.

## Review Focus

- Unread view whose first page holds no unread items: must still list unread items from later in the feed (Task 1 db test: unread items older than read ones).
- Type + unread together: needs its own index; missing it fails only in production (Task 2 index test).
- Load more and pull to refresh in the unread view must keep `unread` (Task 5 tests).
- Switching the toggle with a type selected keeps the type, and vice versa (Task 4 round-trip, Task 5 navigate assertions).
- Coming back from an unread item: it is gone from the unread list (Task 7 e2e).

---

### Task 1: Backend query filter

**Files:**

- Modify: `backend/src/items/read.ts` (`listItems`)
- Test: `backend/src/items/read.db.test.ts`

**Interfaces:**

- Produces: `listItems(opts: { type?: string; unread?: boolean; limit: number; cursor?: string })`

- [ ] **Step 1: Write failing db tests** in `describe('listItems')`:
  - `it('unread: true lists only unread items, newest first')`: save news, research, price-drop; `markItemRead` the newest; `listItems({ unread: true, limit: 20 })` ids equal `[research, news]`.
  - `it('unread: true finds unread items behind read ones and pages through them')`: save a, b, c; mark c read; `listItems({ unread: true, limit: 1 })` → `[b]` with a cursor; next page with that cursor → `[a]`, `nextCursor` null.
  - `it('unread and type combine')`: save news and research (both unread), mark research read, then save research again with a different `dedupeKey` and title (unread); `listItems({ type: 'research', unread: true, limit: 20 })` → only the unread research id.
  - `it('a doc without the unread field is not listed as unread')`: save an item, `update({ unread: FieldValue.delete() })` on its doc, `listItems({ unread: true, limit: 20 })` → `[]`.
- [ ] **Step 2: Typecheck red** — `cd backend && npx tsc --noEmit` fails on the unknown `unread` option (db tests cannot run locally).
- [ ] **Step 3: Implement** — `if (opts.unread) query = query.where('unread', '==', true)` next to the type filter.
- [ ] **Step 4: Green** — `npx tsc --noEmit`, `npm run lint` pass. Db tests: CI.
- [ ] **Step 5: Commit** `feat(backend): filter the feed query to unread items`

### Task 2: Indexes

**Files:**

- Modify: `firestore.indexes.json`
- Create: `backend/src/items/indexes.test.ts`

- [ ] **Step 1: Failing test** `indexes.test.ts` reads `../../../firestore.indexes.json` via `new URL(..., import.meta.url)` and asserts `indexes` contains (as `toContainEqual` with `queryScope: 'COLLECTION'`, `collectionGroup: 'items'`):
  - fields `[{unread ASC}, {createdAt DESC}, {__name__ DESC}]`
  - fields `[{type ASC}, {unread ASC}, {createdAt DESC}, {__name__ DESC}]`
- [ ] **Step 2: Run** `cd backend && npx vitest run src/items/indexes.test.ts` → FAIL.
- [ ] **Step 3: Add both indexes** to `firestore.indexes.json`; keep the existing `type/createdAt` index.
- [ ] **Step 4: Run** → PASS; `npx prettier --check ../firestore.indexes.json` passes.
- [ ] **Step 5: Commit** `feat: add Firestore indexes for the unread feed query`

### Task 3: Route parameter

**Files:**

- Modify: `backend/src/routes/items.ts` (`parseListQuery`)
- Test: `backend/src/routes/items.test.ts`

**Interfaces:**

- Consumes: Task 1 `listItems` option `unread`.

- [ ] **Step 1: Failing tests**:
  - `GET /api/items?unread=1&type=news` → `listItems` called with `{ type: 'news', unread: true, limit: 20 }`.
  - Without `unread`, the call has no `unread` key (existing `limit defaults to 20` test keeps passing unchanged).
  - Add `'unread=0'`, `'unread=true'`, `'unread='`, `'unread=1&unread=1'` to the existing 400 `it.each` list.
- [ ] **Step 2: Run** `npx vitest run src/routes/items.test.ts` → FAIL.
- [ ] **Step 3: Implement** — accept `unread === undefined` or `unread === '1'`, else `{ error: 'Invalid unread' }`; spread `...(unread === '1' && { unread: true })` into `opts`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(backend): accept unread=1 on GET /api/items`

### Task 4: Frontend API and route

**Files:**

- Modify: `frontend/src/api.ts`, `frontend/src/router.ts`, `frontend/src/App.tsx`
- Test: `frontend/src/api.test.ts`, `frontend/src/router.test.ts`

**Interfaces:**

- Produces: `api.listItems({ type?: string; unread?: boolean; cursor?: string })`; `Route` feed variant `{ page: 'feed'; type?: string; unread?: true }`.

- [ ] **Step 1: Failing tests**:
  - api: `listItems({ type: 'news', unread: true })` fetches `/api/items?type=news&unread=1`; `listItems({})` still fetches `/api/items`.
  - router `parseRoute` rows: `['/', '?unread=1', { page: 'feed', unread: true }]`, `['/', '?type=news&unread=1', { page: 'feed', type: 'news', unread: true }]`, `['/', '?unread=yes', { page: 'feed' }]`, `['/', '?type=Bad%20Type&unread=1', { page: 'feed', unread: true }]`.
  - router round-trip: `{ page: 'feed', unread: true }`, `{ page: 'feed', type: 'news', unread: true }`; `routePath({ page: 'feed', type: 'news', unread: true })` equals `/?type=news&unread=1`.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/api.test.ts src/router.test.ts` → FAIL.
- [ ] **Step 3: Implement** — `api` sets `unread=1` after `type`; `parseRoute`/`routePath` build the feed route from `type` and `unread` with `URLSearchParams`; `App` keys `FeedPage` on `` `${route.type ?? ''}|${route.unread ? 1 : 0}` `` and passes `unread={route.unread}`.
- [ ] **Step 4: Run** → PASS; `npx tsc --noEmit` passes (FeedPage prop added in Task 5 — if tsc needs it now, add the optional prop here with no behavior).
- [ ] **Step 5: Commit** `feat(frontend): carry unread=1 in the feed URL and API call`

### Task 5: FeedPage toggle

**Files:**

- Modify: `frontend/src/pages/FeedPage.tsx`
- Test: `frontend/src/pages/FeedPage.test.tsx`

**Interfaces:**

- Consumes: Task 4 `api.listItems` `unread`, `Route` `unread`.
- Produces: `FeedPage({ type?: string; unread?: boolean; navigate })`.

- [ ] **Step 1: Failing tests** (new `describe('FeedPage unread filter')`):
  - Default: button `Unread` has `aria-pressed="false"`; `listItems` called with `{}`.
  - Clicking `Unread` calls `navigate({ page: 'feed', unread: true })`; with `type="news"` it calls `navigate({ page: 'feed', type: 'news', unread: true })`.
  - `unread` prop: button `aria-pressed="true"`, `listItems` called with `{ unread: true }`; clicking it calls `navigate({ page: 'feed' })`; with `type="news"` → `navigate({ page: 'feed', type: 'news' })`.
  - With `unread`, clicking type chip `news` calls `navigate({ page: 'feed', type: 'news', unread: true })`; `All` → `navigate({ page: 'feed', unread: true })`.
  - Load more with `unread` → last call `{ unread: true, cursor: 'c2' }`.
  - Pull to refresh with `unread` and `type="news"` → refetch `{ type: 'news', unread: true }` (use `pullDown`).
  - Empty with `unread` → text `No unread items.`; empty without → existing text.
- [ ] **Step 2: Run** `npx vitest run src/pages/FeedPage.test.tsx` → FAIL.
- [ ] **Step 3: Implement** — `filterArgs(type, unread, cursor)`; header becomes `flex items-center justify-between` with the `h1` and the toggle button using the existing chip classes; type chips navigate with the current `unread`; empty text chosen by `unread`.
- [ ] **Step 4: Run** → PASS, whole frontend suite `npm test` PASS.
- [ ] **Step 5: Commit** `feat(frontend): Unread toggle on the feed`

### Task 6: "← Feed" returns to the feed view (only if the owner approves spec question 1)

**Files:**

- Modify: `frontend/src/App.tsx`, `frontend/src/pages/ItemPage.tsx`
- Test: `frontend/src/App.test.tsx`, `frontend/src/pages/ItemPage.test.tsx`

**Interfaces:**

- `ItemPage({ id, feed, navigate })` with `feed: Extract<Route, { page: 'feed' }>`.

- [ ] **Step 1: Failing tests**:
  - ItemPage: with `feed={{ page: 'feed', type: 'news', unread: true }}`, "← Feed" has `href="/?type=news&unread=1"` and click calls `navigate` with that route. After Delete, `navigate` is called with the same `feed` route.
  - App: starting at `/?unread=1`, open a card, click "← Feed" → `location.search === '?unread=1'`. Starting directly at `/items/<id>`, "← Feed" → `/`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** — `App` keeps the last feed route in state (updated in `navigate` and on `popstate` whenever the route is a feed route; initial value `{ page: 'feed' }` unless the start route is a feed); passes it as `feed`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(frontend): "← Feed" returns to the filtered feed`

### Task 7: End-to-end

**Files:**

- Create: `e2e/tests/unread-filter.spec.ts`

- [ ] **Step 1: Write** `test('the Unread toggle lists only unread items and keeps the type')`: save two `RUN`-titled news items A and B; open A's page, go back; click `Unread` → URL has `unread=1`; B visible, A hidden; click B, come back (browser back) → B gone, `No unread items.` unless other unread items exist (assert B hidden only); reload → still `unread=1`, toggle pressed; click `Unread` → A and B visible.
- [ ] **Step 2: Typecheck** `cd e2e && npx tsc --noEmit` (needs `npm ci` in `e2e/`, local only). Running it needs Java: CI.
- [ ] **Step 3: Commit** `test(e2e): unread filter flow`

### Task 8: Checks and PR

- [ ] backend and frontend: `npm run lint`, `npm run format:check`, `npx tsc --noEmit`, `npm test` — all pass.
- [ ] root: `npx prettier --check docs firestore.indexes.json` from `backend/` (uses the repo `.prettierrc`).
- [ ] `git diff origin/main --stat` and a scan of the diff for private data.
- [ ] Push `feat/unread-filter`, open the PR to `main` (English), listing: db tests, e2e and the index build are verified in CI only; the index deploy window from the spec.
