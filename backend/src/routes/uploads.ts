import express, { Router, type ErrorRequestHandler } from 'express'
import { MAX_IMAGE_BYTES, TOO_LARGE_MESSAGE, type ImageCheckError } from '../images/check.js'
import { consumeUploadToken, storeImage } from '../images/uploads.js'
import { guarded } from './items.js'

const INVALID_LINK = 'Upload link is invalid, used or expired; call create_image_upload again'
const BODY_SLACK = 1024

const STATUS: Record<ImageCheckError['code'], number> = {
  empty: 400,
  too_large: 413,
  unsupported: 415,
  mismatch: 415,
}

function isTooLarge(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.too.large'
}

export function createUploadsRouter({ imageBaseUrl }: { imageBaseUrl: string }): Router {
  const router = Router()
  const tooLarge: ErrorRequestHandler = (err, req, res, next) => {
    if (!isTooLarge(err)) return next(err)
    guarded(async () => {
      await consumeUploadToken(String(req.params.token))
      res.status(413).json({ error: TOO_LARGE_MESSAGE })
    })(req, res, next)
  }
  router.put(
    '/:token',
    express.raw({ type: () => true, limit: MAX_IMAGE_BYTES + BODY_SLACK }),
    guarded(async (req, res) => {
      const declared = await consumeUploadToken(String(req.params.token))
      if (!declared) {
        res.status(404).json({ error: INVALID_LINK })
        return
      }
      const body: unknown = req.body
      const bytes = Buffer.isBuffer(body) ? body : Buffer.alloc(0)
      const stored = await storeImage(bytes, declared, imageBaseUrl)
      if (!stored.ok) {
        res.status(STATUS[stored.error.code]).json({ error: stored.error.message })
        return
      }
      res.json(stored.result)
    }),
    tooLarge
  )
  return router
}
