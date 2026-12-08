'use client'

import { useEffect, useState } from 'react'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { expiryWindowDays } from '@/lib/competency/expiry-window'
import type { Load } from '@/lib/competency/my-capability-view'
import { aiAssessmentService, type MyTestResult } from '@/services/competency/ai-assessment'
import { employeeProfileService, type EmployeeDevelopmentPlan } from '@/services/competency/employee-profiles'
import { myCertificationsService, type MyCertificationItem } from '@/services/competency/my-certifications'

/**
 * THE THREE "COMING UP" READS ON MY CAPABILITY (DA3, 5 Dec 2026): the next assessment, certificates that expire inside the one 90-day window, and the person's development plan.
 *
 * THREE SEPARATE LOADS, ON PURPOSE. Each has its own request and its own `.catch`, so a failure in one is its own state and leaves the other two and the rest of the page alone. They share
 * nothing but the moment they start; none waits for another.
 *
 * NONE OF THEM CAN BE POINTED AT A COLLEAGUE:
 *   - /competency/ai-assessment/mine and /competency/my-certifications take no subject at all (the server resolves the caller from the token);
 *   - the plan list takes an id, so the id is the caller's own, read from the same login context the page uses, and the server refuses any other id for an employee (QF22).
 * Read-only: nothing here writes.
 */
export interface ComingUp {
  assessment: Load<MyTestResult>
  certificates: Load<{ items: MyCertificationItem[]; windowDays: number }>
  plan: Load<EmployeeDevelopmentPlan[]>
}

const message = (e: unknown) => (e instanceof Error && e.message ? e.message : 'The request failed.')

export function useMyCapabilityComingUp(): ComingUp {
  const [assessment, setAssessment] = useState<ComingUp['assessment']>({ status: 'loading' })
  const [certificates, setCertificates] = useState<ComingUp['certificates']>({ status: 'loading' })
  const [plan, setPlan] = useState<ComingUp['plan']>({ status: 'loading' })

  useEffect(() => {
    const context = getLaravelContext()
    let cancelled = false
    if (!isLaravelContextReady(context)) {
      // Deferred out of the effect body (react-hooks/set-state-in-effect), as the self-rating panel's load is.
      queueMicrotask(() => {
        if (cancelled) return
        const failed = { status: 'error' as const, message: 'You are not signed in.' }
        setAssessment(failed)
        setCertificates(failed)
        setPlan(failed)
      })
      return () => {
        cancelled = true
      }
    }

    const run = <T,>(read: () => Promise<T>, set: (next: Load<T>) => void) => {
      read()
        .then((data) => {
          if (!cancelled) set({ status: 'ready', data })
        })
        .catch((e: unknown) => {
          if (!cancelled) set({ status: 'error', message: message(e) })
        })
    }

    run(() => aiAssessmentService.mine(context), setAssessment)
    run(
      () => myCertificationsService.list(context).then((res) => ({ items: res.data ?? [], windowDays: expiryWindowDays(res.meta?.window_days) })),
      setCertificates,
    )
    run(() => employeeProfileService.getDevelopmentPlans(context, String(context.userId)).then((res) => res.data ?? []), setPlan)

    return () => {
      cancelled = true
    }
  }, [])

  return { assessment, certificates, plan }
}
