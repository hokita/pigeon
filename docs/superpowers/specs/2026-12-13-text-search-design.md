# Text search: design

Status: draft, waiting for the owner's approval. Open questions are listed at the end; where the design
needs an answer, the recommended one is written in and marked "(recommended)".

Plan: `docs/superpowers/plans/2026-12-13-text-search.md`. UI images: `docs/superpowers/plans/images/`.

## Why

The feed is a newest-first list with type chips and an Unread toggle. To find something saved weeks
ago ("that Lumen-7 article", "the headphones price drop") the owner has to scroll and Load more until
they spot it. Search lets them type a word from the title or the text and get the matching items.

## How it works today (origin/main, 84cd0a5)

### Stored item (`items/{id}`, written by `backend/src/items/store.ts:75-92`)

| Field                                   | What it holds                                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `title`                                 | headline, ≤200 chars                                                                                          |
| `titleKey`                              | `normalizeTitle(title)`: trimmed, lowercased, whitespace collapsed (used by `delete_feed_item`)               |
| `summary`                               | 1–2 plain-text sentences, ≤500 chars, shown on the feed card                                                  |
| `content.markdown`                      | Muse's write-up in Markdown, ≤20,000 chars. This is the record; it is shown when the ui tree can't be         |
| `content.sources[]`                     | `{ title, url?, publisher?, publishedAt? }`, ≤30                                                              |
| `products[]`                            | `{ name, url, canonicalUrl, price, retailer?, … }`, ≤20                                                       |
| `uiJson`                                | the generative-UI tree as a JSON **string** (≤200 KB, ≤400 nodes) or `null` when the tree was invalid/missing |
| `uiStatus`, `uiSchemaVersion`           | `valid` / `invalid` / `missing`                                                                               |
| `type`                                  | slug, `/^[a-z][a-z0-9-]{0,31}$/`                                                                              |
| `dedupeKey`, `contentHash`              | identity and change detection                                                                                 |
| `publishedAt`, `createdAt`, `updatedAt` | Timestamps; `createdAt` survives re-saves                                                                     |
| `unread`                                | `true` on every save; set `false` by `POST /api/items/:id/read`                                               |

There is no separate "body" field. The readable text of an item lives in three places, often
overlapping: `title` + `summary` (plain), `content.markdown` (Markdown), and string props inside the
`uiJson` tree (`Header.text`, `Text.value`, `Markdown.value`, `Table` cells, `Timeline`/`Steps` items,
`Alert`, `Citation`, `Fact`, `Badge`, `Card.title`, `Tabs` labels, `Image.alt`, …). Muse usually
repeats the Markdown content in the tree, but the tree can hold text the Markdown doesn't (table cells,
facts). Source titles/publishers and product names are separate fields.

Trashed items are moved whole to `trash/{id}` (`backend/src/items/trash.ts:24-40`); they are not in
`items`.

**Item count / size.** Nothing in the repo records how many items exist, and production data was not
read. Assumption for this design: a few items a day, so roughly 500–2,000 items in the first year.
A typical item is a few KB to ~20 KB (Markdown + tree); the caps allow ~220 KB.

### Feed API

`GET /api/items?type=&unread=1&limit=&cursor=` (`backend/src/routes/items.ts:24-61`,
`backend/src/items/read.ts:82-105`): one Firestore query, `orderBy(createdAt desc, __name__ desc)`,
optional `where(type ==)` and `where(unread == true)`, `startAfter(cursor)`, `limit + 1`. The cursor is
base64url `{ createdAt, id }`. Default limit 20, max 50. Indexes in `firestore.indexes.json`:
`type+createdAt`, `unread+createdAt+__name__`, `type+unread+createdAt+__name__`. Items come back as
`FeedItemSummary` (no Markdown, no tree).

### Feed page

`frontend/src/pages/FeedPage.tsx`: heading `pigeon` with an `Unread` chip on the right, a horizontally
scrolling row of type chips (`All`, then one per type from `GET /api/types`), cards, `Load more`,
pull-to-refresh (refetches page 1 and types), a `Trash` link in the footer. Empty states: `No unread
items.` / `Nothing yet. Items Muse saves show up here.` URL state: `/?type=news&unread=1`
(`frontend/src/router.ts`). `App.tsx` remounts `FeedPage` whenever `routePath(route)` changes
(`key={routePath(route)}`) and remembers the last feed route; the item page's `← Feed` link returns to
it, so filters survive a round trip.

