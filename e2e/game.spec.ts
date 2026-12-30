import { expect, test } from '@playwright/test'
import { levels } from '../src/lessons/index.ts'
import type { Save } from '../src/save.ts'
import { openWith, readSave, tapSquare } from './helpers.ts'

// Level 1 with only the game left, so that Continue starts one.
const gameNext = (s: Save) => {
  s.placement.done = true
  s.levels[1] = { status: 'current', lessonsDone: levels[0].lessons.map((l) => l.id), recent: Array(8).fill(true), gameReviewed: false }
}

test('play a move, get a reply, reload, press Continue, same PGN', async ({ page }) => {
  await openWith(page, gameNext)
  await page.getByRole('button', { name: 'Continue' }).click()
  const status = page.getByRole('status')
  await expect(status).toHaveText('Your move')

  await tapSquare(page, 'e2')
  await tapSquare(page, 'e4')
  await expect(page.getByLabel('Move list')).toContainText('1. e4')
  await expect(status).toHaveText('Your move')
  await expect(page.getByLabel('Move list')).toHaveText(/^1\. e4 \S+$/)

  const savedBefore = await readSave(page)
  expect(savedBefore.current?.kind).toBe('game')
  const pgnBefore = savedBefore.current?.kind === 'game' ? savedBefore.current.pgn : ''

  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(status).toHaveText('Your move')

  const savedAfter = await readSave(page)
  expect(savedAfter.current).toEqual(savedBefore.current)
  expect(savedAfter.current?.kind === 'game' ? savedAfter.current.pgn : '').toBe(pgnBefore)
})

test('reload while the opponent is thinking and it still answers', async ({ page }) => {
  await openWith(page, gameNext)
  await page.getByRole('button', { name: 'Continue' }).click()
  const status = page.getByRole('status')
  await expect(status).toHaveText('Your move')

  await tapSquare(page, 'e2')
  await tapSquare(page, 'e4')
  await expect(status).toHaveText('Thinking…')

  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(status).toHaveText('Your move')
  await expect(page.getByLabel('Move list')).toHaveText(/^1\. e4 \S+$/)
})

