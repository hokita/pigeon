# Text Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A search field on the feed that finds items by text in the title, summary, write-up, layout text, source titles and product names, combined with the type chips and the Unread toggle, kept in the URL as `?q=`.

**Architecture:** `GET /api/items?q=` runs the existing feed query (same filters, indexes, ordering and cursor), scans docs in batches of 100 up to 500 per request, builds each doc's searchable text in memory and keeps docs that contain every folded query term. Matches come back as the usual summaries plus an optional `snippet`. The frontend route gains `q`; `FeedPage` gets a search form, a status line, highlighted cards and a no-results state.

**Tech Stack:** Express 5 + firebase-admin Firestore, Vitest (+ Firestore emulator for `*.db.test.ts`), supertest; React 19 + Vite + Tailwind v4, Testing Library; Playwright against the emulators.

**Spec:** `docs/superpowers/specs/2026-12-13-text-search-design.md` (approach A)

**UI images:** as-is and to-be screenshots, 390 px wide, in `docs/superpowers/plans/images/`:

| As-is                                                                       | To-be                                                                                     |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| ![Feed today](images/2026-12-13-text-search-asis-feed.png)                  | ![Search field, no query](images/2026-12-13-text-search-tobe-idle.png)                    |
| ![Unread today](images/2026-12-13-text-search-asis-unread.png)              | ![Results for Lumen](images/2026-12-13-text-search-tobe-results.png)                      |
| ![Item page today (unchanged)](images/2026-12-13-text-search-asis-item.png) | ![Match only in the write-up: snippet](images/2026-12-13-text-search-tobe-body-match.png) |
|                                                                             | ![Search + Unread + price-watch](images/2026-12-13-text-search-tobe-combined.png)         |
|                                                                             | ![No results with Unread on](images/2026-12-13-text-search-tobe-no-results.png)           |

## Global Constraints

- Red/green TDD for every task: failing test, run it red, minimal code, run it green, commit.
- No code comments. No `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, or rule changes.
- No new dependencies. No global installs.
- Open questions 1–7 in the spec are answered by the owner before Task 1. This plan assumes the recommended answers (submit on Enter, no stored field, Trash not searched, URLs not searched, no kana folding).
- Fold: `s.normalize('NFKC').toLowerCase()`, whitespace runs collapsed to one space.
- Query: trimmed, 1–100 characters, at most 5 space-separated terms, all terms must match (AND); otherwise `400 { error: 'Invalid q' }`.
- Scan: batch size `100`, budget `500` docs per request; ordering `createdAt desc, __name__ desc`.
- Snippet: at most `120` characters of plain text, only when no term is in the title or summary.
- Not searched: `type`, source URLs, product URLs, ui keys `_type`, `$type`, `src`, `url`, `href`, `product`, `variant`, `size`, `color`, `align`, `justify`, `gap`, `padding`, `format`.
- Copy: placeholder `Search titles and text`; input label `Search items`; clear button label `Clear search`; status `N items match “q”` / `1 item matches “q”`, with `unread ` and the type inserted before `item(s)` when on (`1 unread price-watch item matches “値下げ”`); no results `No items match “q”.` / `No unread price-watch items match “q”.`; buttons `Search all items`, `Clear search`, `Search older items`; budget out `No matches in the newest items.`; error `Couldn't search.`
- No new Firestore index, field, backfill or rules change. `firestore.indexes.json` stays unchanged.
- Never log the query text. Never commit secrets, project IDs, emails, local paths or real item data; tests use fixtures and `RUN`-suffixed titles.
- Java is not installed locally: `npm run test:db` and e2e run in CI only. Write them, run everything else locally, and say so in the PR.

## Review Focus

