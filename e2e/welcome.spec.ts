import { expect, test } from '@playwright/test'

test('welcome shows on the first visit only', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Add to Home Screen')).toBeVisible()
  await page.getByRole('button', { name: 'Continue in the browser' }).click()
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible()
  await expect(page.getByText('Add to Home Screen')).toHaveCount(0)
})
