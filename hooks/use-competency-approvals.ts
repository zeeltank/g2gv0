'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import {
  competencyApprovalService,
  type ApprovalCounts,
  type ApprovalGateSettings,
  type ApprovalRequest,
  type ApprovalStatus,
  type ApprovalSubjectType,
  type ApprovalTrailEntry,
  type ApproveExistingPreview,
} from '@/services/competency'

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

function useLaravelContext() {
  const { user } = useAuth()
  return useCallback(() => getLaravelContext(user), [user])
}

export interface ApprovalMutationResult {
  ok: boolean
  message: string
}

const EMPTY_COUNTS: ApprovalCounts = { pending: 0, approved: 0, rejected: 0 }

export interface UseApprovalQueueState {
  items: ApprovalRequest[]
  counts: ApprovalCounts
  loading: boolean
  error: string | null
  saving: boolean
  actionMessage: string | null
  actionError: string | null
  retry: () => void
  decide: (id: number, decision: 'approve' | 'reject', note?: string) => Promise<ApprovalMutationResult>
  bulkApprove: (ids?: number[]) => Promise<ApprovalMutationResult>
  clearMessages: () => void
}

/**
 * The approval inbox. `status` and `subjectType` narrow it; both are part of the
 * request so the counts always describe the whole queue, not the filtered slice.
 */
export function useApprovalQueue(
  status: ApprovalStatus,
  subjectType?: ApprovalSubjectType,
  enabled = true,
): UseApprovalQueueState {
  const resolveContext = useLaravelContext()

  const [items, setItems] = useState<ApprovalRequest[]>([])
  const [counts, setCounts] = useState<ApprovalCounts>(EMPTY_COUNTS)
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!enabled) return

    setLoading(true)
    setError(null)
    try {
      const response = await competencyApprovalService.list(resolveContext(), {
        status,
        ...(subjectType ? { subject_type: subjectType } : {}),
      })
      setItems(response.data ?? [])
      setCounts(response.counts ?? EMPTY_COUNTS)
    } catch (loadError) {
      setError(toMessage(loadError, 'Failed to load the approval queue.'))
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [enabled, resolveContext, status, subjectType])

  useEffect(() => {
    queueMicrotask(() => {
      load()
    })
  }, [load])

  const runMutation = useCallback(
    async (action: () => Promise<{ message: string }>, fallback: string): Promise<ApprovalMutationResult> => {
      setSaving(true)
      setActionError(null)
      setActionMessage(null)
      try {
        const response = await action()
        setActionMessage(response.message)
        await load()
        return { ok: true, message: response.message }
      } catch (mutationError) {
        const message = toMessage(mutationError, fallback)
        setActionError(message)
        return { ok: false, message }
      } finally {
        setSaving(false)
      }
    },
    [load],
  )

  return {
    items,
    counts,
    loading,
    error,
    saving,
    actionMessage,
    actionError,
    retry: load,
    decide: (id, decision, note) =>
      runMutation(
        () => competencyApprovalService.decide(resolveContext(), id, decision, note),
        decision === 'approve' ? 'Failed to approve.' : 'Failed to reject.',
      ),
    bulkApprove: (ids) =>
      runMutation(
        () => competencyApprovalService.bulkApprove(resolveContext(), ids),
        'Failed to approve the selected requests.',
      ),
    clearMessages: () => {
      setActionMessage(null)
      setActionError(null)
    },
  }
}

/**
 * How many requests are waiting, for the number on the Approvals tab (10 Dec 2026).
 *
 * One small read, made once, and only for people who may read the queue (`enabled`): `GET /competency/approvals` is answered to the record readers only, so nobody else is asked and refused.
 * Its `counts` describe the whole queue whatever status was asked for, so `counts.pending` is the number. It fails SILENTLY: a number on a tab is a courtesy, never a reason for an error
 * banner, and nothing is retried or polled. Once the queue itself is open it knows a fresher number (after an approval or a rejection) and hands it back through `report`.
 */
export function usePendingApprovalCount(enabled: boolean) {
  const resolveContext = useLaravelContext()
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    if (!enabled) return

    let cancelled = false
    queueMicrotask(async () => {
      try {
        const response = await competencyApprovalService.list(resolveContext(), { status: 'pending' })
        if (!cancelled && typeof response.counts?.pending === 'number') setCount(response.counts.pending)
      } catch {
        // Silent on purpose: no number is shown rather than an error.
      }
    })
    return () => {
      cancelled = true
    }
  }, [enabled, resolveContext])

  return { count: enabled ? count : null, report: setCount as (pending: number) => void }
}

/**
 * Submit-for-approval, for the screens that own the subject (Competency
 * Library, Framework & Role Mapping). Separate from the queue hook so a screen
 * can submit without loading the inbox.
 */
