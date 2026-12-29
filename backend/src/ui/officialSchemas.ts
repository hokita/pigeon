import { z } from 'zod'

function objectSchema(schema: unknown): z.ZodObject {
  if (!(schema instanceof z.ZodObject)) throw new Error('Expected an object schema')
  return schema
}

export function objectShape(schema: unknown): z.ZodRawShape {
  return objectSchema(schema).shape
}

export function strictObject(schema: unknown): z.ZodObject {
  return objectSchema(schema).strict()
}
