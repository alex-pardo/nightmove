import { expect, test, type Page } from '@playwright/test'
import { tapSquare } from './helpers.ts'

const square = (page: Page, name: string) => page.locator(`[data-square=${name}]`)
const spoken = (page: Page) => page.getByTestId('spoken')
const open = async (page: Page, query = '') => {
  await page.goto(`/e2e/board.html${query}`)
  await page.locator('cg-board').waitFor()
}

test('play a move with the arrow keys and Enter', async ({ page }) => {
  await open(page)
  await square(page, 'e2').focus()
  await page.keyboard.press('Enter')
  await expect(spoken(page)).toHaveText('Pawn picked up.')
  await expect(square(page, 'e4')).toHaveAttribute('aria-label', 'e4, empty, can move here')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await expect(square(page, 'e4')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.getByTestId('log')).toHaveText('e4')
  await expect(spoken(page)).toHaveText('White played pawn to e4 (e4).')
  await expect(square(page, 'e4')).toBeFocused()
})

test('arrows follow the screen on a turned board and stop at the edge', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Turn board' }).click()
  await square(page, 'g1').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(square(page, 'h1')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowUp')
  await expect(square(page, 'h1')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(square(page, 'h2')).toBeFocused()
})

test('an illegal target keeps the piece picked up, and Escape puts it back', async ({ page }) => {
  await open(page)
  await square(page, 'g1').focus()
  await page.keyboard.press('Enter')
  await expect(square(page, 'g1')).toHaveAttribute('aria-label', 'g1, your knight, picked up')
  await square(page, 'g5').focus()
  await page.keyboard.press('Enter')
  await expect(spoken(page)).toHaveText('The knight can’t move there.')
  await expect(square(page, 'f3')).toHaveAttribute('aria-label', 'f3, empty, can move here')
  await page.keyboard.press('Escape')
  await expect(spoken(page)).toHaveText('Knight put back on g1.')
  await expect(square(page, 'f3')).toHaveAttribute('aria-label', 'f3, empty')
})

test('promotion takes the focus and Escape gives it back', async ({ page }) => {
  await open(page, `?fen=${encodeURIComponent('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')}`)
  await square(page, 'a7').focus()
  await page.keyboard.press('Enter')
  await expect(square(page, 'a7')).toHaveAttribute('aria-label', /picked up/)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Queen' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(square(page, 'a7')).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Queen' }).press('Enter')
  await expect(page.getByTestId('log')).toHaveText('a8=Q+')
  await expect(square(page, 'a8')).toBeFocused()
})

test('a click without a touch, as screen readers send, plays and marks squares', async ({ page }) => {
  await open(page)
  await square(page, 'e2').dispatchEvent('click')
  await expect(spoken(page)).toHaveText('Pawn picked up.')
  await square(page, 'e4').dispatchEvent('click')
  await expect(page.getByTestId('log')).toHaveText('e4')
  await open(page, '?tap')
  await square(page, 'e8').dispatchEvent('click')
  await expect(page.getByTestId('log')).toHaveText('e8')
})

test('touch and keyboard share one selection, and a locked board only explores', async ({ page }) => {
  await open(page)
  await tapSquare(page, 'd2')
  await expect(square(page, 'd2')).toHaveAttribute('aria-label', 'd2, your pawn, picked up')
  await square(page, 'd4').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('log')).toHaveText('d4')
  await page.getByRole('button', { name: 'Lock' }).click()
  await square(page, 'd7').focus()
  await page.keyboard.press('Enter')
  await expect(spoken(page)).toHaveText('You can’t move right now.')
})

test('the squares line up with the board, and the pieces are listed', async ({ page }) => {
  await open(page, `?fen=${encodeURIComponent('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')}`)
  await expect(page.getByText('White: king e1, pawn a7.')).toBeAttached()
  const drawn = (await page.locator('cg-board').boundingBox())!
  const keys = (await page.getByRole('grid').boundingBox())!
  for (const side of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(drawn[side] - keys[side])).toBeLessThan(1)
})
