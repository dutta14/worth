import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import VersionBanner from './VersionBanner'
import { DomainApiProvider } from '../app/ApiContext'
import { MemoryFileStore } from '../data/storage/adapters/memory'

const renderOver = async (manifest?: unknown) => {
  const store = new MemoryFileStore()
  if (manifest !== undefined) await store.writeJSON('worth.json', manifest)
  return render(
    <DomainApiProvider fileStore={store}>
      <VersionBanner />
    </DomainApiProvider>,
  )
}

describe('VersionBanner', () => {
  it('says nothing for a folder without a manifest', async () => {
    const { container } = await renderOver()
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(container).toBeEmptyDOMElement()
  })

  it('says nothing for a folder this version fully understands', async () => {
    const { container } = await renderOver({ formatVersion: { major: 1, minor: 0 } })
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(container).toBeEmptyDOMElement()
  })

  it('says nothing when the manifest cannot be read, so a damaged one never locks the folder', async () => {
    const { container } = await renderOver('not a manifest')
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(container).toBeEmptyDOMElement()
  })

  it('tells the user that a folder from a newer major version is read-only, as a labelled status', async () => {
    await renderOver({ formatVersion: { major: 99, minor: 0 } })
    const banner = await screen.findByRole('status', { name: 'This data was saved by a newer version of the app.' })
    expect(banner).toHaveTextContent(/changes can't be saved/i)
    expect(banner).toHaveTextContent(/update the app/i)
  })

  it('names only the modules that are read-only when a newer version wrote just those', async () => {
    await renderOver({ formatVersion: { major: 1, minor: 0 }, modules: { accounts: 9, goals: 1 } })
    const banner = await screen.findByRole('status', { name: /newer version/i })
    expect(banner).toHaveTextContent(/Accounts can be viewed but not changed/)
    expect(banner).not.toHaveTextContent(/Goals/)
  })
})
