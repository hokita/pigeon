# Remove the `note` Item Type Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `save_feed_item` refuses `type: 'note'` with a clear error, and `get_ui_guide` stops suggesting `note`, so every new save uses a specific type. Existing `note` items keep working.

**Architecture:** A `REFUSED_TYPES` list in `backend/src/items/input.ts` is checked in `parseFeedItemInput`, after the zod parse, as an extra issue on `type`. The shared zod `type` schema keeps only its pattern, so `delete_feed_item` still accepts every refused type. `uiGuideText` filters refused types out of "types already in use" and adds a rule. No frontend change, no data change.

**Tech Stack:** TypeScript, zod 4, Vitest, MCP server SDK, Firestore emulator for `*.db.test.ts`.

**Spec:** `docs/superpowers/specs/2026-12-13-remove-note-type-design.md`

**UI images:** the visible UI doesn't change. The refusal is only seen by Muse in the MCP result, and existing `note` items keep their chip, filter and badge. As-is at 390 px (real `FeedPage`/`ItemPage`, made-up data); to-be is identical:

| As-is (= to-be)                                                               |                                                                              |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| ![Feed with a note chip](images/2026-12-13-remove-note-type-asis-feed.png)    | ![Filtered to note](images/2026-12-13-remove-note-type-asis-filter-note.png) |
| ![Item page of a note item](images/2026-12-13-remove-note-type-asis-item.png) |                                                                              |

## Global Constraints

