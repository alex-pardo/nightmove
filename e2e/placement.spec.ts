import { expect, test, type Page } from '@playwright/test'
import { Chess } from 'chess.js'
import { levels } from '../src/lessons/index.ts'
import { TOPICS, type PuzzleRow, type Topic } from '../src/puzzles/topics.ts'
import { openWith, readSave, tapSquare } from './helpers.ts'

// Two white-to-move positions (2-move and 1-move) and one black-to-move position.
const WHITE_TWO: [string, string] = ['1r1q3k/p5pp/8/6N1/8/8/6PP/6K1 b - - 0 1', 'a7a6 g5f7 h8g8 f7d8']
const WHITE_ONE: [string, string] = ['6k1/p4ppp/8/8/8/8/8/2RQ2K1 b - - 0 1', 'a7a6 d1d8']
const BLACK_ONE: [string, string] = ['6k1/5ppp/8/8/8/8/P2r1PPP/6K1 w - - 0 1', 'a2a3 d2d1']

function buildFixtures(): Record<Topic, PuzzleRow[]> {
  const out = {} as Record<Topic, PuzzleRow[]>
  const all = Object.keys(TOPICS) as Topic[]
  all.forEach((topic, i) => {
    const [lo, hi] = TOPICS[topic]
    const mid = Math.round((lo + hi) / 2)
    const first = i % 3 === 0 ? WHITE_TWO : i % 3 === 1 ? BLACK_ONE : WHITE_ONE
    const second = i % 2 === 0 ? WHITE_ONE : WHITE_TWO
    out[topic] = [
      [`${topic}-1`, first[0], first[1], mid],
      [`${topic}-2`, second[0], second[1], Math.min(hi, mid + 40)],
    ]
  })
  return out
}

const FIXTURES = buildFixtures()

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
      if (cur?.kind !== 'placement' || !cur.puzzle) return false
      const row = FIXTURES[cur.puzzle.topic].find((r) => r[0] === cur.puzzle!.id)
      if (!row) return false
      found = { row, moveIndex: cur.puzzle.moveIndex }
      return true
    })
    .toBe(true)
  return found!
}

async function startPlacement(page: Page) {
  await openWith(page, (s) => {
    s.current = { kind: 'placement' }
  })
  await page.getByRole('button', { name: 'Continue' }).click()
}

test('full placement: mix solved, wrong, and I don’t know, reload mid-puzzle and on result, adjust level', async ({ page }) => {
  await mockPuzzles(page)
  await startPlacement(page)

  await expect(
    page.getByText("12 puzzles to find your starting point. If you don't know, say so: guessing makes the result worse."),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Start' }).click()

  const board = page.getByTestId('board')
  let reloadedMidPuzzle = false

  for (let i = 0; i < 12; i++) {
    await expect(page.getByText(`Puzzle ${i + 1} of 12`)).toBeVisible()
    const { row } = await currentRow(page)
    const moves = row[2].split(' ')
    const orientation = new Chess(row[1]).turn() === 'w' ? 'black' : 'white'

    // Wait for the opponent's setup move to play automatically.
    await expect(board).toHaveAttribute('data-fen', fenAfter(row, 1))
    await expect(page.getByRole('button', { name: "I don't know" })).toBeEnabled()

    // Ensure no difficulty number or hints/explanations appear.
    await expect(page.getByText(String(row[3]))).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Hint' })).toHaveCount(0)

    if (i % 3 === 0) {
      // Solve the puzzle (including multi-move reload test on the first 2-move puzzle).
      for (let m = 1; m < moves.length; m += 2) {
        const expectedFen = fenAfter(row, m)
        await expect(board).toHaveAttribute('data-fen', expectedFen)
        const uci = moves[m]
        await tapSquare(page, uci.slice(0, 2), orientation)
        await tapSquare(page, uci.slice(2, 4), orientation)

        if (!reloadedMidPuzzle && m + 1 < moves.length) {
          reloadedMidPuzzle = true
          await expect
            .poll(async () => {
              const cur = (await readSave(page)).current
              return cur?.kind === 'placement' && cur.puzzle ? cur.puzzle.moveIndex : -1
            })
            .toBe(m + 1)

          await page.reload()
          await page.getByRole('button', { name: 'Continue' }).click()
          await expect(page.getByText(`Puzzle ${i + 1} of 12`)).toBeVisible()
          await expect(board).toHaveAttribute('data-fen', fenAfter(row, m + 2))
        }
      }
    } else if (i % 3 === 1) {
      // First wrong move ends the puzzle as a miss without right/wrong text.
      const fen = fenAfter(row, 1)
      const bad = wrongMoveFor(fen, moves[1])
      await tapSquare(page, bad.from, orientation)
      await tapSquare(page, bad.to, orientation)
    } else {
      await page.getByRole('button', { name: "I don't know" }).click()
    }

    if (i < 11) {
      await expect(page.getByText('Puzzle 12 of 12')).toHaveCount(0)
    }
  }

  // Result screen appears and survives reload before Start is pressed.
  const heading = page.locator('h1')
  await expect(heading).toContainText(/^You start at level \d+: /)
  const initialHeading = await heading.textContent()

  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(heading).toHaveText(initialHeading!)

  const beforeStart = await readSave(page)
  expect(beforeStart.placement.done).toBe(false)
  expect(beforeStart.placement.answers).toHaveLength(12)
  expect(beforeStart.levels).toEqual({})

  // Never show difficulty number on result screen.
  await expect(page.getByText(String(Math.round(beforeStart.placement.estimate)))).toHaveCount(0)

  // Adjust the level by one step from the measured level.
  const measuredMatch = initialHeading!.match(/^You start at level (\d+):/)!
  const measuredId = Number(measuredMatch[1])
  const measuredIdx = levels.findIndex((l) => l.id === measuredId)
  const downBtn = page.getByRole('button', { name: /^Down to level / })
  const upBtn = page.getByRole('button', { name: /^Up to level / })

  let chosenId = measuredId
  let chosenIdx = measuredIdx
  if (measuredIdx > 0) {
    await downBtn.click()
    chosenIdx = measuredIdx - 1
    chosenId = levels[chosenIdx].id
    await expect(heading).toHaveText(`You start at level ${chosenId}: ${levels[chosenIdx].title}`)
    await expect(downBtn).toBeDisabled()
  } else {
    await upBtn.click()
    chosenIdx = measuredIdx + 1
    chosenId = levels[chosenIdx].id
    await expect(heading).toHaveText(`You start at level ${chosenId}: ${levels[chosenIdx].title}`)
    await expect(upBtn).toBeDisabled()
  }

  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByRole('heading', { name: 'Checkmate' })).toBeVisible()
  await expect(page.getByRole('heading', { name: `Level ${chosenId}: ${levels[chosenIdx].title}` })).toBeVisible()

  const afterStart = await readSave(page)
  expect(afterStart.placement.done).toBe(true)
  expect(afterStart.current).toBeNull()
  expect(afterStart.levels[chosenId].status).toBe('current')
  expect(afterStart.bot.strength).toBeGreaterThanOrEqual(0)
  expect(afterStart.bot.strength).toBeLessThanOrEqual(6)
  expect(afterStart.bot.strength * 2).toBe(Math.round(afterStart.bot.strength * 2))
})

