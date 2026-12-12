# Unread filter: design

Status: draft, waiting for the owner's approval. Open questions are listed at the end; the
recommended answer is written in where the design needs one, marked "(recommended)".

## Why

The unread indicator (2026-11-25) shows which items the owner hasn't opened, but they still have to
scroll the whole feed to find them. An "unread only" view lists just those, newest first, with the
type filter still usable on top.

## How it works today

- `GET /api/items?type=&limit=&cursor=` runs one Firestore query on `items`:
  `orderBy(createdAt desc, __name__ desc)`, optional `where(type == …)`, cursor `startAfter`,
  `limit + 1` to know whether there is a next page. Composite index: `type ASC, createdAt DESC`.
- Each item doc has `unread: true` after any save that writes it. `POST /api/items/:id/read`
  (sent when the item page opens) sets it to `false`. Docs saved before the indicator have no field
  and count as read. There is one owner, so the mark is not per user.
- `FeedPage` shows a row of chips (`All`, then one per type), `aria-pressed` for the active one, in a
  horizontally scrolling `nav` on mobile. The type lives in the URL (`/?type=news`). "Load more"
  appends the next page. Pull to refresh refetches page 1. The empty text is
  "Nothing yet. Items Muse saves show up here."
- Opening an item unmounts `FeedPage`; going back remounts it and refetches page 1, so unread state
  always comes from the server. The item page's "← Feed" link goes to `/` and drops the type filter.

## Goals

- One control that switches the feed between all items and unread items only.
- Works together with the type chips (unread + news).
- Load more and pull to refresh behave the same as today in either view.

## Non-goals

- An unread count (recommended: none; see the questions).
- "Mark all read", marking unread again, or any change to how an item becomes read.
- Any change to Muse's MCP tools or instructions.
- Remembering the choice across app launches (recommended: no; see the questions).

## Anti-goals

- An unread view that shows an empty page with "Load more" because the unread items are further
  down. Pages must be pages of unread items.
- A filter that works in tests and fails in production because a Firestore index is missing.

## Approaches

1. **Filter the loaded items in the browser.** No backend change. But a page of 20 can hold zero
   unread items, so the view shows "nothing" while unread items sit on later pages, and "Load more"
   pages through read items. Rejected: breaks pagination.
2. **Filter in the Firestore query (recommended).** `GET /api/items?unread=1` adds
   `where('unread', '==', true)` to the same query. Docs without the field are left out, which is
   exactly "count as read". Same cursor format and ordering, so Load more and refresh are unchanged.
   Needs two composite indexes (`unread, createdAt desc` and `type, unread, createdAt desc`). The
   emulator doesn't enforce indexes, so a unit test checks `firestore.indexes.json` instead.
3. **Hybrid: server filter plus keeping just-read items on screen.** Approach 2, plus the feed
   remembers which items were shown so an item read while the filter is on stays until a pull to
   refresh. Needs a feed cache across the item page (today `FeedPage` refetches on every return).
   More state for little gain; not recommended now.

## What the owner sees (approach 2)

```
pigeon                                   [ Unread ]
[ All ] [ price-watch ] [ news ] [ research ] →
┌──────────────────────────────────────────────┐
│ news · Dec 12                                │
│ ● **Title of an unread item**                │
│ summary…                                     │
└──────────────────────────────────────────────┘
```

- A single toggle chip **"Unread"** on the same line as the "pigeon" heading, right-aligned, in the
  existing chip style (`rounded-full border`, filled when `aria-pressed="true"`). It stays visible on
  a phone, where the type row scrolls sideways. (recommended)
- On: the URL gains `unread=1` (`/?unread=1`, `/?type=news&unread=1`), so browser and iOS back,
  reload and shared links keep it. Choosing a type chip keeps it on; turning it off keeps the type.
- Empty unread view: "No unread items." (recommended; no extra button).
- An item opened from the unread view is read when the owner comes back, so it is gone from the list
  (the feed refetches on return, as today). (recommended)
- No count on the chip. (recommended)

## Technical shape

- Backend `listItems({ type?, unread?, limit, cursor? })`: when `unread` is true, add
  `where('unread', '==', true)`.
- Route `GET /api/items`: `unread` is either absent or exactly `1`; anything else answers `400`,
  like a bad `type`.
- `firestore.indexes.json`: add
  `items: unread ASC, createdAt DESC, __name__ DESC` and
  `items: type ASC, unread ASC, createdAt DESC, __name__ DESC`. A backend unit test reads the file
  and asserts both are present.
- Frontend `api.listItems({ type?, unread?, cursor? })` sends `unread=1`.
- `Route` feed gains `unread?: true`; `parseRoute` reads `unread=1`, `routePath` writes it after
  `type`. `App` keys `FeedPage` on type + unread so switching refetches cleanly.
- `FeedPage` gets `unread` from the route, passes it to every `listItems` call (first load, Load
  more, refresh), renders the toggle and the empty text.
- No change to Firestore rules (deny-all; only the Admin SDK reads).

## Rollout risk

`firestore.indexes.json` is deployed by its own workflow on `main`, separately from the backend
deploy, and new indexes take a few minutes to build. Until they are ready, `?unread=1` answers 500
and the feed shows "Couldn't load the feed" with Retry. The default view is untouched. Accepted as
a short, self-healing window.

## Open questions for the owner

1. **"← Feed" on the item page.** Today it always goes to `/`, dropping the type filter. With an
   unread view that means opening an unread item and tapping "← Feed" lands on the full feed.
   Recommended: make "← Feed" return to the feed view the owner came from (type and unread),
   falling back to `/` when the item was opened directly. Include this, or leave "← Feed" as is
   (browser/iOS back already keeps the filter)?
2. **Items read while the filter is on.** Recommended: they disappear when you come back (the
   feed refetches). Or should they stay until a pull to refresh (approach 3, more work)?
3. **Remember the choice?** Recommended: only in the URL, so the home-screen app always opens on
   all items. Remembering it across launches would need a stored setting (browser storage differs
   between Safari and the home-screen app, so it would be a backend setting).
4. **Unread count.** Recommended: none, as decided for the indicator. A count on the chip would
   need an extra count query per load (or a maintained counter).
5. **Control and wording.** Recommended: one "Unread" toggle chip next to the heading. Alternatives:
   an "Unread" chip at the start of the type row (scrolls away on a phone), or a two-part
   "All / Unread" switch.

## Left to the builder

Exact spacing and alignment of the toggle within the existing style; test names.
