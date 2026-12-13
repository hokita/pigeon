import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { IMAGE_TYPES, type CheckedImage, type ImageType } from './check.js'

const ALREADY_EXISTS = 6

const images = () => getFirestore().collection('images')

function isAlreadyExists(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === ALREADY_EXISTS
}

export async function saveImage(
  image: CheckedImage,
  now = new Date()
): Promise<'created' | 'unchanged'> {
  try {
    await images()
      .doc(image.sha256)
      .create({
        data: image.bytes,
        contentType: image.contentType,
        bytes: image.bytes.length,
        createdAt: Timestamp.fromDate(now),
      })
    return 'created'
  } catch (err) {
    if (isAlreadyExists(err)) return 'unchanged'
    throw err
  }
}

function isImageType(value: unknown): value is ImageType {
  return IMAGE_TYPES.some((t) => t === value)
}

export async function readImage(
  sha256: string
): Promise<{ data: Buffer; contentType: ImageType } | null> {
  const doc = await images().doc(sha256).get()
  const data: unknown = doc.get('data')
  const contentType: unknown = doc.get('contentType')
  if (!doc.exists || !Buffer.isBuffer(data) || !isImageType(contentType)) return null
  return { data, contentType }
}
