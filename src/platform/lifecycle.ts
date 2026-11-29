/** Page lifecycle signals (design 3.1 platform ports). */
export interface Lifecycle {
  /** Fires when the page is hidden or being unloaded. Returns an unsubscribe. */
  onHide(cb: () => void): () => void
  /** Fires when the page becomes visible or the window regains focus. Returns an unsubscribe. */
  onShow(cb: () => void): () => void
}

export const createWebLifecycle = (): Lifecycle => ({
  onHide(cb) {
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') cb()
    }
    window.addEventListener('pagehide', cb)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', cb)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  },
  onShow(cb) {
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') cb()
    }
    window.addEventListener('focus', cb)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('focus', cb)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  },
})
