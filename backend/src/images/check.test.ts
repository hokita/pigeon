import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { MAX_IMAGE_BYTES, checkImage, extensionFor, sniffImageType } from './check.js'

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46])
const riff = (kind: string) =>
  Buffer.concat([
    Buffer.from('RIFF'),
    Buffer.from([4, 0, 0, 0]),
    Buffer.from(kind),
    Buffer.from('VP8 '),
  ])
const WEBP = riff('WEBP')
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
const GIF = Buffer.from('GIF89a\x01\x00\x01\x00')

describe('sniffImageType', () => {
  it('recognises PNG, JPEG and WebP', () => {
    expect(sniffImageType(PNG)).toBe('image/png')
    expect(sniffImageType(JPEG)).toBe('image/jpeg')
    expect(sniffImageType(WEBP)).toBe('image/webp')
  })

  it('rejects other RIFF files and truncated headers', () => {
    expect(sniffImageType(riff('AVI '))).toBeNull()
    expect(sniffImageType(Buffer.from('RIFF\x04\x00\x00\x00'))).toBeNull()
    expect(sniffImageType(Buffer.from([0x89, 0x50, 0x4e]))).toBeNull()
  })

  it('rejects SVG, GIF and empty input', () => {
    expect(sniffImageType(SVG)).toBeNull()
    expect(sniffImageType(GIF)).toBeNull()
    expect(sniffImageType(Buffer.alloc(0))).toBeNull()
  })
})

describe('extensionFor', () => {
  it('maps each type to its extension', () => {
    expect(extensionFor('image/png')).toBe('png')
    expect(extensionFor('image/jpeg')).toBe('jpg')
    expect(extensionFor('image/webp')).toBe('webp')
  })
})

describe('checkImage', () => {
  it('rejects an empty body', () => {
    expect(checkImage(Buffer.alloc(0), 'image/png')).toEqual({
      ok: false,
      error: { code: 'empty', message: 'Image is empty' },
    })
  })

  it('rejects an image over the limit with the limit in the message', () => {
    const big = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES + 1 - PNG.length)])
    expect(checkImage(big, 'image/png')).toEqual({
      ok: false,
      error: { code: 'too_large', message: 'Image too large: the limit is 800 KB (800000 bytes)' },
    })
  })

  it('accepts an image of exactly the limit', () => {
    const exact = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES - PNG.length)])
    expect(checkImage(exact, 'image/png').ok).toBe(true)
  })

  it('rejects an unsupported type', () => {
    expect(checkImage(SVG, 'image/png')).toEqual({
      ok: false,
      error: { code: 'unsupported', message: 'Unsupported image type: send PNG, JPEG or WebP' },
    })
  })

  it('rejects bytes that do not match the declared type', () => {
    expect(checkImage(PNG, 'image/webp')).toEqual({
      ok: false,
      error: {
        code: 'mismatch',
        message: 'Image type does not match contentType (got image/png)',
      },
    })
  })

  it('returns the hash, type and extension of a valid image', () => {
    const result = checkImage(WEBP, 'image/webp')
    expect(result).toEqual({
      ok: true,
      image: {
        sha256: createHash('sha256').update(WEBP).digest('hex'),
        contentType: 'image/webp',
        ext: 'webp',
        bytes: WEBP,
      },
    })
    if (result.ok) expect(result.image.sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('uses jpg for JPEG', () => {
    const result = checkImage(JPEG, 'image/jpeg')
    expect(result.ok && result.image.ext).toBe('jpg')
  })
})
