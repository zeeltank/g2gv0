'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { MY_TALENT_SESSION_ENDED, describeMyTalentFailure, myTalentService } from '@/services/talent/me'
import type {
  MyExit,
  MyOnboarding,
  MyResignationPayload,
  MyTalentFailure,
  MyTalentSummary,
} from '@/types/my-talent'

/**
 * The data behind "My Talent", "My onboarding" and "My exit".
 *
 * Same conventions as hooks/use-onboarding.ts - load on mount, reload when `refreshKey` changes, `retry` for the error state, the first request
 * started from a microtask so it never runs inside render - with two differences that come from these screens being about ONE person:
 *
 *  - nothing here sends who the person is (see services/talent/me.ts), so the loaders are module-level functions that never change, which is what keeps the
 *    effect from looping; and
 *  - a failed RELOAD keeps what was already on screen. Completing a task and then failing to refresh the list must not blank the list the person is looking at.
 */

const SESSION_FAILURE: MyTalentFailure = { kind: 'session', message: MY_TALENT_SESSION_ENDED, fields: {} }

export interface MyResource<T> {
  /** `undefined` until the first answer arrives. `null` is an answer: "nothing started" (onboarding) or "no case" (exit). */
  data: T | undefined
  /** There is nothing to show yet: the first request is on its way. */
  loading: boolean
  /** A later request is on its way while the earlier answer stays on screen. */
  refreshing: boolean
  failure: MyTalentFailure | null
  retry: () => void
  /** Puts a known-good answer in place (the reply of a write) without another round trip. */
  replace: (next: T) => void
}

export function useMyResource<T>(load: () => Promise<T>, fallback: string, refreshKey: number, enabled: boolean): MyResource<T> {
  const { user } = useAuth()
  // The sign-in is read from storage once per user change. Without it no request is made: it would only come back 401.
  const ready = useMemo(() => isLaravelContextReady(getLaravelContext(user)), [user])

  const [data, setData] = useState<T | undefined>(undefined)
  const [failure, setFailure] = useState<MyTalentFailure | null>(null)
  const [busy, setBusy] = useState(false)
  // Only the newest request may write: an older answer arriving late must not overwrite a newer one.
  const sequence = useRef(0)

  const fetchNow = useCallback(async () => {
    const mine = ++sequence.current
    setBusy(true)
    setFailure(null)
    try {
      const next = await load()
      if (mine !== sequence.current) return
      setData(next)
    } catch (loadError) {
      if (mine !== sequence.current) return
      setFailure(describeMyTalentFailure(loadError, fallback))
    } finally {
      if (mine === sequence.current) setBusy(false)
    }
  }, [load, fallback])

  useEffect(() => {
    if (!enabled || !ready) return
    queueMicrotask(() => {
      void fetchNow()
    })
  }, [enabled, ready, fetchNow, refreshKey])

  const replace = useCallback((next: T) => {
    sequence.current += 1
    setData(next)
    setFailure(null)
    setBusy(false)
  }, [])

  const sessionEnded = enabled && !ready
  const shownFailure = sessionEnded ? SESSION_FAILURE : failure

  return {
    data,
    loading: enabled && !sessionEnded && data === undefined && failure === null,
    refreshing: busy && data !== undefined,
    failure: shownFailure,
    retry: fetchNow,
    replace,
  }
}

const loadSummary = () => myTalentService.getSummary()
const loadOnboarding = () => myTalentService.getOnboarding()
const loadExit = () => myTalentService.getExit()

/** GET /me/talent/summary. */
export function useMySummary(refreshKey = 0, enabled = true) {
  return useMyResource<MyTalentSummary>(loadSummary, 'Your talent summary could not be loaded.', refreshKey, enabled)
}

/** GET /me/talent/onboarding. `data === null` once loaded means HR has not started this person's onboarding. */
export function useMyOnboarding(refreshKey = 0, enabled = true) {
  return useMyResource<MyOnboarding | null>(loadOnboarding, 'Your onboarding could not be loaded.', refreshKey, enabled)
}

/** GET /me/talent/exit. `data === null` once loaded means the person has no active or recent case. */
export function useMyExit(refreshKey = 0, enabled = true) {
  return useMyResource<MyExit | null>(loadExit, 'Your exit details could not be loaded.', refreshKey, enabled)
}

/* ------------------------------------------------------------------ *
 * The three writes
 * ------------------------------------------------------------------ */

export interface MyActionResult<T = undefined> {
  ok: boolean
  /** A sentence to show, for success and failure alike. */
  message: string
  /** Set when `ok` is false: what kind of failure, and which fields it was about. */
  failure?: MyTalentFailure
  data?: T
}

export function useMyTalentActions() {
  const [saving, setSaving] = useState(false)
  // A second press while the first request is still out must not send a second request.
  const inFlight = useRef(false)

  const run = useCallback(async function run<T>(operation: () => Promise<T>, success: string, fallback: string): Promise<MyActionResult<T>> {
    if (inFlight.current) return { ok: false, message: 'Please wait, the last request is still being sent.' }
    inFlight.current = true
    setSaving(true)
    try {
      const data = await operation()
      return { ok: true, message: success, data }
    } catch (error) {
      const failure = describeMyTalentFailure(error, fallback)
      return { ok: false, message: failure.message, failure }
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }, [])

  /** Completes one of the person's OWN onboarding tasks. */
  const completeTask = useCallback(
    (taskId: number) => run(() => myTalentService.completeTask(taskId), 'Task marked complete.', 'That task could not be completed. Try again.'),
    [run],
  )

  /** Opens the person's own resignation. `data` is the case as the server now holds it. */
  const resign = useCallback(
    (payload: MyResignationPayload) =>
      run(() => myTalentService.resign(payload), 'Your resignation has been submitted.', 'Your resignation could not be submitted. Try again.'),
    [run],
  )

  /** Withdraws the person's own resignation. `data` is the case as the server now holds it (or null). */
  const withdraw = useCallback(
    () => run(() => myTalentService.withdraw(), 'Your resignation has been withdrawn.', 'Your resignation could not be withdrawn. Try again.'),
    [run],
  )

  return { saving, completeTask, resign, withdraw }
}
