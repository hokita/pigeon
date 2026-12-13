import { createHash, randomBytes } from 'node:crypto'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { IMAGE_TYPES, checkImage, type ImageCheckError, type ImageType } from './check.js'
import { saveImage } from './store.js'
import { imageUrl } from './url.js'

export const UPLOAD_TTL_MS = 10 * 60 * 1000
const MAX_TOKEN_LENGTH = 100

const uploads = () => getFirestore().collection('imageUploads')
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex')

function isImageType(value: unknown): value is ImageType {
  return IMAGE_TYPES.some((t) => t === value)
}

export async function createUploadToken(
  contentType: ImageType,
  now = new Date()
): Promise<{ token: string; expiresAt: Date }> {
  const expired = await uploads().where('expiresAt', '<', Timestamp.fromDate(now)).get()
  if (!expired.empty) {
    const batch = getFirestore().batch()
    expired.docs.forEach((doc) => batch.delete(doc.ref))
    await batch.commit()
  }
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now.getTime() + UPLOAD_TTL_MS)
  await uploads()
    .doc(hashOf(token))
    .create({ contentType, expiresAt: Timestamp.fromDate(expiresAt) })
  return { token, expiresAt }
}

export async function consumeUploadToken(
  token: string,
  now = new Date()
): Promise<ImageType | null> {
  if (token.length === 0 || token.length > MAX_TOKEN_LENGTH) return null
  const ref = uploads().doc(hashOf(token))
  return getFirestore().runTransaction(async (tx) => {
    const doc = await tx.get(ref)
    if (!doc.exists) return null
    tx.delete(ref)
    const contentType: unknown = doc.get('contentType')
    const expiresAt: unknown = doc.get('expiresAt')
    if (!(expiresAt instanceof Timestamp) || expiresAt.toMillis() < now.getTime()) return null
    return isImageType(contentType) ? contentType : null
  })
}

export type ImageUploadResult = {
  url: string
  sha256: string
  contentType: ImageType
  bytes: number
  status: 'created' | 'unchanged'
}

export async function storeImage(
  bytes: Buffer,
  declared: ImageType,
  imageBaseUrl: string
): Promise<{ ok: true; result: ImageUploadResult } | { ok: false; error: ImageCheckError }> {
  const checked = checkImage(bytes, declared)
  if (!checked.ok) return checked
  const { image } = checked
  const status = await saveImage(image)
  return {
    ok: true,
    result: {
      url: imageUrl(imageBaseUrl, image.sha256, image.ext),
      sha256: image.sha256,
      contentType: image.contentType,
      bytes: image.bytes.length,
      status,
    },
  }
}
