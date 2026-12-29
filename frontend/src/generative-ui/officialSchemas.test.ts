import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { defaultGenerativeUILibrary as official } from '@assistant-ui/generative-ui/react'
import { objectShape } from './officialSchemas'

describe('objectShape', () => {
  it("returns the Card schema's title and padding", () => {
    const shape = objectShape(official.Card.properties)
    expect(Object.keys(shape)).toEqual(expect.arrayContaining(['title', 'padding']))
  })

  it("throws for a schema that isn't an object", () => {
    expect(() => objectShape(z.string())).toThrow('Expected an object schema')
  })
})
