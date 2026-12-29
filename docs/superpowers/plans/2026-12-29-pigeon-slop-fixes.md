# pigeon slop fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix what the 2026-12-29 slop audit found: 6 core PRs that change no visible behaviour, plus 9 optional PRs (copy, layout or behaviour) that can each be approved or dropped on its own.

**Architecture:** Each PR branches from `origin/main` and stands alone. Core PRs K1–K6 are docs, data guards, type boundaries and file splits. Optional PRs O1–O9 change what the owner sees, and each one ships only if approved. No PR changes an API route, a Firestore collection or the MCP tool schema. The one backend behaviour change is K4, which parses stored documents instead of casting them.

**Tech Stack:** React 19, Tailwind 4, Vite 8, Vitest + Testing Library, Express 5, firebase-admin, zod 4, Playwright against the Firebase emulators, Node 26.15.1 (built-in TypeScript type stripping for the root script test).

**Spec:** the audit report `pigeon-slop-audit.md` (2026-12-29, origin/main `b0f7dfd`, not committed). Finding IDs (#1–#10, U1–U9, C1–C13, D1–D12) refer to it. As-is and to-be screenshots for every optional PR are on the plan page "pigeon slop fixes plan" (HTML, not committed).

**Status:** Approved 2026-12-29: core PRs, decisions as recommended; optional not approved.

**Changes during the work (2026-12-29):** K3's Dependabot group is not needed: npm limit 0 by design (security updates only; the daily audit covers the rest). K7 is an addition found during the work: backend test files are never typechecked.

## Global Constraints

- Red/green TDD: every task writes its failing test first (owner's CLAUDE.md).
- No code comments, no lint or type suppressions, no `as unknown`/`as any`/`as never`; the only allowed exception is one narrow cast at a third-party boundary, reported in the PR (C1).
- Before writing code: invoke `unslop-code`. Before touching UI: invoke `unslop-ui`. Before writing a README, doc or PR description: invoke `unslop-docs`.
- Font sizes stay 12/14/16/24 px; one radius `rounded-box` (8 px) plus `rounded-full` for pills; colours only from the tokens in `frontend/src/index.css`; icons only from `lucide-react`.
- New animation: none (no `animate-pulse`; skeletons are static).
- Every UI PR attaches as-is and to-be screenshots at 390×844 and 1440×900, light and dark, of each changed screen, plus a contrast check (≥ 4.5:1 for text).
- Each PR passes in its package: `npm run lint`, `npm run format:check`, `npx tsc --noEmit`, `npm run knip`, `npm test`; backend also `npm run test:db`; e2e runs in CI (`ci.yml`).
- One PR per task below; PR descriptions end with the Claude Code line from the owner's attribution rule.
- Sizes: S ≤ 2 h, M ≤ half a day, L ≤ 1 day, tests included.

## Decisions needed before the gated PRs

| #       | Question                                                               | Recommendation                                                                                              | Why                                                                                  | Trade-off                                                                                                                                     |
| ------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1 (O5) | Which date does a feed row show?                                       | The saved date (`createdAt`), which is the sort order. The item page says "Saved Dec 28 · published Nov 15" | The dates in the list then always run newest first                                   | The row no longer shows when the article came out; it's one tap away                                                                          |
| Q2 (O6) | Confirm or undo for Move to Trash?                                     | Trash at once and show "Moved to Trash. Undo" until the next navigation                                     | The action can be reversed, so a confirmation step only adds a tap and repeated copy | A stray tap trashes the item; Undo or the Trash page brings it back. The cheaper alternative: keep the confirmation and fix only its copy (S) |
| Q3 (O9) | Is the 2-second read-mark wait in `api.ts` intended?                   | Replace it with the read ids the app already tracks (`appState.seen`)                                       | It removes a timed wait over a race                                                  | If a mark request fails, the row looks read until the next reload, while the server still says unread                                         |
| Q4 (O1) | How does an item page know the item is in the Trash?                   | Frontend wording only: "This item isn't in the feed. It may be in the Trash." plus a link                   | No API change                                                                        | The same text shows for an id that never existed (only possible with a hand-typed URL)                                                        |
| Q5      | Keep logging the email of rejected sign-ins (`auth.ts:30-34`)?         | Keep it, so no PR                                                                                           | It's the only record of which account tried; the logs are private to the project     | The email stays in Cloud Logging for the retention period                                                                                     |
| Q6      | Is Phase 4 (Muse setup guide, prompts, the scheduled-task check) done? | Your answer decides D11 in K1. Until then K1 dates the README line                                          | —                                                                                    | —                                                                                                                                             |

## Review Focus

1. The allowlist changes while the app is open, so a refresh, pull or Load more gets a 401. Expected: the access message, not "Couldn't refresh". Test in O1 (Task O1, step 1, third test).
2. Undo after Muse has already restored or re-trashed the item, so `restoreItem` fails. Expected: "Couldn't restore. Open the Trash to restore it." with a Trash link. Test in O6 (step 1, fourth test).
3. A long title or meta line in the new Trash rows at 390 px. Expected: the text wraps and the Restore button keeps its width (`shrink-0`). Test in O7 (step 1, second test).
4. Documents saved before a field existed (no `products`, no `unread`, no `publishedAt`, no `uiJson`). Expected: K4's parsers accept exactly what `read.ts` accepts today through its `??` fallbacks. Test in K4 (step 1, "legacy shapes").
5. Dark mode on every new surface: skeleton bars, the undo bar, the highlight, the filled login button. Expected: visible in both schemes, with text at ≥ 4.5:1. Checked by the contrast script in each UI PR's acceptance step.

---

## Core PRs (no visible behaviour change)

### Task K1: Docs say what main does (D1–D8, D10, D12, and D11 after Q6)

**Files:**

- Modify: `README.md:25,37-38,122-123,132-133,135-253`
- Create: `docs/deploy.md` (README lines 135–253, reworded as a runbook for rebuilding the project and rotating the MCP token)
- Delete: `docs/superpowers/plans/2026-12-28-pigeon-two-pane-redesign.md`
- Modify: `docs/superpowers/specs/2026-11-15-pigeon-design.md:1-3` (banner), `docs/spec/2026-11-15-pigeon-spec.md:1` (pointer line)

- [ ] **Step 1:** README fixes: line 25 lists all 4 tools (add `create_image_upload`); lines 37–38 say "item (with Move to Trash)" and "highlighting in feed rows", and add a row for `frontend/src/pages/ReaderLayout.tsx` + `frontend/src/useWideLayout.ts` ("two panes from 1024 px"); line 123 says "Move to Trash (the item's More menu on a phone, the button above the item on desktop)"; line 132 drops the bundle number and keeps "isn't code-split"; line 133 moves to a new "## Deploy" section.
- [ ] **Step 2:** Move README 135–253 to `docs/deploy.md`. The README keeps two lines: pushes to `main` deploy through the three workflows, and "Rebuilding the project or rotating the token: docs/deploy.md". Remove the past-tense handover lines ("give the project ID … to whoever adds the deploy workflows", "the same PR removes …").
- [ ] **Step 3:** Shorten README "Decisions" (107–117) to tree format, validation twice, content as the record, and images in Firestore, each one line with its reason; link the design doc for the rest.
- [ ] **Step 4:** Design doc banner: "Design as of 2026-11-15. Current behaviour is in the README; known differences: search exists (#29), the fallback has no Header, the feed uses rows, there are two panes from 1024 px, and `/trash`, `?unread`, `?q` exist." Spec line 1: add "Design: docs/superpowers/specs/2026-11-15-pigeon-design.md".
- [ ] **Step 5:** Delete the merged two-pane plan.
- [ ] **Step 6: Verify**
      Run: `rg -n "Delete button|feed cards|650 KB|two-pane-redesign" README.md docs` → no output.
      Run: `cd frontend && npx prettier --check ../README.md ../docs` → "All matched files use Prettier code style!"
- [ ] **Step 7: Commit** `git add README.md docs && git commit -m "Docs: README matches main, deploy runbook in docs/deploy.md, drop the merged plan"`

### Task K2: Sample fixtures follow the UI guide (D9)

**Files:**

- Modify: `fixtures/sample-news.json`, `fixtures/sample-research.json` (remove `ui.root.children[0]`, the Header)
- Test: `backend/src/mcp/guide.test.ts`

- [ ] **Step 1: Write the failing test** in `guide.test.ts`:

```ts
it.each(['sample-news', 'sample-research', 'sample-price-drop'] as const)(
  '%s does not open its layout with a Header',
  (name) => {
    expect(loadFixture(name).ui.root.children[0]._type).not.toBe('Header')
  }
)
```

- [ ] **Step 2:** `cd backend && npx vitest run src/mcp/guide.test.ts` → FAIL for sample-news and sample-research.
- [ ] **Step 3:** Remove the leading Header node from both fixtures.
- [ ] **Step 4:** `npm test` in backend and frontend → PASS (no test asserts the removed text, checked with `rg` on 2026-12-29).
- [ ] **Step 5: Commit** `git add fixtures backend/src/mcp/guide.test.ts && git commit -m "Fixtures: no leading Header that repeats the title"`

### Task K3: Drift guards and leftovers (C5, C10, C11, C12)

**Files:**

- Create: `backend/src/ui/allowedTypes.ts`, `backend/src/trackingParams.ts`, `frontend/src/generative-ui/allowedTypes.ts`, `frontend/src/generative-ui/trackingParams.ts`
- Create: `scripts/ui-contract.test.mjs`
- Modify: `backend/src/ui/library.ts:10`, `backend/src/urls.ts:5-31`, `frontend/src/generative-ui/library.tsx:10-30`, `frontend/src/generative-ui/canonicalUrl.ts:1-25`
- Modify: `backend/src/items/store.ts:26-33` (clock parameter), `backend/src/items/store.db.test.ts:78,339`, `backend/src/items/read.db.test.ts:13`
- Modify: `frontend/src/index.css:10-11,37-38`, `e2e/package.json` (firebase-tools 16.0.1), `frontend/package.json` (typescript-eslint 8.75.0)

**Interfaces:**

- Produces: `export const ALLOWED_TYPES: readonly string[]` in each `allowedTypes.ts`; `export const TRACKING_PARAMS: readonly string[]` in each `trackingParams.ts`; none of these files import anything.
- Produces: `saveFeedItem(input: FeedItemInput, ui: StoredUi | null, now?: Timestamp): Promise<SaveResult>` (default `Timestamp.now()`).

- [ ] **Step 1: Write the failing contract test** `scripts/ui-contract.test.mjs` (runs under `node --test`, which strips the TypeScript types):

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as backendLimits from '../backend/src/ui/limits.ts'
import * as frontendLimits from '../frontend/src/generative-ui/limits.ts'
import { ALLOWED_TYPES as backendTypes } from '../backend/src/ui/allowedTypes.ts'
import { ALLOWED_TYPES as frontendTypes } from '../frontend/src/generative-ui/allowedTypes.ts'
import { TRACKING_PARAMS as backendParams } from '../backend/src/trackingParams.ts'
import { TRACKING_PARAMS as frontendParams } from '../frontend/src/generative-ui/trackingParams.ts'

test('both packages enforce the same UI limits', () =>
  assert.deepEqual(frontendLimits.UI_LIMITS, backendLimits.UI_LIMITS))
test('both packages allow the same components', () =>
  assert.deepEqual([...frontendTypes].sort(), [...backendTypes].sort()))
test('both packages strip the same tracking parameters', () =>
  assert.deepEqual([...frontendParams].sort(), [...backendParams].sort()))
```

- [ ] **Step 2:** `node --test scripts/ui-contract.test.mjs` → FAIL (the files don't exist yet).
- [ ] **Step 3:** Move each list into its new file and import it where it was; `library.ts`, `library.tsx`, `urls.ts` and `canonicalUrl.ts` keep their exports' names and behaviour.
- [ ] **Step 4:** `node --test 'scripts/*.test.mjs'` → PASS; `npm test` in both packages → PASS.
- [ ] **Step 5:** Clock: add the `now` parameter to `saveFeedItem`; in the two db tests replace each `setTimeout` sleep with `saveFeedItem(..., Timestamp.fromMillis(base + n))`, with an increasing `n`. In `read.db.test.ts` `save()`, pass an increasing timestamp. Run `npm run test:db` → PASS.
- [ ] **Step 6:** Delete `--popover` and `--popover-foreground` (both schemes). Bump the two versions. Dependabot group: not needed: npm limit 0 by design. Run `npm ci && npm test` in `e2e`, `frontend` and `backend`.
- [ ] **Step 7: Commit** per concern: contract test + extraction; clock; tokens and versions.

### Task K4: Typed boundaries (C1, C2, C3, C4)

**Files:**

- Create: `backend/src/items/docs.ts`, `backend/src/items/docs.test.ts`
- Create: `backend/src/ui/officialSchemas.ts`, `frontend/src/generative-ui/officialSchemas.ts` (+ tests)
- Create: `frontend/src/apiSchemas.ts`, `frontend/src/apiSchemas.test.ts`
- Modify: `backend/src/items/effects.ts:39,60,119`, `store.ts:55,88`, `trash.ts:62,78,96`, `read.ts:164`, `input.ts:184,227`, `backend/src/ui/library.ts:115,126,148`, `backend/src/ui/validate.ts:37,85,113,135`, `backend/src/middleware/auth.ts:40`, `backend/src/mcp/guide.test.ts:60`
- Modify: `frontend/src/api.ts:24`, `frontend/src/generative-ui/library.tsx:33,45-76`, `frontend/src/generative-ui/guard.ts:18`

**Interfaces:**

- Produces (backend): `parseItemDoc(data: DocumentData): ItemDoc`, `parseObservation(data: DocumentData): Observation`, `parseTrashDoc(data: DocumentData): TrashDoc`, `parseStoredUi(json: string): StoredUi`. Each throws `StoredDocError` (message names the collection and the field) on bad data. Timestamps are checked with `z.instanceof(Timestamp)`.
- Produces (both packages): `objectShape(schema: unknown): z.ZodRawShape` (throws when `schema` isn't a `z.ZodObject`).
- Produces (frontend): `request<T>(path: string, schema: z.ZodType<T>): Promise<T>`; schemas `feedPageSchema`, `typesSchema`, `itemResponseSchema`, `trashListSchema` matching `frontend/src/types.ts`. A response that fails its schema throws `ApiError(0)` and shows the normal error state.

- [ ] **Step 1: Write the failing tests:**
  - `docs.test.ts`: "parses an item doc as save writes it"; "legacy shapes: an item doc without products, unread, publishedAt or uiJson parses with the same defaults read.ts uses today (`products: []`, `unread: false`, `publishedAt: null`, `ui: null`)"; "an observation whose observedAt isn't a Timestamp throws StoredDocError naming observedAt"; "parseStoredUi rejects JSON that isn't { schemaVersion, root }".
  - `officialSchemas.test.ts` (each package): "returns the Card shape's title and padding"; "throws for a schema that isn't an object".
  - `apiSchemas.test.ts`: "accepts each fixture-shaped response"; "rejects an item without an id".
- [ ] **Step 2:** Run the three test files → FAIL (modules missing).
- [ ] **Step 3:** Implement the parsers and use them at every listed cast; replace `stack.pop()!` with `for (let entry = stack.pop(); entry; entry = stack.pop())`; replace `err as {…}` with an `instanceof Error` / `'code' in err` guard.
- [ ] **Step 4:** If assistant-ui 0.0.11's `GenerativeUILibrary` type can't type the wrapped `render` calls, keep one cast inside one helper per package (`renderOfficial(type, props)`) and list it in the PR as the boundary exception, with file:line and why.
- [ ] **Step 5:** `rg -n "as unknown|as never|\)!" backend/src frontend/src -g '!*.test.*'` → only the reported exception; `npm test`, `npm run test:db`, lint and tsc pass.
- [ ] **Step 6: Commit** per package.

### Task K5: Shared load hook and page split (C6 frontend, C7, C8 frontend tests)

**Files:**

- Create: `frontend/src/useLoad.ts` (+ `useLoad.test.tsx`), `frontend/src/components/LoadError.tsx`
- Create: `frontend/src/feed/useFeedItems.ts`, `frontend/src/feed/FilterChips.tsx`, `frontend/src/feed/FeedStatus.tsx`
- Create: `frontend/src/item/ItemHeader.tsx`, `frontend/src/item/Sources.tsx`
- Modify: `frontend/src/pages/FeedPage.tsx` (target ≤ 80 lines), `ItemPage.tsx` (≤ 80), `TrashPage.tsx`
- Split: `frontend/src/pages/FeedPage.test.tsx` (870 lines) into `feed/filters.test.tsx`, `feed/search.test.tsx`, `feed/pagination.test.tsx`, `feed/states.test.tsx`; `ItemPage.test.tsx` (545) into `item/ItemPage.test.tsx` and `item/trash.test.tsx`

**Interfaces:**

- Produces: `type LoadState<T> = { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; data: T }`
- Produces: `useLoad<T>(load: () => Promise<T>, deps: DependencyList): { state: LoadState<T>; retry(): void; refresh(): Promise<'done' | 'failed' | 'stale'> }`. It keeps the generation counter that drops stale responses.
- Produces: `LoadError({ message, onRetry }: { message: string; onRetry: () => void })`
- Produces: `useFeedItems(filter: FeedRoute): { state; loadMore(): Promise<void>; loadingMore: boolean; refresh(): Promise<void> }`

- [ ] **Step 1: Write the failing `useLoad.test.tsx`:** "starts loading, then ready with the data"; "a rejected load gives error with the thrown value"; "retry goes back to loading and loads again"; "a response that arrives after a newer load is dropped"; "refresh keeps ready data when it fails and returns 'failed'".
- [ ] **Step 2:** Run → FAIL; implement `useLoad`; run → PASS.
- [ ] **Step 3:** Move FeedPage, ItemPage and TrashPage onto `useLoad` + `LoadError`, extracting the files above. **Do not edit any existing test file in this step.** All 350 current tests must pass unchanged; that is the proof of no behaviour change.
- [ ] **Step 4:** Split the two large test files by behaviour (move only; the test count stays the same, 350 + the new hook tests).
- [ ] **Step 5:** `npx eslint --rule '{"max-lines-per-function":["error",{"max":80,"skipBlankLines":true}]}' src/pages` → clean; screenshots of feed, item and Trash identical to before (pixel diff of the audit set).
- [ ] **Step 6: Commit** refactor and test move separately.

### Task K6: MCP server split (C6 backend, C8 backend test)

**Files:**

- Create: `backend/src/mcp/tools/saveFeedItem.ts`, `deleteFeedItem.ts`, `createImageUpload.ts`, `getUiGuide.ts`
- Modify: `backend/src/mcp/server.ts` (`createPigeonMcpServer` keeps its signature and only registers the four tools)
- Modify: `backend/src/items/store.ts:26` (extract `writeItem(tx, …)` and `typeCountChanges(…)` from `saveFeedItem`)
- Split: `backend/src/mcp/server.test.ts` (559 lines) into one test file per tool plus `server.test.ts` for auth and the rate limit

**Interfaces:**

- Produces: `registerSaveFeedItem(server: McpServer, deps: ToolDeps): void` (same shape for the other three); `ToolDeps` holds what the current closure captures (the rate limiter, the image base URL).

- [ ] **Step 1:** Move the tests first, into per-tool files that still import `createPigeonMcpServer`; run → PASS (move only).
- [ ] **Step 2:** Extract each tool registration; run the moved tests after each extraction → PASS.
- [ ] **Step 3:** Extract the two helpers from `saveFeedItem`; `npm run test:db` → PASS.
- [ ] **Step 4:** The max-lines rule (as in K5) on `src/mcp src/items` → no function over 40 lines outside tests.
- [ ] **Step 5: Commit.**

### Task K7: Typecheck backend tests (addition found during the work)

`backend/tsconfig.json` excludes `**/*.test.ts` and `src/testing/**`, so CI never typechecks backend tests. On 2026-12-29 a typecheck that includes them reports 27 errors, all in `backend/src/items/store.db.test.ts` (for example `Property 'createdAt' does not exist on type '{ ui: any; }'`).

**Files:**

- Create: `backend/tsconfig.test.json` (extends `tsconfig.json`, includes all of `src`, `noEmit`)
- Modify: `.github/workflows/ci.yml` (backend job: "Type check tests" step running `npx tsc -p tsconfig.test.json`)
- Modify: `backend/src/items/store.db.test.ts` (typed helpers instead of the untyped `item()` result; no casts)

- [ ] **Step 1: Failing check first:** add `tsconfig.test.json` and the CI step; `npx tsc -p tsconfig.test.json` → 27 errors.
- [ ] **Step 2:** Fix each error with real types (no `as`, no `!`); run → no errors.
- [ ] **Step 3:** `npm test`, lint, format:check, knip pass; CI runs `test:db`.
- [ ] **Step 4: Commit** the check, then the fixes.

---

## Optional PRs (copy, layout or behaviour changes; each approvable alone)

### Task O1: Error states tell the truth (#1, #2, #3), gated by Q4

**Files:**

- Create: `frontend/src/apiError.ts` (moves `ApiError` out of `api.ts:4-8`, so tests that mock `../api` can still build one), `frontend/src/components/AccessDenied.tsx`
- Modify: `frontend/src/api.ts`, `frontend/src/pages/FeedPage.tsx:79,137-138,180-187,260`, `ItemPage.tsx:90,142`, `TrashPage.tsx:65`
- Test: `FeedPage.test.tsx`, `ItemPage.test.tsx`, `TrashPage.test.tsx`; update `e2e/tests/trash.spec.ts:36`

**Interfaces:**

- Produces: `class ApiError extends Error { status: number }`, `isAccessDenied(err: unknown): boolean` (true for `ApiError` with status 401), `AccessDenied()`.

Copy (exact): "This Google account can't use pigeon." / "Sign out, then sign in with the account pigeon was set up for." / "This item isn't in the feed. It may be in the Trash." / link "Open Trash" / "Couldn't load more items. Try again."

- [ ] **Step 1: Write the failing tests:**
  - FeedPage: "a 401 shows the access message, no Retry and no filters" (`listItems.mockRejectedValue(new ApiError(401))` → alert has the copy, `queryByRole('button', { name: 'Retry' })` is null, `queryByRole('navigation', { name: 'Filters' })` is null, `queryByRole('link', { name: 'Trash' })` is null).
  - FeedPage: "a failed Load more keeps the rows and says so" (first page `[item('i_a')]` with `nextCursor: 'c2'`, then reject → `Title i_a` still shown, alert "Couldn't load more items. Try again.", the Load more button is enabled; a second click that resolves removes the alert).
  - FeedPage: "a 401 on refresh shows the access message" (Review Focus 1: load ok, pull → reject 401).
  - ItemPage: "a missing item says it may be in the Trash and links there" (`getItem` → null; click "Open Trash" → `navigate` called with `{ page: 'trash' }`). Plus "a 401 shows the access message".
  - TrashPage: "a 401 shows the access message".
- [ ] **Step 2:** `cd frontend && npx vitest run src/pages` → FAIL.
- [ ] **Step 3:** Implement: `isAccessDenied` → `AccessDenied` in all three pages; Load more failure sets `moreFailed` instead of `state: error`; the missing-item copy and link.
- [ ] **Step 4:** Update `trash.spec.ts:36` to the new copy; `npm test` → PASS.
- [ ] **Step 5: Acceptance:** to-be screenshots match the plan page (o1-denied, o1-missing, o1-morefail), light and dark; on the emulators, sign in with an account not in `ALLOWED_EMAILS` → the access message.
- [ ] **Step 6: Commit.**

### Task O2: Contrast and alignment (#4, #5, #8, U5)

**Files:** `frontend/src/search/highlight.tsx:11`, `frontend/src/pages/FeedPage.tsx:167,208,212`, `frontend/src/pages/ItemPage.tsx:32`; tests in `highlight.test.tsx`, `FeedPage.test.tsx`, `ItemPage.test.tsx`

- [ ] **Step 1: Write the failing tests:** "a mark uses the foreground colour" (`toHaveClass('text-foreground')`, not `text-inherit`); "in the reader pane the filter row wraps" (with `reader`: nav has `flex-wrap`; without: `overflow-x-auto`); "Sources are a numbered list" (`list-decimal`); "the no-match state is left-aligned" (status element lacks `text-center`).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Mark classes `bg-yellow-200 text-foreground dark:bg-yellow-900`; nav `flex-wrap` when `reader` is set; `<ol>` adds `list-decimal marker:text-muted-foreground`; no-match drops `py-6 text-center` and `justify-center`.
- [ ] **Step 4:** Run → PASS. **Acceptance:** the contrast script on the dark search screen reports nothing under 4.5:1 (the prototype measured the highlight as passing; as-is was 1.98:1).
- [ ] **Step 5: Commit.**

### Task O3: Copy trims (U1, U2, U6)

**Files:** `frontend/src/pages/ItemPage.tsx:186`, `frontend/src/generative-ui/PriceHistory.tsx:44-46`, `frontend/src/components/ItemRenderer.tsx:11,23-27`; tests `ItemPage.test.tsx` (4 asserts), `PriceHistory.test.tsx` (1), `ItemRenderer.test.tsx` (1), `e2e/tests/flow.spec.ts` (2)

- [ ] **Step 1: Write and update the failing tests:** the meta reads "Price watch · Dec 28" (no "Written by Muse"); the chart has no "price checks recorded" caption; "an item saved without a layout shows no note"; "an invalid layout still shows the fallback note".
- [ ] **Step 2:** Run → FAIL. **Step 3:** Remove the prefix, the figcaption and `MISSING_NOTE`; the note shows when `(usedFallback && uiStatus !== 'missing') || uiStatus === 'invalid'`. **Step 4:** Run → PASS; e2e assertions updated.
- [ ] **Step 5: Commit.**

### Task O4: Login primary button and image failure (U3, U4)

**Files:** `frontend/src/pages/LoginPage.tsx:28-36`, `frontend/src/index.css:59-68` (add `--color-primary-foreground: var(--primary-foreground)`), `frontend/src/generative-ui/library.tsx:53-61`, create `frontend/src/generative-ui/ImageOrAlt.tsx`; tests `LoginPage.test.tsx`, `library.test.tsx`

- [ ] **Step 1: Write the failing tests:** "Sign in with Google is the filled primary button" (`toHaveClass('bg-primary', 'text-primary-foreground')`); "an Image that fails to load shows 'Image unavailable: <alt>'" (render the Image node, `fireEvent.error(img)`, expect the text and no `img`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Filled button; the wrapper loses `bg-card border shadow-sm`; `ImageOrAlt({ alt, children })` switches to the text on a captured `error` event. **Step 4:** Run → PASS; contrast of the filled button ≥ 4.5:1 in both schemes.
- [ ] **Step 5: Commit.**

### Task O5: Feed row date (#6), gated by Q1

**Files:** `frontend/src/components/FeedRow.tsx:20`, `frontend/src/pages/ItemPage.tsx:22,185-188`; tests `FeedPage.test.tsx`, `ItemPage.test.tsx`

- [ ] **Step 1: Write the failing tests:** "a row shows the saved date even when the item has a published date" (`createdAt: '2026-12-27T23:00:00Z'`, `publishedAt: '2026-11-15T00:00:00Z'` → row meta contains "Dec 28"); "the item meta shows the saved date, then the published date" ("Saved Dec 28 · published Nov 15"); "without a published date the meta shows only the saved date".
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement; delete `itemDate`. **Step 4:** Run → PASS.
- [ ] **Step 5: Commit.**

### Task O6: Move to Trash with Undo (#7), gated by Q2

**Files:**

- Create: `frontend/src/components/UndoBar.tsx`
- Modify: `frontend/src/App.tsx` (undo state; `onTrashed` for phone and desktop), `frontend/src/pages/ItemPage.tsx:79,160-183,200-205`, `frontend/src/pages/ReaderLayout.tsx`
- Delete: `frontend/src/components/TrashConfirm.tsx` and its 7 `ItemPage.test.tsx` cases
- Test: `App.test.tsx`, `UndoBar.test.tsx`; update `e2e/tests/trash.spec.ts`, `e2e/tests/two-pane.spec.ts`

**Interfaces:**

- Produces: `type TrashedItem = { id: string; title: string }`; ItemPage prop `onTrashed(item: TrashedItem)`, called after `navigate(feed)`; `UndoBar({ item, onUndone, onDismiss })`. `App.navigate` clears the undo state.

Copy (exact): "Moved to Trash." / button "Undo" / button aria-label "Dismiss" / failure "Couldn't restore. Open the Trash to restore it."

- [ ] **Step 1: Write the failing tests:** "Move to Trash in the More menu trashes at once and shows the undo bar" (`deleteItem` called once, the feed shown, status "Moved to Trash."); "Undo restores the item and opens it" (`restoreItem(id)`, then route `/items/<id>`); "navigating away hides the undo bar"; "a failed restore says to open the Trash, with a link" (Review Focus 2); the desktop pane button behaves the same.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement; remove `askingTrash` and `TrashConfirm`. **Step 4:** Run → PASS; e2e specs updated.
- [ ] **Step 5: Acceptance:** o6 to-be screenshots (light and dark); keyboard: Tab reaches Undo and Dismiss; the bar has `role="status"`.
- [ ] **Step 6: Commit.**

### Task O7: Trash rows like feed rows (#9)

**Files:** `frontend/src/pages/TrashPage.tsx:29-45,112`; delete `formatDate` from `frontend/src/format.ts:3-11,42` and its test in `format.test.ts`; tests `TrashPage.test.tsx` (2 asserts), `e2e/tests/trash.spec.ts` (2)

- [ ] **Step 1: Write the failing tests:** the meta reads "News · Moved to Trash by you · Dec 28" and "… by Muse …"; "a long title wraps and Restore keeps its width" (the Restore button has `shrink-0`; Review Focus 3).
- [ ] **Step 2:** Run → FAIL. **Step 3:** A flat `<li>` with a bottom border, meta line, title, and a small Restore button on the right; the `<ul>` gets a top border. **Step 4:** Run → PASS; knip clean after removing `formatDate`.
- [ ] **Step 5: Commit.**

### Task O8: Loading skeletons (#10)

**Files:** create `frontend/src/components/Skeleton.tsx`; modify `FeedPage.tsx:179,260`, `ItemPage.tsx:141`, `TrashPage.tsx:92`; tests `FeedPage.test.tsx` (1 assert), `ItemPage.test.tsx` (1), `TrashPage.test.tsx`

**Interfaces:** `RowsSkeleton({ label }: { label: string })` (4 static rows shaped like `FeedRow`, `role="status"`, `aria-label={label}`); `ItemSkeleton()` (`aria-label="Loading item"`). If K5 has merged, use them where `useLoad` reports loading.

- [ ] **Step 1: Write the failing tests:** "while loading the feed shows the row skeleton and no Trash link" (`getByRole('status', { name: 'Loading items' })`, no `link` named Trash); "while loading an item shows the item skeleton"; the Trash page shows `RowsSkeleton` labelled "Loading the Trash".
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement with `bg-muted` bars and no animation. **Step 4:** Run → PASS. **Acceptance:** the skeleton is visible in dark mode (o8 dark to-be).
- [ ] **Step 5: Commit.**

### Task O9: Read state without the 2-second wait (C9), gated by Q3

**Files:** `frontend/src/api.ts:28-39,59,99-107`, `frontend/src/api.test.ts` (remove the wait tests), `frontend/src/App.tsx`, `frontend/src/pages/FeedPage.tsx:31-42` (rename `FeedReader`'s overlay to `seen`, used on phones too), `frontend/src/pages/ItemPage.tsx` (call `onRead` on phones)

- [ ] **Step 1: Write the failing test** in `App.test.tsx` (phone): "an item opened and closed shows as read before the server catches up" (`listItems` keeps returning the item unread; open it, go back → no unread dot).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Pass `seen` and `onRead` on phones; delete `marksInFlight`, `marksSettledOrTimeout` and `MAX_WAIT_FOR_MARKS_MS`. **Step 4:** Run → PASS; `rg -n MAX_WAIT_FOR_MARKS frontend` → nothing.
- [ ] **Step 5: Commit.**

---

## Order and dependencies

| Order | PR                                                | Depends on                       | Size    |
| ----- | ------------------------------------------------- | -------------------------------- | ------- |
| 1     | O1 error states (if approved)                     | Q4                               | M       |
| 2     | K2 fixtures                                       | —                                | S       |
| 3     | K3 drift guards                                   | —                                | M       |
| 4     | O2, O3, O4 (if approved; any order)               | —                                | S each  |
| 5     | K1 docs                                           | Q6 for D11                       | M       |
| 6     | O5 row date, O6 undo, O7 Trash rows (if approved) | Q1, Q2                           | S, M, M |
| 7     | K5 load hook and page split                       | rebases over 1, 4, 6             | L       |
| 8     | O8 skeletons (if approved)                        | easiest after K5                 | M       |
| 9     | K4 typed boundaries                               | —                                | L       |
| 10    | K6 MCP split                                      | after K3 (both touch `store.ts`) | M       |
| 11    | O9 read state (if approved)                       | Q3; after K5                     | M       |
| 12    | K7 typecheck backend tests (addition)             | after K3 (both touch DB tests)   | S       |

The visible fixes go first, because they help the owner now and are small. K5 goes after them, so the large refactor rebases over small changes instead of the reverse.

**Total:** core 32 h (K1 4, K2 2, K3 4, K4 8, K5 8, K6 4, K7 2); all optional 28 h (O1 4, O2 2, O3 2, O4 2, O5 2, O6 4, O7 4, O8 4, O9 4). About 7½ working days for everything.

## Risks

| Risk                                                                                              | Where      | Mitigation                                                                                                                                             |
| ------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A strict parser rejects a real stored document, so items stop loading                             | K4         | Optional fields mirror today's `??` fallbacks (Review Focus 4); a parse error is logged with collection and field; watch the backend logs after deploy |
| The refactor breaks race handling (stale responses, refresh during Load more)                     | K5         | Existing tests stay untouched until the refactor passes them; the test move is a separate commit                                                       |
| Without a confirmation, a stray tap trashes an item                                               | O6         | Undo until the next navigation, then the Trash page                                                                                                    |
| The read overlay disagrees with the server after a failed mark                                    | O9         | Accepted in Q3; the next reload shows the server's state                                                                                               |
| The plan's screenshots come from a stand-in API, not the emulators (no Java on the audit machine) | all UI PRs | Each PR re-takes its screenshots on the emulators                                                                                                      |
| e2e can't run on a machine without Java                                                           | all        | CI runs e2e on every PR                                                                                                                                |

## Out of scope

- U7: the reading pane's empty space at 1440 px (kept for line length).
- U8: Sign out inside the phone item menu.
- U9: replacing the browser focus ring with the `--ring` token (the default passes).
- Q5 / C13: the rejected-sign-in log (recommended to keep).
- The frontend measures the size of `root` while the backend measures the envelope (`guard.ts:13` against `validate.ts:30`): harmless, because the backend is stricter and the frontend only sees trees the backend stored.
- A shared frontend/backend package (needs a wider Docker build context); K3's contract test is the cheaper guard.
- Code-splitting the 677 KB bundle; Safari and pull-to-refresh verification; Phase 4 Muse docs until Q6 is answered.
- Deleting this plan once every PR has merged belongs to the last PR, following the #36 rule.
