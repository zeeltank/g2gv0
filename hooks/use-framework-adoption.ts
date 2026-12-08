'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { isAdoptionUnavailable, offersAdoption, type AdoptionPreview, type AdoptionResult } from '@/lib/competency/framework-adoption'
import { competencyStudioService } from '@/services/competency/studio'
import { isHrAdmin } from '@/types/role'

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

/**
 * Whether "Use for a role" is offered at all (FO9).
 *
 * Only HR and administrators ever see it (the server has the last word: a person without the add right gets a named 403 from the preview). It must also keep working against an older back
 * end, which has no adoption routes: the first time the Structure tab is shown to such a person, ONE preview is asked for with a framework and a role that exist (a framework's own role if it has
 * one), which on a back end that has the routes is a normal 200. A 404 that is not the server's own "not found" sentence means no routes, and the action is then simply absent. Any other answer
 * keeps it. Nobody else makes this call, and it is not repeated once it has been answered.
 */
export function useAdoptionOffered(probe: { frameworkId: number; roleId: number } | null): boolean {
  const { user } = useAuth()
  const hrOrAdmin = isHrAdmin(user?.role)
  const [available, setAvailable] = useState<boolean | null>(null)

  const frameworkId = probe?.frameworkId ?? null
  const roleId = probe?.roleId ?? null

  useEffect(() => {
    if (!hrOrAdmin || available !== null || frameworkId === null || roleId === null) return
    const context = getLaravelContext(user)
    if (!isLaravelContextReady(context)) return
    let cancelled = false
    queueMicrotask(async () => {
      try {
        await competencyStudioService.getAdoptionPreview(context, frameworkId, roleId)
        if (!cancelled) setAvailable(true)
      } catch (error) {
        if (!cancelled) setAvailable(isAdoptionUnavailable(error) ? false : true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [hrOrAdmin, available, user, frameworkId, roleId])

  return offersAdoption(hrOrAdmin, available)
}

export interface UseFrameworkAdoptionState {
  loading: boolean
  preview: AdoptionPreview | null
  error: string | null
  applying: boolean
  applyError: string | null
  result: AdoptionResult | null
  /** Read what adopting would do. A late answer for an earlier choice is dropped, so the table always belongs to the role in the picker. */
  load: (frameworkId: number, roleId: number) => Promise<void>
  /** Add exactly these members. Resolves true when the server accepted the call. */
  apply: (frameworkId: number, roleId: number, competencyIds: number[]) => Promise<boolean>
  reset: () => void
}

/** One adoption in progress: the preview for the chosen role, then the apply and what it added. Nothing is written until `apply` is called by the dialog's confirm button. */
export function useFrameworkAdoption(): UseFrameworkAdoptionState {
  const { user } = useAuth()
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<AdoptionPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)
  const [applyError, setApplyError] = useState<string | null>(null)
  const [result, setResult] = useState<AdoptionResult | null>(null)
  const turn = useRef(0)

  const load = useCallback(
    async (frameworkId: number, roleId: number) => {
      const mine = ++turn.current
      setLoading(true)
      setError(null)
      setPreview(null)
      setApplyError(null)
      setResult(null)
      try {
        const response = await competencyStudioService.getAdoptionPreview(getLaravelContext(user), frameworkId, roleId)
        if (turn.current === mine) setPreview(response.data ?? null)
      } catch (e) {
        if (turn.current === mine) setError(toMessage(e, 'Could not read what this framework would add.'))
      } finally {
        if (turn.current === mine) setLoading(false)
      }
    },
    [user],
  )

  const apply = useCallback(
    async (frameworkId: number, roleId: number, competencyIds: number[]) => {
      setApplying(true)
      setApplyError(null)
      try {
        const response = await competencyStudioService.adoptFramework(getLaravelContext(user), frameworkId, roleId, competencyIds)
        setResult(response.data ?? null)
        return true
      } catch (e) {
        setApplyError(toMessage(e, 'Nothing was added. Try again.'))
        return false
      } finally {
        setApplying(false)
      }
    },
    [user],
  )

  const reset = useCallback(() => {
    turn.current++
    setLoading(false)
    setPreview(null)
    setError(null)
    setApplying(false)
    setApplyError(null)
    setResult(null)
  }, [])

  return { loading, preview, error, applying, applyError, result, load, apply, reset }
}
