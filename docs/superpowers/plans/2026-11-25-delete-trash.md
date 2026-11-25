# Delete and Trash Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner (item page) and Muse (`delete_feed_item`) can move an item to a Trash, from which the owner can restore it for 30 days; after that the backend removes it for good.

**Architecture:** Trashing moves `items/{id}` to `trash/{id}` in one transaction and undoes the item's side effects (price observations, products, type count) with helpers extracted from `saveFeedItem`; restore moves it back and redoes them. A lazy `purgeExpiredTrash` deletes `trash` docs older than 30 days when the feed's first page, the Trash or an MCP tool runs. New REST routes sit behind the existing `userAuth`; the MCP tool sits on `/mcp` behind the existing bearer token and rate limit. The frontend gains a Delete confirm on `ItemPage`, a `/trash` route with `TrashPage`, and a Trash link under the feed.

**Tech Stack:** Express 5 + firebase-admin Firestore, Vitest (+ Firestore emulator for `*.db.test.ts`), supertest, `@modelcontextprotocol/server` + zod; React 19 + Vite + Tailwind v4, Testing Library; Playwright against the emulators.

**Spec:** `docs/superpowers/specs/2026-11-25-delete-trash-design.md`

## Global Constraints

- Starts only after the unread-indicator branch (`feat/unread-indicator`) merges: rebase onto `main` first. Code here assumes its `unread` field, `markItemRead`, `POST /api/items/:id/read`, `api.markRead` and the `send`/`request` split in `frontend/src/api.ts`.
- Red/green TDD for every task: failing test, run it red, minimal code, run it green, commit.
- No code comments. No `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, or rule changes; fix the code.
- No new dependencies.
- No Google Cloud / Firebase config changes: no Firestore TTL, no Scheduler, no new composite index, rules stay deny-all.
- Trash keeps an item 30 days (`TRASH_DAYS = 30`), measured from `trashedAt`.
- `trashedBy` is `'owner'` (REST) or `'muse'` (MCP); the UI shows "you" / "Muse".
- Copy: button "Delete"; confirm "Move to Trash?" with buttons "Move to Trash" and "Cancel"; feed link "Trash"; Trash heading "Trash"; button "Restore"; empty Trash "Trash is empty."; MCP no-match text "No item matched; nothing was deleted."
- Muse deletes only when the owner asks: this sentence appears in the tool description, `SERVER_INSTRUCTIONS` and the UI guide.
- Not included: empty-trash button, multi-select delete, swipe to delete, a search/list tool for Muse, pull to refresh on the Trash screen.
- Never commit secrets, project IDs, emails or real item data; tests use fixtures and `RUN`-suffixed titles.

## Decisions taken in this plan

- **Move, not flag.** A `trashedAt` flag on `items` would need a filter (and a composite index) on every feed query, and old docs lack the field. Moving the doc to `trash/{id}` keeps every existing read, cursor and `markItemRead` unchanged: a trashed id is simply not in `items`.
- **Price data and type count are undone at trash time, redone at restore** (same code as a re-save's pruning). The end state after 30 days is what the spec asks for, purge becomes a plain doc delete, and a trashed item's wrong prices stop showing in other items' price history straight away. Restored observations get a new `createdAt` (nothing reads it).
- **Restore keeps every stored field**, including `createdAt` (its place in the feed), `updatedAt` and `unread` as it was when trashed.
- **Matching for `delete_feed_item`.** With `dedupeKey`: the item `itemIdFor(dedupeKey)`. Otherwise `title` (required), optional `type`, optional `day` (default: today in Tokyo). Candidates are the union of (a) for each type (the given one, or every type in `types`), the id of `defaultDedupeKey(type, title, day)` — exactly how save names items, so case and spacing differences in the title still match; and (b) `items where title == title.trim()` filtered by `type` and by day = Tokyo date of `publishedAt ?? createdAt` — this finds items saved with an explicit `dedupeKey`. 0 → no match, 1 → trash it, 2+ → ambiguous, nothing deleted.
- **Purge triggers:** `GET /api/items` without a cursor, `GET /api/trash`, and every `save_feed_item` / `delete_feed_item` call. At most `PURGE_BATCH = 100` docs per call. A purge failure is logged and never fails the request (`purgeQuietly`). The Trash list and restore ignore expired docs themselves.
- **Delete confirm is in-page**, not `window.confirm`: testable, and Playwright doesn't have to handle a native dialog.
- **Deleting an item that is already gone** (Muse trashed it meanwhile) answers `404`; the item page treats that as done and goes to the feed.
- **Trash list** returns the newest 100 (`TRASH_LIST_LIMIT = 100`), no paging.

## Review Focus

- Muse re-saves an item while it is in the Trash: one live item, `unread`, `createdAt` new, no trash entry, type count +1 exactly once (Task 3).
- Two items share a product; one is trashed: the other's observations and the product doc stay; restoring brings the first's observation back (Task 1).
- Trashing the last item of a type removes its chip; restoring brings the chip back with count 1 (Task 1, Task 9 e2e).
- An item trashed 30+ days ago where purge failed: not listed, restore is 404 (Task 3).
- Opening an unread item, then deleting it at once: the in-flight mark-read must not resurrect or break anything (`markItemRead` on a trashed id returns `false` and creates no `items` doc, Task 1).

---

### Task 0: Rebase onto main after the unread indicator

- [ ] **Step 1:** `gh pr list -R hokita/pigeon --head feat/unread-indicator --state merged --json number --jq length` → `1`. If `0`, stop.
- [ ] **Step 2:** `git fetch origin && git rebase origin/main` (only docs on this branch, so no conflicts expected).
- [ ] **Step 3:** In `backend/`, `frontend/`, `e2e/`: `npm ci`; then backend and frontend `npm test && npm run lint`, backend `npm run test:db`. Expected: all green before any change. Check `markItemRead`, `api.markRead` and `unread` exist (`git grep -n markItemRead backend/src frontend/src`); if the merged unread code differs from its plan in a way this plan relies on, stop and ask.

### Task 1: Trash and restore move an item and its side effects

**Files:**

- Create: `backend/src/items/effects.ts`, `backend/src/items/trash.ts`
- Modify: `backend/src/items/store.ts` (`saveFeedItem` uses `effects.ts`)
- Test: `backend/src/items/trash.db.test.ts` (new); `backend/src/items/store.db.test.ts` stays green unchanged

**Interfaces:**

- Produces in `effects.ts` (each `prepare*` only reads inside the transaction and returns a `commit` that only writes, so callers can do every read before any write):
  - `type Observation` (moved from `store.ts`).
  - `prepareProducts(tx: Transaction, itemId: string, oldProductIds: string[], next: FeedProductInput[], now: Timestamp): Promise<{ othersFor(productId: string): Observation[]; commit(): void }>` — `othersFor` returns the product's observations from other items (what `saveFeedItem` uses to compute `change`); `commit` deletes this item's observations for products not in `next`, writes them for `next`, recomputes `lastPrice` / `firstObservedAt` / `lastObservedAt` and deletes product docs left with no observations.
  - `prepareTypeCount(tx: Transaction, change: { remove?: string; add?: string; lastItemAt?: Timestamp }): Promise<{ commit(): void }>` — `remove` decrements (deletes at 0), `add` increments or creates; `lastItemAt` when given is written as `max(existing, given)`; same `remove` and `add` = count unchanged, `lastItemAt` updated.
  - `productInputFromStored(p: DocumentData): FeedProductInput` — rebuilds an input from an item's stored product (`observedAt` Timestamp → Date).
- Produces in `trash.ts`:
  - `export const TRASH_DAYS = 30`
  - `type TrashedBy = 'owner' | 'muse'`
  - `trashItem(id: string, by: TrashedBy, now?: Date): Promise<boolean>` — `false` if `items/{id}` is missing; otherwise in one transaction: undo products (`next = []`), `remove` the type, delete `items/{id}`, set `trash/{id}` = the item's data + `trashedAt`, `trashedBy`.
  - `restoreItem(id: string, now?: Date): Promise<boolean>` — `false` if `trash/{id}` is missing, expired (`trashedAt <= now − 30 days`) or `items/{id}` exists; otherwise redo products from `productInputFromStored`, `add` the type with `lastItemAt` = the item's `updatedAt`, write `items/{id}` = the stored data without `trashedAt`/`trashedBy`, delete `trash/{id}`.

- [ ] **Step 1: Refactor** `saveFeedItem` onto `prepareProducts` and `prepareTypeCount` (save: `remove: existing?.type`, `add: input.type`, `lastItemAt: now`). Run `cd backend && npm run test:db -- src/items/store.db.test.ts && npm test && npm run lint && npm run build` → green with no test changes. Commit `refactor(backend): extract item price and type-count effects from saveFeedItem`.

- [ ] **Step 2: Write the failing tests** in `trash.db.test.ts`, reusing the `parse`/`save`/`priceItem`/`pidOf`/`item` helper shapes from `store.db.test.ts` (copy what's needed or move them to `src/testing/` if the file grows):

```ts
it('trashItem moves the item to trash with who and when', async () => {
  const { id } = await save(loadFixture('sample-news'))
  expect(await trashItem(id, 'muse', NOW)).toBe(true)
  expect((await db().doc(`items/${id}`).get()).exists).toBe(false)
  const t = (await db().doc(`trash/${id}`).get()).data()!
  expect(t).toMatchObject({ title: loadFixture('sample-news').title, trashedBy: 'muse' })
  expect(t.trashedAt.toDate()).toEqual(NOW)
})

