import { auth } from './firebase'
import type { z } from 'zod'
import { feedPageSchema, itemResponseSchema, trashListSchema, typesSchema } from './apiSchemas'
import type { ItemResponse } from './types'

class ApiError extends Error {
  constructor(readonly status: number) {
    super(`API error: ${status}`)
  }
}

async function send(path: string, init: { method?: 'POST' | 'DELETE' } = {}): Promise<Response> {
  const baseUrl = import.meta.env.VITE_API_URL
  if (!baseUrl) throw new Error('VITE_API_URL is not set')
  const user = auth.currentUser
  if (!user) throw new Error('Not signed in')
  const token = await user.getIdToken()
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new ApiError(res.status)
  return res
}

async function request<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await (await send(path)).json())
  if (!parsed.success) throw new ApiError(0)
  return parsed.data
}

const marksInFlight = new Set<Promise<unknown>>()
const MAX_WAIT_FOR_MARKS_MS = 2000

async function marksSettledOrTimeout(): Promise<void> {
  if (marksInFlight.size === 0) return
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, MAX_WAIT_FOR_MARKS_MS)
  })
  await Promise.race([Promise.allSettled([...marksInFlight]), timeout])
  clearTimeout(timer)
}

export const api = {
  listItems: async ({
    type,
    unread,
    q,
    cursor,
  }: {
    type?: string
    unread?: boolean
    q?: string
    cursor?: string
  }) => {
    await marksSettledOrTimeout()
    const params = new URLSearchParams()
    if (type) params.set('type', type)
    if (unread) params.set('unread', '1')
    if (q) params.set('q', q)
    if (cursor) params.set('cursor', cursor)
    const query = params.toString()
    return request(`/api/items${query ? `?${query}` : ''}`, feedPageSchema)
  },
  listTypes: async () => (await request('/api/types', typesSchema)).types,
  getItem: async (id: string): Promise<ItemResponse | null> => {
    try {
      return await request(`/api/items/${encodeURIComponent(id)}`, itemResponseSchema)
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null
      throw err
    }
  },
  deleteItem: async (id: string): Promise<void> => {
    try {
      await send(`/api/items/${encodeURIComponent(id)}`, { method: 'DELETE' })
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return
      throw err
    }
  },
  listTrash: async () => (await request('/api/trash', trashListSchema)).items,
  restoreItem: async (id: string): Promise<void> => {
    await send(`/api/trash/${encodeURIComponent(id)}/restore`, { method: 'POST' })
  },
  markRead: async (id: string): Promise<void> => {
    const marking = send(`/api/items/${encodeURIComponent(id)}/read`, { method: 'POST' })
    marksInFlight.add(marking)
    try {
      await marking
    } finally {
      marksInFlight.delete(marking)
    }
  },
}
