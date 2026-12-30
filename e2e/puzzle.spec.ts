import { expect, test, type Page } from '@playwright/test'
import { Chess } from 'chess.js'
import type { PuzzleRow, Topic } from '../src/puzzles/topics.ts'
import { openWith, readSave, tapSquare } from './helpers.ts'

const MULTI: PuzzleRow = ['multi-1', '1r1q3k/p5pp/8/6N1/8/8/6PP/6K1 b - - 0 1', 'a7a6 g5f7 h8g8 f7d8', 800]
const ALT_MATE: PuzzleRow = ['alt-1', '6k1/p4ppp/8/8/8/8/8/2RQ2K1 b - - 0 1', 'a7a6 d1d8', 700]
const BLACK_MATE: PuzzleRow = ['black-1', '6k1/5ppp/8/8/8/8/P2r1PPP/6K1 w - - 0 1', 'a2a3 d2d1', 650]

const FIXTURES: Partial<Record<Topic, PuzzleRow[]>> = {
  fork: [MULTI],
  mateIn2: [ALT_MATE],
  mateIn1: [BLACK_MATE],
}

function fenAfter(row: PuzzleRow, count: number): string {
  const chess = new Chess(row[1])
  const moves = row[2].split(' ')
  for (let i = 0; i < count; i++) {
    const uci = moves[i]
    const moved = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      ...(uci.length === 5 ? { promotion: uci[4] } : {}),
    })
    if (!moved) throw new Error(`Invalid test move ${uci} in ${row[0]}`)
  }
  return chess.fen()
}

async function mockPuzzles(page: Page) {
  await page.route('**/puzzles/*.json', (route) => {
    const topic = route.request().url().split('/').pop()?.replace('.json', '') as Topic
    const rows = FIXTURES[topic] ?? []
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(rows),
    })
  })
}

async function startPuzzle(page: Page, id: string, topic: Topic, moveIndex = 0) {
  await openWith(page, (s) => {
    s.current = { kind: 'puzzle', id, topic, moveIndex, hinted: false, missed: false }
  })
  await page.getByRole('button', { name: 'Continue' }).click()
}

test('solve a multi-move puzzle without showing topic or rating', async ({ page }) => {
  await mockPuzzles(page)
  await startPuzzle(page, MULTI[0], 'fork')

  await expect(page.getByText('White to move')).toBeVisible()
  await expect(page.getByText('Find the best move')).toBeVisible()
  await expect(page.getByText(/fork/i)).toHaveCount(0)
  await expect(page.getByText('800')).toHaveCount(0)

  const board = page.getByTestId('board')
  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 1))

  await tapSquare(page, 'g5')
  await tapSquare(page, 'f7')
  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 3))

  await tapSquare(page, 'f7')
  await tapSquare(page, 'd8')

  await expect(page.getByText('✓ Solved')).toBeVisible()
  await expect(page.getByText('Topic: fork')).toBeVisible()

  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { name: 'Nightmove' })).toBeVisible()

  const save = await readSave(page)
  expect(save.current).toBeNull()
  expect(save.solved).toContain('multi-1')
  expect(save.comeBack).toEqual([])
})

test('wrong move marks missed, finishes into comeBack, and end reload does not double count', async ({ page }) => {
  await mockPuzzles(page)
  await startPuzzle(page, MULTI[0], 'fork')

  const board = page.getByTestId('board')
  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 1))

  await tapSquare(page, 'g5')
  await tapSquare(page, 'e6')
  // The reason and the opponent's reply are shown, and then the puzzle position comes back.
  await expect(page.getByText(/✗ Not this one\. \w+/)).toBeVisible()
  await expect(board).not.toHaveAttribute('data-fen', fenAfter(MULTI, 1))
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 1))

  await expect.poll(async () => (await readSave(page)).current).toMatchObject({ missed: true, moveIndex: 1 })

  await tapSquare(page, 'g5')
  await tapSquare(page, 'f7')
  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 3))
  await tapSquare(page, 'f7')
  await tapSquare(page, 'd8')

  await expect(page.getByText('Finished. This one will come back later.')).toBeVisible()

  // Reloading on the end screen shows the end screen again without counting twice.
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Finished. This one will come back later.')).toBeVisible()
  expect((await readSave(page)).comeBack).toEqual([])

  await page.getByRole('button', { name: 'Done' }).click()
  const save = await readSave(page)
  expect(save.current).toBeNull()
  expect(save.solved).not.toContain('multi-1')
  expect(save.comeBack).toHaveLength(1)
  expect(save.comeBack[0]).toMatchObject({ id: 'multi-1', topic: 'fork', step: 0 })
})

test('reload while opponent reply is pending resumes and plays the reply', async ({ page }) => {
  await mockPuzzles(page)
  await startPuzzle(page, MULTI[0], 'fork')

  const board = page.getByTestId('board')
  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 1))

  await tapSquare(page, 'g5')
  await tapSquare(page, 'f7')
  await expect.poll(async () => {
    const cur = (await readSave(page)).current
    return cur?.kind === 'puzzle' ? cur.moveIndex : -1
  }).toBe(2)

  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()

  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 3))
  await tapSquare(page, 'f7')
  await tapSquare(page, 'd8')
  await expect(page.getByText('✓ Solved')).toBeVisible()
})

