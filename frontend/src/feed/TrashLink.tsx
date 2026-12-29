import type { Route } from '../router'

export function TrashLink({ navigate }: { navigate: (route: Route) => void }) {
  return (
    <footer className="mt-8 text-center">
      <a
        href="/trash"
        onClick={(e) => {
          e.preventDefault()
          navigate({ page: 'trash' })
        }}
        className="text-sm text-muted-foreground"
      >
        Trash
      </a>
    </footer>
  )
}
