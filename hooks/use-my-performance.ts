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
 *
 * The writes an employee makes here are about their own self-review and nothing else: saving it (`useSaveSelfReview`: their rating and their comments on their own review)
 * and handing it to their manager (`useSendSelfReview`: a request with no body at all, so there is nothing of a person or an organisation to put in it).
 */

import { useCallback, useState } from 'react'

import { useMyLoad, type MyLoad } from '@/hooks/use-my-load'
import { ratingOf, sentPatch, type SentReview } from '@/lib/talent/my-self-review'
import { ownApprovedRevisions, ownDecidedBonuses } from '@/lib/talent/my-pay'
import { describeMyTalentFailure } from '@/services/talent/me'
import {
  performanceService,
  type PerfAppraisal,
  type PerfBonus,
  type PerfCompensation,
  type PerfGoal,
  type PerfReview,
  type SelfReviewPayload,
} from '@/services/talent/performance'
import type { MyTalentFailure } from '@/types/my-talent'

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

/** How a save ended: what the server stored, or why it did not take it (in words, and with the sentence for each box it named). */
export type SelfReviewResult = { ok: true; saved: SelfReviewPayload } | { ok: false; failure: MyTalentFailure }

/** What the server stored, read from the row it answered with; what was sent when the answer does not say. */
function storedWords(row: Partial<PerfReview> | null | undefined, sent: SelfReviewPayload): SelfReviewPayload {
  const comments = row?.self_comments
  return {
    self_rating: row && 'self_rating' in row ? ratingOf(row.self_rating) : sent.self_rating,
    self_comments: row && 'self_comments' in row ? (typeof comments === 'string' && comments.trim() !== '' ? comments : null) : sent.self_comments,
  }
}

/**
 * Saving the signed-in person's OWN self-review: one request to the review, with the rating and the comments and nothing else. Which review is the sheet's business; who is
 * writing is the server's, from the token. A refusal is returned, not thrown: the sheet keeps what was typed and says what the server said.
 */
export function useSaveSelfReview() {
  const [saving, setSaving] = useState(false)

  const save = useCallback(async (reviewId: number, words: SelfReviewPayload): Promise<SelfReviewResult> => {
    setSaving(true)
    try {
      const response = await performanceService.saveSelfReview(reviewId, words)
      if (response.status !== 1) return { ok: false, failure: { kind: 'fault', message: refusal(response.message).message, fields: {} } }
      return { ok: true, saved: storedWords(response.data, words) }
    } catch (error) {
      return { ok: false, failure: describeMyTalentFailure(error, 'Your self-review could not be saved. Please try again.') }
    } finally {
      setSaving(false)
    }
  }, [])

  return { save, saving }
}

/** How a send ended: what the row of the review says now, or why the review did not go to the manager (in words). */
export type SendSelfReviewResult = { ok: true; sent: SentReview } | { ok: false; failure: MyTalentFailure }

/**
 * Handing the signed-in person's OWN saved self-review to their manager: one request to the review, with no body. A review that had been sent already answers 200 too (nothing
 * is written), and that is a success: the row is patched with the stage the server says. A refusal is returned, not thrown: the sheet keeps what was typed and says what the
 * server said.
 */
export function useSendSelfReview() {
  const [sending, setSending] = useState(false)

  const send = useCallback(async (reviewId: number): Promise<SendSelfReviewResult> => {
    setSending(true)
    try {
      const response = await performanceService.sendSelfReviewToManager(reviewId)
      if (response.status !== 1) return { ok: false, failure: { kind: 'fault', message: refusal(response.message).message, fields: {} } }
      return { ok: true, sent: sentPatch(response.data) }
    } catch (error) {
      return { ok: false, failure: describeMyTalentFailure(error, 'Your self-review could not be sent. Please try again.') }
    } finally {
      setSending(false)
    }
  }, [])

  return { send, sending }
}
