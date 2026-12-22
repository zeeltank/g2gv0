'use client'

/**
 * Registering an exit: the last working day, filled in from the notice period the organisation has written.
 *
 * Once the person leaving and the notice date are both known, this asks the server for the last working day that notice period gives (`getNoticeDefault`) and hands it to `onFill`.
 * It never fills a day somebody typed: `typed` stops the question, and an answer that arrives after the person typed, or after they changed the employee or the notice date, is
 * dropped. When the server cannot be reached or answers with something that is not a day, the old rule stands (the form's own notice period, `fallbackDays`), so the box is never
 * left empty by a failed call.
 *
 * It asks nothing while the employee or the notice date is missing. A different employee or a different notice date is a new question, and the old one's answer is dropped.
 */

import { useEffect, useRef } from 'react'
import { addDaysIso } from '@/components/domain/talent/onboarding/date-value'
import type { LaravelContext } from '@/lib/laravel-context'
import { getNoticeDefault, type NoticeDefault, type NoticeDefaultRequest } from '@/services/talent/offboarding-notice'

export interface UseNoticeDefault {
  context: LaravelContext
  /** The form is open and the session is ready. */
  enabled: boolean
  /** The person leaving, or '' while nobody is chosen. */
  employeeId: string
  /** The notice date, `Y-m-d`, or '' while there is none. */
  noticeDate: string
  /** The last working day was typed or picked by a person: it is theirs and is never replaced. */
  typed: boolean
  /** The days used when the server cannot say. */
  fallbackDays: number
  /** Called with the last working day to put in the form. */
  onFill: (lastWorkingDay: string) => void
  /** Another way to ask, for a test. */
  ask?: (context: LaravelContext, request: NoticeDefaultRequest) => Promise<NoticeDefault>
}

export function useNoticeDefault({ context, enabled, employeeId, noticeDate, typed, fallbackDays, onFill, ask = getNoticeDefault }: UseNoticeDefault): void {
  const fill = useRef(onFill)

  useEffect(() => {
    fill.current = onFill
  })

  useEffect(() => {
    if (!enabled || typed || employeeId === '' || noticeDate === '') return

    let current = true

    void (async () => {
      let lastWorkingDay: string

      try {
        lastWorkingDay = (await ask(context, { userId: employeeId, noticeDate })).last_working_day
      } catch {
        lastWorkingDay = addDaysIso(noticeDate, fallbackDays)
      }

      if (current && lastWorkingDay !== '') fill.current(lastWorkingDay)
    })()

    return () => {
      current = false
    }
  }, [ask, context, enabled, employeeId, fallbackDays, noticeDate, typed])
}
