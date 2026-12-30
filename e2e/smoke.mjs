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
// The day's foods are folded until asked for.
const showFoods = async () => {
  const fold = page.locator('#today-entries ~ details').first()
  await fold.waitFor()
  if ((await fold.getAttribute('open')) === null) await fold.locator('summary').first().click()
}
const openJournal = async () => {
  await open('journal')
  // Entries sit inside folded meal groups.
  await page.waitForURL('**/#/today')
  await showFoods()
  await logged().first().waitFor()
}

try {
  await open('today')
  assert.deepEqual(await page.getByRole('navigation', { name: 'Main' }).getByRole('link').allTextContents(), ['Today', 'Progress', 'Settings'])
  await page.getByText('Set up favorites and food recognition').click()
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

  assert.equal(await logged().count(), 0, 'logged foods start folded')
  await showFoods()
  await logged().first().click()
  const homeEditor = page.getByRole('form', { name: 'Edit entry' })
  await homeEditor.getByRole('textbox', { name: 'Amount' }).fill('1')
  await homeEditor.getByRole('button', { name: 'Save', exact: true }).click()
  await homeEditor.waitFor({ state: 'hidden' })
  assert.equal(new URL(page.url()).hash, '#/today')

  // Both views must reflect the same saved item and stay on the same day.
  const toggleView = name => page.getByRole('radio', { name, exact: true }).click()
  await page.locator('.macro-plot svg').waitFor()
  await toggleView('Data')
  await page.getByText(/^Show macros by item/).click()
  await page.getByRole('table', { name: 'Macros by item' }).getByText(/Banana/).first().waitFor()
  assert.equal(await page.locator('.macro-plot').count(), 0)
  await open('nutrition')
  await page.getByRole('table', { name: 'Energy by day' }).waitFor()
  await toggleView('Visual')
  await page.locator('.macro-plot svg').waitFor()
  await page.locator('.chart svg').first().waitFor()
  await open('nutrition/trends')
  await page.locator('.chart svg').first().waitFor()
  await toggleView('Data')
  await page.locator('details[open] table.mr__table').waitFor()
  assert.equal(await page.locator('.chart svg').count(), 0)
  await toggleView('Visual')
  await open('today')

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
  await showFoods()
  await logged().first().waitFor()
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
  // Two independent local journals, including adult-only weight change.
  await open('settings/profile')
  await page.getByLabel('Age (years)').fill('35')
  await page.getByLabel(/^Weight,/).fill('170')
  await page.getByLabel(/^Starting weight/).fill('175')
  const saveProfile = async () => {
    await page.getByRole('button', { name: 'Save profile' }).click()
    await page.getByText('Profile saved.').waitFor()
  }
  await saveProfile()
  await open('nutrition')
  await page.getByText('5.0 lb down since starting').waitFor()
  const switchJournal = async (from, to) => {
    await open('today')
    page.once('dialog', dialog => dialog.accept())
    await page.getByText('Journal ' + from + ' · Switch').click()
    await page.getByText('Journal ' + to + ' · Switch').waitFor()
  }
  await switchJournal(1, 2)
  await page.getByText('Log or scan your first item above.').waitFor()
  await open('settings/profile')
  await page.getByLabel('Age (years)').fill('15')
  await page.getByLabel('Sex for nutrition').selectOption('female')
  assert.equal(await page.getByLabel(/^Starting weight/).count(), 0)
  await saveProfile()
  await open('today')
  await page.getByRole('button', { name: 'Bulk add' }).click()
  for (const food of ['banana', 'apple']) {
    if (food === 'apple') await page.getByText('Add food or drink', { exact: true }).click()
    const item = page.getByRole('region', { name: 'Meal item' })
    await item.getByRole('textbox', { name: 'What did you have?' }).fill(food)
    await item.locator('ul.search li button').first().click()
    await item.getByRole('button', { name: 'Add to meal' }).click()
  }
  await page.getByRole('button', { name: 'Log meal', exact: true }).click()
  await page.locator('.hl__row').first().getByText(/% of/).waitFor()
  await open('nutrition')
  await page.getByText(/ages 14.18, females/).first().waitFor()
  assert.equal(await page.getByText('Weight change').count(), 0)
  await switchJournal(2, 1)
  await showFoods()
  await logged().nth(1).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Edit Apple' }).count(), 0)
  // Check past-day actions against an independent date and return to today.
  await page.getByRole('button', { name: 'Previous day' }).click()
  await page.getByText('Nothing logged on this day.').waitFor()
  const pastDate = await page.locator('input[type=date]').first().inputValue()
  assert.equal(new URL(page.url()).hash, '#/today?date=' + pastDate)
  await page.getByRole('button', { name: 'Water', exact: true }).click()
  await page.getByRole('group', { name: 'Water shortcuts' }).getByRole('button').first().click()
  await showFoods()
  await page.getByRole('button', { name: 'Edit Water' }).first().waitFor()
  await page.getByRole('button', { name: 'Bulk add' }).click()
  const pastItem = page.getByRole('region', { name: 'Meal item' })
  await pastItem.getByRole('textbox', { name: 'What did you have?' }).fill('apple')
  await pastItem.locator('ul.search li button').first().click()
  await pastItem.getByRole('button', { name: 'Add to meal' }).click()
  await page.getByRole('button', { name: 'Log meal', exact: true }).click()
  await showFoods()
  await page.getByRole('button', { name: 'Edit Apple' }).first().waitFor()
  await page.getByRole('link', { name: 'Nutrients', exact: true }).click()
  await page.getByRole('heading', { name: 'Progress', exact: true }).waitFor()
  assert.equal(new URL(page.url()).hash, '#/nutrition?date=' + pastDate)
  await page.getByRole('navigation', { name: 'Progress sections' }).getByText('Ideas').click()
  await page.getByRole('heading', { name: 'Ideas', exact: true }).first().waitFor()
  await page.getByRole('navigation', { name: 'Main' }).getByText('Today').click()
  await showFoods()
  await logged().nth(1).waitFor()
  assert.equal(await page.getByRole('button', { name: /Edit (Apple|Water)/ }).count(), 0)
  // Supplements are reachable without opening the food form.
  const supplements = page.getByRole('button', { name: 'Add supplement', exact: true })
  await supplements.click()
  await sheet.getByRole('link', { name: 'Scan Supplement Facts' }).waitFor()
  await sheet.getByText('Enter by hand').click()
  await sheet.getByLabel('Supplement', { exact: true }).fill('Daily multivitamin')
  await sheet.getByRole('button', { name: 'Add to journal' }).click()
  await sheet.waitFor({ state: 'hidden' })
  await showFoods()
  await page.getByRole('button', { name: 'Edit Daily multivitamin' }).first().waitFor()
  await page.getByRole('button', { name: 'Previous day' }).click()
  await page.getByRole('button', { name: 'Log food', exact: true }).waitFor()
  await supplements.click()
  await sheet.getByText('Enter by hand').click()
  assert.equal((await sheet.locator('input[type=datetime-local]').inputValue()).slice(0, 10), pastDate)
  assert.deepEqual(errors, [])
  process.stdout.write(`Browser smoke test passed: log, quick add, edit, delete, undo and ${pages.length} pages.\n`)
} catch (error) {
  if (process.env.GITHUB_ACTIONS) {
    const message = String(error.stack).replaceAll('%', '%25').replaceAll('\n', '%0A').replaceAll('\r', '%0D')
    console.error('::error file=e2e/smoke.mjs::' + message)
  }
  throw error
} finally {
  await browser.close()
  await server.close()
}
