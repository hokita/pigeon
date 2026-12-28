import { test, expect, type Page } from '@playwright/test'
import { routeImages, signIn } from '../fixtures/auth.js'
import { fixture, RUN, saveItem } from '../fixtures/mcp.js'

test.beforeEach(async ({ page }) => {
  await routeImages(page)
})

const card = (page: Page, title: string) =>
  page.getByRole('link', { name: new RegExp(`${title}( |$)`) })

const unreadToggle = (page: Page) => page.getByRole('button', { name: 'Unread', exact: true })

test('the Unread toggle lists only unread items and keeps the type', async ({ page }) => {
  const read = `Filter read ${RUN}`
  const viaBack = `Filter back ${RUN}`
  const viaLink = `Filter link ${RUN}`
  await saveItem(fixture('sample-news'), { dedupeKey: `news:filter-read-${RUN}`, title: read })
  await saveItem(fixture('sample-news'), { dedupeKey: `news:filter-back-${RUN}`, title: viaBack })
  await saveItem(fixture('sample-news'), { dedupeKey: `news:filter-link-${RUN}`, title: viaLink })
  await signIn(page)

  await card(page, read).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(read)
  await page.getByRole('link', { name: 'Feed', exact: true }).click()
  await expect(card(page, read)).toBeVisible()

  await unreadToggle(page).click()
  await expect(page).toHaveURL(/[?&]unread=1/)
  await expect(unreadToggle(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(card(page, viaBack)).toBeVisible()
  await expect(card(page, viaLink)).toBeVisible()
  await expect(card(page, read)).toHaveCount(0)

  await page.getByRole('button', { name: 'News', exact: true }).click()
  await expect(page).toHaveURL(/type=news/)
  await expect(page).toHaveURL(/unread=1/)
  await expect(card(page, viaBack)).toBeVisible()

  await card(page, viaBack).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(viaBack)
  await page.goBack()
  await expect(card(page, viaLink)).toBeVisible()
  await expect(card(page, viaBack)).toHaveCount(0)

  await card(page, viaLink).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(viaLink)
  await page.getByRole('link', { name: 'Feed', exact: true }).click()
  await expect(page).toHaveURL(/type=news/)
  await expect(page).toHaveURL(/unread=1/)
  await expect(unreadToggle(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(card(page, viaLink)).toHaveCount(0)

  await page.reload()
  await expect(unreadToggle(page)).toHaveAttribute('aria-pressed', 'true')

  await unreadToggle(page).click()
  await expect(page).not.toHaveURL(/unread=1/)
  await expect(card(page, read)).toBeVisible()
  await expect(card(page, viaBack)).toBeVisible()
  await expect(card(page, viaLink)).toBeVisible()
})