it('trashItem on an unknown id is false and writes nothing', async () => {
  expect(await trashItem('i_0123456789abcdef0123', 'owner', NOW)).toBe(false)
  expect((await db().collection('trash').get()).size).toBe(0)
})

it('trashing the only item of a type removes the type; restore brings it back', async () => {
  const { id } = await save(loadFixture('sample-news'))
  await trashItem(id, 'owner', NOW)
  expect((await db().doc('types/news').get()).exists).toBe(false)
  expect(await restoreItem(id, NOW)).toBe(true)
  expect((await db().doc('types/news').get()).get('count')).toBe(1)
})

it('trashing one of two items of a type decrements the count', async () => {
  const a = await save(loadFixture('sample-news'))
  await save({ ...loadFixture('sample-news'), dedupeKey: 'news:other:2026-11-15' })
  await trashItem(a.id, 'owner', NOW)
  expect((await db().doc('types/news').get()).get('count')).toBe(1)
})

it('trash removes only this item’s observation; restore writes it back', async () => {
  const older = await save(priceItem(10, 39600))
  const newer = await save(priceItem(14, 32800))
  const pid = pidOf(priceItem(14, 32800))
  await trashItem(newer.id, 'owner', NOW)
  const obs = await db().collection(`products/${pid}/observations`).get()
  expect(obs.docs.map((d) => d.id)).toEqual([older.id])
  expect((await db().doc(`products/${pid}`).get()).get('lastPrice')).toBe(39600)
  await restoreItem(newer.id, NOW)
  expect((await db().collection(`products/${pid}/observations`).get()).size).toBe(2)
  expect((await db().doc(`products/${pid}`).get()).get('lastPrice')).toBe(32800)
})