test('accepts alternative checkmate even when not the listed move', async ({ page }) => {
  await mockPuzzles(page)
  await startPuzzle(page, ALT_MATE[0], 'mateIn2')

  const board = page.getByTestId('board')
  await expect(board).toHaveAttribute('data-fen', fenAfter(ALT_MATE, 1))

  // Listed solution is d1d8, but c1c8 is also checkmate.
  await tapSquare(page, 'c1')
  await tapSquare(page, 'c8')

  await expect(page.getByText('✓ Solved')).toBeVisible()
  await expect(page.getByText('Topic: mate in two')).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  expect((await readSave(page)).solved).toContain('alt-1')
})

test('hint circles the piece to move and counts as hinted', async ({ page }) => {
  await mockPuzzles(page)
  await startPuzzle(page, MULTI[0], 'fork')

  const board = page.getByTestId('board')
  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 1))

  await page.getByRole('button', { name: 'Hint' }).click()
  await expect(board.locator('svg circle')).toHaveCount(1)
  await expect(page.getByText('Look at your knight on g5.')).toBeVisible()
  await expect.poll(async () => (await readSave(page)).current).toMatchObject({ hinted: true })

  await tapSquare(page, 'g5')
  await tapSquare(page, 'f7')
  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 3))
  await tapSquare(page, 'f7')
  await tapSquare(page, 'd8')

  await expect(page.getByText('✓ Solved with a hint')).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  const save = await readSave(page)
  expect(save.solved).toContain('multi-1')
  expect(save.topics.fork?.recent).toEqual([false])
})

test('Show me sets missed, plays the right move, and continues', async ({ page }) => {
  await mockPuzzles(page)
  await startPuzzle(page, MULTI[0], 'fork')

  const board = page.getByTestId('board')
  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 1))

  await page.getByRole('button', { name: 'Show me' }).click()
  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 3))
  await expect.poll(async () => (await readSave(page)).current).toMatchObject({ missed: true, moveIndex: 3 })

  await tapSquare(page, 'f7')
  await tapSquare(page, 'd8')
  await expect(page.getByText('Finished. This one will come back later.')).toBeVisible()
})

test('failed download shows error and Try again retries', async ({ page }) => {
  let calls = 0
  await page.route('**/puzzles/fork.json', (route) => {
    calls++
    if (calls === 1) return route.fulfill({ status: 500, body: 'error' })
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([MULTI]) })
  })

  await startPuzzle(page, MULTI[0], 'fork')
  await expect(page.getByText('Could not load this puzzle.')).toBeVisible()

  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', fenAfter(MULTI, 1))
})

test('plays with Black at the bottom when White moves first in the FEN', async ({ page }) => {
  await mockPuzzles(page)
  await startPuzzle(page, BLACK_MATE[0], 'mateIn1')

  await expect(page.getByText('Black to move')).toBeVisible()
  const board = page.getByTestId('board')
  await expect(board).toHaveAttribute('data-fen', fenAfter(BLACK_MATE, 1))

  await tapSquare(page, 'd2', 'black')
  await tapSquare(page, 'd1', 'black')
  await expect(page.getByText('✓ Solved')).toBeVisible()
  await expect(page.getByText('Topic: mate in one')).toBeVisible()
})

test('fits 375x667 without sideways scroll and keeps buttons >= 48px', async ({ page }) => {
  await mockPuzzles(page)
  await startPuzzle(page, MULTI[0], 'fork')
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', fenAfter(MULTI, 1))

  const layout = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')].map((b) => b.getBoundingClientRect().height)
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      minButtonHeight: Math.min(...buttons),
    }
  })
  expect(layout.overflowX).toBe(false)
  expect(layout.minButtonHeight).toBeGreaterThanOrEqual(48)
})

test('a wrong move works without the engine', async ({ page }) => {
  await page.context().route('**/engine/**', (r) => r.abort())
  await mockPuzzles(page)
  await startPuzzle(page, MULTI[0], 'fork')
  const board = page.getByTestId('board')
  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 1))
  await tapSquare(page, 'g5')
  await tapSquare(page, 'e6')
  await expect(page.getByText('✗ Not this one. There is a better move.')).toBeVisible()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(board).toHaveAttribute('data-fen', fenAfter(MULTI, 1))
})

test('solve a puzzle with the keyboard only', async ({ page }) => {
  await mockPuzzles(page)
  await startPuzzle(page, MULTI[0], 'fork')
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', fenAfter(MULTI, 1))
  await expect(page.getByTestId('spoken')).toHaveText(/^Black .* Your move\.$/)

  await page.getByRole('button', { name: 'Show me' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', fenAfter(MULTI, 3))
  await expect(page.locator('.puzzle-actions button:focus')).toHaveCount(1) // which one differs per browser

  await page.locator('[data-square=f7]').focus()
  await page.keyboard.press('Enter')
  for (const key of ['ArrowUp', 'ArrowLeft', 'ArrowLeft', 'Enter']) await page.keyboard.press(key)
  await expect(page.getByText('Finished. This one will come back later.')).toBeVisible()
  // The board keeps the focus, so Done is a Tab away.
  await expect(page.locator('[data-square=d8]')).toBeFocused()
})
