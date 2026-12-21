'use client'

/**
 * One request for an employee Talent screen: it loads, it can fail, and it can be asked again.
 *
 * `loading` is DERIVED (nothing has answered for this person and this attempt yet), never set from inside the effect, so a retry shows the skeleton again and
 * an answer that arrives after the person left is ignored. The signed-in person's id travels with the request (`me`) because the screens drop any row that is not
 * theirs. A session with no user id fails here, in words, instead of asking the server a question nobody can answer.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, type LaravelContext } from '@/lib/laravel-context'

export interface MyLoad<T> {
  data: T | null
  loading: boolean
  error: string | null
  retry: () => void
}

export const NO_SESSION_MESSAGE = 'Your session has ended. Please sign in again.'

/** The server's own sentence when it gave one, otherwise a plain one. */
export function failureText(failure: unknown, fallback = 'Something went wrong. Please try again.'): string {
  return failure instanceof Error && failure.message ? failure.message : fallback
}

type Settled<T> = { key: string; data: T | null; error: string | null }

export function useMyLoad<T>(fetcher: (context: LaravelContext, me: number) => Promise<T>): MyLoad<T> {
  const { user } = useAuth()
  const me = Number(getLaravelContext(user).userId)
  const known = Number.isFinite(me) && me > 0

  const latest = useRef({ fetcher, user })
  useEffect(() => {
    latest.current = { fetcher, user }
  })

  const [attempt, setAttempt] = useState(0)
  const [settled, setSettled] = useState<Settled<T> | null>(null)
  const key = `${me}:${attempt}`

  useEffect(() => {
    if (!known) return
    let cancelled = false
    const { fetcher: run, user: current } = latest.current
    const context = getLaravelContext(current)
    run(context, me).then(
      (data) => {
        if (!cancelled) setSettled({ key, data, error: null })
      },
      (failure: unknown) => {
        if (!cancelled) setSettled({ key, data: null, error: failureText(failure) })
      },
    )
    return () => {
      cancelled = true
    }
  }, [known, me, key])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])

  if (!known) return { data: null, loading: false, error: NO_SESSION_MESSAGE, retry }
  if (!settled || settled.key !== key) return { data: null, loading: true, error: null, retry }
  return { data: settled.data, loading: false, error: settled.error, retry }
}
