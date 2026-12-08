'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { mayChangeSwitches } from '@/lib/competency/switch-rights'
import {
  groupWeightsService,
  type GroupWeightsData,
  type GroupWeightsPatch,
  type GroupWeightsPreview,
} from '@/services/competency/group-weights'

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

export interface UseGroupWeightsState {
  /** False when the weights cannot be read at all (an older back end, no right, a network error) or the competency taxonomy is not on the database yet: the panel is then simply not shown. */
  available: boolean
  loading: boolean
  data: GroupWeightsData | null
  /** What turning the switch on would change; null when the back end has no preview (the panel leaves the numbers out). */
  preview: GroupWeightsPreview | null
  /** May this person change the weights? The server decides in the end (a 403 is shown as the error); this only keeps a control from being offered to someone who cannot use it. */
  canEdit: boolean
  saving: boolean
  message: string | null
  error: string | null
  save: (patch: GroupWeightsPatch) => Promise<boolean>
}

/**
 * The weight of each competency group and the role-fit switch (FO8).
 *
 * Reading is for everybody who can open the screen; changing is for HR Managers and administrators (not HR Executives: P1, lib/competency/switch-rights.ts), and the server has the last word. If the read fails for ANY reason - or says the groups are not
 * there yet - the panel is hidden and the rest of the screen goes on working. If only the preview fails (an older back end has no such route) the weights show without numbers beside the
 * switch. Nothing here ever turns the switch on by itself: `save` is called by the panel only after its confirm step.
 */
export function useGroupWeights(enabled = true): UseGroupWeightsState {
  const { user } = useAuth()
  const [available, setAvailable] = useState(false)
  const [loading, setLoading] = useState(enabled)
  const [data, setData] = useState<GroupWeightsData | null>(null)
  const [preview, setPreview] = useState<GroupWeightsPreview | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadPreview = useCallback(async () => {
    try {
      const response = await groupWeightsService.preview(getLaravelContext(user))
      setPreview(response.data ?? null)
    } catch {
      // The numbers are supporting information: a failure (or an older back end) must not blank the weights.
      setPreview(null)
    }
  }, [user])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    queueMicrotask(async () => {
      try {
        const response = await groupWeightsService.get(getLaravelContext(user))
        if (cancelled) return
        setData(response.data)
        setAvailable(response.data?.available === true)
        if (response.data?.available === true) await loadPreview()
      } catch {
        if (!cancelled) setAvailable(false)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })
    return () => {
      cancelled = true
    }
  }, [enabled, user, loadPreview])

  const save = useCallback(
    async (patch: GroupWeightsPatch) => {
      setSaving(true)
      setError(null)
      setMessage(null)
      try {
        const response = await groupWeightsService.save(getLaravelContext(user), patch)
        setData(response.data)
        setMessage(response.data.changed && response.data.changed.length === 0 ? 'Nothing changed.' : 'Saved.')
        await loadPreview()
        return true
      } catch (saveError) {
        setError(toMessage(saveError, 'The weights could not be saved.'))
        return false
      } finally {
        setSaving(false)
      }
    },
    [user, loadPreview],
  )

  return { available, loading, data, preview, canEdit: mayChangeSwitches(user?.role), saving, message, error, save }
}
