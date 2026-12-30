import { expect, test, type Page } from '@playwright/test'

const analyse = (page: Page) =>
  page.evaluate(async () => {
    const url = '/src/chess/engine.ts'
    const { analyse } = await import(url)
    return (await analyse('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'))[0]
  })

test('the engine runs in the browser', async ({ page }) => {
  await page.goto('/')
  expect(await analyse(page)).toMatchObject({ uci: 'a1a8', mate: 1 })
})

test('a failed download is an error, and retrying works', async ({ page }) => {
  await page.goto('/')
  await page.context().route('**/*.wasm', (r) => r.abort())
  await expect(analyse(page)).rejects.toThrow('failed to load')
  await page.context().unroute('**/*.wasm')
  expect(await analyse(page)).toMatchObject({ uci: 'a1a8' })
})
