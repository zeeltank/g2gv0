'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady, type LaravelContext } from '@/lib/laravel-context'
import { roleNeedsService, type Needs, type NeedsResponse } from '@/services/competency/role-needs'

/**
 * "What this role needs" / "What this task needs" (FO6): one read per selected role or task, for the read-only section inside the Role Requirements and Task Competencies panels.
 *
 * Read only, so it has no save and nothing to keep in step: when the panel saves requirements it bumps `refreshKey` and the breakdown is read again.
 * The answer is stored together with the key it was read for, so choosing another role shows the loading state at once instead of the previous role's items
 * (and no state is set in the effect body itself, only when the read comes back).
 */
export interface NeedsState {
  loading: boolean
  error: string | null
  data: Needs | null
  retry: () => void
}

type Settled = { key: string; data: Needs | null; error: string | null }

function useNeeds(
  id: number | null,
  scope: 'role' | 'task',
  fetcher: (context: LaravelContext, id: number) => Promise<NeedsResponse>,
  refreshKey: number,
): NeedsState {
  const { user } = useAuth()
  const [reload, setReload] = useState(0)
  const [settled, setSettled] = useState<Settled | null>(null)
  const key = id === null ? '' : `${scope}:${id}:${refreshKey}:${reload}`

  useEffect(() => {
    if (id === null) return
    const context = getLaravelContext(user)
    if (!isLaravelContextReady(context)) return
    let cancelled = false
    fetcher(context, id)
      .then((res) => {
        if (!cancelled) setSettled({ key, data: res?.data ?? null, error: null })
      })
      .catch((e: unknown) => {
        if (!cancelled) setSettled({ key, data: null, error: e instanceof Error && e.message ? e.message : 'The read failed.' })
      })
    return () => {
      cancelled = true
    }
  }, [user, id, key, fetcher])

  const retry = useCallback(() => setReload((n) => n + 1), [])
  const current = settled && settled.key === key ? settled : null

  return { loading: id !== null && current === null, error: current?.error ?? null, data: current?.data ?? null, retry }
}

/** What the job role with this id needs. Pass null while no role is chosen (nothing is read). */
export function useRoleNeeds(jobroleId: number | null, refreshKey = 0): NeedsState {
  return useNeeds(jobroleId, 'role', roleNeedsService.forRole, refreshKey)
}

/** What the catalogue task with this id needs. Pass null while no task is open (nothing is read). */
export function useTaskNeeds(jobroleTaskId: number | null, refreshKey = 0): NeedsState {
  return useNeeds(jobroleTaskId, 'task', roleNeedsService.forTask, refreshKey)
}
