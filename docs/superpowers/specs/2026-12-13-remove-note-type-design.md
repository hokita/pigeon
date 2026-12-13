# Remove the `note` item type: design

Date: 2026-12-13
Status: draft, waiting for the owner's answers to the open questions

## Intent

The owner wants `note` to stop being used as a catch-all type. Every new save must use a type that says what the item is about (`dev`, `health`, `news`, `price-watch`, `research`, …).

## Where `note` comes from today

`note` is not special anywhere in pigeon. There is no default type, no enum, no fallback, and no label, icon or colour for it. It exists only because Muse chose it, and pigeon then keeps suggesting it back:

| Place                                     | What it does                                                                                                                                                                                          |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/items/input.ts:6`            | `TYPE_PATTERN = /^[a-z][a-z0-9-]{0,31}$/`: any slug is accepted, `note` included. `type` is required (no default).                                                                                    |
| `backend/src/items/input.ts:21-26`        | The `type` field description names `news, research or price-watch` and says "Reuse a type get_ui_guide lists when one fits".                                                                          |
| `backend/src/mcp/guide.ts:181`            | `get_ui_guide` prints "Item types already in use: …" from the `types` collection, so once one `note` item exists Muse is told to reuse `note`. **This is the feedback loop that keeps `note` alive.** |
| `backend/src/mcp/guide.ts:180`            | "Items don't need sources: your own notes, findings and summaries can have none." Uses the word "notes" for items without sources, a mild nudge towards `note`.                                       |
| `backend/src/mcp/server.ts:100`           | `save_feed_item` description: "Save one item (news, research, a price drop, anything)".                                                                                                               |
| `backend/src/mcp/server.ts:25-27`         | `delete_feed_item`'s `type` reuses `saveFeedItemShape.type`. Any refusal added to that shared schema would also block deleting `note` items by type.                                                  |
| `backend/src/items/effects.ts:100-131`    | `types/<slug>` counter docs, created on save and removed when the count reaches 0.                                                                                                                    |
| `frontend/src/pages/FeedPage.tsx:135-136` | Chips are built from `GET /api/types`, plus the `?type=` from the URL. Nothing is hard-coded.                                                                                                         |

Not type `note` (word only, unrelated): `backend/src/mcp/server.ts:168` (the `note` field of the delete result), `frontend/src/generative-ui/Unsupported.tsx:3` (`role="note"`), test helpers named `note()` in `backend/src/items/read.db.test.ts:226` (they save `news`), dedupeKeys `note:…` in `backend/src/items/store.db.test.ts:258,264` and `e2e/tests/flow.spec.ts:157,162` (the type is `news`; only the key prefix says `note`). README, fixtures and the rest of `docs/` don't use type `note`. Muse's own prompts and scheduled tasks live outside this repo and weren't checked.

## Production data (read-only count, 2026-12-13)

- `items` with `type == 'note'`: **14**
- `trash` with `type == 'note'`: **0**
- `types/note` exists, `count` = 14 (consistent)

Nothing was changed.

## What breaks for the existing 14 items after the change

With the recommended approach (refuse `note` only when saving):

| Path                                                   | Result                                                                                                                                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Feed chips (`GET /api/types`)                          | `note` chip stays while `types/note` exists. No change.                                                                                                                        |
| Filter `?type=note` (`backend/src/routes/items.ts:27`) | Only checks the slug pattern. Works.                                                                                                                                           |
| Item page                                              | Shows the `note` badge. Works.                                                                                                                                                 |
| Text search                                            | Type isn't involved. Works.                                                                                                                                                    |
| `delete_feed_item` by dedupeKey or by title            | Works. By title with `type: 'note'`: works only if the refusal stays out of the shared type schema (the plan covers this with a test).                                         |
| Trash restore (`backend/src/items/trash.ts:42-68`)     | Doesn't validate the type. A trashed `note` item restores as `note` (0 today).                                                                                                 |
| Re-save with the same `dedupeKey`                      | With `type: 'note'`: refused. With a new type: the item keeps its id and is relabelled; `types/note` goes down by one and is deleted at 0. This is the natural migration path. |
| Re-save without a `dedupeKey`                          | The default key includes the type (`input.ts:176`), so saving the same thing as `research` creates a second item next to the old `note` one.                                   |

Nothing breaks. The old items stay readable and keep their chip.

## Approaches

1. **Refuse `note` on save, hide it from the guide (recommended).** `parseFeedItemInput` refuses `type: 'note'` with a clear error listing the example types. `get_ui_guide` leaves `note` out of "types already in use" and says not to use catch-all types. The `type` description says the same. `delete_feed_item` still accepts `note`. Existing items untouched. Small, keeps free-form types, and breaks the feedback loop.
2. **Closed list of allowed types (enum).** Precise, but every new kind of item needs a deploy, and it breaks the free-form design (`server.test.ts:115` checks there's no enum on purpose). Too big for the goal.
3. **Guidance only.** Change the guide and descriptions, but keep accepting `note`. No hard guarantee: Muse can still save `note`, which is what the owner wants to stop.

## Design (approach 1)

- A list of refused types in `input.ts`: `['note']` (see open question 1).
- `parseFeedItemInput` adds an issue on `type` when the type is in the list: `type: "note" is too general; pick a type for what the item is about, e.g. dev, health, news, price-watch or research`. The save is refused, so nothing is written.
- `saveFeedItemShape.type` keeps its pattern and only gets a new description. The refusal is not part of the zod schema that `delete_feed_item` reuses.
- `uiGuideText` filters refused types out of the "already in use" list and adds the rule `Pick a type for what the item is about (dev, health, news, price-watch, research, …); catch-all types like note are refused.` The "own notes" wording becomes "your own findings and summaries".
- No frontend change. No production data change.

## Visible UI

None changes: the refusal is only seen by Muse in the MCP result, and existing `note` items keep their chip, filter and badge. As-is images (390 px, real components, made-up data) are in `docs/superpowers/plans/images/2026-12-13-remove-note-type-asis-*.png`; to-be is identical.

## Open questions for the owner

1. Refuse only `note`, or also other catch-alls (`other`, `misc`, `memo`, `general`)?
2. Existing 14 items: (a) leave them as `note` (recommended, no data change), (b) hide the `note` chip but keep items in "All", or (c) a one-off relabel that you approve item by item. (c) is a production data change; I won't do it.
3. Should Muse relabel old `note` items itself when it next touches them (save again with the same `dedupeKey` and a new type)? That's a Muse prompt change outside this repo.
4. Muse's prompts or scheduled tasks outside this repo may say "note". Do you want to check those too?