- A search whose first 500 docs hold no match: must answer `items: []` with a non-null `nextCursor`, and the page must offer `Search older items`, not "No items match" (Task 2 db test, Task 6 test).
- Width/case variants: `ＷＨ－２０００`, `wh-2000` and `ﾍｯﾄﾞﾎﾝ` must find `WH-2000` / `ヘッドホン`, and highlighting must not slice a character in half when NFKC changes the length (Task 1 and Task 5 tests).
- Text only in the ui tree (a `Fact` value or `Table` cell) must match; a URL inside the tree or the Markdown must not (Task 1 tests).
- Changing a chip or the Unread toggle while searching keeps `q`; clearing the search keeps the type and Unread (Task 4 and Task 6 tests).
- `← Feed` from an item opened from results lands on the same results (Task 7 e2e).

---

### Task 1: Search text, folding and matching (backend, pure)

**Files:**

- Create: `backend/src/items/search.ts`
- Test: `backend/src/items/search.test.ts`

**Interfaces:**

- Produces:
  - `fold(s: string): string`
  - `parseQuery(raw: unknown): string[] | null` (folded terms, or `null` when invalid)
  - `searchableText(doc: DocumentData): { head: string; body: string }` (`head` = title + summary, `body` = everything else; both folded)
  - `matchesAll(text: { head: string; body: string }, terms: string[]): boolean`
  - `snippetFor(doc: DocumentData, terms: string[]): string | undefined`

- [ ] **Step 1: Write failing tests**
  - `fold`: `fold('ＷＨ－２０００ Ｈｅａｄｐｈｏｎｅｓ') === 'wh-2000 headphones'`; `fold('ﾍｯﾄﾞﾎﾝ') === 'ヘッドホン'`; `fold('a　 b\n c') === 'a b c'`.
  - `parseQuery`: `'  Lumen  7 '` → `['lumen', '7']`; `''`, `'   '`, `101` chars, 6 terms, a non-string, an array → `null`; exactly 100 chars and 5 terms → accepted.
  - `searchableText` with `loadFixture('sample-news')` saved shape (`{ title, summary, content, products, uiJson: JSON.stringify(ui) }`): `head` contains `'small models close the gap'`; `body` contains `'kestrel mini'` (Markdown), a `Timeline` title from the tree, a source publisher (`'northwind labs'`); `body` does not contain `'https://'` or `'northwind.example.com'`.
  - `searchableText` with `uiJson: null` returns text from Markdown only, no throw.
  - `searchableText` with a tree whose `Fact` has `value: '128k tokens'` and an `Image` with `src: 'https://img.example.com/x.png'`: `body` contains `'128k tokens'`, not `'img.example.com'`.
  - `matchesAll`: all terms across head and body → true; one term missing → false.
  - `snippetFor`: term only in Markdown → string ≤120 chars containing the term with surrounding text, plain (no `**`, `](`); term in title → `undefined`.
- [ ] **Step 2: Run red** — `cd backend && npx vitest run src/items/search.test.ts` fails (module missing).
- [ ] **Step 3: Implement** in `backend/src/items/search.ts`. Markdown: drop `](…)` targets and bare `https?://\S+` before folding. Tree: walk objects/arrays, collect string and number leaves, skip the denylisted keys from Global Constraints. `snippetFor` works on the unfolded body text, finds the first term via the folded copy, and cuts on code-point boundaries (`Array.from`).
- [ ] **Step 4: Run green** — same command passes; `npx tsc --noEmit`, `npm run lint`, `npm run format:check` pass.
- [ ] **Step 5: Commit** `feat(backend): fold and match searchable item text`

### Task 2: Scanning search query

**Files:**

- Modify: `backend/src/items/read.ts` (`listItems`, `FeedItemSummary`)
- Test: `backend/src/items/read.db.test.ts`

**Interfaces:**

- Consumes: Task 1 `parseQuery` output (`terms`), `searchableText`, `matchesAll`, `snippetFor`.
- Produces: `listItems(opts: { type?: string; unread?: boolean; terms?: string[]; limit: number; cursor?: string }): Promise<{ items: FeedItemSummary[]; nextCursor: string | null; scanned?: number }>`; `FeedItemSummary` gains `snippet?: string`. Exported constants `SEARCH_BATCH = 100`, `SEARCH_BUDGET = 500`.

