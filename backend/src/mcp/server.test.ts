import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../items/read.js', async (orig) => ({
  ...(await orig<typeof import('../items/read.js')>()),
  listTypes: vi.fn(),
}))

import { listTypes } from '../items/read.js'
import { createRateLimiter } from '../middleware/rateLimit.js'
import { SERVER_INSTRUCTIONS } from './server.js'
import { textOf, useMcpServer } from '../testing/mcpServer.js'

const { mcp, connect } = useMcpServer()

beforeEach(() => {
  vi.mocked(listTypes).mockResolvedValue([
    { type: 'news', count: 3, lastItemAt: '2026-11-15T00:00:00.000Z' },
    { type: 'research', count: 1, lastItemAt: '2026-11-14T00:00:00.000Z' },
  ])
})

describe('pigeon MCP server', () => {
  it('lists save_feed_item and get_ui_guide with annotations', async () => {
    const { tools } = await (await connect()).listTools()
    expect(tools.map((t) => t.name).sort()).toEqual([
      'create_image_upload',
      'delete_feed_item',
      'get_ui_guide',
      'save_feed_item',
    ])
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]))
    expect(byName.save_feed_item.annotations).toMatchObject({
      destructiveHint: false,
      idempotentHint: true,
    })
    expect(byName.get_ui_guide.annotations?.readOnlyHint).toBe(true)
    const type = (
      byName.save_feed_item.inputSchema.properties as Record<
        string,
        { pattern?: string; enum?: unknown }
      >
    ).type
    expect(type.pattern).toBeTruthy()
    expect(type.enum).toBeUndefined()
    expect((type as { description?: string }).description).toMatch(
      /Catch-all types like note, other, misc, memo and general are refused/
    )
    const deleteType = (
      byName.delete_feed_item.inputSchema.properties as Record<
        string,
        { pattern?: string; description?: string }
      >
    ).type
    expect(deleteType.pattern).toBeTruthy()
    expect(deleteType.description).not.toMatch(/refused/)
  })

  it('initialize returns the server instructions', async () => {
    expect((await connect()).getInstructions()).toBe(SERVER_INSTRUCTIONS)
  })

  it('instructions ask for a ui on every save', () => {
    expect(SERVER_INSTRUCTIONS).toMatch(/always include a ui/i)
    expect(SERVER_INSTRUCTIONS).toMatch(/get_ui_guide/)
  })

  it('instructions keep the visited-URL rule and allow no url', () => {
    expect(SERVER_INSTRUCTIONS).toContain(
      'Use only URLs you actually visited; leave url out when there is none, and never invent one.'
    )
  })

  it('counts only tool calls against the limit', async () => {
    mcp.limiter = createRateLimiter({ limit: 3, windowMs: 3_600_000 })
    for (let i = 0; i < 3; i++) {
      const client = await connect()
      for (let j = 0; j < 5; j++) await client.listTools()
    }
    const client = await connect()
    const call = () => client.callTool({ name: 'get_ui_guide', arguments: {} })
    for (let i = 0; i < 3; i++) expect((await call()).isError).toBeFalsy()
    const limited = await call()
    expect(limited.isError).toBe(true)
    expect(textOf(limited)).toMatch(/^Rate limit reached: try again in \d+ seconds$/)
  })

  it('logs requests the SDK rejects, without the request headers', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await fetch(mcp.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'Bearer secret-value',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
    expect(res.status).toBe(406)
    expect(errSpy).toHaveBeenCalledWith('MCP request failed:', expect.any(String))
    expect(JSON.stringify(errSpy.mock.calls)).not.toContain('secret-value')
    errSpy.mockRestore()
  })
})
