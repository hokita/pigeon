import { createHash } from 'node:crypto'

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
export type ImageType = (typeof IMAGE_TYPES)[number]
export type ImageExtension = 'png' | 'jpg' | 'webp'

export const MAX_IMAGE_BYTES = 800_000
export const TOO_LARGE_MESSAGE = `Image too large: the limit is 800 KB (${MAX_IMAGE_BYTES} bytes)`

const EXTENSIONS: Record<ImageType, ImageExtension> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff]

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false
  return signature.every((b, i) => bytes[offset + i] === b)
}

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0))

export function sniffImageType(bytes: Uint8Array): ImageType | null {
  if (startsWith(bytes, PNG_SIGNATURE)) return 'image/png'
  if (startsWith(bytes, JPEG_SIGNATURE)) return 'image/jpeg'
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return 'image/webp'
  return null
}

export function extensionFor(type: ImageType): ImageExtension {
  return EXTENSIONS[type]
}

export type CheckedImage = {
  sha256: string
  contentType: ImageType
  ext: ImageExtension
  bytes: Buffer
}

export type ImageCheckError = {
  code: 'empty' | 'too_large' | 'unsupported' | 'mismatch'
  message: string
}

export function checkImage(
  bytes: Buffer,
  declared: ImageType
): { ok: true; image: CheckedImage } | { ok: false; error: ImageCheckError } {
  if (bytes.length === 0) return { ok: false, error: { code: 'empty', message: 'Image is empty' } }
  if (bytes.length > MAX_IMAGE_BYTES) {
    return { ok: false, error: { code: 'too_large', message: TOO_LARGE_MESSAGE } }
  }
  const sniffed = sniffImageType(bytes)
  if (!sniffed) {
    return {
      ok: false,
      error: { code: 'unsupported', message: 'Unsupported image type: send PNG, JPEG or WebP' },
    }
  }
  if (sniffed !== declared) {
    return {
      ok: false,
      error: {
        code: 'mismatch',
        message: `Image type does not match contentType (got ${sniffed})`,
      },
    }
  }
  return {
    ok: true,
    image: {
      sha256: createHash('sha256').update(bytes).digest('hex'),
      contentType: sniffed,
      ext: extensionFor(sniffed),
      bytes,
    },
  }
}
