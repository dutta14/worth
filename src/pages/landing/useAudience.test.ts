import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { AUDIENCE_TITLES, useAudience } from './useAudience'

const visit = (url: string) => window.history.replaceState(null, '', url)

describe('useAudience', () => {
  beforeEach(() => {
    localStorage.clear()
    visit('/')
    document.title = 'Finance Tracking'
  })

  it('starts on the plain-language view for a first visit', () => {
    const { result } = renderHook(() => useAudience())
    expect(result.current[0]).toBe('users')
    expect(document.title).toBe(AUDIENCE_TITLES.users)
  })

  it('opens the developer view from a ?for=developers link', () => {
    visit('/?for=developers')
    const { result } = renderHook(() => useAudience())
    expect(result.current[0]).toBe('developers')
  })

  it('lets the link win over the view remembered on this device', () => {
    localStorage.setItem('worth-audience', 'developers')
    visit('/?for=users')
    const { result } = renderHook(() => useAudience())
    expect(result.current[0]).toBe('users')
  })

  it('uses the remembered view when the link is missing or not a known audience', () => {
    localStorage.setItem('worth-audience', 'developers')
    visit('/?for=everyone')
    const { result } = renderHook(() => useAudience())
    expect(result.current[0]).toBe('developers')
  })

  it('remembers a switch, updates the title and keeps the hash route in the URL', () => {
    visit('/#/budget')
    const { result } = renderHook(() => useAudience())

    act(() => result.current[1]('developers'))

    expect(result.current[0]).toBe('developers')
    expect(localStorage.getItem('worth-audience')).toBe('developers')
    expect(document.title).toBe(AUDIENCE_TITLES.developers)
    expect(window.location.search).toBe('?for=developers')
    expect(window.location.hash).toBe('#/budget')
  })

  it('gives the page title back when the landing page goes away', () => {
    const { unmount } = renderHook(() => useAudience())
    unmount()
    expect(document.title).toBe('Finance Tracking')
  })
})
