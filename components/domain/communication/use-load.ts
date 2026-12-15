'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { PlatformApiError, describePlatformError } from '@/lib/platform/client'

export interface LoadState<T> {
  data: T | null
  /** A sentence for a person, or null. A refresh that fails keeps `data`, so the screen can say so and keep what it had. */
  error: string | null
  loading: boolean
  /** The server refused the read because the person lacks the right (403). Reading again cannot change that, so a screen shows no Retry for it. */
  denied: boolean
  /** Reads again. `keepData` is implicit: the old answer stays on screen until the new one lands. */
  reload: () => void
  /** Replaces the loaded answer with one a write just returned, without another read. */
  set: (next: T) => void
}

/**
 * One read of the Communication API, with its loading and error states.
 *
 * `key` names what is being read (a module, a filter set): when it changes the read runs again. The loader itself is held in a ref and is NOT a dependency, so a
 * screen can pass an inline arrow without starting a read on every render; an unmemoised loader in an effect's dependencies would loop for ever.
 */
export function useLoad<T>(load: () => Promise<T>, failure: string, key = ''): LoadState<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [denied, setDenied] = useState(false)
  const [token, setToken] = useState(0)
  const loader = useRef(load)

  useEffect(() => {
    loader.current = load
  })

  useEffect(() => {
    let cancelled = false

    loader.current()
      .then((answer) => {
        if (cancelled) return
        setData(answer)
        setError(null)
        setDenied(false)
        setLoading(false)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setError(describePlatformError(cause, failure))
        setDenied(cause instanceof PlatformApiError && cause.status === 403)
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [token, key, failure])

  const reload = useCallback(() => {
    setLoading(true)
    setToken((value) => value + 1)
  }, [])

  const set = useCallback((next: T) => {
    setData(next)
    setError(null)
  }, [])

  return { data, error, loading, denied, reload, set }
}
