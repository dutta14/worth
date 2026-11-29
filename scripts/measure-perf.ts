/* eslint-disable no-console */
/**
 * measure-perf.ts
 *
 * Performance baseline for the data and API layers migration (success metric 6). Opens the app in demo mode and
 * prints the median of RUNS runs (default 5) for:
 *   1. load: navigation start until the Data page shows its tabs and no empty state. DataContext.isLoaded is not
 *      observable from outside the app, so this is the first frame where the loaded accounts are on screen.
 *   2. save: clicking Save on a new balance entry until the inline entry row has closed (the save has been applied).
 *
 * Assumes a dev server is already running, e.g. `npx vite --port 5199`, and APP_URL points at it:
 *   APP_URL=http://localhost:5199/worth/ npm run perf:measure
 */

import { chromium, type Browser, type Page } from '@playwright/test'

const APP_URL = process.env.APP_URL ?? 'http://localhost:5174/worth/'
const RUNS = Number(process.env.RUNS ?? 5)
const VIEWPORT = { width: 1440, height: 900 }
const DATA_URL = `${APP_URL}#/net-worth/dashboard`

type TimedWindow = Window & { __loadedAt?: number }

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

const round = (n: number): number => Math.round(n * 10) / 10

const openDemoPage = async (browser: Browser): Promise<Page> => {
  const context = await browser.newContext({ viewport: VIEWPORT })
  const page = await context.newPage()
  await page.addInitScript(() => localStorage.setItem('_demoMode', '1'))
  return page
}

async function measureLoad(browser: Browser): Promise<number> {
  const page = await openDemoPage(browser)
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const w = window as TimedWindow
      if (document.querySelector('[role="tab"]') && !document.querySelector('.data-empty')) {
        w.__loadedAt = performance.now()
        observer.disconnect()
      }
    })
    document.addEventListener('DOMContentLoaded', () =>
      observer.observe(document.body, { childList: true, subtree: true }),
    )
  })
  await page.goto(DATA_URL)
  await page.waitForFunction(() => (window as TimedWindow).__loadedAt !== undefined)
  const loadedAt = await page.evaluate(() => (window as TimedWindow).__loadedAt as number)
  await page.context().close()
  return loadedAt
}

async function measureSave(browser: Browser): Promise<number> {
  const page = await openDemoPage(browser)
  await page.goto(DATA_URL)
  await page.getByRole('tab', { name: 'Spreadsheet' }).click()
  await page.getByRole('button', { name: '+ Add Entry' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add entry' })
  await dialog.locator('input[type="month"]').fill('2099-01')
  await dialog.getByRole('button', { name: 'Continue' }).click()
  await page.locator('input.data-inline-balance-input').first().fill('200000')

  const ms = await page.evaluate(
    () =>
      new Promise<number>(resolve => {
        const start = performance.now()
        const observer = new MutationObserver(() => {
          if (!document.querySelector('input.data-inline-month-input')) {
            observer.disconnect()
            resolve(performance.now() - start)
          }
        })
        observer.observe(document.body, { childList: true, subtree: true })
        ;(document.querySelector('button.data-inline-save') as HTMLButtonElement).click()
      }),
  )
  await page.context().close()
  return ms
}

async function main(): Promise<void> {
  const browser = await chromium.launch()
  const loads: number[] = []
  const saves: number[] = []
  try {
    for (let i = 0; i < RUNS; i++) {
      loads.push(await measureLoad(browser))
      saves.push(await measureSave(browser))
      console.log(`run ${i + 1}: load ${round(loads[i])} ms, balance save ${round(saves[i])} ms`)
    }
  } finally {
    await browser.close()
  }
  console.log(`median of ${RUNS} (${APP_URL})`)
  console.log(`  load until data is on screen: ${round(median(loads))} ms`)
  console.log(`  balance edit save:            ${round(median(saves))} ms`)
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
