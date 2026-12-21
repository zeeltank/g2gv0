'use client'

/**
 * The data behind "My performance" and "My compensation": the signed-in person's own reviews, goals, appraisals, pay revisions and bonuses.
 *
 * It reuses `performanceService` as it is. Every read names the signed-in person (`user_id_filter`) and every row that comes back is checked against that
 * person once more before it is returned, because several of these endpoints do not narrow an employee's request on their own: asked without a filter, goals,
 * appraisals, compensation and bonus answer with the whole organisation. A row that is not the caller's is dropped here, so it can never reach a screen.
 *
 * Reviews are narrowed by the server, but their rows still carry fields an employee must not read yet (a calibrated rating, the potential rating). The screen
 * does not draw them; see my-performance.tsx.
 */

import { useMyLoad, type MyLoad } from '@/hooks/use-my-load'
import { ownApprovedRevisions, ownDecidedBonuses } from '@/lib/talent/my-pay'
import {
  performanceService,
  type PerfAppraisal,
  type PerfBonus,
  type PerfCompensation,
  type PerfGoal,
  type PerfReview,
} from '@/services/talent/performance'

/** The largest page the server allows. A person has a handful of each, so one page is the whole list. */
const PER_PAGE = 200

function refusal(message: string | undefined): Error {
  return new Error(message && message.trim() !== '' ? message : 'The server did not accept the request. Please try again.')
}

function checked<T>(response: { status: number; message?: string; data: T }): T {
  if (response.status !== 1 || !Array.isArray(response.data)) throw refusal(response.message)
  return response.data
}

/** The caller's own reviews, the latest cycle first. */
export function useMyReviews(): MyLoad<PerfReview[]> {
  return useMyLoad(async (context, me) => {
    const response = await performanceService.getReviews(context, { user_id_filter: String(me), per_page: PER_PAGE, sort_by: 'due_date', sort_dir: 'desc' })
    return checked(response).filter((row) => Number(row.employee?.id) === me)
  })
}

export function useMyGoals(): MyLoad<PerfGoal[]> {
  return useMyLoad(async (context, me) => {
    const response = await performanceService.getGoals(context, { user_id_filter: String(me), per_page: PER_PAGE })
    return checked(response).filter((row) => Number(row.user_id) === me)
  })
}

export function useMyAppraisals(): MyLoad<PerfAppraisal[]> {
  return useMyLoad(async (context, me) => {
    const response = await performanceService.getAppraisals(context, { user_id_filter: String(me), per_page: PER_PAGE })
    return checked(response).filter((row) => Number(row.user_id) === me)
  })
}

/** The caller's own APPROVED pay revisions, the one that took effect last first: a proposal is never returned (lib/talent/my-pay.ts). */
export function useMyPayRevisions(): MyLoad<PerfCompensation[]> {
  return useMyLoad(async (context, me) => {
    const response = await performanceService.getCompensation(context, { user_id_filter: String(me), per_page: PER_PAGE })
    return ownApprovedRevisions(checked(response), me)
  })
}

/** The caller's own bonuses that are approved or paid, the latest payout first. */
export function useMyBonuses(): MyLoad<PerfBonus[]> {
  return useMyLoad(async (context, me) => {
    const response = await performanceService.getBonus(context, { user_id_filter: String(me), per_page: PER_PAGE })
    return ownDecidedBonuses(checked(response), me)
  })
}
