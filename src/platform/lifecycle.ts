/** Page lifecycle signals (design 3.1 platform ports). */
export interface Lifecycle {
  /** Fires when the page is hidden or being unloaded. Returns an unsubscribe. */
  onHide(cb: () => void): () => void
  /** Fires when the page becomes visible or the window regains focus. Returns an unsubscribe. */
  onShow(cb: () => void): () => void
  /**
   * Fires when the page is about to unload. The callback returns true when the user should be asked to confirm
   * leaving. Returns an unsubscribe.
   */
  onBeforeUnload(shouldConfirm: () => boolean): () => void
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
  onBeforeUnload(shouldConfirm) {
    const onUnload = (event: BeforeUnloadEvent): void => {
      if (!shouldConfirm()) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  },
})