export function useSubmitForApproval() {
  const resolveContext = useLaravelContext()
  const [submitting, setSubmitting] = useState(false)

  const submit = useCallback(
    async (
      subjectType: 'competency' | 'framework',
      subjectId: number,
      note?: string,
    ): Promise<ApprovalMutationResult> => {
      setSubmitting(true)
      try {
        const response = await competencyApprovalService.submit(resolveContext(), {
          subject_type: subjectType,
          subject_id: subjectId,
          ...(note ? { note } : {}),
        })
        return { ok: true, message: response.message }
      } catch (error) {
        return { ok: false, message: toMessage(error, 'Failed to submit for approval.') }
      } finally {
        setSubmitting(false)
      }
    },
    [resolveContext],
  )

  return { submit, submitting }
}

/** One subject's approval trail, for its detail panel. */
export function useApprovalTrail(
  subjectType: 'competency' | 'framework',
  subjectId: number | null,
) {
  const resolveContext = useLaravelContext()
  const [trail, setTrail] = useState<ApprovalTrailEntry[]>([])

  useEffect(() => {
    let cancelled = false
    queueMicrotask(async () => {
      if (subjectId == null) {
        setTrail([])
        return
      }
      try {
        const response = await competencyApprovalService.trail(resolveContext(), subjectType, subjectId)
        if (!cancelled) setTrail(response.data ?? [])
      } catch {
        // The trail is supporting context - a failure must not blank the panel.
        if (!cancelled) setTrail([])
      }
    })
    return () => {
      cancelled = true
    }
  }, [resolveContext, subjectId, subjectType])

  return trail
}

const TODAYS_SWITCHES: ApprovalGateSettings = { gate_on: false, self_approval_allowed: true }

export interface UseApprovalGateState {
  /** False when the back end does not have the switches yet (an older deploy), or the caller may not read them: the panel is then simply not shown. */
  available: boolean
  loading: boolean
  settings: ApprovalGateSettings
  canEdit: boolean
  preview: ApproveExistingPreview | null
  saving: boolean
  message: string | null
  error: string | null
  setSwitch: (key: keyof ApprovalGateSettings, value: boolean) => Promise<ApprovalMutationResult>
  approveExisting: () => Promise<ApprovalMutationResult>
}

/**
 * The two approval switches and "Approve existing" (FO10, DEC6 = A).
 *
 * Reading them is for everybody who sees the queue; changing them is for the people who approve (`can_edit` from the server, so no button is offered that would come back 403).
 * If the read fails for ANY reason (an older back end has no such route, no right, a network error) the panel is hidden and the queue goes on working: the switches are a
 * convenience on top of the queue, never a condition of it. `onChanged` runs after "Approve existing" so the queue reloads what it just approved.
 */
export function useApprovalGate(onChanged?: () => void, enabled = true): UseApprovalGateState {
  const resolveContext = useLaravelContext()

  const [available, setAvailable] = useState(false)
  const [loading, setLoading] = useState(enabled)
  const [settings, setSettings] = useState<ApprovalGateSettings>(TODAYS_SWITCHES)
  const [canEdit, setCanEdit] = useState(false)
  const [preview, setPreview] = useState<ApproveExistingPreview | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadPreview = useCallback(async () => {
    try {
      const response = await competencyApprovalService.approveExistingPreview(resolveContext())
      setPreview(response.data ?? null)
    } catch {
      // The count is supporting information: a failure must not blank the panel.
      setPreview(null)
    }
  }, [resolveContext])

  const load = useCallback(async () => {
    if (!enabled) return

    setLoading(true)
    try {
      const response = await competencyApprovalService.settings(resolveContext())
      setSettings({ ...TODAYS_SWITCHES, ...response.data.settings })
      const mayEdit = Boolean(response.data.can_edit)
      setCanEdit(mayEdit)
      setAvailable(true)
      if (mayEdit) await loadPreview()
    } catch {
      setAvailable(false)
    } finally {
      setLoading(false)
    }
  }, [enabled, loadPreview, resolveContext])

  useEffect(() => {
    queueMicrotask(() => {
      load()
    })
  }, [load])

  const run = useCallback(async (action: () => Promise<{ message: string }>, fallback: string): Promise<ApprovalMutationResult> => {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const response = await action()
      setMessage(response.message)
      return { ok: true, message: response.message }
    } catch (mutationError) {
      const failure = toMessage(mutationError, fallback)
      setError(failure)
      return { ok: false, message: failure }
    } finally {
      setSaving(false)
    }
  }, [])

  return {
    available,
    loading,
    settings,
    canEdit,
    preview,
    saving,
    message,
    error,
    setSwitch: (key, value) =>
      run(async () => {
        const response = await competencyApprovalService.saveSettings(resolveContext(), { [key]: value })
        setSettings({ ...TODAYS_SWITCHES, ...response.data.settings })
        return response
      }, 'Failed to save the approval setting.'),
    approveExisting: async () => {
      const result = await run(
        () => competencyApprovalService.approveExisting(resolveContext(), preview?.would_approve),
        'Failed to approve the existing competencies.',
      )
      // Success or a 409 ("the number changed"): either way the number on screen must be the real one now.
      await loadPreview()
      if (result.ok) onChanged?.()
      return result
    },
  }
}