it('trashing the only item that observed a product deletes the product', async () => {
  const { id } = await save(priceItem(14, 32800))
  const pid = pidOf(priceItem(14, 32800))
  await trashItem(id, 'owner', NOW)
  expect((await db().doc(`products/${pid}`).get()).exists).toBe(false)
})

it('restore keeps createdAt, updatedAt and unread as they were', async () => {
  const { id } = await save(loadFixture('sample-news'))
  await markItemRead(id)
  const before = (await db().doc(`items/${id}`).get()).data()!
  await trashItem(id, 'owner', NOW)
  await restoreItem(id, NOW)
  const after = (await db().doc(`items/${id}`).get()).data()!
  expect(after).toEqual(before)
  expect((await db().doc(`trash/${id}`).get()).exists).toBe(false)
})

it('restoreItem on an unknown id is false', async () => {
  expect(await restoreItem('i_0123456789abcdef0123', NOW)).toBe(false)
})

it('marking a trashed item read changes nothing', async () => {
  const { id } = await save(loadFixture('sample-news'))
  await trashItem(id, 'owner', NOW)
  expect(await markItemRead(id)).toBe(false)
  expect((await db().doc(`items/${id}`).get()).exists).toBe(false)
  expect((await db().doc(`trash/${id}`).get()).get('unread')).toBe(true)
})
```

- [ ] **Step 3:** `npm run test:db -- src/items/trash.db.test.ts` → FAIL (`trash.js` missing).
- [ ] **Step 4:** Implement `trashItem` and `restoreItem` in `trash.ts` per Interfaces.
- [ ] **Step 5:** Same command → PASS; `npm test && npm run test:db && npm run lint && npm run build` → green.
- [ ] **Step 6:** `git commit -m "feat(backend): move items to and from the trash with their price and type effects"`

### Task 2: List trash, purge after 30 days, re-save of a trashed item

**Files:**

- Modify: `backend/src/items/trash.ts`, `backend/src/items/store.ts`
- Test: `backend/src/items/trash.db.test.ts`, `backend/src/items/store.db.test.ts`

**Interfaces:**

- Consumes: Task 1.
- Produces in `trash.ts`:
  - `type TrashItem = { id: string; type: string; title: string; trashedAt: string; trashedBy: TrashedBy }` (`trashedAt` ISO).
  - `listTrash(now?: Date): Promise<TrashItem[]>` — `orderBy('trashedAt','desc')`, only `trashedAt > now − 30 days`, at most `TRASH_LIST_LIMIT = 100`.
  - `purgeExpiredTrash(now?: Date): Promise<number>` — deletes up to `PURGE_BATCH = 100` `trash` docs with `trashedAt <= now − 30 days`; returns how many.
  - `purgeQuietly(now?: Date): Promise<void>` — calls `purgeExpiredTrash`, logs `Trash purge failed:` + message on error, never throws.
- `saveFeedItem` deletes `trash/{id}` in its transaction.

- [ ] **Step 1: Write the failing tests** (`DAY = 86_400_000`):

```ts
it('listTrash lists newest first with who and when', async () => {
  const a = await save(loadFixture('sample-news'))
  const b = await save(loadFixture('sample-research'))
  await trashItem(a.id, 'owner', new Date(NOW.getTime() - DAY))
  await trashItem(b.id, 'muse', NOW)
  expect(await listTrash(NOW)).toEqual([
    expect.objectContaining({ id: b.id, trashedBy: 'muse', trashedAt: NOW.toISOString() }),
    expect.objectContaining({ id: a.id, trashedBy: 'owner' }),
  ])
})

it('an item trashed 30 days ago is not listed, cannot be restored, and purge deletes it', async () => {
  const { id } = await save(loadFixture('sample-news'))
  await trashItem(id, 'owner', new Date(NOW.getTime() - 30 * DAY))
  expect(await listTrash(NOW)).toEqual([])
  expect(await restoreItem(id, NOW)).toBe(false)
  expect(await purgeExpiredTrash(NOW)).toBe(1)
  expect((await db().doc(`trash/${id}`).get()).exists).toBe(false)
})

it('purge keeps items trashed less than 30 days ago', async () => {
  const { id } = await save(loadFixture('sample-news'))
  await trashItem(id, 'owner', new Date(NOW.getTime() - 30 * DAY + 60_000))
  expect(await purgeExpiredTrash(NOW)).toBe(0)
  expect(await restoreItem(id, NOW)).toBe(true)
})

