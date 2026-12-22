'use client'

import { useEffect, useRef, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { hasWorkingDay, normaliseWeek } from '@/lib/hrms/shift-schedule'
import { shiftService, type ComplianceWarning, type ShiftDay } from '@/services/organization/shifts'

/**
 * Live compliance hints for a week that is being edited: POST /shifts/check, a moment after the last change.
 *
 * It only ever WARNS. A failed check (an older server with no such route, a dropped connection) leaves
 * the editor exactly as usable as before and says nothing: a hint that cannot be worked out is not a
 * reason to put an error over somebody's work.
 *
 * Only the newest answer may land (a quick run of edits must not end on an older week's hints), and a
 * week with no worked day with both times is not asked about at all.
 */
export function useShiftCheck(week: ReadonlyArray<ShiftDay>, breakMinutes: number, enabled = true) {
  const { user } = useAuth()

  const [warnings, setWarnings] = useState<ComplianceWarning[]>([])
  const [checking, setChecking] = useState(false)
  /** True once the server has answered for the week on screen, so "no hints" can be told apart from "could not check". */
  const [checked, setChecked] = useState(false)
  const seq = useRef(0)

  useEffect(() => {
    if (!enabled || !user) return

    const days = normaliseWeek(week)
    const askable = hasWorkingDay(days) && days.every((day) => !day.is_working || (day.in_time && day.out_time))
    const mine = seq.current + 1
    seq.current = mine

    const handle = setTimeout(async () => {
      if (!askable) {
        setWarnings([])
        setChecked(false)
        setChecking(false)
        return
      }
      setChecking(true)
      try {
        const response = await shiftService.check(getLaravelContext(user), { days, break_minutes: breakMinutes })
        if (mine === seq.current) {
          setWarnings(response.data?.warnings ?? [])
          setChecked(true)
        }
      } catch {
        if (mine === seq.current) {
          setWarnings([])
          setChecked(false)
        }
      } finally {
        if (mine === seq.current) setChecking(false)
      }
    }, 450)

    return () => clearTimeout(handle)
  }, [week, breakMinutes, enabled, user])

  return { warnings, checking, checked }
}
