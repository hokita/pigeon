export function SignOutButton({ onSignOut }: { onSignOut: () => void }) {
  return (
    <button
      type="button"
      onClick={onSignOut}
      className="text-sm text-muted-foreground rounded-box border border-border px-3 py-1"
    >
      Sign out
    </button>
  )
}
