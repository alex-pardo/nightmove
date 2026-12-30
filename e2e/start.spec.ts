import { expect, test } from '@playwright/test'

test('opens dark', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#app')).not.toBeEmpty()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(18, 18, 18)')
})
