import type { CallToolResult } from '@modelcontextprotocol/server'
import type { RateLimiter } from '../../middleware/rateLimit.js'

export type ToolDeps = {
  limiter: RateLimiter
  frontendUrl: string
  uploadOrigin?: string
  now: () => Date
}

export function text(value: string): CallToolResult {
  return { content: [{ type: 'text', text: value }] }
}

export function toolError(message: string): CallToolResult {
  return { ...text(message), isError: true }
}

export function limited<A>(
  limiter: RateLimiter,
  failure: string,
  run: (args: A) => Promise<CallToolResult>
): (args: A) => Promise<CallToolResult> {
  return async (args) => {
    const allowed = limiter.take()
    if (!allowed.ok) {
      return toolError(`Rate limit reached: try again in ${allowed.retryAfterSeconds} seconds`)
    }
    try {
      return await run(args)
    } catch (err) {
      console.error(failure, err instanceof Error ? err.message : err)
      return toolError('Internal error')
    }
  }
}
