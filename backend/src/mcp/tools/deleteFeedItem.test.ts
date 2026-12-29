import { describe, it, expect, vi } from 'vitest'

vi.mock('../../items/trash.js', () => ({
  findDeleteMatches: vi.fn(),
  trashItem: vi.fn(),
}))

import { findDeleteMatches, trashItem, type DeleteMatch } from '../../items/trash.js'
import { createRateLimiter } from '../../middleware/rateLimit.js'
import { SERVER_INSTRUCTIONS } from '../server.js'
import { textOf, useMcpServer } from '../../testing/mcpServer.js'

const { mcp, connect, call } = useMcpServer()
const del = (args: Record<string, unknown>) => call('delete_feed_item', args)

const MATCH: DeleteMatch = {
  id: 'i_0123456789abcdef0123',
  title: 'Heat pumps',
  type: 'news',
  day: '2026-11-15',
  dedupeKey: 'news:heat pumps:2026-11-15',
}

describe('delete_feed_item', () => {
  it('delete_feed_item accepts a refused type', async () => {
    vi.mocked(findDeleteMatches).mockResolvedValue([])
    const result = await del({ title: 'Heat pumps', type: 'general' })
    expect(result.isError).toBeFalsy()
    expect(JSON.parse(textOf(result)).status).toBe('no_match')
    expect(findDeleteMatches).toHaveBeenCalledWith({ title: 'Heat pumps', type: 'general' })
  })

  it('is listed as destructive and says to delete only when the owner asks', async () => {
    const { tools } = await (await connect()).listTools()
    const tool = tools.find((t) => t.name === 'delete_feed_item')!
    expect(tool.annotations).toMatchObject({ destructiveHint: true, idempotentHint: false })
    expect(tool.description).toMatch(
      /^Move one item to the Trash\. Only use it when the owner asks you to delete an item\./
    )
    expect(tool.description).toMatch(/any day/)
  })

  it('instructions say to delete only when the owner asks', () => {
    expect(SERVER_INSTRUCTIONS).toContain(
      'Only delete an item with delete_feed_item when the owner asks you to; it goes to the Trash, where the owner can restore it.'
    )
  })

  it('one match is trashed by Muse', async () => {
    vi.mocked(findDeleteMatches).mockResolvedValue([MATCH])
    vi.mocked(trashItem).mockResolvedValue(true)
    const res = await del({ title: MATCH.title })
    expect(res.isError).toBeFalsy()
    expect(JSON.parse(textOf(res))).toEqual({
      status: 'trashed',
      id: MATCH.id,
      title: MATCH.title,
      type: MATCH.type,
      day: MATCH.day,
      note: 'Moved to the Trash; the owner can restore it from there.',
    })
    expect(trashItem).toHaveBeenCalledWith(MATCH.id, 'muse', expect.any(Date))
  })

  it('passes title, type and day through', async () => {
    vi.mocked(findDeleteMatches).mockResolvedValue([])
    await del({ title: 'X', type: 'news', day: '2026-11-20' })
    expect(findDeleteMatches).toHaveBeenCalledWith({
      title: 'X',
      type: 'news',
      day: '2026-11-20',
    })
  })

  it('passes a dedupeKey through on its own', async () => {
    vi.mocked(findDeleteMatches).mockResolvedValue([])
    await del({ dedupeKey: 'news:daily-ai:2026-11-15', title: 'ignored' })
    expect(findDeleteMatches).toHaveBeenCalledWith({ dedupeKey: 'news:daily-ai:2026-11-15' })
  })

  it('accepts a default key with spaces and a non-ASCII title', async () => {
    vi.mocked(findDeleteMatches).mockResolvedValue([])
    const res = await del({ dedupeKey: 'news:wärmepumpen im winter:2026-11-15' })
    expect(res.isError).toBeFalsy()
    expect(findDeleteMatches).toHaveBeenCalledWith({
      dedupeKey: 'news:wärmepumpen im winter:2026-11-15',
    })
  })

  it('accepts the longest default key save can make', async () => {
    vi.mocked(findDeleteMatches).mockResolvedValue([])
    const key = `${'a'.repeat(32)}:${'İ'.repeat(200).toLowerCase()}:2026-11-15`
    expect((await del({ dedupeKey: key })).isError).toBeFalsy()
    expect(findDeleteMatches).toHaveBeenCalledWith({ dedupeKey: key })
  })

  it('an empty or overlong dedupeKey is a tool error', async () => {
    expect((await del({ dedupeKey: '' })).isError).toBe(true)
    expect((await del({ dedupeKey: 'x'.repeat(501) })).isError).toBe(true)
    expect(findDeleteMatches).not.toHaveBeenCalled()
  })

  it('no match deletes nothing and says so', async () => {
    vi.mocked(findDeleteMatches).mockResolvedValue([])
    const res = await del({ title: 'Nope' })
    expect(res.isError).toBeFalsy()
    expect(JSON.parse(textOf(res))).toEqual({
      status: 'no_match',
      message: 'No item matched; nothing was deleted.',
    })
    expect(trashItem).not.toHaveBeenCalled()
  })

  it('an item that vanishes before the trash is no match', async () => {
    vi.mocked(findDeleteMatches).mockResolvedValue([MATCH])
    vi.mocked(trashItem).mockResolvedValue(false)
    expect(JSON.parse(textOf(await del({ title: MATCH.title }))).status).toBe('no_match')
  })

  it('several matches delete nothing and list them without ids', async () => {
    vi.mocked(findDeleteMatches).mockResolvedValue([
      MATCH,
      { ...MATCH, id: 'i_ffffffffffffffffffff', day: '2026-11-16' },
    ])
    const body = JSON.parse(textOf(await del({ title: MATCH.title })))
    expect(body).toEqual({
      status: 'ambiguous',
      message: 'Several items matched; nothing was deleted. Ask again with type, day or dedupeKey.',
      matches: [
        { title: MATCH.title, type: 'news', day: '2026-11-15', dedupeKey: MATCH.dedupeKey },
        { title: MATCH.title, type: 'news', day: '2026-11-16', dedupeKey: MATCH.dedupeKey },
      ],
    })
    expect(trashItem).not.toHaveBeenCalled()
  })

  it('neither title nor dedupeKey is a tool error', async () => {
    const res = await del({ type: 'news' })
    expect(res.isError).toBe(true)
    expect(textOf(res)).toBe('Give a title or a dedupeKey')
    expect(findDeleteMatches).not.toHaveBeenCalled()
  })

  it('a malformed day is a tool error', async () => {
    expect((await del({ title: 'X', day: '20 Nov' })).isError).toBe(true)
    expect(findDeleteMatches).not.toHaveBeenCalled()
  })

  it('a store failure is Internal error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(findDeleteMatches).mockRejectedValue(new Error('firestore down'))
    const res = await del({ title: 'X' })
    expect(res.isError).toBe(true)
    expect(textOf(res)).toBe('Internal error')
    errSpy.mockRestore()
  })

  it('counts against the rate limit', async () => {
    mcp.limiter = createRateLimiter({ limit: 1, windowMs: 3_600_000 })
    vi.mocked(findDeleteMatches).mockResolvedValue([])
    expect((await del({ title: 'X' })).isError).toBeFalsy()
    expect(textOf(await del({ title: 'X' }))).toMatch(/^Rate limit reached/)
  })
})
