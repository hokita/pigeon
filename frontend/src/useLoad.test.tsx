import { describe, it, expect } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useLoad } from './useLoad'

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  let reject: (error: unknown) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function queue<T>() {
  const pending: ReturnType<typeof deferred<T>>[] = []
  const load = () => {
    const next = deferred<T>()
    pending.push(next)
    return next.promise
  }
  return { load, pending }
}

describe('useLoad', () => {
  it('starts loading, then is ready with the data', async () => {
    const load = () => Promise.resolve('data')
    const { result } = renderHook(() => useLoad(load))
    expect(result.current.state).toEqual({ status: 'loading' })
    await waitFor(() => expect(result.current.state).toEqual({ status: 'ready', data: 'data' }))
  })

  it('a rejected load gives error with the thrown value', async () => {
    const boom = new Error('boom')
    const load = () => Promise.reject(boom)
    const { result } = renderHook(() => useLoad(load))
    await waitFor(() => expect(result.current.state).toEqual({ status: 'error', error: boom }))
  })

  it('retry goes back to loading and loads again', async () => {
    let calls = 0
    const load = () =>
      ++calls === 1 ? Promise.reject(new Error('first')) : Promise.resolve('second')
    const { result } = renderHook(() => useLoad(load))
    await waitFor(() => expect(result.current.state.status).toBe('error'))
    act(() => result.current.retry())
    expect(result.current.state).toEqual({ status: 'loading' })
    await waitFor(() => expect(result.current.state).toEqual({ status: 'ready', data: 'second' }))
  })

  it('a response that arrives after a newer load is dropped', async () => {
    const { load, pending } = queue<string>()
    const { result } = renderHook(() => useLoad(load))
    let outcome: Promise<string> = Promise.resolve('')
    act(() => {
      outcome = result.current.refresh()
    })
    await act(async () => {
      pending[1].resolve('newer')
      await outcome
    })
    await act(async () => pending[0].resolve('older'))
    expect(result.current.state).toEqual({ status: 'ready', data: 'newer' })
  })

  it('refresh keeps ready data when it fails and returns failed', async () => {
    const { load, pending } = queue<string>()
    const { result } = renderHook(() => useLoad(load))
    await act(async () => pending[0].resolve('kept'))
    let outcome: Promise<string> = Promise.resolve('')
    act(() => {
      outcome = result.current.refresh()
    })
    await act(async () => {
      pending[1].reject(new Error('offline'))
      expect(await outcome).toBe('failed')
    })
    expect(result.current.state).toEqual({ status: 'ready', data: 'kept' })
    expect(result.current.refreshFailed).toBe(true)
  })

  it('a refresh that succeeds clears the refresh failure', async () => {
    const { load, pending } = queue<string>()
    const { result } = renderHook(() => useLoad(load))
    await act(async () => pending[0].resolve('first'))
    act(() => void result.current.refresh())
    await act(async () => pending[1].reject(new Error('offline')))
    act(() => void result.current.refresh())
    await act(async () => pending[2].resolve('second'))
    expect(result.current.refreshFailed).toBe(false)
    expect(result.current.state).toEqual({ status: 'ready', data: 'second' })
  })

  it('extend replaces ready data with what the next load builds from it', async () => {
    const load = () => Promise.resolve(['a'])
    const { result } = renderHook(() => useLoad(load))
    await waitFor(() => expect(result.current.state.status).toBe('ready'))
    await act(async () => {
      expect(await result.current.extend((data) => Promise.resolve([...data, 'b']))).toBe('done')
    })
    expect(result.current.state).toEqual({ status: 'ready', data: ['a', 'b'] })
  })

  it('extend is stale when a newer load started meanwhile', async () => {
    const { load, pending } = queue<string[]>()
    const { result } = renderHook(() => useLoad(load))
    await act(async () => pending[0].resolve(['a']))
    const more = deferred<string[]>()
    let outcome: Promise<string> = Promise.resolve('')
    act(() => {
      outcome = result.current.extend(() => more.promise)
    })
    act(() => void result.current.refresh())
    await act(async () => pending[1].resolve(['fresh']))
    await act(async () => {
      more.resolve(['a', 'old'])
      expect(await outcome).toBe('stale')
    })
    expect(result.current.state).toEqual({ status: 'ready', data: ['fresh'] })
  })

  it('a failed extend gives error', async () => {
    const boom = new Error('boom')
    const load = () => Promise.resolve(['a'])
    const { result } = renderHook(() => useLoad(load))
    await waitFor(() => expect(result.current.state.status).toBe('ready'))
    await act(async () => {
      expect(await result.current.extend(() => Promise.reject(boom))).toBe('failed')
    })
    expect(result.current.state).toEqual({ status: 'error', error: boom })
  })

  it('update changes ready data in place', async () => {
    const load = () => Promise.resolve(['a', 'b'])
    const { result } = renderHook(() => useLoad(load))
    await waitFor(() => expect(result.current.state.status).toBe('ready'))
    act(() => result.current.update((data) => data.filter((x) => x !== 'a')))
    expect(result.current.state).toEqual({ status: 'ready', data: ['b'] })
  })
})
