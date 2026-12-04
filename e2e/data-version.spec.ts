import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { NetWorthPage } from './pages/net-worth.page'
import { installFakeFsa } from './fixtures/fake-fsa'
import type { FakeFsaControls } from './fixtures/fake-fsa'

/*
 * These specs run the real FileSystemFileStore over a fake File System Access handle (the shared fixture forces an
 * in-memory store, which never writes worth.json).
 */

const FLAGS_URL = 'https://api.github.com/repos/dutta14/worth/contents/feature-flags.json'

async function openApp(page: Page, seed: Record<string, string> = {}) {
  await page.route(FLAGS_URL, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        content: Buffer.from(JSON.stringify({ flags: {} })).toString('base64'),
        encoding: 'base64',
      }),
    }),
  )
  await installFakeFsa(page, seed)
  await page.goto('/worth/#/net-worth/dashboard')
  await page.getByRole('button', { name: 'Get Started' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Choose folder' }).click()
  await expect(page.locator('#main-content')).toBeVisible()
}

const disk = (page: Page, path: string) =>
  page.evaluate(p => (window as Window & { __fakeFsa?: FakeFsaControls }).__fakeFsa?.files.get(p) ?? null, path)

async function addAccount(page: Page, nw: NetWorthPage, name: string) {
  await page.getByRole('button', { name: '+ Add Account' }).click()
  await nw.accountNameInput.fill(name)
  await nw.institutionInput.fill('Chase')
  await nw.formSaveBtn.click()
}

const ACCOUNTS = JSON.stringify([
  {
    id: 1,
    name: 'Existing Account',
    type: 'liquid',
    owner: 'primary',
    status: 'active',
    goalType: 'fi',
    nature: 'asset',
    allocation: 'cash',
    institution: 'Chase',
  },
])
const FUTURE_MANIFEST = JSON.stringify({ formatVersion: { major: 99, minor: 0 } })

test.describe('Data version: newer folders', () => {
  test('shows a read-only notice and writes nothing when the folder was saved by a newer major version', async ({
    page,
  }) => {
    await openApp(page, { 'accounts.json': ACCOUNTS, 'worth.json': FUTURE_MANIFEST })

    await expect(
      page.getByRole('status', { name: 'This data was saved by a newer version of the app.' }),
    ).toContainText('Update the app to make changes.')

    const nw = new NetWorthPage(page)
    await nw.accountsTab.click()
    await expect(page.getByText('Existing Account')).toBeVisible()
    const attempted = page.waitForEvent('console', message => message.text().includes('newer version of the app'))
    await addAccount(page, nw, 'Not Saved')
    await attempted

    expect(await disk(page, 'accounts.json')).toBe(ACCOUNTS)
    expect(await disk(page, 'worth.json')).toBe(FUTURE_MANIFEST)
  })

  test('shows no notice for a folder without a manifest, and creates worth.json on the first change', async ({
    page,
  }) => {
    await openApp(page, { 'accounts.json': ACCOUNTS })
    await expect(page.getByText('This data was saved by a newer version of the app.')).toHaveCount(0)
    expect(await disk(page, 'worth.json')).toBeNull()

    const nw = new NetWorthPage(page)
    await nw.accountsTab.click()
    await expect(page.getByText('Existing Account')).toBeVisible()
    await addAccount(page, nw, 'Rainy Day Fund')

    await expect.poll(() => disk(page, 'accounts.json')).toContain('Rainy Day Fund')
    await expect.poll(() => disk(page, 'worth.json')).toContain('"major": 1')
  })
})
