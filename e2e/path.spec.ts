import { expect, test, type Page } from '@playwright/test'
import { Chess } from 'chess.js'
import { levels } from '../src/lessons/index.ts'
import type { PuzzleRow, Topic } from '../src/puzzles/topics.ts'
import { openWith, readSave, tapSquare } from './helpers.ts'

const HANGING: PuzzleRow[] = [
  ['hp-1', '1r1q3k/p5pp/8/6N1/8/8/6PP/6K1 b - - 0 1', 'a7a6 g5f7 h8g8 f7d8', 550],
  ['hp-2', '1r1q3k/6pp/p7/6N1/8/8/6PP/6K1 b - - 0 1', 'a6a5 g5f7 h8g8 f7d8', 580],
  ['hp-3', '1r1q3k/7p/p5p1/6N1/8/8/6PP/6K1 b - - 0 1', 'a6a5 g5f7 h8g8 f7d8', 610],
  ['hp-out', '6k1/p4ppp/8/8/8/8/8/2RQ2K1 b - - 0 1', 'a7a6 d1d8', 950],
]

const MATE1: PuzzleRow[] = [
  ['m1-1', '6k1/p4ppp/8/8/8/8/8/2RQ2K1 b - - 0 1', 'a7a6 d1d8', 500],
  ['m1-2', '6k1/5ppp/8/8/8/8/P2r1PPP/6K1 w - - 0 1', 'a2a3 d2d1', 600],
  ['m1-3', '1r4k1/5ppp/8/8/8/8/P4PPP/6K1 w - - 0 1', 'a2a3 b8b1', 640],
]

const FIXTURES: Partial<Record<Topic, PuzzleRow[]>> = {
  hangingPiece: HANGING,
  mateIn1: MATE1,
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
    if (!moved) throw new Error(`Invalid fixture move ${uci} in ${row[0]}`)
  }
  return chess.fen()
}

function wrongMoveFor(fen: string, expectedUci: string): { from: string; to: string } {
  const chess = new Chess(fen)
  const legal = chess.moves({ verbose: true })
  const bad = legal.find((m) => `${m.from}${m.to}${m.promotion ?? ''}` !== expectedUci)
  if (!bad) throw new Error(`No alternative legal move in ${fen}`)
  return { from: bad.from, to: bad.to }
}

async function mockPuzzles(page: Page) {
  await page.route('**/puzzles/*.json', (route) => {
    const topic = route.request().url().split('/').pop()?.replace('.json', '') as Topic
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(FIXTURES[topic] ?? []),
    })
  })
}

async function currentRow(page: Page): Promise<{ row: PuzzleRow; moveIndex: number }> {
  let found: { row: PuzzleRow; moveIndex: number } | null = null
  await expect
    .poll(async () => {
      const cur = (await readSave(page)).current
      if (cur?.kind !== 'testout' || !cur.puzzle) return false
      const row = FIXTURES[cur.puzzle.topic]?.find((r) => r[0] === cur.puzzle!.id)
      if (!row) return false
      found = { row, moveIndex: cur.puzzle.moveIndex }
      return true
    })
    .toBe(true)
  return found!
}

async function solvePuzzle(page: Page, row: PuzzleRow) {
  const board = page.getByTestId('board')
  const moves = row[2].split(' ')
  const orientation = new Chess(row[1]).turn() === 'w' ? 'black' : 'white'
  for (let m = 1; m < moves.length; m += 2) {
    await expect(board).toHaveAttribute('data-fen', fenAfter(row, m))
    const uci = moves[m]
    await tapSquare(page, uci.slice(0, 2), orientation)
    await tapSquare(page, uci.slice(2, 4), orientation)
  }
}

async function checkLayout(page: Page) {
  const metrics = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')].map((b) => b.getBoundingClientRect().height)
    const texts = [...document.querySelectorAll('p, button, summary, h1')].map((el) =>
      parseFloat(getComputedStyle(el).fontSize),
    )
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      minButtonHeight: Math.min(...buttons),
      minFontSize: Math.min(...texts),
    }
  })
  expect(metrics.overflowX).toBe(false)
  expect(metrics.minButtonHeight).toBeGreaterThanOrEqual(48)
  expect(metrics.minFontSize).toBeGreaterThanOrEqual(15)
}

