'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { mayChangeSwitches } from '@/lib/competency/switch-rights'
import {
  engineSettingsService,
  type EnginePreview,
  type EngineSettings,
} from '@/services/competency/engine-settings'

const ALL_OFF: EngineSettings = { no_target_is_not_met: false, self_rating_is_unverified: false, stale_after_days: 0 }

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

export interface UseEngineSettingsState {
  /** False when the settings cannot be read at all (an older back end, no right, a network error): the panel is then simply not shown. */
  available: boolean
  loading: boolean
  settings: EngineSettings
  /** The numbers each switch would change; null when the back end has no preview (the panel leaves them out). */
  preview: EnginePreview | null
  /** May this person change the switches? The server decides in the end (a 403 is shown as the error); this only keeps a button from being offered to someone who cannot use it. */
  canEdit: boolean
  saving: boolean
  message: string | null
  error: string | null
  save: (patch: Partial<EngineSettings>) => Promise<boolean>
  previewDays: (days: number) => Promise<void>
}

/**
 * The three capability-engine switches and their preview (FO1d).
 *
 * Reading is for everybody who can open the screen; changing is for HR Managers and administrators (not HR Executives: P1, lib/competency/switch-rights.ts), and the server has the last word. If the settings read fails for ANY reason the panel is hidden and
 * the rest of the screen goes on working. If only the preview fails (an older back end has no such route) the switches show without numbers. Nothing here ever turns a switch on by itself:
 * `save` is called by the panel only after its confirm step.
 */
export function useEngineSettings(enabled = true): UseEngineSettingsState {
  const { user } = useAuth()
  const [available, setAvailable] = useState(false)
  const [loading, setLoading] = useState(enabled)
  const [settings, setSettings] = useState<EngineSettings>(ALL_OFF)
  const [preview, setPreview] = useState<EnginePreview | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadPreview = useCallback(
    async (days?: number) => {
      try {
        const response = await engineSettingsService.preview(getLaravelContext(user), days)
        setPreview(response.data ?? null)
      } catch {
        // The numbers are supporting information: a failure (or an older back end) must not blank the switches.
        setPreview(null)
      }
    },
    [user],
  )

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    queueMicrotask(async () => {
      try {
        const response = await engineSettingsService.get(getLaravelContext(user))
        if (cancelled) return
        setSettings({ ...ALL_OFF, ...response.data.settings })
        setAvailable(true)
        await loadPreview(response.data.settings?.stale_after_days || undefined)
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
    async (patch: Partial<EngineSettings>) => {
      setSaving(true)
      setError(null)
      setMessage(null)
      try {
        const response = await engineSettingsService.save(getLaravelContext(user), patch)
        setSettings({ ...ALL_OFF, ...response.data.settings })
        setMessage(response.data.changed && response.data.changed.length === 0 ? 'Nothing changed.' : 'Saved.')
        await loadPreview(response.data.settings?.stale_after_days || undefined)
        return true
      } catch (saveError) {
        setError(toMessage(saveError, 'The switches could not be saved.'))
        return false
      } finally {
        setSaving(false)
      }
    },
    [user, loadPreview],
  )

  return {
    available,
    loading,
    settings,
    preview,
    canEdit: mayChangeSwitches(user?.role),
    saving,
    message,
    error,
    save,
    previewDays: (days) => loadPreview(days),
  }
}
