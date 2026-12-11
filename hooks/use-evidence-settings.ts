'use client'

import { useEffect, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { evidenceSettingsService, type EvidenceSettings } from '@/services/competency/evidence-settings'

const DEFAULTS: EvidenceSettings = {
  evidence_mode: 'automatic',
  assessment_level_basis: 'course_level',
  max_auto_level: 4,
  task_moves_level: true,
  task_min_verified: 3,
  task_window_days: 180,
}

export function useEvidenceSettings(enabled = true) {
  const { user } = useAuth()
  const [available, setAvailable] = useState(false)
  const [loading, setLoading] = useState(enabled)
  const [settings, setSettings] = useState(DEFAULTS)
  const [canEdit, setCanEdit] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    queueMicrotask(async () => {
      try {
        const response = await evidenceSettingsService.get(getLaravelContext(user))
        if (cancelled) return
        setSettings({ ...DEFAULTS, ...response.data.settings })
        setCanEdit(Boolean(response.data.can_edit))
        setAvailable(true)
      } catch {
        if (!cancelled) setAvailable(false)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })
    return () => { cancelled = true }
  }, [enabled, user])

  const save = async (patch: Partial<EvidenceSettings>) => {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const response = await evidenceSettingsService.save(getLaravelContext(user), patch)
      setSettings({ ...DEFAULTS, ...response.data.settings })
      setCanEdit(Boolean(response.data.can_edit))
      setMessage(response.message || 'Saved.')
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Evidence settings could not be saved.')
      return false
    } finally {
      setSaving(false)
    }
  }

  return { available, loading, settings, canEdit, saving, message, error, save }
}
