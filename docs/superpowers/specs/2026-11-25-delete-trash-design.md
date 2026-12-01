# Delete and Trash: design

Status: approved by the owner on 2026-11-25; revised by the owner on 2026-12-01 (no automatic
deletion; a delete without a day matches any day).
Builds on the unread indicator (`docs/superpowers/specs/2026-11-25-unread-indicator-design.md`),
which merges first.

## Why

The owner wants to remove items they don't want: test items and Muse's mistakes. Muse saves
almost everything, so Muse will also be asked to delete things, and a wrong delete (especially one
by Muse) must be recoverable.

## What the owner sees

- The item page has a **Delete** button. It asks "Move to Trash?"; on yes the app goes back to the
  feed and the item is gone.
- At the bottom of the feed there is a **Trash** link. The Trash screen lists trashed items, newest
  first, each with who deleted it ("you" or "Muse"), when, and a **Restore** button.
- A restored item returns to its old place in the feed (its original date and order).
- A trashed item is gone from the feed, from the type chips and their counts, and its item page
  shows "This item doesn't exist."
- Items stay in the Trash until they are restored. Nothing deletes them automatically, and there
  is no button to empty the Trash.

## What Muse can do

- A new MCP tool, `delete_feed_item`, moves one item to the Trash.
- Muse names the item the way it saves one: by `title`, with optional `type` and `day`
  (`YYYY-MM-DD`, Tokyo). Without a `day` it matches the title on any day (owner's choice,
  2026-12-01). Muse can instead pass the `dedupeKey` it saved with.
- If nothing matches, the tool says "no item matched" and deletes nothing. If more than one item
  matches (same title on several days or under different types), it deletes nothing and lists the
  matches (type, day, dedupeKey) so Muse can ask again more precisely.
- The tool description, the server instructions and the UI guide say: only delete when the owner
  asks.
- If Muse saves an item that is in the Trash (same `dedupeKey`), it comes back into the feed as a
  new, unread item, and leaves the Trash.

## Not included

- Automatic deletion of old Trash items, and an "empty trash" button.
- Multi-select delete, swipe to delete.
- A search or list tool for Muse.
- Pull to refresh on the Trash screen.

## Approaches considered

1. **Permanent delete (rejected).** A wrong delete, especially by Muse, would be lost.
2. **Firestore TTL to expire trash (rejected).** Needs Google Cloud setup this app doesn't need.
   (A 30-day lazy purge by the backend was in the first version of this design; the owner dropped
   it on 2026-12-01: trashed items stay until restored.)
3. **A Muse search tool, then delete by id (rejected).** A bigger change, and Muse could read the
   whole feed.
4. **Soft delete to a Trash that keeps items until restored, matched by title (+ type, + day) or
   dedupeKey (chosen).**

## Technical shape

- **Trashing moves the item.** `items/{id}` is deleted and a copy is written to `trash/{id}` with
  `trashedAt` and `trashedBy: 'owner' | 'muse'`, in one transaction. Everything that reads `items`
  (feed, item page, mark-read, cursors) needs no filter, and no new Firestore index is needed.
- **Side effects are undone at trash time and redone at restore time**, with the same code that a
  re-save uses to prune: the item's price observations are removed and its products recomputed (or
  deleted when nothing else observes them), and its type count goes down by one (the type doc is
  deleted at zero). Restore writes them back from the stored item. So while an item is in the Trash
  its prices don't appear in other items' price history (owner confirmed, 2026-12-01).
- **Restore** moves `trash/{id}` back to `items/{id}` with every stored field kept: `createdAt`
  (its place in the feed), `updatedAt`, and `unread` as it was (owner confirmed, 2026-12-01).
- **Re-save of a trashed item.** `saveFeedItem` deletes `trash/{id}` in its transaction. Since
  `items/{id}` doesn't exist, the save is a `created`: new `createdAt`, `unread: true`, products and
  type count written as for any new item.
- **Title matching.** Every save stores `titleKey`, the title lowercased with spaces collapsed, so a
  delete by title ignores case and spacing; older items match through their default `dedupeKey` or
  their exact title.
- **REST**, all behind the existing Firebase-ID-token `userAuth`:
  `DELETE /api/items/:id` → `204` / `404`; `GET /api/trash` → `{ items: TrashItem[] }`;
  `POST /api/trash/:id/restore` → `204` / `404`.
- **MCP** `delete_feed_item` sits on `/mcp`, behind the existing bearer token and the shared rate
  limit, like the other tools.
- Firestore rules stay deny-all; only the backend's Admin SDK touches Firestore.
- The README's "No delete tool" limitation is updated.
