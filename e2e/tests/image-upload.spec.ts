import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { signIn } from '../fixtures/auth.js'
import { createImageUpload, fixture, RUN, saveItem } from '../fixtures/mcp.js'

const IMAGE_HOST = 'https://images.pigeon-e2e.example.com'
const BACKEND = 'http://127.0.0.1:8190'
const PNG = readFileSync(new URL('../assets/sample.png', import.meta.url))

test('an image uploaded through MCP shows on an item page', async ({ page, request }) => {
  const upload = await createImageUpload('image/png')
  expect(upload.uploadUrl).toMatch(/^http:\/\/127\.0\.0\.1:8190\/uploads\//)

  const put = await request.put(upload.uploadUrl, { data: PNG, headers: upload.headers })
  expect(put.status()).toBe(200)
  const stored = await put.json()
  expect(stored.url).toMatch(new RegExp(`^${IMAGE_HOST}/images/[0-9a-f]{64}\\.png$`))

  const reused = await request.put(upload.uploadUrl, { data: PNG, headers: upload.headers })
  expect(reused.status()).toBe(404)

  const again = await createImageUpload('image/png')
  const second = await request.put(again.uploadUrl, { data: PNG, headers: again.headers })
  expect(await second.json()).toMatchObject({ url: stored.url, status: 'unchanged' })

  const served = await request.get(`${BACKEND}${new URL(stored.url).pathname}`)
  expect(served.headers()['content-type']).toBe('image/png')
  expect(Buffer.compare(await served.body(), PNG)).toBe(0)

  await page.route(`${IMAGE_HOST}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname
    await route.fulfill({ response: await route.fetch({ url: `${BACKEND}${path}` }) })
  })

  const news = fixture('sample-news')
  const saved = await saveItem(news, {
    dedupeKey: `news:image-upload-${RUN}`,
    title: `Uploaded image ${RUN}`,
    ui: {
      schemaVersion: 1,
      root: {
        _type: 'Col',
        children: [{ _type: 'Image', src: stored.url, alt: `Hero ${RUN}` }],
      },
    },
  })
  expect(saved).toMatchObject({ status: 'created', uiStatus: 'valid' })

  await signIn(page)
  await page.goto(new URL(saved.url).pathname)
  const image = page.getByRole('img', { name: `Hero ${RUN}` })
  await expect(image).toBeVisible()
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0)
})
