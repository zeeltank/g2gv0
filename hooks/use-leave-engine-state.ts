'use client'

/**
 * Is the organisation's leave policy turned on? The leave configuration screens ask once when they open (and again after a refused save: someone may have turned it on while
 * the screen was open).
 *
 * Returns `{ on, from, loading, error, reload }`. An error means "not on": the server refuses a save the policy owns by itself (HTTP 409), so a read that failed can never let a
 * wrong save through, and a screen that could not ask behaves exactly as it always did. While a first answer is on its way `on` is false; while a later one is on its way the
 * earlier answer stays, so controls do not blink.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { ENGINE_NOT_ON, getLeaveEngineState, type LeaveEngineState } from '@/services/hrms/leave-engine-state'

export interface LeaveEngineStateResult extends LeaveEngineState {
  loading: boolean
  error: string | null
  /** Asks again. */
  reload: () => void
}

interface Settled {
  attempt: number
  state: LeaveEngineState
  error: string | null
}

export function useLeaveEngineState(read: (signal: AbortSignal) => Promise<LeaveEngineState> = getLeaveEngineState): LeaveEngineStateResult {
  const [attempt, setAttempt] = useState(0)
  const [settled, setSettled] = useState<Settled | null>(null)
  const readRef = useRef(read)

  useEffect(() => {
    readRef.current = read
  })

  useEffect(() => {
    const controller = new AbortController()

    Promise.resolve()
      .then(() => readRef.current(controller.signal))
      .then(
        (state) => {
          if (!controller.signal.aborted) setSettled({ attempt, state, error: null })
        },
        (cause: unknown) => {
          if (controller.signal.aborted || (cause instanceof Error && cause.name === 'AbortError')) return
          setSettled({ attempt, state: ENGINE_NOT_ON, error: cause instanceof Error && cause.message ? cause.message : 'The leave settings could not be read.' })
        },
      )

    return () => controller.abort()
  }, [attempt])

  const reload = useCallback(() => setAttempt((count) => count + 1), [])
  const state = settled?.state ?? ENGINE_NOT_ON

  return { on: state.on, from: state.from, loading: settled === null || settled.attempt !== attempt, error: settled?.error ?? null, reload }
}
