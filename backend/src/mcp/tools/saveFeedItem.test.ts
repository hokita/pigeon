import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../items/store.js', async (orig) => ({
  ...(await orig<typeof import('../../items/store.js')>()),
  saveFeedItem: vi.fn(),
}))

import { itemIdFor, saveFeedItem } from '../../items/store.js'
import { MISSING_UI_HINT } from './saveFeedItem.js'
import { FRONTEND, textOf, useMcpServer } from '../../testing/mcpServer.js'
import { loadFixture } from '../../testing/fixtures.js'

const { connect, call } = useMcpServer()
const save = (args: Record<string, unknown>) => call('save_feed_item', args)

beforeEach(() => {
  vi.mocked(saveFeedItem).mockImplementation(async (input) => ({
    id: itemIdFor(input.dedupeKey),
    status: 'created',
  }))
})

describe('save_feed_item', () => {
  it('save_feed_item description asks for a ui layout', async () => {
    const { tools } = await (await connect()).listTools()
    expect(tools.find((t) => t.name === 'save_feed_item')!.description).toMatch(
      /always include a ui/i
    )
  })

  it('ui field description asks for a layout', async () => {
    const { tools } = await (await connect()).listTools()
    const ui = (
      tools.find((t) => t.name === 'save_feed_item')!.inputSchema.properties as Record<
        string,
        { description?: string }
      >
    ).ui
    expect(ui.description).toMatch(/always include/i)
    expect(ui.description).not.toMatch(/Optional/)
  })

  it('save_feed_item without ui saves and returns the hint', async () => {
    const result = await save({ ...loadFixture('sample-news'), ui: undefined })
    expect(result.isError).toBeFalsy()
    const id = itemIdFor('news:daily-ai:2026-11-15')
    expect(JSON.parse(textOf(result))).toEqual({
      id,
      status: 'created',
      uiStatus: 'missing',
      hint: MISSING_UI_HINT,
      url: `${FRONTEND}/items/${id}`,
    })
    expect(MISSING_UI_HINT).toBe(
      'No layout sent; this item shows as plain text. Call get_ui_guide and save again with a ui.'
    )
    expect(saveFeedItem).toHaveBeenCalledTimes(1)
  })

  it('save_feed_item refuses a catch-all type and saves nothing', async () => {
    const result = await save({ ...loadFixture('sample-news'), type: 'note' })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('type: "note" is too general')
    expect(saveFeedItem).not.toHaveBeenCalled()
  })

  it('sources and source url descriptions treat no URL as normal', async () => {
    const { tools } = await (await connect()).listTools()
    type Schema = { description?: string; properties?: Record<string, Schema>; items?: Schema }
    const props = tools.find((t) => t.name === 'save_feed_item')!.inputSchema.properties as Record<
      string,
      Schema
    >
    const sources = props.content.properties!.sources
    expect(sources.description).toMatch(/0 to 30/)
    expect(sources.description).toMatch(/your own findings or summaries/)
    expect(sources.description).not.toMatch(/notes/)
    expect(sources.items!.properties!.url.description).toMatch(/Leave it out/)
  })

  it('save_feed_item accepts an item with no sources', async () => {
    const result = await save({
      ...loadFixture('sample-news'),
      content: { markdown: 'A note of my own.', sources: [] },
    })
    expect(result.isError).toBeFalsy()
    expect(JSON.parse(textOf(result)).status).toBe('created')
  })

  it('save_feed_item saves the news fixture', async () => {
    const result = await save(loadFixture('sample-news'))
    expect(result.isError).toBeFalsy()
    const id = itemIdFor('news:daily-ai:2026-11-15')
    expect(JSON.parse(textOf(result))).toEqual({
      id,
      status: 'created',
      uiStatus: 'valid',
      url: `${FRONTEND}/items/${id}`,
    })
    expect(saveFeedItem).toHaveBeenCalledTimes(1)
  })

  it('save_feed_item with an invalid ui saves and reports issues', async () => {
    const result = await save(loadFixture('sample-invalid-ui'))
    expect(result.isError).toBeFalsy()
    const body = JSON.parse(textOf(result))
    expect(body.uiStatus).toBe('invalid')
    expect(body.uiIssues[0].path).toMatch(/^root/)
    expect(body.hint).toBeUndefined()
    expect(vi.mocked(saveFeedItem).mock.calls[0][1].status).toBe('invalid')
  })

  it('save_feed_item with a malformed ui envelope saves the item with uiStatus invalid', async () => {
    const result = await save({
      ...loadFixture('sample-news'),
      ui: { schemaVersion: 2, root: 'x' },
    })
    expect(result.isError).toBeFalsy()
    const body = JSON.parse(textOf(result))
    expect(body.status).toBe('created')
    expect(body.uiStatus).toBe('invalid')
    expect(body.uiIssues.length).toBeGreaterThan(0)
    expect(vi.mocked(saveFeedItem).mock.calls[0][1].status).toBe('invalid')
  })

  it('save_feed_item publishes ui without a schema the SDK would enforce, but still describes it', async () => {
    const { tools } = await (await connect()).listTools()
    const ui = (
      tools.find((t) => t.name === 'save_feed_item')!.inputSchema.properties as Record<
        string,
        { type?: unknown; properties?: unknown; description?: string }
      >
    ).ui
    expect(ui.type).toBeUndefined()
    expect(ui.properties).toBeUndefined()
    expect(ui.description).toMatch(/schemaVersion/)
    expect(ui.description).toMatch(/get_ui_guide/)
  })

  it('save_feed_item with invalid fields is a tool error', async () => {
    const result = await save({ ...loadFixture('sample-news'), type: 'Not A Slug' })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toMatch(/^Input validation error: .*type/s)
    expect(saveFeedItem).not.toHaveBeenCalled()
  })

  it('save_feed_item handler checks are tool errors with Invalid input', async () => {
    const raw = loadFixture('sample-price-drop')
    raw.products[0].observedAt = '2099-01-01T00:00:00Z'
    const result = await save(raw)
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe('Invalid input: products.0.observedAt: Must not be in the future')
    expect(saveFeedItem).not.toHaveBeenCalled()
  })

  it('store failure is Internal error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(saveFeedItem).mockRejectedValue(new Error('firestore down'))
    const result = await save(loadFixture('sample-news'))
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe('Internal error')
    expect(errSpy).toHaveBeenCalled()
    errSpy.mockRestore()
  })
})
