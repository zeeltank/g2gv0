'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { scheduleService, type DepartmentDefault } from '@/services/hrms/schedules'

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

/**
 * The shift a new hire in each department starts on: GET and PUT /attendance/admin/department-defaults.
 *
 * Saving a default rewrites NOBODY. It is read when somebody is hired. Putting the people who are already
 * in a department on a shift is the assign dialog's department option, with its preview.
 *
 * The list is also the departments of the organisation with their head counts, so the filters of the
 * Schedules tab use it for their department choice and need no second request.
 */
export function useDepartmentDefaults() {
  const { user, isLoading: authLoading } = useAuth()

  const [rows, setRows] = useState<DepartmentDefault[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [savingId, setSavingId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (authLoading || !user) return
    setIsLoading(true)
    setError(null)
    try {
      const response = await scheduleService.departmentDefaults(getLaravelContext(user))
      setRows(response.data ?? [])
    } catch (caught) {
      setError(toMessage(caught, 'Could not load the department defaults.'))
      setRows([])
    } finally {
      setIsLoading(false)
    }
  }, [authLoading, user])

  useEffect(() => {
    const handle = setTimeout(() => void load(), 0)
    return () => clearTimeout(handle)
  }, [load])

  /** Set a department's default shift, or clear it with null. Returns true only when it landed. */
  const save = useCallback(
    async (departmentId: number, shiftId: number | null): Promise<boolean> => {
      setSavingId(departmentId)
      setError(null)
      setNotice(null)
      try {
        const response = await scheduleService.saveDepartmentDefault(getLaravelContext(user), departmentId, shiftId)
        setNotice(response.message || 'Default saved. People already in the department are not changed.')
        await load()
        return true
      } catch (caught) {
        setError(toMessage(caught, 'Could not save the default.'))
        return false
      } finally {
        setSavingId(null)
      }
    },
    [load, user],
  )

  return { rows, isLoading, savingId, error, notice, setError, setNotice, refresh: load, save }
}
