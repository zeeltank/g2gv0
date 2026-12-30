'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { getClockHealth, type ClockHealth } from '@/lib/platform/automations'
import { errorInfo } from '@/lib/automation/errors'
import { createPoller, type Poller } from '@/lib/automation/poller'
import { clockOffset, serverNow } from '@/lib/automation/server-clock'

/** Once a minute, and never faster: the clock itself looks once a minute, so a faster answer would only repeat the last one. */
export const CLOCK_POLL_MS = 60_000

export interface ClockState {
  /** `loading` until the server has answered for the first time. Nothing is ever shown as running before that. */
  phase: 'loading' | 'ready' | 'error'
  health: ClockHealth | null
  error: string | null
  /** The session has ended: nothing can be read until the person signs in, so no further look is made. */
  signedOut: boolean
  /** The server answered, and said this person may not look. Retrying will not change that, and it says nothing about the clock. */
  forbidden: boolean
  /**
   * The server's own time when it answered, so "last ran 12 seconds ago" is measured on one clock (the server's) and not against the visitor's computer, which can be minutes
   * out. It is the visitor's clock only when the server did not say (an older server), through lib/automation/server-clock.ts.
   */
  checkedAt: Date | null
}

const FIRST: ClockState = { phase: 'loading', health: null, error: null, signedOut: false, forbidden: false, checkedAt: null }

/**
 * The clock's health, read now and then once a minute while the tab is visible (lib/automation/poller.ts holds the rules).
 *
 * A failed look REPLACES the last good answer instead of sitting under it: "The clock is running" that was true a minute ago and could not be checked since is exactly the
 * claim the strip must not make.
 *
 * The minute is measured on the monotonic clock (`performance.now()`), which only goes forward. The calendar clock (`Date.now()`) can be put back by a person or by the
 * network, and a wait computed from it then lasts an hour.
 */
export function useClockHealth(): ClockState & { retry: () => void } {
  const [state, setState] = useState<ClockState>(FIRST)
  const poller = useRef<Poller | null>(null)

  useEffect(() => {
    let alive = true

    const look = async () => {
      try {
        const health = await getClockHealth()
        if (!alive) return
        const received = Date.now()
        setState({ phase: 'ready', health, error: null, signedOut: false, forbidden: false, checkedAt: serverNow(clockOffset(health.now, received), received) })
      } catch (cause) {
        const info = errorInfo(cause, 'We could not check whether the clock is running.')
        if (!alive) return
        setState({ phase: 'error', health: null, error: info.message, signedOut: info.signedOut, forbidden: info.forbidden && !info.noAnswer, checkedAt: null })
        // Nothing can succeed until the person signs in again, so asking every minute only fills the server's log with refusals.
        if (info.signedOut) poller.current?.stop()
      }
    }

    const made = createPoller(look, CLOCK_POLL_MS, {
      setTimeout: (callback, ms) => window.setTimeout(callback, ms),
      clearTimeout: (handle) => window.clearTimeout(handle as number),
      now: () => performance.now(),
      visible: () => document.visibilityState === 'visible',
    })
    poller.current = made
    const onVisibility = () => made.visibilityChanged()
    document.addEventListener('visibilitychange', onVisibility)
    made.start()

    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onVisibility)
      made.stop()
      poller.current = null
    }
  }, [])

  const retry = useCallback(() => {
    setState(FIRST)
    poller.current?.refresh()
  }, [])

  return { ...state, retry }
}
