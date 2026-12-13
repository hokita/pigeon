import { Router, type Response } from 'express'
import { extensionFor } from '../images/check.js'
import { readImage } from '../images/store.js'
import { IMAGE_FILE } from '../images/url.js'
import { guarded } from './items.js'

function notFound(res: Response) {
  res.set('Cache-Control', 'public, max-age=60').status(404).json({ error: 'Not found' })
}

export function createImagesRouter(): Router {
  const router = Router()
  router.get(
    '/:file',
    guarded(async (req, res) => {
      const match = IMAGE_FILE.exec(String(req.params.file))
      if (!match) return notFound(res)
      const [, sha256, ext] = match
      const image = await readImage(sha256)
      if (!image || extensionFor(image.contentType) !== ext) return notFound(res)
      res
        .set({
          'Content-Type': image.contentType,
          'Cache-Control': 'public, max-age=31536000, immutable',
          ETag: `"${sha256}"`,
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'Cross-Origin-Resource-Policy': 'cross-origin',
        })
        .send(image.data)
    })
  )
  return router
}