### MCP tools (`backend/src/mcp/server.ts`)

`save_feed_item` (schema `backend/src/items/input.ts:20-118`), `delete_feed_item`,
`create_image_upload`, `get_ui_guide`. Search does not change any of them (see "MCP" below).

### Tests and CI

- Backend: Vitest unit tests (`npm test`), Firestore emulator tests `*.db.test.ts`
  (`npm run test:db`, needs Java 21), supertest route tests, `indexes.test.ts` checks
  `firestore.indexes.json`.
- Frontend: Vitest + Testing Library (`FeedPage.test.tsx` mocks `../api`), `router.test.ts`.
- e2e: Playwright against the emulators (`e2e/tests/*.spec.ts`, items saved through MCP with
  `RUN`-suffixed titles).
- CI (`.github/workflows/ci.yml`) runs everything on pull requests. Deploys run on push to `main`
  with path filters: `backend.yml` (`backend/**`), `frontend.yml` (`frontend/**`, `firebase.json`,
  `.firebaserc`), `firestore-rules.yml` (`firestore.rules`, `firestore.indexes.json`, `firebase.json`).
- Java is not installed on this machine, so db tests and e2e run in CI only.

## Goals

- One search field on the feed that finds items whose title, summary, write-up, layout text, source
  titles or product names contain the words typed.
- Works for Japanese and English, including mixed text, without the owner thinking about spaces,
  case or full-/half-width characters.
- Combines with the type chips and the Unread toggle.
- Lives in the URL (`?q=`), so `← Feed`, back/forward and reload keep the search.
- Usable one-handed on the iPhone home-screen app.

## Non-goals

- Relevance ranking, fuzzy matching, spelling correction, synonyms, stemming.
- Searching from the item page, or highlighting inside the rendered item.
- Saved searches, search history, an MCP search tool for Muse.
- Searching the Trash (see open question 3).

## Anti-goals

- Search must never send an item's full text to the browser just to search it (the feed API sends
  summaries only today; keep it that way).
- No new paid service and no item data leaving the Firebase project.
- No cloud change the owner hasn't approved.

## Approaches

### A. Server-side scan on `GET /api/items?q=` (recommended)

The backend runs the existing feed query (same filters, same indexes, same ordering) and reads docs in
batches, builds each item's searchable text in memory (title, summary, Markdown with link targets
stripped, string props in the ui tree, source titles/publishers, product names/retailers), and keeps
the items whose folded text contains every folded query term. It stops after `limit` matches or after
scanning a budget of 500 docs, and returns a cursor pointing at the last doc it scanned, so "Search
older items" continues from there.

- Cost: one billed read per scanned doc. 1,000 items fully searched = 2 requests = 1,000 reads. The
  free tier is 50,000 reads/day (about 50 full searches of a 1,000-item feed per day, every day);
  beyond it, reads cost about $0.03 per 100,000 (≈ ¥0.005 per full search).
- Latency: a 500-doc batch moves ~2–10 MB from Firestore to Cloud Run in the same region and parses
  up to 500 small JSON trees: expected well under 2 s at the assumed size.
- No new field, no backfill, no new index, no rules change. Changing what is searchable or how text is
  normalized is a code change only.
- Grows linearly with the feed. Past ~5,000 items or ~2 s per batch, move to B.

### B. Stored folded `searchText` field + scan

Write a folded `searchText` string on every save (and keep it through trash/restore), backfill existing
items once, and scan with `select('searchText', …summary fields)` so only that field crosses the wire.

- Same billed reads as A (Firestore bills per doc, not per field), less transfer and CPU.
- Needs a one-off backfill that writes every production item (a cloud data change), and a re-backfill
  whenever the folding rules change. Re-saves already rewrite the doc, so new items are covered.
- Still a scan: Firestore has no substring or full-text query.

### C. Bigram token array + `array-contains`

Store the set of 2-character n-grams of the folded text (Japanese has no spaces, so word tokens don't
work), query `array-contains` one bigram of the query, then verify the full query in memory.

- Fewer reads on a large feed, but each array element is an index entry: thousands per item (Firestore
  caps a doc at 40,000 index entries), higher write and storage cost, a new composite index for each
  type/unread combination, a backfill, and only one `array-contains` per query.
- Overkill for a personal feed of this size.

### D. External index (Algolia, Typesense, Vertex AI Search)

Real ranking and tokenizers, but a new vendor or service, private item text leaving the project,
secrets, keeping it in sync on save/trash/restore/delete, and a monthly cost. Overkill.