test('test out with 4 right skips the level, makes next current, and survives reload mid-puzzle and on result', async ({
  page,
}) => {
  await mockPuzzles(page)
  await openWith(page, (s) => {
    s.placement.done = true
    s.levels[1] = { status: 'current', lessonsDone: [], recent: [], gameReviewed: false }
  })

  await page.getByRole('button', { name: 'Path' }).click()
  await expect(page.getByRole('heading', { name: 'Path' })).toBeVisible()
  await checkLayout(page)

  // Every level from levels is shown with status in words; current one starts open.
  const firstDetails = page.locator('details').first()
  await expect(firstDetails).toHaveAttribute('open', '')
  await expect(firstDetails).toContainText('Current')
  await expect(page.locator('details').nth(1)).not.toHaveAttribute('open', '')
  await expect(page.locator('details').nth(1)).toContainText('Later')
  await expect(page.locator('details')).toHaveCount(levels.length)

  // A level without lessons says so when opened (none once every level is written).
  const empty = levels.findIndex((l) => l.lessons.length === 0)
  if (empty >= 0) {
    await page.locator('details').nth(empty).locator('summary').click()
    await expect(page.locator('details').nth(empty).getByText('Lessons are coming later.')).toBeVisible()
  }

  await expect(page.getByText('5 puzzles. Solve 4 and the level is skipped.')).toBeVisible()
  await page.getByRole('button', { name: 'Test out of this level' }).click()

  const board = page.getByTestId('board')
  let reloadedMid = false

  for (let i = 0; i < 5; i++) {
    await expect(page.getByText(`Puzzle ${i + 1} of 5`)).toBeVisible()
    const { row } = await currentRow(page)
    expect(row[0]).not.toBe('hp-out')
    expect(row[3]).toBeGreaterThanOrEqual(400)
    expect(row[3]).toBeLessThanOrEqual(700)

    const orientation = new Chess(row[1]).turn() === 'w' ? 'black' : 'white'
    await expect(board).toHaveAttribute('data-fen', fenAfter(row, 1))
    if (i === 0) await checkLayout(page)

    if (i === 3) {
      const bad = wrongMoveFor(fenAfter(row, 1), row[2].split(' ')[1])
      await tapSquare(page, bad.from, orientation)
      await tapSquare(page, bad.to, orientation)
      await expect(page.getByText('✗ Wrong')).toBeVisible()
    } else if (!reloadedMid && row[2].split(' ').length > 2) {
      reloadedMid = true
      const firstMove = row[2].split(' ')[1]
      await tapSquare(page, firstMove.slice(0, 2), orientation)
      await tapSquare(page, firstMove.slice(2, 4), orientation)

      await expect
        .poll(async () => {
          const cur = (await readSave(page)).current
          return cur?.kind === 'testout' && cur.puzzle ? cur.puzzle.moveIndex : -1
        })
        .toBe(2)

      await page.reload()
      await page.getByRole('button', { name: 'Continue' }).click()
      await expect(page.getByText(`Puzzle ${i + 1} of 5`)).toBeVisible()
      await expect(board).toHaveAttribute('data-fen', fenAfter(row, 3))

      const secondMove = row[2].split(' ')[3]
      await tapSquare(page, secondMove.slice(0, 2), orientation)
      await tapSquare(page, secondMove.slice(2, 4), orientation)
      await expect(page.getByText('✓ Right')).toBeVisible()
    } else {
      await solvePuzzle(page, row)
      await expect(page.getByText('✓ Right')).toBeVisible()
    }

    await page.getByRole('button', { name: 'Next' }).click()
  }

  expect(reloadedMid).toBe(true)
  await expect(page.getByRole('heading', { name: 'Level skipped' })).toBeVisible()
  await checkLayout(page)

  // Result screen survives reload without double-counting.
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Level skipped' })).toBeVisible()

  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { name: 'Level 2: Finish the game' })).toBeVisible()

  const save = await readSave(page)
  expect(save.current).toBeNull()
  expect(save.levels[1].status).toBe('skipped')
  expect(save.levels[2].status).toBe('current')

  await page.getByRole('button', { name: 'Path' }).click()
  await expect(page.locator('details').nth(0)).toContainText('Skipped')
  await expect(page.locator('details').nth(1)).toContainText('Current')
})

