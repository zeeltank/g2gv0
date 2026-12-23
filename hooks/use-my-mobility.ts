'use client'

/**
 * The data behind "Internal jobs" for an employee: the jobs they may apply for, their own applications, their own transfers and promotions, and the one write
 * they may make (applying).
 *
 * It reuses `mobilityService` as it is. Nothing here names another person:
 *   - the jobs are the open ones (`status=Open`), asked for with the largest page the server allows and read to the end;
 *   - the application is sent as the signed-in person: the body carries no `user_id` of anyone else, and the server forces a non-HR caller to apply as themselves;
 *   - applications, transfers and promotions come back scoped to the caller by the server, and are filtered here once more to rows whose owner is the caller.
 *
 * `/mobility/filters` is NOT used: it also returns every employee of the organisation by name, and an employee has no use for that list. The department choices
 * come from the open jobs themselves.
 */

import { useCallback, useState } from 'react'

import { failureText, useMyLoad, type MyLoad } from '@/hooks/use-my-load'
import {
  mobilityService,
  type MobilityApplication,
  type MobilityJob,
  type MobilityPromotion,
  type MobilityTransfer,
} from '@/services/talent/mobility'
import { ApiError } from '@/services/core'

const PAGE_SIZE = '200'
/** Safety stop: 10 pages of 200 is far beyond any internal job board. */
const MAX_PAGES = 10

function refusal(message: string | undefined): Error {
  return new Error(message && message.trim() !== '' ? message : 'The server did not accept the request. Please try again.')
}

/** Every open internal job, read page by page until the server's own total is reached. */
export function useMyOpenJobs(): MyLoad<MobilityJob[]> {
  return useMyLoad(async () => {
    const jobs: MobilityJob[] = []
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const response = await mobilityService.getJobs({ status: 'Open', per_page: PAGE_SIZE, page: String(page), sort_by: 'posted_on', sort_dir: 'desc' })
      if (response.status !== 1 || !Array.isArray(response.data)) throw refusal((response as { message?: string }).message)
      jobs.push(...response.data)
      if (response.data.length === 0 || jobs.length >= (response.total ?? jobs.length)) break
    }
    return jobs.filter((job) => job.status === 'Open')
  })
}

/** The caller's own applications, the latest first. */
export function useMyApplications(): MyLoad<MobilityApplication[]> {
  return useMyLoad(async (_context, me) => {
    const response = await mobilityService.getApplications({ per_page: PAGE_SIZE })
    if (response.status !== 1 || !Array.isArray(response.data)) throw refusal((response as { message?: string }).message)
    return response.data.filter((application) => Number(application.user_id) === me)
  })
}

/** One line of "My career moves": a transfer or a promotion, both the caller's own. */
export type MyCareerMove =
  | { kind: 'transfer'; id: number; day: string; row: MobilityTransfer }
  | { kind: 'promotion'; id: number; day: string; row: MobilityPromotion }

/** The caller's own transfers and promotions, the one that takes effect last first. */
export function useMyCareerMoves(): MyLoad<MyCareerMove[]> {
  return useMyLoad(async (_context, me) => {
    const [transfers, promotions] = await Promise.all([
      mobilityService.getTransfers({ per_page: PAGE_SIZE }),
      mobilityService.getPromotions({ per_page: PAGE_SIZE }),
    ])
    if (transfers.status !== 1 || !Array.isArray(transfers.data)) throw refusal((transfers as { message?: string }).message)
    if (promotions.status !== 1 || !Array.isArray(promotions.data)) throw refusal((promotions as { message?: string }).message)

    const moves: MyCareerMove[] = [
      ...transfers.data
        .filter((row) => Number(row.user_id) === me)
        .map((row): MyCareerMove => ({ kind: 'transfer', id: row.id, day: String(row.effective_date ?? '').slice(0, 10), row })),
      ...promotions.data
        .filter((row) => Number(row.user_id) === me)
        .map((row): MyCareerMove => ({ kind: 'promotion', id: row.id, day: String(row.effective_date ?? '').slice(0, 10), row })),
    ]
    return moves.sort((a, b) => (a.day === b.day ? b.id - a.id : a.day < b.day ? 1 : -1))
  })
}

export interface ApplyOutcome {
  ok: boolean
  message: string
  /** The server said the caller already applied: the screen should show the application, not an error. */
  alreadyApplied: boolean
}

/** Applying for one job as the signed-in person: one request, an optional note, nothing else. */
export function useApplyToJob() {
  const [sending, setSending] = useState(false)

  const apply = useCallback(async (jobId: number, note: string): Promise<ApplyOutcome> => {
    setSending(true)
    try {
      const remarks = note.trim()
      const response = await mobilityService.createApplication({ job_posting_id: jobId, ...(remarks ? { remarks } : {}) })
      if (response.status !== 1) {
        return { ok: false, alreadyApplied: false, message: refusal((response as { message?: string }).message).message }
      }
      return { ok: true, alreadyApplied: false, message: 'Your application has been sent.' }
    } catch (failure) {
      const already = failure instanceof ApiError && failure.status === 400 && /already applied/i.test(failure.message)
      return { ok: false, alreadyApplied: already, message: failureText(failure, 'Your application could not be sent. Please try again.') }
    } finally {
      setSending(false)
    }
  }, [])

  return { apply, sending }
}