### Rejected: client-side search over loaded items

The feed only holds the current page of summaries, so it would miss older items and all write-up text.
Loading everything into the browser breaks the anti-goal above.

**Recommendation: A**, with B as the planned upgrade if the feed outgrows it.

## Design (approach A)

### What is searchable

| Source                                  | Searched         | Notes                                                                                                                                                                                                                               |
| --------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`, `summary`                      | yes              |                                                                                                                                                                                                                                     |
| `content.markdown`                      | yes              | link and image targets `](…)` and bare URLs removed; Markdown markers are punctuation and harmless for substring matching                                                                                                           |
| ui tree (`uiJson`)                      | yes              | every string (and number) leaf except keys that hold URLs, ids or styling: `_type`, `$type`, `src`, `url`, `href`, `product`, `variant`, `size`, `color`, `align`, `justify`, `gap`, `padding`, `format`; `uiJson: null` is skipped |
| `content.sources[].title`, `.publisher` | yes              |                                                                                                                                                                                                                                     |
| `content.sources[].url`, product URLs   | no (recommended) | see open question 4                                                                                                                                                                                                                 |
| `products[].name`, `.retailer`          | yes              |                                                                                                                                                                                                                                     |
| `type`                                  | no               | the type chips do this                                                                                                                                                                                                              |

### Normalization (Japanese and English)

`fold(s) = s.normalize('NFKC').toLowerCase()` with runs of whitespace collapsed to one space.

- NFKC turns full-width Latin and digits into ASCII (`ＷＨ－２０００` → `wh-2000`), half-width kana into
  full-width (`ﾍｯﾄﾞﾎﾝ` → `ヘッドホン`), and the full-width space into a normal space.
- Matching is plain substring matching on the folded text, so Japanese needs no tokenizer:
  `値下げ` matches `…WH-2000 が値下げ`, `東京` matches `東京都`. The cost is that English matches inside
  words too (`art` matches `start`), which is acceptable for a personal feed.
- The query is folded the same way and split on spaces into terms; an item matches when it contains
  every term (AND). Quotes have no special meaning.
- Hiragana and katakana are not folded together (`へっどほん` does not match `ヘッドホン`); see open
  question 5.
- Limits: the query is trimmed; 1–100 characters and at most 5 terms, otherwise `400`.

### API

`GET /api/items?q=<text>&type=&unread=1&limit=&cursor=`

- Without `q`, unchanged.
- With `q`: the same Firestore query and indexes as today, read in batches of 100 with `limit + 1`
  look-ahead per batch, until `limit` matches are found or 500 docs are scanned.
- Response: `{ items, nextCursor, scanned }`. `items` are the usual summaries plus an optional
  `snippet` (≤120 chars of plain text around the first match) when no term appears in the title or
  summary. `nextCursor` is the cursor of the last scanned doc when more docs remain, else `null`;
  a page can have zero items and a non-null `nextCursor` ("nothing in the newest 500, keep looking").
- Ordering: newest first (`createdAt desc`), the same as the feed. No relevance ranking.
- Errors: `400` for a bad `q`, the same `500` handling as today.

### UI (feed page)

Images (iPhone width, 390 px, light mode, mock data):

| As-is                                                                    | To-be                                                                                              |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| ![Feed today](../plans/images/2026-12-13-text-search-asis-feed.png)      | ![Search field, no query](../plans/images/2026-12-13-text-search-tobe-idle.png)                    |
| ![Unread today](../plans/images/2026-12-13-text-search-asis-unread.png)  | ![Results for Lumen](../plans/images/2026-12-13-text-search-tobe-results.png)                      |
| ![Item page today](../plans/images/2026-12-13-text-search-asis-item.png) | ![Match only in the write-up: snippet](../plans/images/2026-12-13-text-search-tobe-body-match.png) |
|                                                                          | ![Search + Unread + price-watch](../plans/images/2026-12-13-text-search-tobe-combined.png)         |
|                                                                          | ![No results](../plans/images/2026-12-13-text-search-tobe-no-results.png)                          |

- **Placement:** a full-width rounded search field between the `pigeon`/`Unread` row and the type
  chips, with a magnifier icon and the placeholder `Search titles and text`. A `×` button clears it
  when it has text.
- **Submit, not as-you-type (recommended):** the search runs on Enter / the iOS keyboard's Search key
  (`<form role="search">`, `type="search"`, `enterKeyHint="search"`), and the field is blurred so the
  keyboard closes. As-you-type would cost a scan per keystroke and remount `FeedPage` on every
  character (it is keyed by the route). See open question 1.
- **URL:** `/?q=lumen&type=news&unread=1`. Submitting pushes a history entry; `×` navigates to the same
  route without `q`. The type chips and the Unread toggle keep `q`, and the search keeps the type and
  Unread state, so all three combine.
- **Results:** a status line `2 items match “Lumen”` (`1 unread price-watch item matches “値下げ”` when
  filters are on), then the usual cards with every occurrence of every term highlighted (`<mark>`) in
  the title and summary. When the match is only in the write-up, the card adds one line with the
  snippet, highlighted, under the summary. Unread dots and price changes stay as they are.
- **Load more:** the button reads `Search older items` while searching and follows `nextCursor`.
- **No results:** `No items match “ラーメン”.` (with filters: `No unread items match …`) and buttons
  `Search all items` (only when a type or Unread is on; drops them, keeps `q`) and `Clear search`.
  When the scan budget ran out with older items left: `No matches in the newest items.` plus
  `Search older items`.
- **Errors:** `Couldn't search.` with `Retry`, same pattern as `Couldn't load the feed.`
- **Pull to refresh:** re-runs the search from the top.
- **`← Feed`:** unchanged code; it returns to the last feed route, which now includes `q`, so the owner
  lands back on the same results. The item page itself is not changed.
- **iPhone:** the input uses 16 px text so iOS doesn't zoom on focus; the native search cancel button
  is hidden in favour of `×`; the field and chips fit at 390 px (see images); no fixed/sticky header
  is added, so pull-to-refresh keeps working.

The images were rendered from the real `FeedPage`/`ItemPage` components (as-is) and a throwaway
prototype (to-be) with mock data. The prototype highlights only the first occurrence and doesn't
normalize width when highlighting; the design above is what gets built.

### Trash

Not searched. The Trash page is a short list of titles; trashed items leave `items` entirely. A
restored item is searchable again because it is back in `items`. See open question 3.

### MCP

No change. `save_feed_item` already accepts any type slug and an optional `dedupeKey`; search reads
what is stored. No `search_feed_items` tool for Muse in this change.

### Performance and cost

At the assumed 500–2,000 items: one search request reads ≤500 docs, a full search of the whole feed
reads every item once. Expected Firestore cost stays inside the free tier for normal use. Cloud Run
memory: one batch of 100 docs at the 220 KB cap is ≤22 MB, inside the current instance size.
Backend logs record only the request outcome, never the query text (it is private).

### Cloud changes

Each needs the owner's explicit OK; none is done by the builder.

1. **None required for Firestore:** no new composite index (the `q` query uses the existing
   `type`/`unread`/`createdAt` indexes), no new field, no backfill, no rules change.
2. **Deploy:** merging to `main` deploys the backend (`backend.yml`) and the frontend
   (`frontend.yml`) through the existing workflows. That is the only production change, and it happens
   only when the owner merges.
3. **Later, only if B is adopted:** a one-off backfill that writes `searchText` to every production
   item. Not part of this change.

## Left to the builder

- Exact batch size (100) and scan budget (500) may be tuned if db tests show a reason.
- Snippet length and ellipsis style.
- Mapping highlight offsets in the browser back to the original text when NFKC changes length (fold
  code point by code point and keep a position map; if a range can't be mapped, show the card without
  that highlight).

## Open questions for the owner

1. **Submit or as-you-type?** Recommended: submit on Enter/Search key (bounded reads, simpler). As-you-
   type would need debouncing, `replaceState` for each keystroke and a non-remounting feed.
2. **Is the A → B upgrade path acceptable**, i.e. start with no stored field and no backfill, and add
   `searchText` + backfill only if search gets slow? (recommended: yes)
3. **Search the Trash?** Recommended: no. If yes: a separate search on the Trash page, not mixed into
   the feed.
4. **Search source URLs / domains** (e.g. typing `nikkei` to find items whose source is on that
   site)? Recommended: no for URLs, yes for the publisher name (already in the plan).
5. **Fold hiragana and katakana together** (`へっどほん` finds `ヘッドホン`)? Recommended: not now; it is
   a one-line change to `fold` later.
6. **Result count wording:** the status line counts matches found so far (`2 items match`), not the
   total across the feed, because the scan stops early. OK?
7. **Expected item count today:** the cost and latency numbers assume ≤2,000 items. If the feed is
   already much larger, B should be chosen now.
