import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

type Rewrite = { source: string; destination?: string; run?: unknown }

const rewrites: Rewrite[] = JSON.parse(readFileSync('../firebase.json', 'utf8')).hosting.rewrites

describe('hosting rewrites', () => {
  it('send /images to the backend before the app fallback', () => {
    expect(rewrites[0]).toEqual({
      source: '/images/**',
      run: { serviceId: 'pigeon-backend', region: 'asia-northeast1' },
    })
    expect(rewrites.at(-1)).toEqual({ source: '**', destination: '/index.html' })
  })
})
