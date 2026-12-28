import { test, expect, type Page } from '@playwright/test'
import { routeImages, signIn } from '../fixtures/auth.js'
import { deleteItem, fixture, RUN, saveItem } from '../fixtures/mcp.js'

test.beforeEach(async ({ page }) => {
  await routeImages(page)
})

const card = (page: Page, title: string) =>
  page.getByRole('link', { name: new RegExp(`${title}( |$)`) })
const trashRow = (page: Page, title: string) =>
  page.getByRole('listitem').filter({ hasText: title })

test('delete from the item page, find it in Trash, restore it', async ({ page }) => {
  const title = `Trash me ${RUN}`
  const saved = await saveItem(fixture('sample-news'), {
    dedupeKey: `news:trash-owner-${RUN}`,
    title,
  })
  await signIn(page)
  await expect(card(page, title)).toBeVisible()
  await card(page, title).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)

  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
  await page
    .getByRole('group', { name: 'Move to Trash?' })
    .getByRole('button', { name: 'Move to Trash' })
    .click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { level: 1, name: 'pigeon' })).toBeVisible()
  await expect(card(page, title)).toHaveCount(0)

  await page.goto(new URL(saved.url).pathname)
  await expect(page.getByText("This item doesn't exist.")).toBeVisible()
  await page.getByRole('link', { name: 'Feed', exact: true }).click()

  await page.getByRole('link', { name: 'Trash', exact: true }).click()
  await expect(page).toHaveURL(/\/trash$/)
  await expect(trashRow(page, title)).toContainText('Deleted by you')
  await trashRow(page, title).getByRole('button', { name: 'Restore' }).click()
  await expect(trashRow(page, title)).toHaveCount(0)

  await page.getByRole('link', { name: 'Feed', exact: true }).click()
  await expect(card(page, title)).toBeVisible()
  await card(page, title).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
})

test('Muse deletes an item by title; it shows in Trash as deleted by Muse', async ({ page }) => {
  const title = `Muse trash ${RUN}`
  await saveItem(fixture('sample-news'), { title, dedupeKey: undefined, publishedAt: undefined })
  expect(await deleteItem({ title })).toMatchObject({ status: 'trashed', title })
  expect(await deleteItem({ title })).toEqual({
    status: 'no_match',
    message: 'No item matched; nothing was deleted.',
  })
  await signIn(page)
  await expect(page.getByRole('heading', { level: 1, name: 'pigeon' })).toBeVisible()
  await expect(card(page, title)).toHaveCount(0)
  await page.getByRole('link', { name: 'Trash', exact: true }).click()
  await expect(trashRow(page, title)).toContainText('Deleted by Muse')
})

test('Muse saving a trashed item brings it back unread', async ({ page }) => {
  const title = `Revive ${RUN}`
  const dedupeKey = `news:revive-${RUN}`
  await saveItem(fixture('sample-news'), { dedupeKey, title })
  expect(await deleteItem({ dedupeKey })).toMatchObject({ status: 'trashed' })
  await saveItem(fixture('sample-news'), { dedupeKey, title })
  await signIn(page)
  await expect(card(page, title).getByTestId('unread-dot')).toBeVisible()
  await page.getByRole('link', { name: 'Trash', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Trash' })).toBeVisible()
  await expect(trashRow(page, title)).toHaveCount(0)
})
