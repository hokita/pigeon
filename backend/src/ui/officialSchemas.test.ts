import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { defaultGenerativeUILibrary as official } from '@assistant-ui/generative-ui/react'
import { objectShape, strictObject } from './officialSchemas.js'

describe('official schemas', () => {
  it("objectShape returns the Card schema's title and padding", () => {
    const shape = objectShape(official.Card.properties)
    expect(Object.keys(shape)).toEqual(expect.arrayContaining(['title', 'padding']))
  })

  it('strictObject rejects props the official schema does not define', () => {
    const badge = strictObject(official.Badge.properties)
    expect(badge.safeParse({ value: 'New', glow: true }).success).toBe(false)
  })

  it("both throw for a schema that isn't an object", () => {
    expect(() => objectShape(z.string())).toThrow('Expected an object schema')
    expect(() => strictObject(z.string())).toThrow('Expected an object schema')
  })
})
