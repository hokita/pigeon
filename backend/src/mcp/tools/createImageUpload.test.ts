import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../images/uploads.js', () => ({
  createUploadToken: vi.fn(),
}))

import { createUploadToken } from '../../images/uploads.js'
import { createRateLimiter } from '../../middleware/rateLimit.js'
import { SERVER_INSTRUCTIONS } from '../server.js'
import { textOf, useMcpServer } from '../../testing/mcpServer.js'

const { mcp, connect } = useMcpServer()

describe('create_image_upload', () => {
  const EXPIRES = new Date('2026-12-13T00:10:00.000Z')
  const upload = async (args: Record<string, unknown>) =>
    (await connect()).callTool({ name: 'create_image_upload', arguments: args })

  beforeEach(() => {
    vi.mocked(createUploadToken).mockResolvedValue({ token: 'tok123', expiresAt: EXPIRES })
  })

  it('returns a single-use upload link on the origin the client called', async () => {
    const res = await upload({ contentType: 'image/webp' })
    expect(res.isError).toBeFalsy()
    expect(JSON.parse(textOf(res))).toEqual({
      uploadUrl: `${mcp.url.origin}/uploads/tok123`,
      method: 'PUT',
      headers: { 'Content-Type': 'image/webp' },
      maxBytes: 800000,
      expiresAt: EXPIRES.toISOString(),
    })
    expect(createUploadToken).toHaveBeenCalledWith('image/webp', expect.any(Date))
  })

  it('uses the forwarded protocol behind a proxy', async () => {
    const client = await connect({ 'X-Forwarded-Proto': 'https' })
    const res = await client.callTool({
      name: 'create_image_upload',
      arguments: { contentType: 'image/png' },
    })
    expect(JSON.parse(textOf(res)).uploadUrl).toBe(`https://${mcp.url.host}/uploads/tok123`)
  })

  it('rejects SVG and other types', async () => {
    const res = await upload({ contentType: 'image/svg+xml' })
    expect(res.isError).toBe(true)
    expect(createUploadToken).not.toHaveBeenCalled()
  })

  it('describes the PUT step and the 800 KB limit, and is not destructive', async () => {
    const { tools } = await (await connect()).listTools()
    const tool = tools.find((t) => t.name === 'create_image_upload')
    expect(tool?.description).toContain('PUT')
    expect(tool?.description).toContain('800 KB')
    expect(tool?.annotations).toMatchObject({ destructiveHint: false, idempotentHint: false })
  })

  it('instructions tell clients to upload images and use the returned url', () => {
    expect(SERVER_INSTRUCTIONS).toContain('create_image_upload')
    expect(SERVER_INSTRUCTIONS).toContain("use the returned url as the Image node's src")
  })

  it('a store failure is Internal error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(createUploadToken).mockRejectedValue(new Error('down'))
    const res = await upload({ contentType: 'image/png' })
    expect(res.isError).toBe(true)
    expect(textOf(res)).toBe('Internal error')
    errSpy.mockRestore()
  })

  it('counts against the rate limit', async () => {
    mcp.limiter = createRateLimiter({ limit: 1, windowMs: 3_600_000 })
    expect((await upload({ contentType: 'image/png' })).isError).toBeFalsy()
    expect(textOf(await upload({ contentType: 'image/png' }))).toMatch(/^Rate limit reached/)
  })
})
