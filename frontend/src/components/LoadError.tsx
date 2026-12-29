import { BUTTON_CLASS } from './buttonClass'

export function LoadError({
  message,
  onRetry,
  className,
}: {
  message: string
  onRetry: () => void
  className?: string
}) {
  return (
    <div role="alert" className={className}>
      <p>{message}</p>
      <button type="button" onClick={onRetry} className={BUTTON_CLASS}>
        Retry
      </button>
    </div>
  )
}