it('after purge no price data or type count of the item remains', async () => {
  const { id } = await save(priceItem(14, 32800))
  const pid = pidOf(priceItem(14, 32800))
  await trashItem(id, 'owner', new Date(NOW.getTime() - 31 * DAY))
  await purgeExpiredTrash(NOW)
  expect((await db().collection('trash').get()).size).toBe(0)
  expect((await db().collection('items').get()).size).toBe(0)
  expect((await db().doc(`products/${pid}`).get()).exists).toBe(false)
  expect((await db().collection(`products/${pid}/observations`).get()).size).toBe(0)
  expect((await db().collection('types').get()).size).toBe(0)
})
```

In `store.db.test.ts`:

```ts
it('saving an item that is in the trash brings it back as a new unread item', async () => {
  const first = await save(loadFixture('sample-news'))
  await markItemRead(first.id)
  const before = await item(first.id)
  await trashItem(first.id, 'muse', NOW)
  const again = await save({ ...loadFixture('sample-news'), summary: 'Back again' })
  expect(again).toEqual({ id: first.id, status: 'created' })
  const after = await item(first.id)
  expect(after.unread).toBe(true)
  expect(after.createdAt.toMillis()).toBeGreaterThan(before.createdAt.toMillis())
  expect((await db().doc(`trash/${first.id}`).get()).exists).toBe(false)
  expect((await db().doc('types/news').get()).get('count')).toBe(1)
})
```

- [ ] **Step 2:** `npm run test:db -- src/items/trash.db.test.ts src/items/store.db.test.ts` → FAIL.
- [ ] **Step 3:** Implement per Interfaces. Queries are single-field (`trashedAt`), so no index changes.
- [ ] **Step 4:** Same command → PASS; full backend check → green.
- [ ] **Step 5:** `git commit -m "feat(backend): list the trash, purge it after 30 days, and revive trashed items on save"`

### Task 3: Find the item Muse means

**Files:**

- Modify: `backend/src/items/trash.ts`, `backend/src/items/input.ts` (export `tokyoDay(date: Date): string` from the existing `tokyoDate` formatter; `defaultDedupeKey` uses it)
- Test: `backend/src/items/trash.db.test.ts`

**Interfaces:**

- Produces:
  - `type DeleteTarget = { dedupeKey: string } | { title: string; type?: string; day?: string }` (`day` is `YYYY-MM-DD`).
  - `type DeleteMatch = { id: string; title: string; type: string; day: string; dedupeKey: string }`
  - `findDeleteMatches(target: DeleteTarget, now: Date): Promise<DeleteMatch[]>` — the matching rule in "Decisions taken in this plan"; `day` defaults to `tokyoDay(now)`; results deduplicated by id; trashed items never match (they aren't in `items`).

- [ ] **Step 1: Write the failing tests.** The fixtures carry an explicit `dedupeKey` and `publishedAt: 2026-11-15T00:00:00+09:00` (Tokyo day `2026-11-15` = `tokyoDay(NOW)`); `withoutKey(raw)` returns a copy without `dedupeKey` so the save uses the default key:

```ts
describe('findDeleteMatches', () => {
  it('matches by title on today’s Tokyo date, ignoring case and spacing', async () => {
    const { id } = await save(withoutKey(loadFixture('sample-news')))
    const title = loadFixture('sample-news').title
    const got = await findDeleteMatches({ title: `  ${title.toUpperCase()} ` }, NOW)
    expect(got.map((m) => m.id)).toEqual([id])
  })

  it('does not match another day unless day is given', async () => {
    const { id } = await save(loadFixture('sample-news'))
    const title = loadFixture('sample-news').title
    const tomorrow = new Date(NOW.getTime() + DAY)
    expect(await findDeleteMatches({ title }, tomorrow)).toEqual([])
    expect((await findDeleteMatches({ title, day: '2026-11-15' }, tomorrow))[0].id).toBe(id)
  })

  it('matches an item saved with an explicit dedupeKey by its exact title', async () => {
    const raw = { ...loadFixture('sample-news'), dedupeKey: 'news:custom-key' }
    const { id } = await save(raw)
    expect((await findDeleteMatches({ title: raw.title }, NOW)).map((m) => m.id)).toEqual([id])
  })

  it('matches by dedupeKey', async () => {
    const { id } = await save({ ...loadFixture('sample-news'), dedupeKey: 'news:custom-key' })
    expect(await findDeleteMatches({ dedupeKey: 'news:custom-key' }, NOW)).toEqual([
      expect.objectContaining({ id, dedupeKey: 'news:custom-key' }),
    ])
  })

  it('returns every match when the same title exists under two types; type narrows it', async () => {
    const news = loadFixture('sample-news')
    await save(news)
    const research = await save({
      ...loadFixture('sample-research'),
      title: news.title,
      publishedAt: news.publishedAt,
    })
    expect(await findDeleteMatches({ title: news.title }, NOW)).toHaveLength(2)
    expect(
      (await findDeleteMatches({ title: news.title, type: 'research' }, NOW)).map((m) => m.id)
    ).toEqual([research.id])
  })

  it('ignores trashed items', async () => {
    const { id } = await save(loadFixture('sample-news'))
    await trashItem(id, 'owner', NOW)
    expect(await findDeleteMatches({ title: loadFixture('sample-news').title }, NOW)).toEqual([])
  })
})
```

- [ ] **Step 2:** `npm run test:db -- src/items/trash.db.test.ts` → FAIL.
- [ ] **Step 3:** Implement. Read candidate ids with `getAll`; the title query is single-field equality (no index).
- [ ] **Step 4:** PASS; full backend check → green.
- [ ] **Step 5:** `git commit -m "feat(backend): find the item to delete by title and day, or dedupeKey"`

### Task 4: REST routes for delete, trash list and restore

**Files:**

- Modify: `backend/src/routes/items.ts` (DELETE; purge on first page), `backend/src/app.ts` (mount `/api/trash`)
- Create: `backend/src/routes/trash.ts`
- Test: `backend/src/routes/items.test.ts`, `backend/src/routes/trash.test.ts` (new), `backend/src/app.test.ts`

**Interfaces:**

- Consumes: `trashItem`, `restoreItem`, `listTrash`, `purgeQuietly` from `../items/trash.js`.
- Produces:
  - `DELETE /api/items/:id` → `trashItem(id, 'owner')`; `204` empty, or `404 {"error":"Not found"}` (malformed id: no call).
  - `GET /api/items` with no `cursor` awaits `purgeQuietly()` before listing.
  - `createTrashRouter({ userAuth }): Router` mounted at `/api/trash`: `GET /` → `purgeQuietly()` then `{ items: await listTrash() }`; `POST /:id/restore` → `204` / `404` (malformed id: no call). Thrown errors → `500 {"error":"Internal error"}` via the same `guarded` (export it from `routes/items.ts` or move it to `routes/guarded.ts`).

- [ ] **Step 1: Write the failing tests.** Mock `../items/trash.js` the way the existing tests mock `read.js`. In `items.test.ts`:

```ts
it('DELETE /:id moves the item to trash as the owner', async () => {
  trashItem.mockResolvedValue(true)
  expect((await request(app()).delete(`/api/items/${ID}`)).status).toBe(204)
  expect(trashItem).toHaveBeenCalledWith(ID, 'owner')
})
it('DELETE /:id is 404 for an unknown item', async () => {
  trashItem.mockResolvedValue(false)
  const res = await request(app()).delete(`/api/items/${ID}`)
  expect(res.status).toBe(404)
  expect(res.body).toEqual({ error: 'Not found' })
})
it('DELETE with a malformed id is 404 without a call', async () => {
  expect((await request(app()).delete('/api/items/bad-id')).status).toBe(404)
  expect(trashItem).not.toHaveBeenCalled()
})
it('the first feed page purges expired trash; later pages do not', async () => {
  await request(app()).get('/api/items')
  expect(purgeQuietly).toHaveBeenCalledTimes(1)
  await request(app()).get(`/api/items?cursor=${CURSOR}`)
  expect(purgeQuietly).toHaveBeenCalledTimes(1)
})
```

Extend the existing `requires userAuth` test: `DELETE /api/items/${ID}` → `401` and `trashItem` not called.

In `trash.test.ts`: `GET /` returns `{ items: [...] }` from `listTrash` and calls `purgeQuietly` first; `POST /${ID}/restore` → `204` and `restoreItem` called with `ID`; `false` → `404 {"error":"Not found"}`; malformed id → `404` without a call; `listTrash` throwing → `500 {"error":"Internal error"}`; with a rejecting `userAuth`, `GET /` and `POST /${ID}/restore` → `401` and neither `listTrash` nor `restoreItem` called.

In `app.test.ts`: without a token, `GET /api/trash`, `POST /api/trash/${ID}/restore` and `DELETE /api/items/${ID}` → `401` (real `authMiddleware`); CORS preflight for `DELETE /api/items/${ID}` from `FRONTEND_URL` → `204` with `DELETE` in `access-control-allow-methods` (expected to pass already; pins the behaviour, fix `app.ts` if it doesn't).

- [ ] **Step 2:** `npm test -- src/routes src/app.test.ts` → FAIL.
- [ ] **Step 3:** Implement per Interfaces; mount `createTrashRouter({ userAuth: authMiddleware })` at `/api/trash` in `createApp`.
- [ ] **Step 4:** PASS; full backend check → green.
- [ ] **Step 5:** `git commit -m "feat(backend): REST routes to delete, list trash and restore"`

### Task 5: MCP `delete_feed_item` and the "only when asked" rule

**Files:**

- Modify: `backend/src/mcp/server.ts`, `backend/src/mcp/guide.ts`
- Test: `backend/src/mcp/server.test.ts`, `backend/src/mcp/guide.test.ts`, `backend/src/app.test.ts`

**Interfaces:**

- Consumes: `findDeleteMatches`, `trashItem`, `purgeQuietly` (Tasks 2–3).
- Produces: tool `delete_feed_item`, input `z.object({ title?, type?, day?, dedupeKey? })` reusing the save schema's `title`, `type`, `dedupeKey` validators and `day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)`; a handler check that `dedupeKey` or `title` is present (else tool error `Give a title or a dedupeKey`). Annotations `{ destructiveHint: true, idempotentHint: false }`. Wrapped in `limited(limiter, 'Failed to delete feed item', …)`. Calls `purgeQuietly(now())` first, the same as `save_feed_item` now does. Results (JSON text, not `isError`):
  - one match → `trashItem(id, 'muse', now())`, then `{ status: 'trashed', id, title, type, day, note: 'Moved to the Trash; the owner can restore it for 30 days.' }` (if `trashItem` returns `false` because it vanished meanwhile, answer as no match);
  - none → `{ status: 'no_match', message: 'No item matched; nothing was deleted.' }`;
  - several → `{ status: 'ambiguous', message: 'Several items matched; nothing was deleted. Ask again with type, day or dedupeKey.', matches: DeleteMatch[] }` without `id`s.
- `SERVER_INSTRUCTIONS` gains: `Only delete an item with delete_feed_item when the owner asks you to; it goes to the Trash for 30 days.` The tool description starts with `Move one item to the Trash. Only use it when the owner asks you to delete an item.` and explains the title/type/day/dedupeKey matching and the day default. `uiGuideText` gains a rule line with the same "Only delete … when the owner asks" sentence.

- [ ] **Step 1: Write the failing tests** in `server.test.ts` (mock `findDeleteMatches`, `trashItem`, `purgeQuietly` from `../items/trash.js`; `MATCH` is a `DeleteMatch` fixture):

```ts
const del = async (args: Record<string, unknown>) =>
  (await connect()).callTool({ name: 'delete_feed_item', arguments: args })