test('take back undoes the move and opponent reply, stopping at 0', async ({ page }) => {
  await openWith(page, (s) => {
    s.current = { kind: 'game', pgn: '', color: 'w', strength: 0, takebacksLeft: 2 }
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  const status = page.getByRole('status')
  const takeBack2 = page.getByRole('button', { name: 'Take back (2)' })
  await expect(takeBack2).toBeDisabled()

  await tapSquare(page, 'e2')
  await tapSquare(page, 'e4')
  await expect(status).toHaveText('Your move')
  await expect(takeBack2).toBeEnabled()

  await takeBack2.click()
  await expect(page.getByRole('button', { name: 'Take back (1)' })).toBeDisabled()
  await expect(page.getByLabel('Move list')).toHaveText('No moves yet')
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', /^rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/RNBQKBNR w/)

  await tapSquare(page, 'd2')
  await tapSquare(page, 'd4')
  await expect(status).toHaveText('Thinking…')
  await page.getByRole('button', { name: 'Take back (1)' }).click()
  await expect(page.getByRole('button', { name: 'Take back (0)' })).toBeDisabled()

  await tapSquare(page, 'c2')
  await tapSquare(page, 'c4')
  await expect(status).toHaveText('Your move')
  await expect(page.getByLabel('Move list')).toHaveText(/^1\. c4 \S+$/)
  await expect(page.getByRole('button', { name: 'Take back (0)' })).toBeDisabled()
})

test('resign, then Done: strength, color and games saved and counted once', async ({ page }) => {
  await openWith(page, (s) => {
    gameNext(s)
    s.bot.strength = 2
    s.bot.nextColor = 'w'
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  const status = page.getByRole('status')
  await expect(status).toHaveText('Your move')

  await tapSquare(page, 'e2')
  await tapSquare(page, 'e4')
  await expect(status).toHaveText('Your move')

  await page.getByRole('button', { name: 'Resign' }).click()
  await expect(page.getByText('Resign this game?')).toBeVisible()
  await page.getByRole('button', { name: 'Yes, resign' }).click()
  await expect(status).toHaveText('You resigned.')

  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(status).toHaveText('You resigned.')
  expect((await readSave(page)).games).toHaveLength(0)

  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('Level 2:')).toBeVisible()

  const save = await readSave(page)
  expect(save.current).toBeNull()
  expect(save.games).toHaveLength(1)
  expect(save.games[0]).toMatchObject({ result: 'loss', strength: 2, mistakes: 0 })
  expect(save.bot).toEqual({ strength: 1.5, nextColor: 'b' })
})

test('prepared PGN one move before checkmate: win is named and counted', async ({ page }) => {
  await openWith(page, (s) => {
    s.bot = { strength: 2, nextColor: 'w' }
    s.current = {
      kind: 'game',
      pgn: '[SetUp "1"]\n[FEN "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1"]\n\n*',
      color: 'w',
      strength: 2,
      takebacksLeft: 3,
    }
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  const status = page.getByRole('status')
  await expect(status).toHaveText('Your move')

  await tapSquare(page, 'a1')
  await tapSquare(page, 'a8')
  await expect(status).toHaveText('Checkmate. You won.')

  await page.getByRole('button', { name: 'Done' }).click()
  const save = await readSave(page)
  expect(save.current).toBeNull()
  expect(save.games).toHaveLength(1)
  expect(save.games[0]).toMatchObject({ result: 'win', strength: 2, mistakes: 0 })
  expect(save.bot).toEqual({ strength: 2.5, nextColor: 'b' })
})

test('prepared stalemate is named and counted as a draw', async ({ page }) => {
  await openWith(page, (s) => {
    s.bot = { strength: 2, nextColor: 'w' }
    s.current = {
      kind: 'game',
      pgn: '[SetUp "1"]\n[FEN "7k/5Q2/8/6K1/8/8/8/8 w - - 0 1"]\n\n*',
      color: 'w',
      strength: 2,
      takebacksLeft: 3,
    }
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  const status = page.getByRole('status')

  await tapSquare(page, 'g5')
  await tapSquare(page, 'g6')
  await expect(status).toContainText('no legal moves, but not in check: a draw')

  await page.getByRole('button', { name: 'Done' }).click()
  const save = await readSave(page)
  expect(save.current).toBeNull()
  expect(save.games).toHaveLength(1)
  expect(save.games[0]).toMatchObject({ result: 'draw', strength: 2, mistakes: 0 })
  expect(save.bot).toEqual({ strength: 2, nextColor: 'b' })
})

test('playing as Black: opponent moves first and board is turned', async ({ page }) => {
  await openWith(page, (s) => {
    gameNext(s)
    s.bot.nextColor = 'b'
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.locator('.cg-wrap.orientation-black')).toBeVisible()

  const status = page.getByRole('status')
  await expect(status).toHaveText('Your move')
  await expect(page.getByLabel('Move list')).toHaveText(/^1\. \S+$/)

  await tapSquare(page, 'e7', 'black')
  await tapSquare(page, 'e6', 'black')
  await expect(page.getByLabel('Move list')).toContainText('e6')
  await expect(status).toHaveText('Your move')
  await expect(page.getByLabel('Move list')).toHaveText(/^1\. \S+ e6 2\. \S+$/)
})

test('shows the last move, captures and lead, and asking to resign moves no buttons', async ({ page }) => {
  await openWith(page, (s) => {
    s.current = { kind: 'game', pgn: '1. e4 d5 2. exd5 Nf6 *', color: 'w', strength: 2, takebacksLeft: 3 }
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('The computer played knight to f6 (Nf6).')).toBeVisible()
  await expect(page.getByText('Captured: pawn.')).toHaveCount(1)
  await expect(page.getByText('+1', { exact: true })).toBeVisible()

  const home = page.getByRole('button', { name: 'Home' })
  const before = await home.boundingBox()
  await page.getByRole('button', { name: 'Resign' }).click()
  await expect(page.getByText('Resign this game?')).toBeVisible()
  expect(await home.boundingBox()).toEqual(before)
})
