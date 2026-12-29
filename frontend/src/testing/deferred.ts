import { act } from '@testing-library/react'

export function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  let reject: (reason: Error) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

export async function settle(promise: Promise<unknown>) {
  await act(async () => {
    await promise.catch(() => undefined)
  })
}