- Red/green TDD for every task: failing test, run it red, minimal code, run it green, commit.
- No code comments. No `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, or rule changes. No new dependencies. No global installs.
- The owner's decisions are in the spec (Decisions): refuse `note`, `other`, `misc`, `memo`, `general`; leave the 14 existing `note` items untouched (a relabel is a later, separate task).
- Refused list: `export const REFUSED_TYPES: readonly string[] = ['note', 'other', 'misc', 'memo', 'general']`.
- Error message (exact, `<type>` is the refused type): `"<type>" is too general; pick a type for what the item is about, e.g. dev, health, news, price-watch or research`. Through `formatIssues` it reads `Invalid input: type: "note" is too general; …`.
- Guide rule (exact): `- Pick a type for what the item is about (dev, health, news, price-watch, research, …); catch-all types like note, other, misc, memo and general are refused.`
- Guide wording change: `your own notes, findings and summaries can have none` → `your own findings and summaries can have none`.
- `type` description (exact): `What the item is about, as a short lowercase slug such as dev, health, news, price-watch or research. Reuse a type get_ui_guide lists when one fits. Catch-all types like note, other, misc, memo and general are refused.`
- No production data change. No change to `trash.ts`, `routes/items.ts` or the frontend.

## Review Focus

1. `delete_feed_item` with `title` + `type: 'note'` must still find and trash an old `note` item (the shared `type` schema must not refuse it). Test in Task 1.
2. Re-saving an existing `note` item with the same `dedupeKey` and `type: 'research'` relabels it: same id, `types/note` count goes down, `types/research` goes up. Test in Task 1.
3. A refused save writes nothing: no `items` doc, no `types/note` change. Test in Task 1.
4. `Note`/`NOTE` already fail the slug pattern; `notes`, `note-2`, `notebook` are still accepted (only the exact slug is refused). Test in Task 1.
5. `get_ui_guide` with stored types `['note']` only prints `(none yet)` rather than an empty list. Test in Task 2.

---

### Task 1: Refuse `note` on save

**Files:**

- Modify: `backend/src/items/input.ts` (`saveFeedItemShape.type` description, new `REFUSED_TYPES`, `parseFeedItemInput`)
- Test: `backend/src/items/input.test.ts`, `backend/src/mcp/delete.db.test.ts`, `backend/src/items/store.db.test.ts`, `backend/src/mcp/server.test.ts`

**Interfaces:**

- Produces: `export const REFUSED_TYPES: readonly string[]` from `backend/src/items/input.ts` (used by Task 2).

- [ ] **Step 1: Write failing tests**
  - `input.test.ts`, `refuses the catch-all type note`: `error({ ...loadFixture('sample-news'), type: 'note' })` equals `'Invalid input: type: "note" is too general; pick a type for what the item is about, e.g. dev, health, news, price-watch or research'`; `it.each(['other', 'misc', 'memo', 'general'])` gives the same message with that type in the quotes.
  - `input.test.ts`, `it.each(['notes', 'note-2', 'notebook'])('still accepts %j')`: `parsed(...).value.type` equals the input.
  - `server.test.ts`, in the listTools test: `save_feed_item` `type.description` matches `/Catch-all types like note are refused/`; `delete_feed_item` `type.pattern` is truthy and its description doesn't mention refusal.
  - `server.test.ts`, `save_feed_item refuses type note and saves nothing`: call with sample-news and `type: 'note'`; `isError` is `true`, body contains `too general`; `saveFeedItem` mock not called.
  - `delete.db.test.ts`, `an old item with a refused type can still be deleted by title and type` (use `note`; `delete_feed_item` accepts `type: 'general'` without a validation error, returning `no_match` when nothing matches): write an item doc directly with `saveFeedItem({ ...parsedNews, type: 'note', dedupeKey: 'note:old:2026-12-01' }, ui)` (bypassing `parseFeedItemInput`, as legacy data), then `call('delete_feed_item', { title, type: 'note' })` returns `status: 'trashed'` and `types/note` no longer exists.
  - `store.db.test.ts`, `re-saving a legacy note item with a new type relabels it`: save legacy `note` as above, then `saveFeedItem` with the same `dedupeKey` and `type: 'research'`; same id, status `updated`, `items/<id>.type` is `research`, `types/note` doesn't exist, `types/research.count` is 1.
- [ ] **Step 2: Run red** — `cd backend && npx vitest run src/items/input.test.ts src/mcp/server.test.ts` fails on the new tests; `npm run test:db` (runs every `*.db.test.ts` in the Firestore emulator; needs Java, which this machine lacks, so run it where Java is installed or in CI) — the two db tests pass already (they pin current behaviour) and must stay green.
- [ ] **Step 3: Implement** — add `REFUSED_TYPES`; in `parseFeedItemInput`, before the products loop, push `{ path: ['type'], message: <exact message> }` onto `extraIssues` when `REFUSED_TYPES.includes(input.type)`; change only the `.describe(...)` text of `saveFeedItemShape.type`. `delete_feed_item` keeps reusing `saveFeedItemShape.type` with its own description.
- [ ] **Step 4: Run green** — same commands pass; `npx tsc --noEmit`, `npm run lint`, `npm run format:check` pass.
- [ ] **Step 5: Commit** `feat(backend): refuse catch-all item types on save`

### Task 2: Stop suggesting `note` in the guide

**Files:**

- Modify: `backend/src/mcp/guide.ts:164-182` (`uiGuideText`)
- Test: `backend/src/mcp/guide.test.ts`, `backend/src/mcp/server.test.ts` (get_ui_guide test)

**Interfaces:**

- Consumes: `REFUSED_TYPES` from Task 1.

- [ ] **Step 1: Write failing tests** (`guide.test.ts`)
  - `leaves refused types out of the types in use`: `uiGuideText(['news', 'note', 'research', 'misc'])` contains `Item types already in use: news, research.`
  - `prints none yet when only refused types exist`: `uiGuideText(['note'])` contains `Item types already in use: (none yet).`
  - `asks for a specific type`: contains the exact guide rule from Global Constraints.
  - `no longer calls sourceless items notes`: contains `your own findings and summaries can have none` and not `your own notes`.
- [ ] **Step 2: Run red** — `cd backend && npx vitest run src/mcp/guide.test.ts` fails on all four.
- [ ] **Step 3: Implement** — filter `existingTypes` with `!REFUSED_TYPES.includes(t)` before joining; add the rule line right after the "types already in use" line; reword the sources line.
- [ ] **Step 4: Run green** — `npx vitest run` (whole backend unit suite), `npx tsc --noEmit`, `npm run lint`, `npm run format:check` pass.
- [ ] **Step 5: Commit** `feat(backend): stop suggesting note in get_ui_guide`

### Task 3: Final check

- [ ] **Step 1:** `cd backend && npm test`, then the db tests and `cd e2e && npx playwright test` where Java is available. The existing `note:`-prefixed dedupeKeys in `store.db.test.ts:258,264` and `e2e/tests/flow.spec.ts:157,162` use type `news` and stay as they are.
- [ ] **Step 2:** `git grep -n "'note'"` shows only `REFUSED_TYPES` and tests. The PR body says db and e2e tests need Java and are left to CI.
- [ ] **Step 3:** After deploy, the owner (not the implementer) can check `get_ui_guide` no longer lists `note`. Production items are not touched.