it('lists delete_feed_item as destructive', async () => {
  const { tools } = await (await connect()).listTools()
  const tool = tools.find((t) => t.name === 'delete_feed_item')!
  expect(tool.annotations).toMatchObject({ destructiveHint: true })
  expect(tool.description).toMatch(/Only use it when the owner asks/)
})
it('instructions say to delete only when the owner asks', () => {
  expect(SERVER_INSTRUCTIONS).toMatch(/Only delete an item with delete_feed_item when the owner asks/)
})
it('one match is trashed by Muse', async () => {
  vi.mocked(findDeleteMatches).mockResolvedValue([MATCH])
  vi.mocked(trashItem).mockResolvedValue(true)
  const res = await del({ title: MATCH.title })
  expect(res.isError).toBeFalsy()
  expect(JSON.parse(textOf(res))).toMatchObject({ status: 'trashed', id: MATCH.id })
  expect(trashItem).toHaveBeenCalledWith(MATCH.id, 'muse', expect.any(Date))
})
it('passes title, type and day through', async () => {
  vi.mocked(findDeleteMatches).mockResolvedValue([])
  await del({ title: 'X', type: 'news', day: '2026-11-20' })
  expect(findDeleteMatches).toHaveBeenCalledWith({ title: 'X', type: 'news', day: '2026-11-20' }, expect.any(Date))
})
it('no match deletes nothing and says so', async () => {
  vi.mocked(findDeleteMatches).mockResolvedValue([])
  const res = await del({ title: 'Nope' })
  expect(JSON.parse(textOf(res))).toEqual({ status: 'no_match', message: 'No item matched; nothing was deleted.' })
  expect(trashItem).not.toHaveBeenCalled()
})
it('several matches delete nothing and list them', async () => {
  vi.mocked(findDeleteMatches).mockResolvedValue([MATCH, { ...MATCH, id: 'i_ffffffffffffffffffff', type: 'research' }])
  const body = JSON.parse(textOf(await del({ title: MATCH.title })))
  expect(body.status).toBe('ambiguous')
  expect(body.matches).toHaveLength(2)
  expect(trashItem).not.toHaveBeenCalled()
})
it('neither title nor dedupeKey is a tool error', async () => {
  expect((await del({ type: 'news' })).isError).toBe(true)
})
it('a malformed day is a tool error', async () => {
  expect((await del({ title: 'X', day: '20 Nov' })).isError).toBe(true)
})
it('save and delete purge expired trash', async () => {
  await save(loadFixture('sample-news'))
  vi.mocked(findDeleteMatches).mockResolvedValue([])
  await del({ title: 'X' })
  expect(purgeQuietly).toHaveBeenCalledTimes(2)
})
```

Update the existing `lists save_feed_item and get_ui_guide` test to expect three tools. In `guide.test.ts`: the guide contains `Only delete` and `when the owner asks`. In `app.test.ts`: `tools/call` for `delete_feed_item` on `/mcp` without the bearer token → `401` (same shape as the existing unauthenticated MCP test).

- [ ] **Step 2:** `npm test -- src/mcp src/app.test.ts` → FAIL.
- [ ] **Step 3:** Implement per Interfaces.
- [ ] **Step 4:** PASS; full backend check → green.
- [ ] **Step 5:** `git commit -m "feat(mcp): delete_feed_item moves the matching item to the trash"`

### Task 6: Frontend API and the `/trash` route

**Files:**

- Modify: `frontend/src/api.ts`, `frontend/src/types.ts`, `frontend/src/router.ts`
- Test: `frontend/src/api.test.ts`, `frontend/src/router.test.ts`

**Interfaces:**

- Produces:
  - `type TrashItem = { id: string; type: string; title: string; trashedAt: string; trashedBy: 'owner' | 'muse' }` in `types.ts`.
  - `api.deleteItem(id): Promise<void>` — `DELETE /api/items/:id`; resolves on `204` **and on `404`** (already gone); rejects otherwise.
  - `api.listTrash(): Promise<TrashItem[]>` — `GET /api/trash`, returns `.items`.
  - `api.restoreItem(id): Promise<void>` — `POST /api/trash/:id/restore`; rejects on any non-2xx.
  - `Route` gains `{ page: 'trash' }`; `parseRoute('/trash', '')` → `{ page: 'trash' }`; `routePath({ page: 'trash' })` → `/trash`.

- [ ] **Step 1: Write the failing tests:** `deleteItem` sends `method: 'DELETE'` with the bearer token to `http://api.test/api/items/i_x`; resolves on 404; rejects on 500. `listTrash` GETs `/api/trash` and returns the array. `restoreItem` POSTs `/api/trash/i_x/restore` with the token; rejects on 404. Router: `/trash` round-trips; `/trash/x` is the feed.
- [ ] **Step 2:** `cd frontend && npm test -- src/api.test.ts src/router.test.ts` → FAIL.
- [ ] **Step 3:** Implement on the unread branch's `send` helper. In `App.tsx`, make the route switch exhaustive with a placeholder only if TypeScript requires it now; `TrashPage` itself lands in Task 8.
- [ ] **Step 4:** `npm test && npm run lint && npm run build` → green.
- [ ] **Step 5:** `git commit -m "feat(frontend): api calls and route for the trash"`

