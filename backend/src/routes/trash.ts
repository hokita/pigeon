import { Router, type RequestHandler } from 'express'
import { listTrash, restoreItem } from '../items/trash.js'
import { guarded, ID_PATTERN } from './items.js'

export function createTrashRouter({ userAuth }: { userAuth: RequestHandler }): Router {
  const router = Router()
  router.use(userAuth)
  router.get(
    '/',
    guarded(async (_req, res) => {
      res.json({ items: await listTrash() })
    })
  )
  router.post(
    '/:id/restore',
    guarded(async (req, res) => {
      const id = String(req.params.id)
      const restored = ID_PATTERN.test(id) && (await restoreItem(id))
      if (!restored) {
        res.status(404).json({ error: 'Not found' })
        return
      }
      res.status(204).end()
    })
  )
  return router
}
