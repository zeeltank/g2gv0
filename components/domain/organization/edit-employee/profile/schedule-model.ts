/**
 * What a person is on (a shift, hours of their own, or nothing set), worked out ONCE for the whole drawer. The line under the name in the header and the card on the
 * Attendance tab both read this, so they cannot show two different weeks for one person (the header used to say one shift while the schedule part showed other hours).
 *
 * The roster writer's own answer (`schedule_summary`) wins when the server sent one; otherwise the 21 roster columns on the record and the shift label on the list row say
 * it. Until either has arrived NOTHING is claimed: a drawer whose details could not be read must not tell somebody their schedule is "not set".
 */
import { briefWeek, hasWorkingDay, personSchedule, type PersonSchedule } from '@/lib/hrms/shift-schedule'
import type { ScheduleSummaryData } from '@/services/hrms/schedules'

export type ScheduleSource = {
  schedule_summary?: ScheduleSummaryData | null
  shift_name?: string | null
  monday?: unknown
}

export type ScheduleView = {
  /** The server's summary or the roster columns have arrived. False means "nothing is known yet", which is different from "not set". */
  known: boolean
  schedule: PersonSchedule
  /** The one line for the header ("General · Mon–Fri 09:00–18:00"), or null while nothing is known and the list row has no shift label either. */
  line: string | null
}

export function scheduleOf(source: ScheduleSource): ScheduleView {
  const known = Boolean(source.schedule_summary) || source.monday !== undefined
  const schedule = personSchedule(source.schedule_summary ?? undefined, source as Record<string, unknown>)

  if (!known) return { known, schedule, line: source.shift_name || null }

  const line = schedule.kind === 'shift'
    ? `${schedule.shiftName ?? source.shift_name ?? 'On a shift'} · ${briefWeek(schedule.week)}`
    : schedule.kind === 'custom' && hasWorkingDay(schedule.week)
      ? `Own hours · ${briefWeek(schedule.week)}`
      : 'Schedule not set'

  return { known, schedule, line }
}
