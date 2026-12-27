import type { ReactNode } from 'react'
import { SignOutButton } from './SignOutButton'

export function TopBar({ onSignOut, children }: { onSignOut: () => void; children?: ReactNode }) {
  return (
    <header className="border-b border-border">
      <div className="mx-auto grid max-w-3xl grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-3 px-4 py-3">
        <h1 className="m-0 text-2xl font-bold">pigeon</h1>
        <div className="col-span-3 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
          {children}
        </div>
        <div className="col-start-3 row-start-1 justify-self-end">
          <SignOutButton onSignOut={onSignOut} />
        </div>
      </div>
    </header>
  )
}
