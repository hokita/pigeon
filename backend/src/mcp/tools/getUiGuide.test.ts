import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../items/read.js', async (orig) => ({
  ...(await orig<typeof import('../../items/read.js')>()),
  listTypes: vi.fn(),
}))

import { listTypes } from '../../items/read.js'
import { ALLOWED_TYPES } from '../../ui/allowedTypes.js'
import { useMcpServer, textOf } from '../../testing/mcpServer.js'

const { connect } = useMcpServer()

beforeEach(() => {
  vi.mocked(listTypes).mockResolvedValue([
    { type: 'news', count: 3, lastItemAt: '2026-11-15T00:00:00.000Z' },
    { type: 'research', count: 1, lastItemAt: '2026-11-14T00:00:00.000Z' },
  ])
})

describe('get_ui_guide', () => {
  it('get_ui_guide contains every allowed component, the PriceHistory rule, the facts-vs-analysis rule and the existing types', async () => {
    const result = await (await connect()).callTool({ name: 'get_ui_guide', arguments: {} })
    const guide = textOf(result)
    for (const type of ALLOWED_TYPES) expect(guide).toContain(type)
    expect(guide).toContain(
      "Never put past prices in a Chart; use PriceHistory with the product's productKey or url — pigeon draws it from recorded observations."
    )
    expect(guide).toContain(
      'Prices are whole yen (JPY). Send productKey when the page shows a stable product code (SKU, JAN, model number).'
    )
    expect(guide).toContain(
      'Keep what the sources say and your own analysis in separate blocks. Put your analysis in an Alert titled "Muse\'s take".'
    )
    expect(guide).toContain(
      "You don't need Citation nodes: pigeon lists content.sources on the page when there are any."
    )
    expect(guide).not.toMatch(/always lists/)
    expect(guide).toContain('Item types already in use: news, research.')
    expect(guide).toContain(
      'Use only URLs you actually visited; leave url out when there is none, and never invent one.'
    )
    expect(guide).toContain('- Images must be https.')
    expect(guide).toContain(
      "Items don't need sources: your own findings and summaries can have none."
    )
    expect(guide).not.toContain('Use only URLs you actually visited. Images must be https.')
  })
})
