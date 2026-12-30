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
  const takeBack2 = page.getByRole('button', { name: 'Undo (2)' })
  await expect(takeBack2).toBeDisabled()

  await tapSquare(page, 'e2')
  await tapSquare(page, 'e4')
  await expect(status).toHaveText('Your move')
  await expect(takeBack2).toBeEnabled()

  await takeBack2.click()
  await expect(page.getByRole('button', { name: 'Undo (1)' })).toBeDisabled()
  await expect(page.getByLabel('Move list')).toHaveText('No moves yet')
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', /^rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/RNBQKBNR w/)

  await tapSquare(page, 'd2')
  await tapSquare(page, 'd4')
  await expect(status).toHaveText('Thinking…')
  await page.getByRole('button', { name: 'Undo (1)' }).click()
  await expect(page.getByRole('button', { name: 'Undo (0)' })).toBeDisabled()

  await tapSquare(page, 'c2')
  await tapSquare(page, 'c4')
  await expect(status).toHaveText('Your move')
  await expect(page.getByLabel('Move list')).toHaveText(/^1\. c4 \S+$/)
  await expect(page.getByRole('button', { name: 'Undo (0)' })).toBeDisabled()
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

  await page.getByRole('button', { name: 'New game' }).click()
  await expect(page.getByText('Resign this game?')).toBeVisible()
  await page.getByRole('button', { name: 'Resign', exact: true }).click()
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

test('shows the last move, captures and lead, and a double tap on New game resigns nothing', async ({ page }) => {
  await openWith(page, (s) => {
    s.current = { kind: 'game', pgn: '1. e4 d5 2. exd5 Nf6 *', color: 'w', strength: 2, takebacksLeft: 3 }
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('The computer played knight to f6')).toBeVisible()
  await expect(page.getByText('Captured: pawn.')).toHaveCount(1)
  await expect(page.getByText('+1', { exact: true })).toBeVisible()

  const box = (await page.getByRole('button', { name: 'New game' }).boundingBox())!
  const tap = () => page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  await tap()
  await expect(page.getByText('Resign this game?')).toBeVisible()
  await tap()
  await expect(page.getByText('Resign this game?')).toBeHidden()
  await expect(page.getByRole('status')).toHaveText('Your move')
})

test('New game in the middle of a game counts it as lost and starts the next one', async ({ page }) => {
  await openWith(page, (s) => {
    gameNext(s)
    s.bot = { strength: 2, nextColor: 'w' }
    s.current = { kind: 'game', pgn: '1. e4 e5 *', color: 'w', strength: 2, takebacksLeft: 1 }
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'New game' }).click()
  await page.getByRole('button', { name: 'Resign and start new' }).click()
  await expect(page.getByRole('button', { name: 'Undo (3)' })).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Your move') // the computer opens as White
  const save = await readSave(page)
  expect(save.games).toHaveLength(1)
  expect(save.games[0]).toMatchObject({ result: 'loss', strength: 2 })
  expect(save.current).toMatchObject({ kind: 'game', color: 'b', strength: 1.5, takebacksLeft: 3 })
})

test('Flip turns the board but not whose pieces are whose, and Settings leads back to the game', async ({ page }) => {
  await openWith(page, (s) => {
    s.current = { kind: 'game', pgn: '1. e4 e5 *', color: 'w', strength: 2, takebacksLeft: 3 }
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Flip' }).click()
  await expect(page.locator('.cg-wrap.orientation-black')).toBeVisible()
  await expect(page.locator('[data-square=e4]')).toHaveAttribute('aria-label', /your pawn/)
  await tapSquare(page, 'g1', 'black')
  await tapSquare(page, 'f3', 'black')
  await expect(page.getByLabel('Move list')).toContainText('Nf3')

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Back to the game' }).click()
  await expect(page.getByLabel('Move list')).toContainText('Nf3')
})

for (const [width, height] of [[320, 568], [375, 667], [390, 844], [568, 320], [844, 390], [768, 1024], [1440, 900]]) {
  test(`everything fits on a ${width}x${height} screen`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openWith(page, (s) => {
      s.current = { kind: 'game', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 5. Nxe5 Qd4 6. Nf3 Qxe4+ 7. Qe2 Qxe2+ 8. Kxe2 Bg4 9. d3 O-O-O 10. Be3 Nf6 11. Nbd2 Re8 12. h3 Bh5 *', color: 'w', strength: 1.5, takebacksLeft: 3 }
    })
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByLabel('Move list').getByText('Bh5')).toBeInViewport({ ratio: 1 })
    for (const part of [page.locator('cg-board'), page.locator('.game-top'), page.locator('.game-line'), page.locator('.game-actions')]) {
      await expect(part).toBeInViewport({ ratio: 1 })
    }
    const size = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])
    expect(size).toEqual([width, height])
    for (const button of await page.locator('.game-actions button').all()) {
      const box = (await button.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(48)
      expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
  })
}
