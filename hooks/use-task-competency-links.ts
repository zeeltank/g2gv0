'use client'

/**
 * The state behind "What finishing this task shows" (Track EV-C, 7 Dec 2026): the view the server holds, a draft the person edits, and four actions - save, undo, add what the duty
 * suggests, and reload.
 *
 * Every action that writes ends by taking the SERVER's answer as the truth, so what the screen shows after a save is what was stored, not what was sent. A failed save keeps the draft
 * (nothing the person typed is lost) and says why. Works against an older server: a 404 or an error on the first load leaves the panel saying it is not available, and nothing else changes.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { addToDraft, isDirty, pendingSuggestions, pickerChoices, removeFromDraft, setDraftLevel, toDraft, toPayload, type DraftLink } from '@/lib/task/competency-links'
import { taskCompetencyLinkService, type TaskCompetencyChoice, type TaskCompetencySuggestion, type TaskCompetencyView } from '@/services/task/competency-links'

export interface TaskCompetencyLinksState {
  loading: boolean
  /** Null until the first answer; stays null (never an empty view) when the server could not be read. */
  view: TaskCompetencyView | null
  draft: DraftLink[]
  dirty: boolean
  saving: boolean
  error: string | null
  choices: TaskCompetencyChoice[]
  suggestions: TaskCompetencySuggestion[]
  add: (choice: TaskCompetencyChoice | TaskCompetencySuggestion) => void
  remove: (competencyId: number) => void
  setLevel: (competencyId: number, level: number | null) => void
  undo: () => void
  save: () => Promise<boolean>
  reload: () => void
}

const messageOf = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback)

export function useTaskCompetencyLinks(taskId: number | null): TaskCompetencyLinksState {
  const { user } = useAuth()
  const [view, setView] = useState<TaskCompetencyView | null>(null)
  const [draft, setDraft] = useState<DraftLink[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const take = useCallback((next: TaskCompetencyView) => {
    setView(next)
    setDraft(toDraft(next))
  }, [])

  useEffect(() => {
    if (!taskId) return
    const context = getLaravelContext(user)
    if (!isLaravelContextReady(context)) return

    let cancelled = false
    queueMicrotask(async () => {
      if (cancelled) return
      setLoading(true)
      setError(null)
      try {
        const next = await taskCompetencyLinkService.get(context, taskId)
        if (!cancelled) take(next)
      } catch (err) {
        if (!cancelled) setError(messageOf(err, 'Could not load what this task shows.'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })

    return () => {
      cancelled = true
    }
  }, [taskId, user, tick, take])

  const save = useCallback(async () => {
    if (!taskId || !view) return false
    const context = getLaravelContext(user)
    if (!isLaravelContextReady(context)) return false

    setSaving(true)
    setError(null)
    try {
      take(await taskCompetencyLinkService.save(context, taskId, toPayload(draft)))
      return true
    } catch (err) {
      setError(messageOf(err, 'The competencies could not be saved.'))
      return false
    } finally {
      setSaving(false)
    }
  }, [taskId, view, user, draft, take])

  const choices = useMemo(() => pickerChoices(view, draft), [view, draft])
  const suggestions = useMemo(() => pendingSuggestions(view, draft), [view, draft])

  return {
    loading,
    view,
    draft,
    dirty: isDirty(view, draft),
    saving,
    error,
    choices,
    suggestions,
    add: (choice) => setDraft((current) => addToDraft(current, choice)),
    remove: (id) => setDraft((current) => removeFromDraft(current, id)),
    setLevel: (id, level) => setDraft((current) => setDraftLevel(current, id, level)),
    undo: () => setDraft(toDraft(view)),
    save,
    reload: () => setTick((n) => n + 1),
  }
}
