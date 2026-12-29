import { Trash2 } from 'lucide-react'
import { TrashConfirm } from '../components/TrashConfirm'
import { QUIET_BUTTON_CLASS } from '../components/buttonClass'

export function TrashAction({
  inReader,
  asking,
  onAsk,
  onConfirm,
  onCancel,
}: {
  inReader: boolean
  asking: boolean
  onAsk: () => void
  onConfirm: () => Promise<void>
  onCancel: () => void
}) {
  if (asking) {
    return (
      <div className={inReader ? undefined : 'mt-4'}>
        <TrashConfirm onConfirm={onConfirm} onCancel={onCancel} />
      </div>
    )
  }
  if (!inReader) return null
  return (
    <div className="flex justify-end">
      <button
        type="button"
        onClick={onAsk}
        className={`inline-flex items-center gap-1.5 ${QUIET_BUTTON_CLASS}`}
      >
        <Trash2 aria-hidden="true" className="size-4" />
        Move to Trash
      </button>
    </div>
  )
}
