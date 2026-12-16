'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { isDenied, messageOf } from '@/lib/process/errors'

export interface LoadState<T> {
  data: T | null
  /** A sentence for a person, or null. A read that fails after one that worked keeps `data`, so a screen can say so and keep what it had. */
  error: string | null
  /** True from the moment a read starts (first or again) until its answer is in. The answer to the read before stays in `data` meanwhile. */
  loading: boolean
  /** The server refused the read for lack of a right (403). Reading again cannot change that, so a screen offers no Retry for it. */
  denied: boolean
  /** How many reads have succeeded. A screen keys a form that was filled in from the data on it, so a fresh read starts the form again. */
  generation: number
  reload: () => void
  /** Puts a value in by hand, for an answer a write just returned, without another read. */
  set: (next: T | ((previous: T | null) => T)) => void
}

interface Settled<T> {
  data: T | null
  error: string | null
  denied: boolean
  generation: number
  ticket: string
}

/**
 * One read of the Process builder API, with its loading and error states.
 *
 * `key` names what is being read (a filter set, an id): when it changes the read runs again. The loader is held in a ref and is not a dependency, so an inline arrow does not
 * start a read on every render. `loading` is worked out from which read has been answered, so it is true in the same render that asks for a new one, never a render late.
 */
export function useLoad<T>(load: () => Promise<T>, failure: string, key = ''): LoadState<T> {
  const [settled, setSettled] = useState<Settled<T>>({ data: null, error: null, denied: false, generation: 0, ticket: '' })
  const [token, setToken] = useState(0)
  const loader = useRef(load)
  const ticket = `${key}#${token}`

  useEffect(() => {
    loader.current = load
  })

  useEffect(() => {
    let cancelled = false

    loader.current()
      .then((answer) => {
        if (!cancelled) setSettled((previous) => ({ data: answer, error: null, denied: false, generation: previous.generation + 1, ticket }))
      })
      .catch((cause: unknown) => {
        if (!cancelled) setSettled((previous) => ({ ...previous, error: messageOf(cause, failure), denied: isDenied(cause), ticket }))
      })

    return () => {
      cancelled = true
    }
  }, [ticket, failure])

  const reload = useCallback(() => setToken((value) => value + 1), [])

  const set = useCallback((next: T | ((previous: T | null) => T)) => {
    setSettled((previous) => ({ ...previous, data: typeof next === 'function' ? (next as (value: T | null) => T)(previous.data) : next, error: null }))
  }, [])

  return { data: settled.data, error: settled.error, loading: settled.ticket !== ticket, denied: settled.denied, generation: settled.generation, reload, set }
}
