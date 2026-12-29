// Browser smoke test of the built app: run `npm run build` first.
// Logs, edits and deletes through the screens, then opens every page.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'

const server = await preview({ preview: { port: 4173 }, logLevel: 'error' })
const home = server.resolvedUrls.local[0]
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

const open = async (path) => {
  await page.goto(`${home}#/${path}`)
  await page.locator('main h1').first().waitFor()
}
const logged = () => page.getByRole('button', { name: 'Edit Banana' })
const openJournal = async () => {
  await open('journal')
  // Entries sit inside folded meal groups.
  await page.locator('.timeline details > summary').first().click()
  await logged().first().waitFor()
}

try {
  await open('today')
  await page.getByRole('button', { name: 'Skip this' }).click()
  await page.getByRole('button', { name: 'Not now' }).click()

  // Log a food, refusing an amount it can't read.
  await page.getByRole('button', { name: 'What did you have?' }).click()
  const sheet = page.locator('dialog[open]')
  await sheet.getByRole('textbox', { name: 'What did you have?' }).fill('banana')
  await sheet.locator('ul.search li button').first().click()
  // The list closes once the food's portion has been applied to the form.
  await sheet.locator('ul.search').waitFor({ state: 'detached' })
  const amount = sheet.getByRole('textbox', { name: 'Amount' })
  const add = sheet.getByRole('button', { name: 'Add to journal' })
  await amount.fill('2 cups')
  assert.equal(await add.isDisabled(), true, 'an unreadable amount must not save')
  await amount.fill('1/2')
  await add.click()
  await sheet.waitFor({ state: 'hidden' })

  // Quick add the same food again, then edit and delete.
  await page.locator('.onetap__item').first().click()
  await openJournal()
  await page.getByRole('button', { name: 'Edit Banana' }).nth(1).waitFor()
  await logged().first().click()
  const form = page.getByRole('form', { name: 'Edit entry' })
  // Leaving the day closes the editor.
  await form.waitFor()
  await page.getByRole('button', { name: 'Previous day' }).click()
  await page.getByText('Nothing logged on this day.').waitFor()
  await page.getByRole('button', { name: 'Next day' }).click()
  await page.locator('.timeline details > summary').first().waitFor()
  assert.equal(await form.count(), 0, 'the editor must not survive a day change')
  await openJournal()
  await logged().first().click()
  await form.getByRole('textbox', { name: 'Amount' }).fill('2')
  await form.getByRole('button', { name: 'Save', exact: true }).click()
  await form.waitFor({ state: 'hidden' })
  await page.getByText(/2 × 1 medium/).first().waitFor()
  await page.getByRole('button', { name: 'Remove Banana' }).first().click()
  await page.getByRole('button', { name: 'Undo' }).waitFor()
  await page.waitForFunction(() => document.querySelectorAll('[aria-label="Edit Banana"]').length === 1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.waitForFunction(() => document.querySelectorAll('[aria-label="Edit Banana"]').length === 2)

  const pages = ['today', 'journal/calendar', 'journal/saved', 'scan', 'nutrition', 'nutrition/macros', 'nutrition/trends', 'nutrition/report', 'activity', 'activity/schedule', 'activity/competition', 'nutrition/insights', 'nutrition/insights/patterns', 'nutrition/insights/plan', 'settings', 'settings/profile', 'settings/data', 'settings/sources']
  for (const path of pages) {
    await open(path)
    await page.waitForTimeout(300)
    assert.equal(await page.getByText('Something went wrong on this screen').count(), 0, `${path} crashed`)
    assert.equal(await page.getByText('Your records couldn’t be loaded').count(), 0, `${path} lost the database`)
  }
  assert.deepEqual(errors, [])
  process.stdout.write(`Browser smoke test passed: log, quick add, edit, delete, undo and ${pages.length} pages.\n`)
} finally {
  await browser.close()
  await server.close()
}
