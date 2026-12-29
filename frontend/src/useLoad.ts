import { useCallback, useEffect, useRef, useState } from 'react'

export type LoadState<T> =
  { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; data: T }

export type LoadOutcome = 'done' | 'failed' | 'stale'

export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<LoadState<T>>({ status: 'loading' })
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const generation = useRef(0)

  useEffect(() => {
    const current = ++generation.current
    load().then(
      (data) => {
        if (current !== generation.current) return
        setState({ status: 'ready', data })
        setRefreshFailed(false)
      },
      (error: unknown) => current === generation.current && setState({ status: 'error', error })
    )
  }, [load, attempt])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  const update = useCallback((change: (data: T) => T) => {
    setState((s) => (s.status === 'ready' ? { status: 'ready', data: change(s.data) } : s))
  }, [])

  async function refresh(): Promise<LoadOutcome> {
    const current = ++generation.current
    try {
      const data = await load()
      if (current !== generation.current) return 'stale'
      setState({ status: 'ready', data })
      setRefreshFailed(false)
      return 'done'
    } catch (error) {
      if (current !== generation.current) return 'stale'
      setRefreshFailed(true)
      setState((s) => (s.status === 'loading' ? { status: 'error', error } : s))
      return 'failed'
    }
  }

  async function extend(next: (data: T) => Promise<T>): Promise<LoadOutcome> {
    if (state.status !== 'ready') return 'stale'
    const current = generation.current
    try {
      const data = await next(state.data)
      if (current !== generation.current) return 'stale'
      setState({ status: 'ready', data })
      return 'done'
    } catch (error) {
      if (current !== generation.current) return 'stale'
      setState({ status: 'error', error })
      return 'failed'
    }
  }

  return { state, refreshFailed, retry, refresh, extend, update }
}
