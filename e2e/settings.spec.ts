import { devices, expect, test, type Page } from '@playwright/test'
import { newSave, type Save } from '../src/save.ts'
import { openWith, readSave } from './helpers.ts'

const progress = (s: Save) => {
  s.solved = ['back-1', 'fork-2']
  s.games = [{ date: '2026-01-02T10:00:00Z', pgn: '*', result: 'win', strength: 1, mistakes: 0 }]
}

/** Captures what the app copies. The clipboard may not be readable in WebKit. */
async function stubClipboard(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          ;(window as Window & { copied?: string }).copied = text
        },
      },
    })
  })
}

const openSettings = (page: Page) => page.getByRole('button', { name: 'Settings', exact: true }).click()

async function copyBackup(page: Page): Promise<string> {
  await openSettings(page)
  await page.getByRole('button', { name: 'Copy backup' }).click()
  await expect(page.getByText('Copied. Paste it into your notes.')).toBeVisible()
  return page.evaluate(() => (window as Window & { copied?: string }).copied ?? '')
}

async function restore(page: Page, backup: string) {
  await page.getByRole('button', { name: 'Restore a backup' }).click()
  await page.getByLabel('Backup text').fill(backup)
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await page.getByRole('button', { name: 'Replace my progress' }).click()
  await expect(page.getByText('Restored.')).toBeVisible()
}

test('a backup from one browser restores in another', async ({ page, browser }) => {
  await stubClipboard(page)
  await openWith(page, progress)
  const backup = await copyBackup(page)

  const other = await browser.newContext({ ...devices['iPhone SE (3rd gen)'] })
  const phone = await other.newPage()
  await openWith(phone)
  await openSettings(phone)
  await restore(phone, backup)
  expect((await readSave(phone)).solved).toEqual(['back-1', 'fork-2'])
  await other.close()
})

test('start over asks first, then clears progress', async ({ page }) => {
  await openWith(page, progress)
  await openSettings(page)
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByText('This deletes your progress on this phone.')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  expect((await readSave(page)).solved).toEqual(['back-1', 'fork-2'])

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.getByRole('button', { name: 'Delete my progress' }).click()
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeVisible()
  const cleared = await readSave(page)
  expect(cleared.solved).toEqual([])
  expect(cleared.welcomed).toBe(true)
})

test('a backup restores after starting over', async ({ page }) => {
  await stubClipboard(page)
  await openWith(page, progress)
  const backup = await copyBackup(page)
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.getByRole('button', { name: 'Delete my progress' }).click()
  await openSettings(page)
  await restore(page, backup)
  expect((await readSave(page)).solved).toEqual(['back-1', 'fork-2'])
})

test('invalid backup text changes nothing', async ({ page }) => {
  await openWith(page, progress)
  const before = await readSave(page)
  await openSettings(page)
  await page.getByRole('button', { name: 'Restore a backup' }).click()
  await page.getByLabel('Backup text').fill('{"version": 1}')
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(page.getByText("This isn't a complete Nightmove backup. Nothing was changed.")).toBeVisible()
  expect(await readSave(page)).toEqual(before)
})

test('cancel changes nothing', async ({ page }) => {
  await openWith(page, progress)
  const before = await readSave(page)
  await openSettings(page)

  await page.getByRole('button', { name: 'Restore a backup' }).click()
  await page.getByLabel('Backup text').fill(JSON.stringify(newSave()))
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Replace my progress' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: 'Replace my progress' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  expect(await readSave(page)).toEqual(before)
})
