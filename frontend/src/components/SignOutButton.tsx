import { QUIET_BUTTON_CLASS } from './buttonClass'

export function SignOutButton({ onSignOut }: { onSignOut: () => void }) {
  return (
    <button type="button" onClick={onSignOut} className={QUIET_BUTTON_CLASS}>
      Sign out
    </button>
  )
}
