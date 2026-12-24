'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { scheduleService, type ScheduleSettings } from '@/services/hrms/schedules'

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

/** What the organisation has chosen until it chooses: the Gujarat pack, no grace. Matches the server's defaults. */
export const DEFAULT_SCHEDULE_SETTINGS: ScheduleSettings = {
  compliance_pack: 'gujarat_shops',
  grace_enabled: false,
  grace_from: null,
}

/**
 * The two organisation switches of the schedule system: GET and PUT /attendance/admin/schedule-settings.
 *
 *   compliance_pack  which set of hints the shift editor shows (it only ever warns)
 *   grace_enabled    whether a shift's grace minutes count towards lateness, from `grace_from`
 *
 * Both are OFF-by-default and pay-neutral. The server refuses a `grace_from` that is not the first day
 * of a month after this one; the refusal is shown in its own words.
 */
export function useScheduleSettings() {
  const { user, isLoading: authLoading } = useAuth()

  const [settings, setSettings] = useState<ScheduleSettings>(DEFAULT_SCHEDULE_SETTINGS)
  const [loaded, setLoaded] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (authLoading || !user) return
    setIsLoading(true)
    setError(null)
    try {
      const response = await scheduleService.settings(getLaravelContext(user))
      setSettings({ ...DEFAULT_SCHEDULE_SETTINGS, ...(response.data ?? {}) })
      setLoaded(true)
    } catch (caught) {
      // Not loaded is not the same as defaults: the panel must not offer a Save over a value it never saw.
      setLoaded(false)
      setError(toMessage(caught, 'Could not load the settings.'))
    } finally {
      setIsLoading(false)
    }
  }, [authLoading, user])

  useEffect(() => {
    const handle = setTimeout(() => void load(), 0)
    return () => clearTimeout(handle)
  }, [load])

  const save = useCallback(
    async (next: ScheduleSettings): Promise<boolean> => {
      setIsSaving(true)
      setError(null)
      setNotice(null)
      try {
        const response = await scheduleService.saveSettings(getLaravelContext(user), next)
        setSettings({ ...DEFAULT_SCHEDULE_SETTINGS, ...(response.data ?? next) })
        setNotice(response.message || 'Settings saved.')
        return true
      } catch (caught) {
        setError(toMessage(caught, 'Could not save the settings.'))
        return false
      } finally {
        setIsSaving(false)
      }
    },
    [user],
  )

  return { settings, loaded, isLoading, isSaving, error, notice, setError, setNotice, refresh: load, save }
}
