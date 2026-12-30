import { expect, test, type Page } from '@playwright/test'
import { openWith, readSave, tapSquare } from './helpers.ts'

const start = async (page: Page, step = 0, id = 'sample') => {
  await openWith(page, (s) => void (s.current = { kind: 'lesson', id, step }))
  await page.getByRole('button', { name: 'Continue' }).click()
}

const move = async (page: Page, from: string, to: string) => {
  await tapSquare(page, from)
  await tapSquare(page, to)
}

test('all step types, a wrong answer in each, resume, and done once', async ({ page }) => {
  await start(page)
  const feedback = page.getByTestId('feedback')
  const next = page.getByRole('button', { name: 'Next' })

  await expect(page.getByText('Step 1 of 6')).toBeVisible()
  await next.click()

  await move(page, 'd2', 'd4')
  await expect(feedback).toContainText('✗ Not this one. This only walks up')
  await expect(next).toBeHidden()
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', /3Q4/)
  await move(page, 'd2', 'e3')
  await expect(feedback).toContainText('Look along the d-file')
  await move(page, 'd2', 'd5')
  await expect(feedback).toContainText('✓ Right.')
  await expect(feedback).toBeInViewport({ ratio: 1 })
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', /^4k3\/8\/8\/3Q4/)
  await next.click()

  await expect.poll(async () => (await readSave(page)).current).toMatchObject({ step: 2 })
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Step 3 of 6')).toBeVisible()

  await tapSquare(page, 'e8')
  await expect(feedback).toContainText('✗ Not this one. That is the king')
  await tapSquare(page, 'c5')
  await expect(feedback).toContainText('1 left')
  await expect(next).toBeHidden()
  await tapSquare(page, 'f5')
  await expect(feedback).toContainText('Both pawns found')
  await next.click()

  await page.getByRole('button', { name: 'Which move looks nice?' }).click()
  await expect(feedback).toContainText('✗ Not this one. A nice-looking')
  await expect(feedback).toBeInViewport({ ratio: 1 })
  await page.getByRole('button', { name: 'What can they take?' }).click()
  await expect(feedback).toContainText('✓ Right.')
  await next.click()

  await move(page, 'a2', 'a7')
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', /^6k1\/R7/)
  await move(page, 'b1', 'b8')
  await expect(feedback).toContainText('✓ Right. The rooks')
  await next.click()
  expect((await readSave(page)).current).toEqual({ kind: 'lesson', id: 'sample', step: 5 })

  await move(page, 'e7', 'e8')
  await page.getByRole('button', { name: 'Queen' }).click()
  await expect(feedback).toContainText('✓ Right. The new queen')
  await next.click()

  await expect(page.getByRole('heading', { name: 'Lesson done' })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  const save = await readSave(page)
  expect(save.current).toBeNull()
  expect(save.levels[1]).toEqual({ status: 'current', lessonsDone: ['sample'], recent: [], gameReviewed: false })
})

test('finishing again does not add the lesson twice', async ({ page }) => {
  await openWith(page, (s) => {
    s.levels[1] = { status: 'done', lessonsDone: ['sample'], recent: [], gameReviewed: true }
    s.current = { kind: 'lesson', id: 'sample', step: 6 }
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  expect((await readSave(page)).levels[1]).toEqual({ status: 'done', lessonsDone: ['sample'], recent: [], gameReviewed: true })
})

test('Home keeps the place', async ({ page }) => {
  await start(page, 2)
  await page.getByRole('button', { name: 'Home' }).click()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible()
  expect((await readSave(page)).current).toMatchObject({ kind: 'lesson', step: 2 })
})

const startAt = async (page: Page, step: number, fen: string) => {
  await openWith(page, (s) => void (s.current = { kind: 'lesson', id: 'sample', step, fen }))
  await page.getByRole('button', { name: 'Continue' }).click()
}

test('playout: stalemate is explained and starts again', async ({ page }) => {
  await startAt(page, 4, '7k/R7/8/8/8/8/1R6/6K1 w - - 0 1')
  await move(page, 'b2', 'g2')
  await expect(page.getByTestId('feedback')).toContainText('✗ Stalemate: no legal move, but not in check.')
  await expect(page.getByTestId('feedback')).toBeInViewport({ ratio: 1 })
  await page.getByRole('button', { name: 'Start again' }).click()
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', '7k/8/8/8/8/8/R7/1R4K1 w - - 0 1')
  expect((await readSave(page)).current).not.toHaveProperty('fen')
})

test('playout: reload resumes, also while the computer has to answer', async ({ page }) => {
  await startAt(page, 4, '7k/R7/8/8/8/8/8/1R4K1 b - - 1 1')
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  const board = page.getByTestId('board')
  await expect(board).toHaveAttribute('data-fen', /^6k1\/R7\/.* w /)
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(board).toHaveAttribute('data-fen', /^6k1\/R7\/.* w /)
  await page.getByRole('button', { name: 'Hint' }).click()
  await expect(page.getByText('Hint: One rook')).toBeVisible()
  await move(page, 'b1', 'b8')
  await expect(page.getByTestId('feedback')).toContainText('✓ Right.')
})

test('playout: a new queen that is captured at once does not count', async ({ page }) => {
  await startAt(page, 5, '8/3kP3/8/8/8/8/8/4K3 w - - 0 1')
  await move(page, 'e7', 'e8')
  await page.getByRole('button', { name: 'Queen' }).click()
  await expect(page.getByTestId('feedback')).toContainText('no pawns left')
  await expect(page.getByRole('button', { name: 'Next' })).toBeHidden()
})

test('playout: a damaged position falls back to the start', async ({ page }) => {
  await startAt(page, 4, 'nonsense')
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', '7k/8/8/8/8/8/R7/1R4K1 w - - 0 1')
})

for (const [name, step, id] of [['unknown lesson', 0, 'nope'], ['step out of range', 99, 'sample']] as const) {
  test(`${name} goes Home and is cleared`, async ({ page }) => {
    await start(page, step, id)
    await expect(page.getByRole('heading', { name: 'Nightmove' })).toBeVisible()
    await expect.poll(async () => (await readSave(page)).current).toBeNull()
  })
}
