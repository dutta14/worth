import { FC, useCallback, useEffect, useRef, useState } from 'react'
import { useVault } from '../../app/VaultContext'
import { GET_STARTED_DIALOG } from './content'
import { Inline } from './Inline'

/** The message for a failed folder pick. */
export const folderErrorMessage = (error: unknown): string => {
  const name = (error as { name?: string } | null)?.name
  if (name === 'AbortError') return 'No folder selected. Choose a folder to continue.'
  if (name === 'NotAllowedError') return 'Permission denied. Grant read & write access to use this folder.'
  return 'Could not open that folder. Try another one.'
}

interface Props {
  open: boolean
  onClose: () => void
}

/** The Get Started dialog. Opens on a modal `<dialog>`, so Escape, the backdrop and focus return come from the browser. */
const GetStartedDialog: FC<Props> = ({ open, onClose }) => {
  const { pickFolder, enterDemo } = useVault()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const chooseRef = useRef<HTMLButtonElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      setError('')
      dialog.showModal()
      chooseRef.current?.focus()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  const handlePick = useCallback(async () => {
    setError('')
    setBusy(true)
    try {
      await pickFolder()
    } catch (e) {
      setError(folderErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }, [pickFolder])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="landing-dialog-title"
      onClose={onClose}
      onClick={event => {
        if (event.target === dialogRef.current) dialogRef.current.close()
      }}
    >
      <div className="landing-dlg">
        <button className="landing-close" type="button" aria-label="Close" onClick={() => dialogRef.current?.close()}>
          ×
        </button>
        <div className="landing-icon-chip" aria-hidden="true">
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
          </svg>
        </div>
        <h2 id="landing-dialog-title">{GET_STARTED_DIALOG.title}</h2>
        <p>{GET_STARTED_DIALOG.text}</p>
        <ol>
          {GET_STARTED_DIALOG.steps.map(step => (
            <li key={step}>
              <Inline text={step} />
            </li>
          ))}
        </ol>
        <button
          ref={chooseRef}
          className="landing-btn landing-btn-primary landing-btn-lg"
          type="button"
          onClick={handlePick}
          disabled={busy}
        >
          {busy ? GET_STARTED_DIALOG.choosing : GET_STARTED_DIALOG.choose}
        </button>
        {error && (
          <p className="landing-dlg-error" role="alert">
            {error}
          </p>
        )}
        <button className="landing-link" type="button" onClick={enterDemo}>
          {GET_STARTED_DIALOG.demo}
        </button>
      </div>
    </dialog>
  )
}

export default GetStartedDialog
