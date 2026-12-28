import { useState } from 'react'
import { SMALL_BUTTON_CLASS } from './buttonClass'

export function TrashConfirm({
  onConfirm,
  onCancel,
}: {
  onConfirm: () => Promise<void>
  onCancel: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function confirm() {
    setBusy(true)
    setFailed(false)
    try {
      await onConfirm()
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <div
      role="group"
      aria-labelledby="trash-question"
      className="flex flex-wrap items-center gap-2 text-sm"
    >
      <span id="trash-question">Move to Trash?</span>
      <button
        type="button"
        onClick={() => void confirm()}
        disabled={busy}
        className={`font-semibold ${SMALL_BUTTON_CLASS}`}
      >
        Move to Trash
      </button>
      <button type="button" onClick={onCancel} disabled={busy} className={SMALL_BUTTON_CLASS}>
        Cancel
      </button>
      {failed && (
        <p role="alert" className="w-full m-0">
          Couldn&apos;t move this item to Trash.
        </p>
      )}
    </div>
  )
}