### Task 7: Delete from the item page

**Files:**

- Modify: `frontend/src/pages/ItemPage.tsx`
- Test: `frontend/src/pages/ItemPage.test.tsx`

**Interfaces:**

- Consumes: `api.deleteItem` (Task 6).
- Produces: when `state.status === 'ready'`, a `Delete` button below the meta line. Clicking it shows (in place, `role="group"` with accessible name `Move to Trash?`) the text "Move to Trash?" and buttons "Move to Trash" / "Cancel". "Move to Trash" disables both buttons, awaits `api.deleteItem(id)`, then `navigate({ page: 'feed' })`; on failure shows `role="alert"` "Couldn't move this item to Trash." and re-enables. No Delete button for loading / missing / error states.

- [ ] **Step 1: Write the failing tests** (add `deleteItem` to the hoisted `api` mock):

```ts
describe('ItemPage delete', () => {
  it('asks before deleting and goes to the feed after', async () => {
    getItem.mockResolvedValue(response())
    deleteItem.mockResolvedValue(undefined)
    render(<ItemPage id={ID} navigate={navigate} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    expect(deleteItem).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: 'Move to Trash?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Move to Trash' }))
    expect(deleteItem).toHaveBeenCalledWith(ID)
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ page: 'feed' }))
  })

  it('Cancel keeps the item', async () => {
    getItem.mockResolvedValue(response())
    render(<ItemPage id={ID} navigate={navigate} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('group', { name: 'Move to Trash?' })).toBeNull()
    expect(deleteItem).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('a failed delete stays on the page with an error', async () => {
    getItem.mockResolvedValue(response())
    deleteItem.mockRejectedValue(new Error('500'))
    render(<ItemPage id={ID} navigate={navigate} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await userEvent.click(screen.getByRole('button', { name: 'Move to Trash' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't move this item to Trash.")
    expect(navigate).not.toHaveBeenCalled()
  })

  it('a missing item has no Delete button', async () => {
    getItem.mockResolvedValue(null)
    render(<ItemPage id={ID} navigate={navigate} />)
    await screen.findByText("This item doesn't exist.")
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })
})
```

