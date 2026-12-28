import { test, expect, type Page } from '@playwright/test'
import { routeImages, signIn } from '../fixtures/auth.js'
import { fixture, RUN, saveItem } from '../fixtures/mcp.js'

test.use({ viewport: { width: 1280, height: 800 } })

test.beforeEach(async ({ page }) => {
  await routeImages(page)
})

const row = (page: Page, title: string) =>
  page
    .getByRole('region', { name: 'Items' })
    .getByRole('link', { name: new RegExp(`${title}( |$)`) })

const readerHeading = (page: Page) => page.getByRole('main').getByRole('heading', { level: 1 })

test('an item opens beside the list, and the list keeps its rows', async ({ page }) => {
  const first = `Pane first ${RUN}`
  const second = `Pane second ${RUN}`
  await saveItem(fixture('sample-news'), { dedupeKey: `news:pane-first-${RUN}`, title: first })
  await saveItem(fixture('sample-news'), { dedupeKey: `news:pane-second-${RUN}`, title: second })
  await signIn(page)
  await expect(page.getByRole('main')).toHaveText('Select an item to read it here.')

  await row(page, first).click()
  await expect(page).toHaveURL(/\/items\/i_[0-9a-f]{20}$/)
  await expect(readerHeading(page)).toHaveText(first)
  await expect(row(page, first)).toHaveAttribute('aria-current', 'page')
  await expect(row(page, first).getByTestId('unread-dot')).toHaveCount(0)
  await expect(row(page, second).getByTestId('unread-dot')).toBeVisible()

  await row(page, second).click()
  await expect(readerHeading(page)).toHaveText(second)
  await expect(row(page, first)).not.toHaveAttribute('aria-current', 'page')

  await page.goBack()
  await expect(readerHeading(page)).toHaveText(first)
  await expect(row(page, first)).toHaveAttribute('aria-current', 'page')
})

test('Move to Trash in the reader takes the item out of the list', async ({ page }) => {
  const title = `Pane trash ${RUN}`
  await saveItem(fixture('sample-news'), { dedupeKey: `news:pane-trash-${RUN}`, title })
  await signIn(page)

  await row(page, title).click()
  await expect(readerHeading(page)).toHaveText(title)
  await page.getByRole('main').getByRole('button', { name: 'Move to Trash' }).click()
  await page
    .getByRole('group', { name: 'Move to Trash?' })
    .getByRole('button', { name: 'Move to Trash' })
    .click()

  await expect(page).toHaveURL(/\/$/)
  await expect(row(page, title)).toHaveCount(0)
  await expect(page.getByRole('main')).toHaveText('Select an item to read it here.')
})

test('a filter chip with an item open filters the list and closes the item', async ({ page }) => {
  const title = `Pane filter ${RUN}`
  await saveItem(fixture('sample-news'), { dedupeKey: `news:pane-filter-${RUN}`, title })
  await signIn(page)

  await row(page, title).click()
  await expect(readerHeading(page)).toHaveText(title)
  await page.getByRole('button', { name: 'News', exact: true }).click()
  await expect(page).toHaveURL(/\?type=news$/)
  await expect(row(page, title)).toBeVisible()
  await expect(page.getByRole('main')).toHaveText('Select an item to read it here.')
})
