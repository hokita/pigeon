# pigeon Two-pane Reader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On desktop (from 1024px) the feed list and the open item sit side by side. Rows are compact and the chrome is one top bar. Phones keep today's page flow.

**Architecture:** Five PRs, one per step, each revertable on its own. No data, route or API change. The only backend edit is one line of Muse's UI guide in step 5. The reading pane mounts the existing `ItemPage`, which renders the item's stored generative-UI tree through `ItemRenderer`. Nothing re-implements it.

**Tech Stack:** React 19, Tailwind 4, Vite 8, Vitest + Testing Library, Playwright against the Firebase Auth and Firestore emulators, `lucide-react` (new, the one icon set).

**Spec:** the approved design page "pigeon redesign: Two-pane reader" (approved 2026-12-28, https://claude.ai/artifact/Dkc3advRJHXFDdPWnzAsMj). Its as-is was captured from `ceb7124`. This plan starts from `origin/main` `a8f2a75` (checked 2026-12-28), which has PRs #37–#44 on top.

## State on 2026-12-28 and what changed from the page

The page has five steps. Main already covers parts of them, and three merged PRs decided against parts of the page. The rule from t16: keep what those PRs decided, drop plan items main already has, and stop only if main conflicts with the direction itself. Nothing does. The direction (two panes on desktop, compact rows, one top bar, phone page flow) is unchanged.

| # | Page says | Main at `a8f2a75` | This plan | Source |
|---|---|---|---|---|
| D1 | Human type labels ("Price watch") | Done: `typeLabel` in `frontend/src/format.ts:25-28` | Dropped from step 1 | #42 |
| D2 | One filter row that includes Unread | Done: Unread is in `<nav aria-label="Filters">`, `FeedPage.tsx:217-228` | Dropped from step 1 | #41 |
| D3 | Unread at the end of the filter row | Unread comes **first**, with 8px extra space before All | Kept first. #41 moved it there because at the end it scrolled out of view on a 390px phone ("Unre…" was cut off) | #41 |
| D4 | Sign out inside an account menu | Sign out is a visible button in each page's top row | Kept as a visible button, at the right end of the top bar. #41 rejected a menu: "One control does not need a menu. A menu would hide it behind a tap." No account icon is added | #41 |
| D5 | A `Button` component | Shared class constants in `frontend/src/components/buttonClass.ts` | Kept the constants. #44 chose them over a component because a component would only wrap `className` | #44 |
| D6 | Search box as an 8px-radius box (mock) | Search box is a full pill | Kept the pill. #40's rule: one 8px radius for boxes, full round for pills | #40 |
| D7 | Step 4: map `aui.css` onto four font sizes through `scripts/vendor-aui-css.mjs` | Done: item pages use 12/14/16/24px | Dropped from step 4 | #39 |
| D8 | Step 5: don't render link cards when Sources link the same URLs (a render rule) | t16 ruled out hiding model-authored nodes at render time. The fixture and Muse's guide were fixed instead | Dropped. Step 5 only changes pigeon's own `PriceHistory` component. Stored items that still hold Citation cards or a price Table keep them | #43 |
| D9 | Chips in the order All, News, Price watch, Research | Chips follow `api.listTypes()` order | Kept the data order. The mock's order came from its fake data | — |
| D10 | Step 4 "Item chrome and type" | — | Step 4 is item chrome only (D7) | #39 |

## Global Constraints

- Breakpoint for two panes: **1024px** (`lg:`). Below it, phones and narrow windows keep the page flow.
- Feed list width in two-pane mode: **448px**. Reader content stays at most about **720px** wide.
- Font sizes: only 12/14/16/24px (`text-xs`, `text-sm`, `text-base`, `text-2xl`).
- Corners: `rounded-box` (8px, from `--radius`) for boxes, `rounded-full` for pills (#40).
- Colours: only the existing tokens in `frontend/src/index.css` (`--background`, `--foreground`, `--muted`, `--muted-foreground`, `--border`, `--primary`). Light and dark both checked.
- Icons: `lucide-react` only, decorative icons `aria-hidden` (Lucide's default). An icon-only control needs an `aria-label`.
- Routes stay `/`, `/?type=&unread=1&q=`, `/items/:id`, `/trash` (`frontend/src/router.ts`).
- No code comments, no lint suppression, no type escapes. Unit and e2e tests change only where the page itself changed. Each such change goes in the PR.
- Each PR has as-is and to-be screenshots, side by side, desktop 1280×800 and phone 390×844, light and dark, of every screen it changes. They come from a local emulator build with the repo fixtures and are hosted on the orphan branch `pr-assets/redesign` (the pattern #37–#44 used with `pr-assets/ui`).
- Checks before each push: frontend `lint`, `format:check`, `tsc --noEmit`, `knip`, `test`, `build`; backend the same plus `test:db` when backend files change; `node --test 'scripts/*.test.mjs'`; e2e `tsc --noEmit` and `playwright test`. The e2e emulators use ports 9199, 8181, 9160, 4410, 4510, 8190 and 5190 (`firebase.json`, `e2e/playwright.config.ts`). Eagle's 9299/4699/4799 don't overlap.

## Review Focus

1. **A long or Japanese title in a compact row or the top bar** must wrap, not overflow. `break-words` stays on the row title, and `flow.spec.ts` checks that there is no horizontal scroll at 375px.
2. **An item from an earlier year** must show the year ("Nov 15, 2025"); "Nov 15" alone would be wrong. Step 2 tests `formatRowDate`.
3. **Opening an item in the reader marks it read.** The list's dot must go without a reload. Step 3 tests it.
4. **Move to Trash from the reader** must drop the row from the list and clear the reader. Step 3 tests it in `App.test.tsx`; step 4 keeps that test green.
5. **Resizing across 1024px with an item open** must keep the item and the filters (the URL is the state). Step 3 tests both `matchMedia` states.
6. **A parent re-render must not post `markRead` again.** Step 3 tests that new `reader` callbacks don't re-run the mark.

---

## Step 1 (PR 1): One top bar on the feed

The feed's brand, search box and Sign out move into one full-width bar with a bottom border. On a phone the search box wraps to a second row inside the bar. The bar's inner width stays at the feed column (`max-w-3xl`) until step 3 widens it. Lucide icons replace the hand-drawn search icon and the "×" clear glyph. Item and Trash pages keep their "← Feed · Sign out" row (#41) until step 4.

**Files:**
- Create: `frontend/src/components/TopBar.tsx`
- Modify: `frontend/src/pages/FeedPage.tsx:168-228` (header, search form, filter row)
- Modify: `frontend/package.json`, `frontend/package-lock.json` (add `lucide-react` 1.96.0, exact pin like the other dependencies)
- Test: `frontend/src/pages/FeedPage.test.tsx`, `e2e/tests/search.spec.ts:77-88`

**Interfaces:**
- Produces: `TopBar({ onSignOut, children }: { onSignOut: () => void; children?: ReactNode })`. It renders `<header>` (the page's `banner` landmark) with the `pigeon` `<h1>`, then `children` (the search form), then `SignOutButton`. Step 3 reuses it for the two-pane shell.

- [ ] **Step 1: Write the failing test** in `FeedPage.test.tsx`, replacing "puts Sign out in the heading row":

```tsx
it('puts the brand, the search box and Sign out in one top bar, above the filters', async () => {
  render(<FeedPage navigate={navigate} onSignOut={onSignOut} />)
  const bar = screen.getByRole('banner')
  expect(within(bar).getByRole('heading', { level: 1, name: 'pigeon' })).toBeInTheDocument()
  expect(within(bar).getByRole('searchbox', { name: 'Search items' })).toBeInTheDocument()
  fireEvent.click(within(bar).getByRole('button', { name: 'Sign out' }))
  expect(onSignOut).toHaveBeenCalledTimes(1)
  expect(within(bar).queryByRole('navigation', { name: 'Filters' })).toBeNull()
  await cardLinks()
})
```

- [ ] **Step 2: Run it and see it fail**

Run: `cd frontend && npx vitest run src/pages/FeedPage.test.tsx -t "one top bar"`
Expected: FAIL, unable to find role "banner".

- [ ] **Step 3: Add `TopBar` and render the feed's search form inside it**

Bar: `border-b border-border`; inner grid `mx-auto max-w-3xl px-4 py-3`, columns `auto 1fr auto`. On a phone the search form spans all three columns on row 2. From `sm:` it sits in column 2 of row 1, between the brand and Sign out. DOM order is brand, search, Sign out, so the tab order matches what you see. `main` keeps `max-w-3xl mx-auto px-4` and starts with the pull indicator, then the filter row. Swap the inline `<svg>` for Lucide `Search` and the "×" text for Lucide `X`. Keep `aria-label="Clear search"`.

- [ ] **Step 4: Run the FeedPage tests and see them pass**

Run: `cd frontend && npx vitest run src/pages/FeedPage.test.tsx`
Expected: PASS. "shows a search field between the heading row and the type filter" still holds, because the heading comes before the box and the box before the filters in the DOM.

- [ ] **Step 5: Update the keyboard-focus e2e test**

`search.spec.ts` "the search box shows a focus outline when reached by keyboard" focused Sign out and pressed Tab. The search box now comes before Sign out. Change it to load the feed, press Tab once from the top of the page, and expect the search box to be focused. The outline assertions stay the same.

- [ ] **Step 6: Run every check (Global Constraints) and capture to-be screenshots**

Feed at 1280 and 390, light and dark, plus the feed with a query ("1 item matches"), next to the as-is captured before the change.

- [ ] **Step 7: Commit, push, open PR 1**

The PR includes this plan.

---

## Step 2 (PR 2): Compact feed rows

Rows replace the boxed `FeedCard`s. Each row: unread dot in a 24px left gutter, a meta line `Price watch · Dec 27` (muted, 14px), the title (16px, semibold), a summary clamped to 2 lines (muted, 14px), then the search snippet and the price line as today. Rows are separated by `border-b`, have no box and no gap, and use `hover:bg-muted`.

**Files:**
- Modify: `frontend/src/components/FeedCard.tsx` → rename to `frontend/src/components/FeedRow.tsx`. `TypeBadge` moves to `frontend/src/components/TypeBadge.tsx` because Item and Trash still use it until step 4.
- Modify: `frontend/src/format.ts` (add `formatRowDate`), `frontend/src/pages/FeedPage.tsx:287-293` (list without `gap-3`)
- Test: `frontend/src/format.test.ts`, `frontend/src/pages/FeedPage.test.tsx`

**Interfaces:**
- Produces: `formatRowDate(iso: string, now?: Date): string`. Asia/Tokyo, `en-US`. "Dec 27" in the current year, "Nov 15, 2025" otherwise.
- Produces: `FeedRow({ item, q, navigate })`. Step 3 adds `selected?: boolean` (sets `aria-current="page"` and `bg-muted`) together with its first use.

Tests, each written first:
- `format.test.ts`: `formatRowDate('2026-12-27T08:17:00Z', new Date('2026-12-28T00:00:00Z'))` is `'Dec 27'`. `formatRowDate('2025-11-15T00:00:00Z', new Date('2026-12-28T00:00:00Z'))` is `'Nov 15, 2025'`. `formatRowDate('2026-12-31T15:30:00Z', new Date('2026-12-31T16:00:00Z'))` is `'Jan 1'` (Tokyo date, so the year rolls over).
- `FeedPage.test.tsx`: replace "an unread item shows a dot and a bold title" with "an unread row shows a dot and says Unread to screen readers; a read row does not". The title weight no longer differs, as in the approved mock. The dot and the `sr-only` "Unread: " stay.
- `FeedPage.test.tsx`: "a row shows the type label and the short date in one meta line" expects text `News · Nov 15`.
- Long titles: the row keeps `break-words` from the card. No new test, because a test for it would pass before the change. The e2e "no horizontal scroll at 375px" (`flow.spec.ts:191`) still covers overflow.
- The search snippet loses its 2px left border (unslop-ui rule 1). The highlighted matches already set it apart from the summary.

The e2e `card(page, title)` helpers match links by name and keep working. Screenshots: feed at 1280/390, light and dark, plus the search state.

---

## Step 3 (PR 3): Desktop two-pane

From 1024px, `App` renders `ReaderLayout` for the feed and item routes. A full-width `TopBar` (brand, search, Sign out) sits over the feed list (448px, its own scroll) and the reader (the rest, its own scroll). The reader mounts the same `ItemPage`, which renders `ItemRenderer`. With no item open it says "Select an item to read it here." Below 1024px nothing changes. Trash is its own page at every width.

As built:
- `useWideLayout()` (`frontend/src/useWideLayout.ts`) reads `matchMedia('(min-width: 1024px)')` through `useSyncExternalStore`.
- `SearchForm` (`frontend/src/search/SearchForm.tsx`) moves out of `FeedPage` with its own draft state, so the wide top bar can hold it. Done first, as a refactor commit with no behaviour change.
- `appState.ts` holds the route reducer. It keeps `lastFeed` as before, plus the ids read or trashed in the reader. Those ids reset whenever the list's filters change or Trash is opened, so a restored item shows again.
- `FeedPage` and `ItemPage` take an optional `reader` prop. Its presence means the pane layout: no top bar or back row, no `<main>` of their own (`ReaderLayout` gives the reader pane the `<main>`), and pull to refresh is off. Pull to refresh listens to window scroll, and in two panes the window doesn't scroll. `FeedPage`'s `reader` carries `selectedId` (`aria-current="page"` on the row), `readIds` and `trashedIds`. `ItemPage`'s carries `onRead` and `onTrashed`.
- The list stays mounted while items change (keyed by `routePath(lastFeed)`), so its scroll and loaded pages survive. The reader pane is keyed by item id, so a new item starts at the top.
- The brand is the `<h1>` only while no item is open. The item title is the `<h1>` otherwise.
- Searching or picking a filter chip navigates to the feed route, which closes the open item. `/items/:id` URLs carry no filters.
- e2e: the default viewport is 900×720, so the existing specs keep covering the page flow that phones and narrow windows use. `two-pane.spec.ts` runs at 1280×800.

---

## Step 4 (PR 4): Item chrome

- Desktop reader: a toolbar row above the title with **Move to Trash** (Lucide `Trash2` + text) at the right. It replaces the "Delete" button above the content (`ItemPage.tsx:70-79`). The existing confirm row ("Move to Trash?" / Move to Trash / Cancel, `ItemPage.tsx:81-110`) stays, because the page didn't ask to remove it.
- Phone item page: a bar with **← Feed** (Lucide `ArrowLeft` + "Feed", accessible name "Feed") on the left and a **⋯** button (Lucide `Ellipsis`, `aria-label="More"`, `aria-expanded`) on the right. It opens a menu with **Move to Trash** and **Sign out**. Two actions justify a menu, so #41's "one control does not need a menu" doesn't apply here. Escape and an outside click close it, and focus returns to ⋯.
- Meta line: plain text `Written by Muse · News · Nov 15` (uses `formatRowDate`), not a `TypeBadge` pill. Trash rows get the same plain type text, and `TypeBadge.tsx` is deleted when nothing imports it (knip will flag it).
- e2e: the `'← Feed'` link name changes to `'Feed'` in `unread-filter`, `unread`, `search` and `trash` specs. `trash.spec.ts:25` `'Delete'` becomes `'Move to Trash'`, followed by the confirm.

As built:
- `MoreMenu` (`frontend/src/components/MoreMenu.tsx`) is the ⋯ menu: `aria-haspopup="menu"`, `aria-expanded`, `role="menu"`/`menuitem`, focus on the first item when it opens, ArrowUp/ArrowDown wrap, Escape returns focus to ⋯, an outside press or Tab closes it. A missing or failed item lists only Sign out.
- The confirm row moved into `TrashConfirm.tsx` and sits above the title in both layouts, so the menu and the reader button open the same row.
- The phone bar is a `<header>` outside `<main>`. Its link is `BackToFeedLink`, which the Trash page uses too (deviation: the plan only named the item page; the two links would otherwise differ). The Trash page keeps its visible Sign out (D4: one action, no menu).
- Trash rows read `Research · Deleted by Muse · 2026/12/28 09:22`. The date keeps the long form because the plan only changed the type.

Tests, each written first: `ItemPage.test.tsx` for the toolbar button, the menu's open/close/Escape/focus return, the plain meta text, and Move to Trash from the menu.

Screenshots: news and price items at 1280 (reader) and 390 (page), light and dark, plus the menu open on the phone.

---

## Step 5 (PR 5): Price product block

`PriceHistory` (pigeon's own registry component, `frontend/src/generative-ui/PriceHistory.tsx:15-41`) renders one block per product: product name; shop link (the product's `url` through `safeLinkUrl`, labelled with `retailer`); current price (24px, right); change line `−17.2% from ¥39,600` in green or red, or `No change`; then the `PriceChart`. The figcaption "N price checks recorded by pigeon" stays below the chart. The other nodes Muse writes (Fact, Table, Image) render unchanged (D8). The step adds a line to Muse's UI guide (`backend/src/mcp/guide.ts`): `PriceHistory` already shows the name, shop, price and change, so the layout shouldn't repeat them in a Table or Facts. The sample fixture is updated to follow it, as #43 did.

As built:
- The heading is `PriceProductHeader.tsx`, placed above the chart. It uses a two-column grid, so a long name wraps and the price stays on the right on phones.
- The change is `product.change` (since the previous check, the same number the feed row shows). The previous price is `price − change.amount`. An amount of 0 reads `No change`. Without a `change` (first check) there is no line.
- Green/red and the signed percent come from `components/priceChange.ts`, which `FeedRow` now shares.
- An unsafe product URL shows the shop name without a link. The `title` prop still overrides the product name.
- A product with a single check shows the header above the existing "First price check" Fact.
- The caption drops the product name ("2 price checks recorded by pigeon"), because the heading now shows it.
- The `PriceHistory` description Muse sees in the guide now says what it shows. The guide's priceWatch example becomes Markdown + `PriceHistory`.
- The sample fixture becomes Markdown + two `PriceHistory` nodes with no `title`. The Image, the Now/List price Facts and the Table are gone, matching the design page's mockup.

Tests, each written first: `PriceHistory.test.tsx` covers the block for a drop, a rise, no change, a product without a `retailer` (no shop link) and an unsafe URL (no link). The guide test checks the new line. The fixture test checks there is no price Table next to `PriceHistory`.

Screenshots: price item at 1280 and 390, light and dark.

**Risk:** Muse writes the layout. Stored items keep their trees, so old price items can still show a Table next to the new blocks. Revert this PR to get the old rendering back. No data changes.