(The repo has no `@testing-library/user-event`; use `fireEvent.click` where these show `userEvent.click`, no new dependency.)

- [ ] **Step 2:** `npm test -- src/pages/ItemPage.test.tsx` → FAIL.
- [ ] **Step 3:** Implement per Interfaces, styled like the existing bordered buttons.
- [ ] **Step 4:** `npm test && npm run lint && npm run build` → green.
- [ ] **Step 5:** `git commit -m "feat(frontend): delete an item from its page"`

### Task 8: Trash screen and the feed's Trash link

**Files:**

- Create: `frontend/src/pages/TrashPage.tsx`
- Modify: `frontend/src/pages/FeedPage.tsx`, `frontend/src/App.tsx`
- Test: `frontend/src/pages/TrashPage.test.tsx` (new), `frontend/src/pages/FeedPage.test.tsx`, `frontend/src/App.test.tsx`

**Interfaces:**

- Consumes: `api.listTrash`, `api.restoreItem`, `TrashItem`, `{ page: 'trash' }` (Task 6); `TypeBadge` from `FeedCard`; `formatDate`.
- Produces:
  - `TrashPage({ navigate })`: "← Feed" link (like `ItemPage`), `<h1>Trash</h1>`, the note "Items are removed for good 30 days after they're deleted.", loading / error-with-Retry states like `FeedPage`, "Trash is empty." when empty, else a list; each row (`role="listitem"`) shows the title (plain text, not a link), `TypeBadge`, "Deleted by you" / "Deleted by Muse", the `trashedAt` date in `<time>`, and a `Restore` button. Restore disables the button, awaits `api.restoreItem`, then removes the row; on failure the row stays and shows `role="alert"` "Couldn't restore this item.". `document.title` = `Trash · pigeon`.
  - `FeedPage`: a `Trash` link (`href="/trash"`, `navigate({ page: 'trash' })` on click) at the bottom of `<main>`, after "Load more", shown in every state.
  - `App`: renders `TrashPage` for `{ page: 'trash' }`.

- [ ] **Step 1: Write the failing tests.** `TrashPage.test.tsx`:

```ts
const t = (id: string, over: Partial<TrashItem> = {}): TrashItem => ({
  id, type: 'news', title: `Title ${id}`, trashedAt: '2026-11-20T03:00:00.000Z', trashedBy: 'owner', ...over,
})

it('lists trashed items with who deleted them', async () => {
  listTrash.mockResolvedValue([t('i_a', { trashedBy: 'muse' }), t('i_b')])
  render(<TrashPage navigate={navigate} />)
  const [a, b] = await screen.findAllByRole('listitem')
  expect(a).toHaveTextContent('Title i_a')
  expect(a).toHaveTextContent('Deleted by Muse')
  expect(b).toHaveTextContent('Deleted by you')
  expect(within(a).queryByRole('link')).toBeNull()
})
it('Restore removes the row', async () => {
  listTrash.mockResolvedValue([t('i_a')])
  restoreItem.mockResolvedValue(undefined)
  render(<TrashPage navigate={navigate} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Restore' }))
  expect(restoreItem).toHaveBeenCalledWith('i_a')
  await waitFor(() => expect(screen.queryByText('Title i_a')).toBeNull())
})
it('a failed restore keeps the row and says so', async () => {
  listTrash.mockResolvedValue([t('i_a')])
  restoreItem.mockRejectedValue(new Error('404'))
  render(<TrashPage navigate={navigate} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Restore' }))
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't restore this item.")
  expect(screen.getByText('Title i_a')).toBeInTheDocument()
})
it('shows an empty state', async () => {
  listTrash.mockResolvedValue([])
  render(<TrashPage navigate={navigate} />)
  expect(await screen.findByText('Trash is empty.')).toBeInTheDocument()
})
it('a failed load offers Retry', async () => {
  listTrash.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce([])
  render(<TrashPage navigate={navigate} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('Trash is empty.')).toBeInTheDocument()
})
```

