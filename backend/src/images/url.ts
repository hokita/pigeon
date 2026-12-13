export const IMAGE_FILE = /^([0-9a-f]{64})\.(png|jpg|webp)$/

export function imageUrl(base: string, sha256: string, ext: string): string {
  return `${base.replace(/\/+$/, '')}/images/${sha256}.${ext}`
}
