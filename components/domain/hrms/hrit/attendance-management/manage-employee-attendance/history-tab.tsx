'use client'

import * as React from 'react'

import type { AttendanceGridEmployee } from '@/services/hrms'
import type { AttendanceAdmin } from './attendance-tab'
import { ChangeHistory } from './change-history'

/**
 * Who changed whose day, from what, and why.
 *
 * The same hook instance as the Attendance tab, because the two hand a person to each other: the
 * panel opened from a grid cell can jump to that day's history, and a row of the history opens that
 * person's month. It loads when the tab opens and again when its Refresh is pressed.
 */
export function HistoryTab({
  admin,
  employees,
  onOpenEmployee,
}: {
  admin: AttendanceAdmin
  employees: AttendanceGridEmployee[]
  onOpenEmployee: (userId: number, day?: string) => void
}) {
  const {
    edits, editsLoading, editsError, editsMeta, editsLoadedAt, loadEdits,
    historyMonth, setHistoryMonth, historyMonthLabel,
    historyUserId, historyDay, clearHistoryFilters,
    liveHistory, setLiveHistory,
  } = admin

  React.useEffect(() => {
    void loadEdits()
  }, [loadEdits])

  return (
    <ChangeHistory
      monthLabel={historyMonthLabel}
      month={historyMonth}
      setMonth={setHistoryMonth}
      rows={edits}
      meta={editsMeta}
      loadedAt={editsLoadedAt}
      isLoading={editsLoading}
      error={editsError}
      onRetry={() => void loadEdits()}
      filteredUserId={historyUserId}
      filteredDay={historyDay}
      filteredName={
        historyUserId !== null
          ? (edits.find((row) => row.user_id === historyUserId)?.employee_name
              ?? employees.find((employee) => employee.user_id === historyUserId)?.name
              ?? null)
          : null
      }
      onClearFilters={clearHistoryFilters}
      live={liveHistory}
      onLiveChange={setLiveHistory}
      onOpenEmployee={onOpenEmployee}
    />
  )
}
