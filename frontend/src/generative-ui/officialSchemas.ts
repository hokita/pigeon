import { z } from 'zod'

export function objectShape(schema: unknown): z.ZodRawShape {
  if (!(schema instanceof z.ZodObject)) throw new Error('Expected an object schema')
  return schema.shape
}
