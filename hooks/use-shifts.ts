'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { shiftService, type Shift } from '@/services/organization/shifts'

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

/**
 * The organisation's shifts: GET /api/shifts.
 *
 * `reload` is what a save, a delete or an assign calls so the counts on each row ("14 people") are the
 * server's, never a number this screen kept in its head.
 */
export function useShifts() {
  const { user, isLoading: authLoading } = useAuth()

  const [shifts, setShifts] = useState<Shift[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (options?: { quiet?: boolean }) => {
    if (authLoading || !user) return
    if (!options?.quiet) setIsLoading(true)
    setError(null)
    try {
      const response = await shiftService.list(getLaravelContext(user))
      setShifts(response?.data ?? [])
    } catch (caught) {
      setError(toMessage(caught, 'Could not load the shifts.'))
      setShifts([])
    } finally {
      setIsLoading(false)
    }
  }, [authLoading, user])

  useEffect(() => {
    const handle = setTimeout(() => void load(), 0)
    return () => clearTimeout(handle)
  }, [load])

  return { shifts, isLoading, error, setError, reload: load }
}
