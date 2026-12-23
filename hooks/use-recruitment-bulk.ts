'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import {
  describeBulkFailure,
  recruitmentBulkService,
  type BulkChange,
  type BulkFailure,
  type BulkRecruiter,
  type BulkTag,
  type EmailOutcome,
} from '@/services/talent/recruitment-bulk'

/**
 * The data and the three actions behind the bulk bar on Talent > Recruitment > Candidates.
 *
 * Same conventions as hooks/use-offer-templates.ts: a list loads on mount, `retry` asks again from the error state, the first request starts from a microtask so
 * it never runs inside render, and only the newest answer may write. The lists are asked only while `enabled` is true, so a dialog that refuses a selection
 * before it begins (too many candidates) asks the server for nothing.
 *
 * The three actions share one shape: `run` does it, `busy` is true while it is on its way, `failure` says why it did not work, `result` holds what the server
 * answered. A SECOND PRESS WHILE THE FIRST IS ON ITS WAY DOES NOTHING: the guard is a ref, set before the first request starts, because `busy` is state and a
 * double click lands before React has drawn the disabled button.
 */

export interface BulkResource<T> {
  /** `undefined` until the first answer arrives. */
  data: T | undefined
  loading: boolean
  failure: BulkFailure | null
  /** Asks again, from the error state. */
  retry: () => void
}

function useResource<T>(load: () => Promise<T>, fallback: string, enabled: boolean): BulkResource<T> {
  const [data, setData] = useState<T | undefined>(undefined)
  const [failure, setFailure] = useState<BulkFailure | null>(null)
  const sequence = useRef(0)

  const fetchNow = useCallback(async () => {
    const mine = ++sequence.current
    setFailure(null)
    try {
      const next = await load()
      if (mine === sequence.current) setData(next)
    } catch (error) {
      if (mine === sequence.current) setFailure(describeBulkFailure(error, fallback))
    }
  }, [load, fallback])

  useEffect(() => {
    if (!enabled) return
    queueMicrotask(() => {
      void fetchNow()
    })
  }, [enabled, fetchNow])

  return { data, loading: enabled && data === undefined && failure === null, failure, retry: fetchNow }
}

const loadRecruiters = () => recruitmentBulkService.recruiters()
const loadTags = () => recruitmentBulkService.tags()

/** GET /talent/recruiters - the roster the "Assign recruiter" selector offers. */
export function useBulkRecruiters(enabled = true) {
  return useResource<BulkRecruiter[]>(loadRecruiters, 'The list of recruiters could not be loaded.', enabled)
}

/** GET /talent/application-tags - the tags already in use, offered as suggestions. */
export function useApplicationTags(enabled = true) {
  return useResource<BulkTag[]>(loadTags, 'The tags in use could not be loaded.', enabled)
}

export interface BulkRun<TArgs extends unknown[], TResult> {
  busy: boolean
  failure: BulkFailure | null
  result: TResult | null
  /** Does it. Resolves to the answer; to null when it failed; to undefined when a first press was still on its way, so this one did nothing at all. */
  run: (...args: TArgs) => Promise<TResult | null | undefined>
  /** Forgets the last failure (the person changed something, so it no longer applies). */
  clearFailure: () => void
}

function useBulkRun<TArgs extends unknown[], TResult>(
  call: (...args: TArgs) => Promise<TResult>,
  fallback: string,
  /** What a success changes behind the dialog: true makes the Recruitment list ask again, so the new recruiter or tags show. */
  reloadsList: boolean,
): BulkRun<TArgs, TResult> {
  const queryClient = useQueryClient()
  const inFlight = useRef(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<BulkFailure | null>(null)
  const [result, setResult] = useState<TResult | null>(null)

  const run = useCallback(
    async (...args: TArgs) => {
      if (inFlight.current) return undefined
      inFlight.current = true
      setBusy(true)
      setFailure(null)
      try {
        const answer = await call(...args)
        setResult(answer)
        if (reloadsList) void queryClient.invalidateQueries({ queryKey: ['recruitment'] })
        return answer
      } catch (error) {
        setFailure(describeBulkFailure(error, fallback))
        return null
      } finally {
        inFlight.current = false
        setBusy(false)
      }
    },
    [call, fallback, reloadsList, queryClient],
  )

  return { busy, failure, result, run, clearFailure: useCallback(() => setFailure(null), []) }
}

const assignCall = (ids: readonly string[], recruiterId: number | null) => recruitmentBulkService.assignRecruiter(ids, recruiterId)
const tagsCall = (ids: readonly string[], change: { add: readonly string[]; remove: readonly string[] }) => recruitmentBulkService.changeTags(ids, change)
const emailCall = (ids: readonly string[], message: { subject: string; body: string; batchId?: string }) => recruitmentBulkService.sendEmail(ids, message)
const checkCall = async (batchId: string) => ({ outcome: await recruitmentBulkService.emailBatch(batchId) })

/** POST /talent/applications/bulk/recruiter, then the list is asked again. */
export function useAssignRecruiter() {
  return useBulkRun<[readonly string[], number | null], BulkChange>(assignCall, 'The recruiter could not be assigned.', true)
}

/** POST /talent/applications/bulk/tags, then the list is asked again. */
export function useChangeTags() {
  return useBulkRun<[readonly string[], { add: readonly string[]; remove: readonly string[] }], BulkChange>(tagsCall, 'The tags could not be changed.', true)
}

/** POST /talent/applications/bulk/email. The list behind does not change, so it is not asked again. */
export function useSendBulkEmail() {
  return useBulkRun<[readonly string[], { subject: string; body: string; batchId?: string }], EmailOutcome>(emailCall, 'The e-mail could not be sent.', false)
}

/**
 * GET /talent/applications/bulk/email/{batch_id}: what an e-mail has sent so far, for a person whose answer never arrived. `outcome` is null when the server has no record of the batch
 * (so nothing was started: a null answer of `run` itself is a failed check, which `failure` explains).
 */
export function useCheckBulkEmail() {
  return useBulkRun<[string], { outcome: EmailOutcome | null }>(checkCall, 'What was sent could not be checked.', false)
}
