import { test, expect, type Page } from '@playwright/test'
import { routeImages, signIn } from '../fixtures/auth.js'
import { fixture, RUN, saveItem } from '../fixtures/mcp.js'

test.beforeEach(async ({ page }) => {
  await routeImages(page)
})

const card = (page: Page, title: string) =>
  page.getByRole('link', { name: new RegExp(`${title}( |$)`) })

const searchBox = (page: Page) => page.getByRole('searchbox', { name: 'Search items' })

async function search(page: Page, q: string) {
  await searchBox(page).fill(q)
  await searchBox(page).press('Enter')
}

test('search finds items by write-up text and by Japanese title, with filters', async ({
  page,
}) => {
  const word = `zq${RUN}`
  const inBody = `Search body ${RUN}`
  const japanese = `ヘッドホン WH-2000 が値下げ ${RUN}`
  const other = `Search other ${RUN}`
  const news = fixture('sample-news')
  await saveItem(news, {
    dedupeKey: `news:search-body-${RUN}`,
    title: inBody,
    content: { ...news.content, markdown: `${news.content.markdown}\n\nThe ${word} detail.` },
  })
  await saveItem(fixture('sample-news'), {
    dedupeKey: `price-watch:search-ja-${RUN}`,
    type: 'price-watch',
    title: japanese,
  })
  await saveItem(fixture('sample-news'), { dedupeKey: `news:search-other-${RUN}`, title: other })
  await signIn(page)

  await search(page, word)
  await expect(page).toHaveURL(new RegExp(`[?&]q=${word}`))
  await expect(card(page, inBody)).toBeVisible()
  await expect(card(page, other)).toHaveCount(0)
  await expect(card(page, inBody).getByTestId('snippet').locator('mark')).toHaveText(word)
  await expect(page.getByText(`1 item matches “${word}”`)).toBeVisible()

  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(page).not.toHaveURL(/[?&]q=/)
  await expect(card(page, other)).toBeVisible()

  await page.getByRole('button', { name: 'Price watch', exact: true }).click()
  await expect(page).toHaveURL(/type=price-watch/)
  const q = `ＷＨ－２０００ 値下げ ${RUN}`
  await search(page, q)
  await expect(page).toHaveURL(/type=price-watch/)
  await expect(card(page, japanese)).toBeVisible()
  await expect(card(page, japanese).locator('h2 mark')).toHaveText(['WH-2000', '値下げ', RUN])

  await card(page, japanese).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(japanese)
  await page.getByRole('link', { name: 'Feed', exact: true }).click()
  await expect(page).toHaveURL(/[?&]q=/)
  await expect(page).toHaveURL(/type=price-watch/)
  await expect(searchBox(page)).toHaveValue(q)
  await expect(card(page, japanese)).toBeVisible()

  await page.getByRole('button', { name: 'Unread', exact: true }).click()
  await expect(page).toHaveURL(/unread=1/)
  await expect(page.getByText(`No unread price watch items match “${q}”.`)).toBeVisible()

  await page.getByRole('button', { name: 'Clear search' }).first().click()
  await expect(page).not.toHaveURL(/[?&]q=/)
  await expect(page).toHaveURL(/type=price-watch/)
  await expect(page).toHaveURL(/unread=1/)
})

test('the search box shows a focus outline when reached by keyboard', async ({ page }) => {
  await signIn(page)
  await page.reload()
  await expect(searchBox(page)).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(searchBox(page)).toBeFocused()
  const outline = await searchBox(page).evaluate((el) => {
    const style = getComputedStyle(el)
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) }
  })
  expect(outline.style).not.toBe('none')
  expect(outline.width).toBeGreaterThan(0)
})
