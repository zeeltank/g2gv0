'use client'

/**
 * One read of something from the server, in the three states a screen draws: still loading, loaded, or failed with the reason.
 *
 *   const { state, reload, refreshing } = useLoaded(`contacts-${id}`, () => service.list(ctx, id))
 *
 * What the screen sees is worked out from what was last answered and for WHICH key, never copied into state by an effect: a new key (another person) shows "loading" at once
 * and can never show the last person's list for a moment. `reload()` reads again WITHOUT going back to "loading": the list that is already on screen stays until the new answer
 * arrives (`refreshing` is true meanwhile), so adding or removing a row does not flash the whole list away. The loader is read through a ref, so a caller that builds it inline
 * cannot start a loop.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

export type Loaded<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'failed'; cause: unknown }

type Answered<T> = { key: string; token: string; state: Exclude<Loaded<T>, { status: 'loading' }> }

const LOADING: Loaded<never> = { status: 'loading' }

export function useLoaded<T>(key: string, load: () => Promise<T>): { state: Loaded<T>; reload: () => void; refreshing: boolean } {
  const [attempt, setAttempt] = useState(0)
  const [answered, setAnswered] = useState<Answered<T> | null>(null)
  const loader = useRef(load)

  useEffect(() => {
    loader.current = load
  })

  const token = `${key}#${attempt}`

  useEffect(() => {
    let live = true
    loader.current().then(
      (value) => { if (live) setAnswered({ key, token, state: { status: 'ready', value } }) },
      (cause: unknown) => { if (live) setAnswered({ key, token, state: { status: 'failed', cause } }) },
    )
    return () => { live = false }
  }, [key, token])

  const current = answered !== null && answered.key === key ? answered : null
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  // A list that is on screen stays while it is read again; a failure that is being retried goes back to "loading" so it does not keep saying it failed.
  const stale = current !== null && current.token !== token
  const shown: Loaded<T> = current === null || (stale && current.state.status === 'failed') ? LOADING : current.state

  return { state: shown, reload, refreshing: stale }
}
