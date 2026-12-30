import { expect, test } from '@playwright/test'
import { squareCenter, tapSquare } from './helpers.ts'

test('play 1.e4 e5 by tapping', async ({ page }) => {
  await page.goto('/e2e/board.html')
  const board = page.getByTestId('board')
  await tapSquare(page, 'e2')
  await tapSquare(page, 'e4')
  await expect(board).toHaveAttribute('data-fen', /4P3\/8\/PPPP1PPP\/RNBQKBNR b/)

  await tapSquare(page, 'e7')
  await tapSquare(page, 'e5')
  await expect(board).toHaveAttribute('data-fen', /4p3\/4P3\/8\/PPPP1PPP\/RNBQKBNR w/)
})

test('an illegal move changes nothing', async ({ page }) => {
  await page.goto('/e2e/board.html')
  const board = page.getByTestId('board')
  const startFen = await board.getAttribute('data-fen')
  expect(startFen).toBeTruthy()

  await tapSquare(page, 'e2')
  await tapSquare(page, 'e5')
  await expect(board).toHaveAttribute('data-fen', startFen!)
})

test('drag a piece with the mouse', async ({ page }) => {
  await page.goto('/e2e/board.html')
  const board = page.getByTestId('board')
  const from = await squareCenter(page, 'g1')
  const to = await squareCenter(page, 'f3')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 10 })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.mouse.up()
  await expect(board).toHaveAttribute('data-fen', /5N2\/PPPPPPPP\/RNBQKB1R b/)
})

test('castle', async ({ page }) => {
  const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'
  await page.goto(`/e2e/board.html?fen=${encodeURIComponent(fen)}`)
  const board = page.getByTestId('board')
  await tapSquare(page, 'e1')
  await tapSquare(page, 'g1')
  await expect(board).toHaveAttribute('data-fen', /R4RK1 b/)
})

test('en passant', async ({ page }) => {
  const fen = 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3'
  await page.goto(`/e2e/board.html?fen=${encodeURIComponent(fen)}`)
  const board = page.getByTestId('board')
  await tapSquare(page, 'e5')
  await tapSquare(page, 'd6')
  await expect(board).toHaveAttribute('data-fen', /3P4\/8\/8\/8\/PPPP1PPP\/RNBQKBNR b/)
})

test('promote to a knight', async ({ page }) => {
  const fen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1'
  await page.goto(`/e2e/board.html?fen=${encodeURIComponent(fen)}`)
  const board = page.getByTestId('board')
  await tapSquare(page, 'a7')
  await tapSquare(page, 'a8')
  await page.getByRole('button', { name: 'Knight' }).click()
  await expect(board).toHaveAttribute('data-fen', /^N3k3\//)
})

test('turned board', async ({ page }) => {
  await page.goto('/e2e/board.html')
  const board = page.getByTestId('board')
  await page.getByRole('button', { name: 'Turn board' }).click()
  await tapSquare(page, 'e2', 'black')
  await tapSquare(page, 'e4', 'black')
  await expect(board).toHaveAttribute('data-fen', /4P3\/8\/PPPP1PPP\/RNBQKBNR b/)
})

test('a board that starts locked works once unlocked', async ({ page }) => {
  await page.goto('/e2e/board.html?locked')
  const board = page.getByTestId('board')
  const start = (await board.getAttribute('data-fen'))!
  await tapSquare(page, 'e2')
  await tapSquare(page, 'e4')
  await expect(board).toHaveAttribute('data-fen', start)
  await page.getByRole('button', { name: 'Lock' }).click()
  await tapSquare(page, 'e2')
  await tapSquare(page, 'e4')
  await expect(page.getByTestId('log')).toHaveText('e4')
})

test('tap mode reports squares, empty ones too', async ({ page }) => {
  await page.goto('/e2e/board.html?tap')
  await tapSquare(page, 'e2')
  await tapSquare(page, 'e4')
  await tapSquare(page, 'e8')
  await expect(page.getByTestId('log')).toHaveText('e2e4e8')
})

test('a rejected move snaps back and can be tried again', async ({ page }) => {
  await page.goto('/e2e/board.html?reject')
  for (const san of ['e4', 'd4', 'e4']) {
    await tapSquare(page, `${san[0]}2`)
    await tapSquare(page, san)
    await expect(page.getByTestId('log')).toHaveText(san)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  }
})