test('download failure shows Try again and Home keeps place', async ({ page }) => {
  let failOnce = true
  await page.route('**/puzzles/*.json', (route) => {
    if (failOnce) {
      failOnce = false
      return route.fulfill({ status: 500, body: 'error' })
    }
    const topic = route.request().url().split('/').pop()?.replace('.json', '') as Topic
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(FIXTURES[topic] ?? []),
    })
  })

  await startPlacement(page)
  await page.getByRole('button', { name: 'Start' }).click()

  await expect(page.getByText('Could not load this puzzle.')).toBeVisible()
  await page.getByRole('button', { name: 'Try again' }).click()

  await expect(page.getByText('Puzzle 1 of 12')).toBeVisible()
  const { row } = await currentRow(page)
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', fenAfter(row, 1))

  await page.getByRole('button', { name: 'Home' }).click()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible()

  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Puzzle 1 of 12')).toBeVisible()
})

test('fits 375x667 without sideways scroll, keeps buttons >= 48px and text >= 15px', async ({ page }) => {
  await mockPuzzles(page)
  await startPlacement(page)
  await page.getByRole('button', { name: 'Start' }).click()

  await expect(page.getByText('Puzzle 1 of 12')).toBeVisible()
  await expect(page.getByRole('button', { name: "I don't know" })).toBeEnabled()

  const metrics = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')]
    const minButtonHeight = Math.min(...buttons.map((b) => b.getBoundingClientRect().height))
    const dontKnow = buttons.find((b) => b.textContent?.includes("I don't know"))!
    const textSizes = [...document.querySelectorAll('h1, p, li, button')].map((el) =>
      Number.parseFloat(getComputedStyle(el).fontSize),
    )
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      minButtonHeight,
      dontKnowWidth: dontKnow.getBoundingClientRect().width,
      minFontSize: Math.min(...textSizes),
      hasAriaLive: document.querySelectorAll('[aria-live]').length > 0,
    }
  })

  expect(metrics.overflowX).toBe(false)
  expect(metrics.minButtonHeight).toBeGreaterThanOrEqual(48)
  expect(metrics.dontKnowWidth).toBeGreaterThanOrEqual(330)
  expect(metrics.minFontSize).toBeGreaterThanOrEqual(15)
  expect(metrics.hasAriaLive).toBe(true)
})