`FeedPage.test.tsx`: `'the Trash link opens the trash'` — click `link` `Trash` → `navigate` called with `{ page: 'trash' }`; and in the pull-to-refresh describe, `'a pull drops an item Muse trashed'`: first load `[item('i_a'), item('i_b')]`, `pullDown(200)`, second load `[item('i_b')]` → `Title i_a` gone. `App.test.tsx`: at `/trash` the Trash page renders (heading `Trash`).

- [ ] **Step 2:** `npm test -- src/pages src/App.test.tsx` → FAIL.
- [ ] **Step 3:** Implement per Interfaces.
- [ ] **Step 4:** `npm test && npm run lint && npm run build` → green.
- [ ] **Step 5:** `git commit -m "feat(frontend): trash screen with restore, linked from the feed"`

### Task 9: End-to-end

**Files:**

- Create: `e2e/tests/trash.spec.ts`
- Modify: `e2e/fixtures/mcp.ts` (add `deleteItem(args: object): Promise<Record<string, unknown>>`, sharing the client setup with `saveItem` through a `callTool(name, args)` helper)

**Interfaces:**

- Consumes: `signIn`, `routeImages`; `fixture`, `RUN`, `saveItem`; copy and roles from Tasks 7–8.

- [ ] **Step 1: Write the tests:**

```ts
test.beforeEach(async ({ page }) => { await routeImages(page) })

test('delete from the item page, find it in Trash, restore it', async ({ page }) => {
  const title = `Trash me ${RUN}`
  const saved = await saveItem(fixture('sample-news'), { dedupeKey: `news:trash-owner-${RUN}`, title })
  await signIn(page)
  const card = page.getByRole('link', { name: new RegExp(title) })
  await expect(card).toBeVisible()
  await page.goto(new URL(saved.url).pathname)
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Move to Trash' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { name: 'pigeon' })).toBeVisible()
  await expect(card).toHaveCount(0)
  await page.getByRole('link', { name: 'Trash' }).click()
  const row = page.getByRole('listitem').filter({ hasText: title })
  await expect(row).toContainText('Deleted by you')
  await row.getByRole('button', { name: 'Restore' }).click()
  await expect(row).toHaveCount(0)
  await page.getByRole('link', { name: '← Feed' }).click()
  await expect(card).toBeVisible()
  await page.goto(new URL(saved.url).pathname)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
})

test('Muse deletes an item by title; it shows in Trash as deleted by Muse', async ({ page }) => {
  const title = `Muse trash ${RUN}`
  await saveItem(fixture('sample-news'), { title, dedupeKey: undefined, publishedAt: undefined })
  const result = await deleteItem({ title })
  expect(result).toMatchObject({ status: 'trashed' })
  expect(await deleteItem({ title })).toMatchObject({ status: 'no_match' })
  await signIn(page)
  await expect(page.getByRole('link', { name: new RegExp(title) })).toHaveCount(0)
  await page.getByRole('link', { name: 'Trash' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: title })).toContainText('Deleted by Muse')
})

test('Muse saving a trashed item brings it back unread', async ({ page }) => {
  const title = `Revive ${RUN}`
  const dedupeKey = `news:revive-${RUN}`
  await saveItem(fixture('sample-news'), { dedupeKey, title })
  await deleteItem({ dedupeKey })
  await saveItem(fixture('sample-news'), { dedupeKey, title })
  await signIn(page)
  await expect(page.getByRole('link', { name: new RegExp(title) }).getByTestId('unread-dot')).toBeVisible()
  await page.getByRole('link', { name: 'Trash' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: title })).toHaveCount(0)
})
```

- [ ] **Step 2: See it red.** Temporarily make `trashItem` in `backend/src/items/trash.ts` return `false` before doing anything, run `cd e2e && CI=1 npm test -- tests/trash.spec.ts` → FAIL. Restore with `git checkout backend/src/items/trash.ts`.
- [ ] **Step 3: See it green.** Same command → PASS; full `CI=1 npm test` and `npm run test:servers-stopped` → pass, nothing left listening.
- [ ] **Step 4:** `git commit -m "test(e2e): delete, trash, restore and Muse delete"`

### Task 10: README and whole-branch check

**Files:**

- Modify: `README.md`

- [ ] **Step 1:** Replace `- No delete tool and no editing in the web app.` with `- No editing in the web app. Deleting moves an item to the Trash (from the item page, or Muse's delete_feed_item); it can be restored for 30 days, then the backend removes it the next time the feed, the Trash or an MCP tool runs.` Add `delete_feed_item` wherever the README lists the MCP tools, and `trash` wherever it lists Firestore collections (`git grep -n "save_feed_item\|types/" README.md` to find them).
- [ ] **Step 2:** `backend`: `npm test && npm run test:db && npm run lint && npm run format:check && npm run build`
- [ ] **Step 3:** `frontend`: `npm test && npm run lint && npm run format:check && npm run build`
- [ ] **Step 4:** `e2e`: `CI=1 npm test && npm run test:servers-stopped`.
- [ ] **Step 5:** `git diff origin/main -- . | grep -n -E "eslint-disable|@ts-ignore|@ts-expect-error|biome-ignore"` → nothing. `git diff origin/main --stat -- firestore.rules firestore.indexes.json firebase.json .firebaserc` → empty.
- [ ] **Step 6:** `git commit -m "docs: README covers delete and the trash"`
- [ ] **Step 7:** One fresh review of the whole branch against the spec and this plan; fix what it finds. Ask the owner before pushing or opening a PR.