- [ ] **Step 1: Write failing db tests** in a new `describe('listItems with terms')`:
  - `it('finds items by title, Markdown and ui text, newest first')`: save news, research, price-drop fixtures; a term only in research's Markdown → `[research]`; a term in two items → both, newest first.
  - `it('adds a snippet only when the match is outside title and summary')`.
  - `it('combines terms with type and unread')`: two matching items of different types, one marked read; `{ terms, type, unread: true }` → only the unread one of that type.
  - `it('stops at the scan budget and returns a cursor to continue')`: save one matching item first (the oldest), then write 500 newer non-matching docs directly with `getFirestore().collection('items').doc(...).set(...)` in the stored shape (fast); first call → `items: []`, `scanned: 500`, `nextCursor` non-null; second call with it → the matching item, `nextCursor: null`.
  - `it('pages through matches with limit')`: three matches, `limit: 2` → two plus cursor; next → one, `null`.
  - `it('does not search trashed items')`: save, `trashItem(id, 'owner')`, search its title → `[]`.
- [ ] **Step 2: Typecheck red** — `cd backend && npx tsc --noEmit` fails on the unknown `terms` option (db tests can't run locally).
- [ ] **Step 3: Implement** — when `opts.terms` is set: loop `query.startAfter(lastScanned).limit(SEARCH_BATCH)` until `limit` matches or `SEARCH_BUDGET` docs scanned or a short batch; `nextCursor` = cursor of the last scanned doc when the loop stopped early and the last batch was full, else `null`. Without `terms`, the code path is unchanged.
- [ ] **Step 4: Green** — `npx tsc --noEmit`, `npm run lint`, `npm test` pass locally. Db tests: CI.
- [ ] **Step 5: Commit** `feat(backend): search the feed by scanning items`

### Task 3: `q` on the items route

**Files:**

- Modify: `backend/src/routes/items.ts` (`parseListQuery`)
- Test: `backend/src/routes/items.test.ts`

**Interfaces:**

- Consumes: `parseQuery` (Task 1), `listItems` with `terms` (Task 2).
- Produces: `GET /api/items?q=` as in the spec.

- [ ] **Step 1: Write failing tests**
  - `GET /api/items?q=Lumen%207&type=news&unread=1` calls `listItems` with `{ type: 'news', unread: true, terms: ['lumen', '7'], limit: 20 }`.
  - `q=` empty, 101 chars, 6 terms, `q` given twice (`?q=a&q=b`) → `400 { error: 'Invalid q' }`, `listItems` not called.
  - No `q` → called without `terms` (existing tests stay green).
  - A failing `listItems` with `q` → `500`, and `console.error` is not called with the query text (spy on it and assert no argument contains `'Lumen'`).
- [ ] **Step 2: Run red** — `cd backend && npx vitest run src/routes/items.test.ts`.
- [ ] **Step 3: Implement** — `parseListQuery` reads `q`, rejects non-strings, maps through `parseQuery`.
- [ ] **Step 4: Run green** — same command, plus `npx tsc --noEmit`, `npm run lint`.
- [ ] **Step 5: Commit** `feat(backend): accept q on GET /api/items`

### Task 4: Route and API client carry `q`

**Files:**

- Modify: `frontend/src/router.ts`, `frontend/src/api.ts`, `frontend/src/types.ts`
- Test: `frontend/src/router.test.ts`, `frontend/src/api.test.ts`

**Interfaces:**

- Produces: `FeedRoute = { page: 'feed'; type?: string; unread?: true; q?: string }`; `api.listItems({ type?, unread?, q?, cursor? })` returning `{ items: FeedItemSummary[]; nextCursor: string | null; scanned?: number }`; `FeedItemSummary.snippet?: string`.

- [ ] **Step 1: Write failing tests**
  - `parseRoute('/', '?q=%E5%80%A4%E4%B8%8B%E3%81%92&type=news&unread=1')` → `{ page: 'feed', type: 'news', unread: true, q: '値下げ' }`.
  - `?q=%20%20` → no `q`; a 101-character `q` → no `q`.
  - `routePath({ page: 'feed', type: 'news', unread: true, q: 'a b' })` → `'/?type=news&unread=1&q=a+b'`, and it round-trips through `parseRoute`.
  - `api.listItems({ type: 'news', unread: true, q: 'Lumen 7' })` calls `/api/items?type=news&unread=1&q=Lumen+7`.
- [ ] **Step 2: Run red** — `cd frontend && npx vitest run src/router.test.ts src/api.test.ts`.
- [ ] **Step 3: Implement** — `q` is trimmed and kept only when 1–100 characters; written last in `routePath`.
- [ ] **Step 4: Run green** — same, plus `npx tsc --noEmit`, `npm run lint`.
- [ ] **Step 5: Commit** `feat(frontend): keep the search query in the URL`

### Task 5: Highlighting

**Files:**

- Create: `frontend/src/search/highlight.tsx`
- Test: `frontend/src/search/highlight.test.tsx`

**Interfaces:**

- Produces: `fold(s: string): string` (same rules as the backend); `highlightRanges(text: string, q: string): [number, number][]` (ranges in the original string, merged, sorted); `Highlight({ text, q }: { text: string; q: string }): JSX.Element` rendering `<mark>` for each range.

- [ ] **Step 1: Write failing tests**
  - `highlightRanges('Lumen-7 and lumen', 'LUMEN')` → `[[0, 5], [12, 17]]`.
  - `highlightRanges('WH-2000 が値下げ', 'ｗｈ－２０００ 値下げ')` → `[[0, 7], [10, 13]]`.
  - `highlightRanges('ﾍｯﾄﾞﾎﾝ', 'ヘッドホン')` covers the whole string (`[[0, 6]]`) and never splits `ﾄﾞ`.
  - Overlapping terms `'abc'`, `'bcd'` in `'abcde'` → `[[0, 4]]`.
  - `render(<Highlight text="Small Lumen" q="lumen" />)`: one `mark` with text `Lumen`; with `q=""` no `mark`.
- [ ] **Step 2: Run red** — `cd frontend && npx vitest run src/search/highlight.test.tsx`.
- [ ] **Step 3: Implement** — fold code point by code point, building the folded string and an array mapping each folded index to its source code-point range; find every occurrence of every folded term; map back and merge. A half-width kana followed by `ﾞ`/`ﾟ` is folded as one unit so `ﾄﾞ` maps to `ド`.
- [ ] **Step 4: Run green** — same, plus `npx tsc --noEmit`, `npm run lint`.
- [ ] **Step 5: Commit** `feat(frontend): highlight search terms`

### Task 6: Search on the feed page

**Files:**

- Modify: `frontend/src/pages/FeedPage.tsx`, `frontend/src/components/FeedCard.tsx`, `frontend/src/App.tsx` (pass `q`)
- Test: `frontend/src/pages/FeedPage.test.tsx`, `frontend/src/App.test.tsx`

**Interfaces:**

- Consumes: `FeedRoute.q`, `api.listItems({ q })` (Task 4), `Highlight` (Task 5).
- Produces: `FeedPage({ type?, unread?, q?, navigate })`; `FeedCard({ item, q?, navigate })`.

- [ ] **Step 1: Write failing tests** (layout and copy as in the to-be images and Global Constraints)
  - The page shows a `searchbox` named `Search items` with placeholder `Search titles and text`, between the heading row and the `Filter by type` nav.
  - Typing `Lumen` and pressing Enter calls `navigate({ page: 'feed', type: 'news', unread: true, q: 'Lumen' })` when rendered with `type="news" unread`; typing alone calls neither `navigate` nor `listItems` again.
  - Rendered with `q="Lumen"`: `listItems` called with `{ q: 'Lumen' }`; status `2 items match “Lumen”`; titles contain a `mark` with `Lumen`; a card with `snippet` shows it with a `mark`; the load button reads `Search older items` and calls `listItems` with `{ q: 'Lumen', cursor }`.
  - With `q="値下げ" unread type="price-watch"` and one item: status `1 unread price-watch item matches “値下げ”`.
  - Clicking a type chip or the Unread toggle while `q="x"` navigates with `q: 'x'` kept.
  - `Clear search` (the `×` button) navigates to `{ page: 'feed', type: 'news' }` when rendered with `type="news" q="x"`.
  - No results with `unread` on: text `No unread items match “ラーメン”.`, buttons `Search all items` (navigates to `{ page: 'feed', q: 'ラーメン' }`) and `Clear search`; without filters only `Clear search`.
  - `items: []` with a `nextCursor`: text `No matches in the newest items.` and a `Search older items` button; no `No items match`.
  - A rejected search shows `Couldn't search.` with `Retry`.
  - Pull to refresh while `q="x"` calls `listItems` with `{ q: 'x' }` and no cursor.
  - The input has class `text-base` (16 px; iOS doesn't zoom on focus).
  - `App.test.tsx`: going to `/?q=lumen`, opening an item and clicking `← Feed` lands on `/?q=lumen`.
- [ ] **Step 2: Run red** — `cd frontend && npx vitest run src/pages/FeedPage.test.tsx src/App.test.tsx`.
- [ ] **Step 3: Implement** — a `<form role="search">` with `<input type="search" enterKeyHint="search">` held in local state initialised from `q`; on submit, blur the input and `navigate` with the trimmed value (empty → route without `q`). `feedRoute(type, unread, q)` keeps `q` for chips and the toggle. `FeedCard` wraps title and summary in `Highlight` and renders `item.snippet` under the summary with a left border, as in `tobe-body-match.png`. Hide the WebKit cancel button (`[&::-webkit-search-cancel-button]:hidden`).
- [ ] **Step 4: Run green** — `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run format:check`, `npm run build`.
- [ ] **Step 5: Check at 390 px** — `npm run dev` with the emulators is not available locally (no Java); instead compare against the to-be images by rendering `FeedPage` with mocked `api` in a throwaway preview outside the repo, and confirm the field, chips and `Unread` fit without horizontal page scroll.
- [ ] **Step 6: Commit** `feat(frontend): search the feed`

### Task 7: End-to-end and docs

**Files:**

- Create: `e2e/tests/search.spec.ts`
- Modify: `README.md` (feed row in "Major files": mention search; API line if listed)

- [ ] **Step 1: Write the e2e test** — save three items through MCP with `RUN`-suffixed titles: one with a unique word only in its Markdown, one with a Japanese title containing `値下げ`, one unrelated. Sign in, search the Markdown word: one card, a snippet line with a `mark`; URL has `q=`. Search `ＷＨ－２０００ 値下げ` (full-width Latin) with the price-watch chip: one card, both terms highlighted. Open it, click `← Feed`: same URL and results. Turn on `Unread` after opening it: `No unread price-watch items match “値下げ”.` Click `Clear search`: URL without `q`, type kept.
- [ ] **Step 2: Typecheck** — `cd e2e && npx tsc --noEmit` passes. The run itself is CI only (no Java).
- [ ] **Step 3: README** — one line on search in the feed row and in "How it works" (search scans items server-side; nothing is indexed).
- [ ] **Step 4: Full local check** — backend `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run format:check`; frontend the same plus `npm run build`; `git diff origin/main -- firestore.indexes.json firestore.rules firebase.json` is empty.
- [ ] **Step 5: Commit** `test(e2e): search the feed`

## Cloud changes (owner's OK needed; not done by the builder)

- None for Firestore: no index, field, backfill or rules change (Task 7 Step 4 checks the files are untouched).
- Merging the PR to `main` deploys backend and frontend through `backend.yml` and `frontend.yml`. The owner merges.
