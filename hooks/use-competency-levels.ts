'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { competencyLevelsService } from '@/services/competency/competency-levels'
import type { CompetencyProficiencyLevel, CompetencyProficiencyLevelInput } from '@/services/competency/library'

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

export interface UseCompetencyLevelsState {
  levels: CompetencyProficiencyLevel[] | null
  loading: boolean
  /** Why the levels could not be read; null while they can. */
  loadError: string | null
  saving: boolean
  message: string | null
  /** Why the last save failed - the server's own sentence (for example the 500-character refusal). */
  error: string | null
  save: (rows: CompetencyProficiencyLevelInput[]) => Promise<boolean>
}

/**
 * One competency's five levels for the drawer's "What each level looks like" section (FO7): read through the existing GET, saved through the existing PUT, read AGAIN after a save so the
 * screen shows what the server stored and not what was typed. A save that is refused leaves what is on screen and says why.
 */
export function useCompetencyLevels(competencyId: number | null): UseCompetencyLevelsState {
  const { user } = useAuth()
  const [levels, setLevels] = useState<CompetencyProficiencyLevel[] | null>(null)
  const [loadedFor, setLoadedFor] = useState<number | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (competencyId === null) return
    let cancelled = false
    queueMicrotask(async () => {
      // a message or a refusal belongs to the competency it was about
      setMessage(null)
      setError(null)
      try {
        const res = await competencyLevelsService.get(getLaravelContext(user), competencyId)
        if (cancelled) return
        setLevels(res.data?.levels ?? [])
        setLoadError(null)
      } catch (e) {
        if (cancelled) return
        setLevels(null)
        setLoadError(toMessage(e, 'The levels could not be loaded.'))
      } finally {
        if (!cancelled) setLoadedFor(competencyId)
      }
    })
    return () => {
      cancelled = true
    }
  }, [competencyId, user])

  const save = useCallback(
    async (rows: CompetencyProficiencyLevelInput[]) => {
      if (competencyId === null) return false
      setSaving(true)
      setMessage(null)
      setError(null)
      try {
        const answer = await competencyLevelsService.save(getLaravelContext(user), competencyId, rows)
        const fresh = await competencyLevelsService.get(getLaravelContext(user), competencyId)
        setLevels(fresh.data?.levels ?? [])
        const written = answer.data?.written ?? 0
        const cleared = answer.data?.cleared ?? 0
        setMessage(written + cleared === 0 ? 'Nothing to save.' : `Saved: ${written} described, ${cleared} cleared.`)
        return true
      } catch (e) {
        setError(toMessage(e, 'The descriptions were not saved.'))
        return false
      } finally {
        setSaving(false)
      }
    },
    [competencyId, user],
  )

  return {
    levels: loadedFor === competencyId ? levels : null,
    loading: competencyId !== null && loadedFor !== competencyId,
    loadError: loadedFor === competencyId ? loadError : null,
    saving,
    message,
    error,
    save,
  }
}
