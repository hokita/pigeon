import type { ReactNode } from 'react'
import { SignOutButton } from './SignOutButton'

const BRAND_CLASS = 'm-0 text-2xl font-bold'

export function TopBar({
  onSignOut,
  fullWidth = false,
  brandIsHeading = true,
  children,
}: {
  onSignOut: () => void
  fullWidth?: boolean
  brandIsHeading?: boolean
  children?: ReactNode
}) {
  return (
    <header className="border-b border-border">
      <div
        className={`grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-3 px-4 py-3 ${fullWidth ? '' : 'mx-auto max-w-3xl'}`}
      >
        {brandIsHeading ? (
          <h1 className={BRAND_CLASS}>pigeon</h1>
        ) : (
          <p className={BRAND_CLASS}>pigeon</p>
        )}
        <div
          className={`col-span-3 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1 ${fullWidth ? 'max-w-xl' : ''}`}
        >
          {children}
        </div>
        <div className="col-start-3 row-start-1 justify-self-end">
          <SignOutButton onSignOut={onSignOut} />
        </div>
      </div>
    </header>
  )
}
