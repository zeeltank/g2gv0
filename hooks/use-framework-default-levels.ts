'use client'

import { useCallback, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import {
  changedLevels,
  draftFrom,
  partialLine,
  savedLine,
  type DefaultLevelMember,
  type LevelChange,
  type LevelDraft,
} from '@/lib/competency/framework-default-levels'
import { frameworkDefaultLevelsService } from '@/services/competency/framework-default-levels'
import { isHrAdmin } from '@/types/role'

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

const signatureOf = (members: DefaultLevelMember[]) => members.map((m) => `${m.competency_id}:${m.framework_target ?? ''}`).join('|')

export interface UseFrameworkDefaultLevelsState {
  draft: LevelDraft
  changes: LevelChange[]
  /** May this person change a default level? The server decides in the end (a 403 is shown as the error); this only keeps a control from being offered to someone who cannot use it. */
  canEdit: boolean
  saving: boolean
  message: string | null
  error: string | null
  setLevel: (competencyId: number, level: number | null) => void
  save: () => Promise<void>
  undo: () => void
}

/**
 * The default levels of one framework's members: drafts, the save, the undo (P1).
 *
 * Choosing a level only changes the draft. `save` posts the CHANGED members one by one through the framework's existing items route and stops at the first refusal, keeping that one and the
 * ones after it as drafts and saying how many went through; what the server answered is what is then shown as saved. `onSaved` is called once when at least one default was saved, so the screen
 * that listed the members can read them again. If the list the screen hands in changes (after that reload, or another framework is picked) the controls follow it.
 */
export function useFrameworkDefaultLevels(frameworkId: number, members: DefaultLevelMember[], onSaved?: () => void): UseFrameworkDefaultLevelsState {
  const { user } = useAuth()
  const [saved, setSaved] = useState<LevelDraft>(() => draftFrom(members))
  const [draft, setDraft] = useState<LevelDraft>(() => draftFrom(members))
  // The list follows what the screen hands in: done while rendering, guarded by what it last saw (React's own pattern for state that tracks a prop). ANOTHER framework starts from scratch;
  // the SAME framework read again (after a save) takes the saved levels but keeps what the person has typed and not saved yet - a half-failed save must not lose its drafts.
  const [seenFramework, setSeenFramework] = useState(frameworkId)
  const [seenSignature, setSeenSignature] = useState(() => signatureOf(members))
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const signature = signatureOf(members)
  if (seenFramework !== frameworkId) {
    setSeenFramework(frameworkId)
    setSeenSignature(signature)
    setSaved(draftFrom(members))
    setDraft(draftFrom(members))
    setMessage(null)
    setError(null)
  } else if (seenSignature !== signature) {
    const fresh = draftFrom(members)
    const typed: LevelDraft = {}
    for (const change of changedLevels(draft, saved)) {
      if (change.competency_id in fresh) typed[change.competency_id] = change.level
    }
    setSeenSignature(signature)
    setSaved(fresh)
    setDraft({ ...fresh, ...typed })
  }

  const changes = changedLevels(draft, saved)

  const setLevel = useCallback((competencyId: number, level: number | null) => {
    setDraft((current) => ({ ...current, [competencyId]: level }))
    setMessage(null)
    setError(null)
  }, [])

  const undo = useCallback(() => {
    setDraft(saved)
    setMessage(null)
    setError(null)
  }, [saved])

  const save = useCallback(async () => {
    const todo = changedLevels(draft, saved)
    if (todo.length === 0) return
    setSaving(true)
    setMessage(null)
    setError(null)
    const kept: LevelDraft = {}
    let failure: string | null = null
    for (const change of todo) {
      try {
        const response = await frameworkDefaultLevelsService.save(getLaravelContext(user), frameworkId, change.competency_id, change.level)
        const answered = response.data?.required_proficiency
        kept[change.competency_id] = answered === undefined ? change.level : answered
      } catch (saveError) {
        failure = toMessage(saveError, 'The default level could not be saved.')
        break
      }
    }
    const done = Object.keys(kept).length
    if (done > 0) {
      setSaved((current) => ({ ...current, ...kept }))
      setDraft((current) => ({ ...current, ...kept }))
    }
    if (failure === null) setMessage(savedLine(done))
    else setError(done > 0 ? partialLine(done, todo.length, failure) : failure)
    setSaving(false)
    if (done > 0) onSaved?.()
  }, [draft, saved, user, frameworkId, onSaved])

  return { draft, changes, canEdit: isHrAdmin(user?.role), saving, message, error, setLevel, save, undo }
}
