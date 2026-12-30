import { expect, type Page } from '@playwright/test'
import { newSave, type Save } from '../src/save.ts'

/** Opens the app with prepared progress. Reloading keeps whatever the app saved since. */
export async function openWith(page: Page, change: (save: Save) => void = () => {}) {
  const save = newSave()
  save.welcomed = true
  change(save)
  await page.addInitScript((text) => {
    if (!localStorage.getItem('checkmate')) localStorage.setItem('checkmate', text)
  }, JSON.stringify(save))
  await page.goto('/')
}

export const readSave = (page: Page): Promise<Save> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('checkmate')!))

export async function squareCenter(page: Page, square: string, orientation: 'white' | 'black' = 'white') {
  const board = page.getByTestId('board').locator('cg-board')
  let box = { x: 0, y: 0, width: 0, height: 0 }
  // Turning the board replaces the element, so it can be briefly missing.
  await expect(async () => {
    const found = await board.boundingBox()
    expect(found).not.toBeNull()
    box = found!
  }).toPass()
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1]) - 1
  const [col, row] = orientation === 'white' ? [file, 7 - rank] : [7 - file, rank]
  return { x: box.x + ((col + 0.5) * box.width) / 8, y: box.y + ((row + 0.5) * box.height) / 8 }
}

export async function tapSquare(page: Page, square: string, orientation: 'white' | 'black' = 'white') {
  const { x, y } = await squareCenter(page, square, orientation)
  await page.touchscreen.tap(x, y)
}
