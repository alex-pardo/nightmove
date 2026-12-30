import { expect, test, type Page } from '@playwright/test'
import { levels } from '../src/lessons/index.ts'
import type { Save } from '../src/save.ts'
import { openWith, readSave } from './helpers.ts'

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).press('Enter')

// Every lesson done, so that Continue has to download a puzzle.
const puzzleNext = (s: Save) => {
  s.placement.done = true
  s.levels[1] = { status: 'current', lessonsDone: levels[0].lessons.map((l) => l.id), recent: [], gameReviewed: false }
}

test('a saved game that cannot be read shows a way out and keeps the rest', async ({ page }) => {
  await openWith(page, (s) => {
    s.solved = ['kept']
    s.current = { kind: 'game', pgn: '1. e4 Ke4', color: 'w', strength: 1, takebacksLeft: 3 }
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'This screen stopped working' })).toBeVisible()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  expect((await readSave(page)).current?.kind).toBe('game')

  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Drop the unfinished game' }).click()
  await expect(page.getByRole('heading', { name: 'Nightmove' })).toBeVisible()
  const save = await readSave(page)
  expect(save.current).toBeNull()
  expect(save.solved).toEqual(['kept'])
})

test('a slow puzzle says so, and does not pull you out of Settings', async ({ page }) => {
  let send = () => {}
  const wait = new Promise<void>((resolve) => (send = resolve))
  await page.route('**/puzzles/*.json', async (route) => {
    await wait
    await route.fulfill({ json: [['p1', '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', 'h7h6 a1a8', 600]] })
  })
  await openWith(page, puzzleNext)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Loading puzzle…')).toBeVisible()
  await page.getByRole('button', { name: 'Settings' }).click()
  const done = page.waitForResponse('**/puzzles/*.json')
  send()
  await done
  await page.waitForTimeout(300)
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  expect((await readSave(page)).current).toBeNull()
})

test('progress made in another tab is picked up, not overwritten', async ({ page, context }) => {
  await openWith(page, (s) => void (s.placement.done = true))
  const other = await context.newPage()
  await other.goto('/')
  await other.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('nightmove')!)
    localStorage.setItem('nightmove', JSON.stringify({ ...save, solved: ['elsewhere'] }))
  })
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText(/^Step 1 of/)).toBeVisible()
  expect((await readSave(page)).solved).toEqual(['elsewhere'])
})

test('focus moves to the heading when the pressed button goes away', async ({ page }) => {
  await openWith(page, (s) => {
    s.placement.done = true
    s.current = { kind: 'lesson', id: levels[0].lessons[0].id, step: 0 }
  })
  const heading = page.getByRole('heading', { level: 1 })
  await press(page, 'Continue')
  await expect(heading).toBeFocused()
  await expect(heading).toHaveText(`${levels[0].lessons[0].title}, step 1 of ${levels[0].lessons[0].steps.length}`)
  await press(page, 'Next')
  await expect(heading).toContainText('step 2 of')
  await expect(heading).toBeFocused()
  await press(page, 'Home')
  await expect(heading).toHaveText('Nightmove')
  await expect(heading).toBeFocused()
})

test('resigning by keyboard keeps the focus in the game', async ({ page }) => {
  await openWith(page, (s) => {
    s.current = { kind: 'game', pgn: '1. e4 e5 *', color: 'w', strength: 1, takebacksLeft: 3 }
  })
  await press(page, 'Continue')
  await press(page, 'Resign')
  await press(page, 'Yes, resign')
  await expect(page.getByRole('heading', { level: 1, name: 'Game' })).toBeFocused()
})
