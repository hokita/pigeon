import { describe, it, expect } from 'vitest'
import { checkImageUrl } from '../urls.js'
import { IMAGE_FILE, imageUrl } from './url.js'

const HASH = 'a'.repeat(64)

describe('imageUrl', () => {
  it('joins the base, hash and extension', () => {
    expect(imageUrl('https://pigeon.example.com/', HASH, 'webp')).toBe(
      `https://pigeon.example.com/images/${HASH}.webp`
    )
    expect(imageUrl('https://pigeon.example.com', HASH, 'png')).toBe(
      `https://pigeon.example.com/images/${HASH}.png`
    )
  })

  it('builds URLs that the Image node accepts', () => {
    expect(checkImageUrl(imageUrl('https://pigeon.example.com', HASH, 'webp'))).toBeNull()
  })
})

describe('IMAGE_FILE', () => {
  it('matches a lowercase hash with a known extension', () => {
    expect(IMAGE_FILE.exec(`${HASH}.jpg`)?.slice(1)).toEqual([HASH, 'jpg'])
  })

  it('rejects anything else', () => {
    for (const name of [
      `${'A'.repeat(64)}.jpg`,
      `${'a'.repeat(63)}.jpg`,
      `${HASH}.svg`,
      `${HASH}.webp.png`,
      `${HASH}`,
    ]) {
      expect(IMAGE_FILE.test(name)).toBe(false)
    }
  })
})
