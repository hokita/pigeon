import { vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import express from 'express'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { createRateLimiter, type RateLimiter } from '../middleware/rateLimit.js'
import { createMcpRequestHandler } from '../mcp/server.js'

export const FRONTEND = 'http://localhost:5190'

const unlimited = () => createRateLimiter({ limit: 1000, windowMs: 3_600_000 })

export function useMcpServer() {
  const mcp = { limiter: unlimited(), url: new URL('http://127.0.0.1/mcp') }
  let server: Server
  const clients: Client[] = []

  beforeAll(async () => {
    const delegating: RateLimiter = { take: () => mcp.limiter.take() }
    const app = express()
      .use(express.json({ limit: '512kb' }))
      .all('/mcp', createMcpRequestHandler({ limiter: delegating, frontendUrl: FRONTEND }))
    server = app.listen(0)
    await new Promise((resolve) => server.once('listening', resolve))
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('No port')
    mcp.url = new URL(`http://127.0.0.1:${(address satisfies AddressInfo).port}/mcp`)
  })

  afterAll(() => new Promise((resolve) => server.close(resolve)))

  beforeEach(() => {
    vi.clearAllMocks()
    mcp.limiter = unlimited()
  })

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((c) => c.close()))
  })

  async function connect(headers?: Record<string, string>) {
    const client = new Client({ name: 'test', version: '0' })
    await client.connect(
      new StreamableHTTPClientTransport(mcp.url, headers && { requestInit: { headers } })
    )
    clients.push(client)
    return client
  }

  const call = async (name: string, args: Record<string, unknown>) =>
    (await connect()).callTool({ name, arguments: args })

  return { mcp, connect, call }
}

export function textOf(result: Awaited<ReturnType<Client['callTool']>>): string {
  const [first] = result.content as { type: string; text: string }[]
  return first.text
}