test('3 right changes no level, updates topic strengths, and reload does not double count', async ({ page }) => {
  await mockPuzzles(page)
  await openWith(page, (s) => {
    s.placement.done = true
    s.levels[1] = { status: 'current', lessonsDone: [], recent: [], gameReviewed: false }
  })

  await page.getByRole('button', { name: 'Path' }).click()
  await page.getByRole('button', { name: 'Test out of this level' }).click()

  const board = page.getByTestId('board')
  for (let i = 0; i < 5; i++) {
    await expect(page.getByText(`Puzzle ${i + 1} of 5`)).toBeVisible()
    const { row } = await currentRow(page)
    await expect(board).toHaveAttribute('data-fen', fenAfter(row, 1))

    if (i < 3) {
      await solvePuzzle(page, row)
      await expect(page.getByText('✓ Right')).toBeVisible()
    } else if (i === 3) {
      const orientation = new Chess(row[1]).turn() === 'w' ? 'black' : 'white'
      const bad = wrongMoveFor(fenAfter(row, 1), row[2].split(' ')[1])
      await tapSquare(page, bad.from, orientation)
      await tapSquare(page, bad.to, orientation)
      await expect(page.getByText('✗ Wrong')).toBeVisible()
    } else {
      await page.getByRole('button', { name: "I don't know" }).click()
      await expect(page.getByText('✗ Wrong')).toBeVisible()
    }

    if (i < 4) {
      await page.getByRole('button', { name: 'Next' }).click()
    } else {
      // Reloading after the 5th answer before clicking Next lands on the result without double-counting.
      await page.reload()
      await page.getByRole('button', { name: 'Continue' }).click()
    }
  }

  await expect(page.getByRole('heading', { name: '3 of 5. This level is worth doing.' })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { name: 'Level 1: Stop giving pieces away' })).toBeVisible()

  const save = await readSave(page)
  expect(save.current).toBeNull()
  expect(save.levels[1].status).toBe('current')
  expect(save.levels[1].recent).toEqual([])
  expect(save.topics.hangingPiece?.strength).not.toBe(800)
  expect(save.topics.mateIn1?.strength).not.toBe(800)
})

test('reopen a lesson of a skipped level and continue same lesson without asking', async ({ page }) => {
  await openWith(page, (s) => {
    s.placement.done = true
    s.levels[1] = {
      status: 'skipped',
      lessonsDone: ['forgotten-rules'],
      recent: [],
      gameReviewed: false,
    }
    s.levels[2] = { status: 'current', lessonsDone: [], recent: [], gameReviewed: false }
  })

  await page.getByRole('button', { name: 'Path' }).click()
  const level1 = page.locator('details').first()
  await expect(level1).toContainText('Skipped')
  await level1.locator('summary').click()

  await expect(level1).toContainText('Rules people forget')
  await expect(level1).toContainText('Done')
  await expect(level1).toContainText('Not done yet')

  await level1.getByRole('button', { name: /Rules people forget/ }).click()
  await expect(page.getByText('Step 1 of')).toBeVisible()

  // Going Home keeps the lesson unfinished; opening the same lesson again continues without a prompt.
  await page.getByRole('button', { name: 'Home' }).click()
  await page.getByRole('button', { name: 'Path' }).click()
  await page.locator('details').first().locator('summary').click()
  await page.locator('details').first().getByRole('button', { name: /Rules people forget/ }).click()
  await expect(page.getByText('Your unfinished')).toHaveCount(0)
  await expect(page.getByText('Step 1 of')).toBeVisible()
})

test('asks inline before replacing an unfinished game', async ({ page }) => {
  let dialogSeen = false
  page.on('dialog', () => {
    dialogSeen = true
  })

  await openWith(page, (s) => {
    s.placement.done = true
    s.levels[1] = { status: 'current', lessonsDone: [], recent: [], gameReviewed: false }
    s.current = { kind: 'game', pgn: '', color: 'w', strength: 0, takebacksLeft: 3 }
  })

  await page.getByRole('button', { name: 'Path' }).click()
  await page.getByRole('button', { name: /Rules people forget/ }).click()

  await expect(page.getByText('Your unfinished game will be lost. Open anyway?')).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByText('Your unfinished game will be lost. Open anyway?')).toHaveCount(0)
  expect((await readSave(page)).current?.kind).toBe('game')

  await page.getByRole('button', { name: /Rules people forget/ }).click()
  await page.getByRole('button', { name: 'Open anyway' }).click()
  await expect(page.getByText('Step 1 of')).toBeVisible()
  expect((await readSave(page)).current).toEqual({ kind: 'lesson', id: 'forgotten-rules', step: 0 })
  expect(dialogSeen).toBe(false)
})

test('download failure in test out allows Try again and Home keeps place', async ({ page }) => {
  let calls = 0
  await page.route('**/puzzles/*.json', (route) => {
    calls++
    if (calls <= 2) return route.fulfill({ status: 500, body: 'error' })
    const topic = route.request().url().split('/').pop()?.replace('.json', '') as Topic
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FIXTURES[topic] ?? []) })
  })

  await openWith(page, (s) => {
    s.placement.done = true
    s.levels[1] = { status: 'current', lessonsDone: [], recent: [], gameReviewed: false }
  })

  await page.getByRole('button', { name: 'Path' }).click()
  await page.getByRole('button', { name: 'Test out of this level' }).click()
  await expect(page.getByText('Could not load this puzzle.')).toBeVisible()

  await page.getByRole('button', { name: 'Home' }).click()
  expect((await readSave(page)).current).toEqual({ kind: 'testout', level: 1, results: [] })

  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Puzzle 1 of 5')).toBeVisible()
  await expect(page.getByTestId('board')).toBeVisible()
})
