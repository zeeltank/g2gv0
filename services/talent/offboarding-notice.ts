/**
 * Offboarding: the notice period the organisation has written (Master setup, "Probation and notice") for one person on one day.
 *
 * GET /api/offboarding/notice-default?user_id=<the person leaving>&notice_date=<Y-m-d>  ->  { status, data: { notice_days, last_working_day, source } }
 *
 * `user_id` here is the person who is leaving, not the person asking: who is asking, and which organisation, is decided from the token, as on every other offboarding route. The
 * answer is checked before it is trusted: a last working day that is not a day is a failure, and the caller then uses its own fallback.
 */

import { apiClient } from '@/services/core'
import { withLaravelParams, type LaravelContext } from '@/lib/laravel-context'
import type { OffbResponse } from './offboarding'

/** Where the notice period came from: the group whose rule applied (a grade is one of them, since 24 Dec 2026), or the product's own 30 days. */
export type NoticeSource = 'organisation' | 'department' | 'grade' | 'category' | 'employee' | 'default'

export interface NoticeDefault {
  notice_days: number
  last_working_day: string
  source: NoticeSource
}

export interface NoticeDefaultRequest {
  /** The person who is leaving. */
  userId: string | number
  /** The day notice is given, `Y-m-d`. */
  noticeDate: string
}

const SOURCES: readonly NoticeSource[] = ['organisation', 'department', 'grade', 'category', 'employee', 'default']
const DAY = /^\d{4}-\d{2}-\d{2}$/

export async function getNoticeDefault(context: LaravelContext, request: NoticeDefaultRequest): Promise<NoticeDefault> {
  const answer = await apiClient.get<OffbResponse<Partial<NoticeDefault> | null>>(
    '/offboarding/notice-default',
    withLaravelParams(context, { user_id: String(request.userId), notice_date: request.noticeDate }),
  )

  const data = answer?.data
  const lastDay = typeof data?.last_working_day === 'string' ? data.last_working_day.slice(0, 10) : ''

  if (!data || !DAY.test(lastDay)) throw new Error('The notice period could not be read.')

  const days = Number(data.notice_days)

  return {
    notice_days: Number.isInteger(days) && days >= 0 ? days : 0,
    last_working_day: lastDay,
    source: SOURCES.includes(data.source as NoticeSource) ? (data.source as NoticeSource) : 'default',
  }
}
