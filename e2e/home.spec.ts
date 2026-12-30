import { expect, test, type Page } from '@playwright/test'
import { levels } from '../src/lessons/index.ts'
import type { PuzzleRow } from '../src/puzzles/topics.ts'
import type { Save } from '../src/save.ts'
import { openWith, readSave, tapSquare } from './helpers.ts'

const ROW: PuzzleRow = ['back-1', '6k1/p4ppp/8/8/8/8/8/3R2K1 b - - 0 1', 'a7a6 d1d8', 500]
const serve = (page: Page) => page.route('**/puzzles/*.json', (route) => route.fulfill({ json: [ROW] }))

/** Level 1 with everything done except what `change` takes away. */
const level1 = (change: (s: Save) => void = () => {}) => (s: Save) => {
  s.placement.done = true
  s.levels[1] = { status: 'current', lessonsDone: levels[0].lessons.map((l) => l.id), recent: Array(8).fill(true), gameReviewed: true }
  change(s)
}
const go = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true }).click()
const level2 = (page: Page) => expect(page.getByRole('heading', { name: 'Level 2: Finish the game' })).toBeVisible()

test('the last puzzle finishes level 1', async ({ page }) => {
  await serve(page)
  await openWith(page, level1((s) => void (s.levels[1].recent = Array(7).fill(true))))
  await expect(page.getByText('Puzzles: 7 of 8 solved')).toBeVisible()
  await go(page)
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', / w /)
  await tapSquare(page, 'd1')
  await tapSquare(page, 'd8')
  await page.getByRole('button', { name: 'Done' }).click()
  await level2(page)
  expect((await readSave(page)).levels[1].status).toBe('done')
})

test('the game finishes level 1', async ({ page }) => {
  await openWith(page, level1((s) => {
    s.levels[1].gameReviewed = false
    s.current = {
      kind: 'game',
      pgn: '[SetUp "1"]\n[FEN "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1"]\n\n*',
      color: 'w',
      strength: 0,
      takebacksLeft: 3,
    }
  }))
  await expect(page.getByText('game not played yet')).toBeVisible()
  await go(page)
  await tapSquare(page, 'a1')
  await tapSquare(page, 'a8')
  await page.getByRole('button', { name: 'Done' }).click()
  await level2(page)
})

test('Continue starts the test', async ({ page }) => {
  await openWith(page)
  await go(page)
  await expect.poll(async () => (await readSave(page)).current).toEqual({ kind: 'placement' })
})

test('Continue starts a game', async ({ page }) => {
  await openWith(page, level1((s) => void (s.levels[1].gameReviewed = false)))
  await expect(page.getByText('A game against the computer')).toBeVisible()
  await go(page)
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible()
})

test('Continue opens the next lesson', async ({ page }) => {
  const first = levels[0].lessons[0]
  test.skip(!first, 'level 1 has no lessons yet')
  await openWith(page, level1((s) => void (s.levels[1].lessonsDone = [])))
  await expect(page.getByText(`Next lesson: ${first?.title}`)).toBeVisible()
  await go(page)
  await expect(page.getByText(`Step 1 of ${first?.steps.length}`)).toBeVisible()
})

test('Continue opens a missed puzzle that is due', async ({ page }) => {
  await serve(page)
  await openWith(page, level1((s) => void (s.comeBack = [{ id: ROW[0], topic: 'backRankMate', due: '2020-01-01', step: 0 }])))
  await expect(page.getByText('1 missed puzzle is due again today')).toBeVisible()
  await go(page)
  await expect(page.getByText('Find the best move')).toBeVisible()
})

test('a failed puzzle download can be tried again', async ({ page }) => {
  let calls = 0
  await page.route('**/puzzles/*.json', (route) =>
    ++calls === 1 ? route.fulfill({ status: 500, body: 'error' }) : route.fulfill({ json: [ROW] }),
  )
  await openWith(page, level1((s) => void (s.levels[1].recent = [])))
  await go(page)
  await expect(page.getByRole('alert')).toContainText('Couldn’t load the puzzle')
  expect((await readSave(page)).current).toBeNull()
  await go(page)
  await expect(page.getByText('Find the best move')).toBeVisible()
})
