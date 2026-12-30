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

  await expect(page.getByText('Step 1 of 4')).toBeVisible()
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
  await expect(page.getByText('Step 3 of 4')).toBeVisible()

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

  await expect(page.getByRole('heading', { name: 'Lesson done' })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  const save = await readSave(page)
  expect(save.current).toBeNull()
  expect(save.levels[1]).toEqual({ status: 'current', lessonsDone: ['sample'], gameReviewed: false })
})

test('finishing again does not add the lesson twice', async ({ page }) => {
  await openWith(page, (s) => {
    s.levels[1] = { status: 'done', lessonsDone: ['sample'], gameReviewed: true }
    s.current = { kind: 'lesson', id: 'sample', step: 4 }
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  expect((await readSave(page)).levels[1]).toEqual({ status: 'done', lessonsDone: ['sample'], gameReviewed: true })
})

test('Home keeps the place', async ({ page }) => {
  await start(page, 2)
  await page.getByRole('button', { name: 'Home' }).click()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible()
  expect((await readSave(page)).current).toMatchObject({ kind: 'lesson', step: 2 })
})

for (const [name, step, id] of [['unknown lesson', 0, 'nope'], ['step out of range', 99, 'sample']] as const) {
  test(`${name} goes Home and is cleared`, async ({ page }) => {
    await start(page, step, id)
    await expect(page.getByRole('heading', { name: 'Checkmate' })).toBeVisible()
    await expect.poll(async () => (await readSave(page)).current).toBeNull()
  })
}
