'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import {
  competencyTaxonomyService,
  type TaxonomyAssignment,
  type TaxonomyGroup,
  type TaxonomyListRow,
} from '@/services/competency/competency-taxonomy'

/**
 * The Competency Taxonomy on the Competency Library screen (FO2, 5 Dec 2026): the tree, the place each listed competency is filed in, and the "needs a category" queue.
 *
 * Everything here is optional on purpose. Against an older back end - or a database the update has not reached - the tree read answers `available: false` or fails; `available` is then false
 * and the screen shows nothing new. A write refused by the server (for example "Your role does not have edit rights on Competency Library") is returned as its sentence, never swallowed.
 */

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

/** Rebuilt per call so it reads the live session, not stale React state. */
function useLaravelContext() {
  const { user } = useAuth()
  return useCallback(() => getLaravelContext(user), [user])
}

export interface TaxonomyMutationResult {
  ok: boolean
  message: string
}

export interface UseCompetencyTaxonomyState {
  loading: boolean
  /** null = not known yet; false = this server has no taxonomy (or it could not be read): show nothing new; true = ready. */
  available: boolean | null
  groups: TaxonomyGroup[]
  needsCategory: number | null
  competenciesTotal: number | null
  /** Why the read failed (only worth showing inside the manager). */
  error: string | null
  saving: boolean
  actionMessage: string | null
  actionError: string | null
  /** Goes up after every write that changed something, so the lists that depend on the taxonomy read again. */
  revision: number
  retry: () => void
  addGroup: (name: string) => Promise<TaxonomyMutationResult>
  addCategory: (groupId: number, name: string) => Promise<TaxonomyMutationResult>
  update: (id: number, patch: { name?: string; parent_id?: number }) => Promise<TaxonomyMutationResult>
  remove: (id: number) => Promise<TaxonomyMutationResult>
  /** File competencies under a category, or (null) take them out of theirs. */
  assign: (competencyIds: number[], categoryId: number | null) => Promise<TaxonomyMutationResult>
  clearMessages: () => void
}

export function useCompetencyTaxonomy(enabled = true): UseCompetencyTaxonomyState {
  const resolveContext = useLaravelContext()

  const [loading, setLoading] = useState(enabled)
  const [available, setAvailable] = useState<boolean | null>(null)
  const [groups, setGroups] = useState<TaxonomyGroup[]>([])
  const [needsCategory, setNeedsCategory] = useState<number | null>(null)
  const [competenciesTotal, setCompetenciesTotal] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)

  const load = useCallback(async () => {
    if (!enabled) return
    const context = resolveContext()
    if (!isLaravelContextReady(context)) return

    setLoading(true)
    setError(null)
    try {
      const response = await competencyTaxonomyService.tree(context)
      const tree = response?.data
      setAvailable(tree?.available === true)
      setGroups(tree?.available === true ? tree.groups ?? [] : [])
      setNeedsCategory(tree?.available === true ? tree.needs_category ?? null : null)
      setCompetenciesTotal(tree?.available === true ? tree.competencies_total ?? null : null)
    } catch (loadError) {
      // An older back end has no such route (404) and a database without the tables answers available:false - both mean "nothing new". Anything else is kept for the manager to show.
      setAvailable(false)
      setGroups([])
      setNeedsCategory(null)
      setCompetenciesTotal(null)
      setError(toMessage(loadError, 'The competency taxonomy could not be loaded.'))
    } finally {
      setLoading(false)
    }
  }, [enabled, resolveContext])

  useEffect(() => {
    queueMicrotask(() => {
      load()
    })
  }, [load])

  const write = useCallback(
    async (action: () => Promise<{ message: string }>, fallback: string): Promise<TaxonomyMutationResult> => {
      setSaving(true)
      setActionError(null)
      setActionMessage(null)
      try {
        const response = await action()
        setActionMessage(response.message)
        setRevision((n) => n + 1)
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
    loading,
    available,
    groups,
    needsCategory,
    competenciesTotal,
    error,
    saving,
    actionMessage,
    actionError,
    revision,
    retry: load,
    addGroup: (name) => write(() => competencyTaxonomyService.createNode(resolveContext(), { name }), 'Failed to add the group.'),
    addCategory: (groupId, name) =>
      write(() => competencyTaxonomyService.createNode(resolveContext(), { name, parent_id: groupId }), 'Failed to add the category.'),
    update: (id, patch) => write(() => competencyTaxonomyService.updateNode(resolveContext(), id, patch), 'Failed to save the change.'),
    remove: (id) => write(() => competencyTaxonomyService.deleteNode(resolveContext(), id), 'Failed to remove it.'),
    assign: (competencyIds, categoryId) =>
      write(() => competencyTaxonomyService.assign(resolveContext(), competencyIds, categoryId), 'Failed to file the competency.'),
    clearMessages: () => {
      setActionMessage(null)
      setActionError(null)
    },
  }
}

/**
 * Where each of these competencies is filed - ONE page of the library at a time. Nothing is asked while the taxonomy is not available or there is nothing to ask about, and a failed read
 * simply leaves every competency showing its old category (never a blank or an error on the list).
 *
 * The answer is kept together with the question it answers, so a page change never shows the previous page's places for a moment.
 */
export function useTaxonomyAssignments(competencyIds: number[], enabled: boolean, revision: number): Record<number, TaxonomyAssignment> {
  const resolveContext = useLaravelContext()
  const key = useMemo(() => `${revision}:${[...new Set(competencyIds)].sort((a, b) => a - b).join(',')}`, [competencyIds, revision])
  const [settled, setSettled] = useState<{ key: string; byId: Record<number, TaxonomyAssignment> } | null>(null)

  useEffect(() => {
    if (!enabled || competencyIds.length === 0) return
    const context = resolveContext()
    if (!isLaravelContextReady(context)) return

    let cancelled = false
    competencyTaxonomyService
      .assignments(context, [...new Set(competencyIds)])
      .then((response) => {
        if (cancelled) return
        const byId: Record<number, TaxonomyAssignment> = {}
        for (const row of response?.data?.assignments ?? []) byId[row.competency_id] = row
        setSettled({ key, byId })
      })
      .catch(() => {
        if (!cancelled) setSettled({ key, byId: {} })
      })
    return () => {
      cancelled = true
    }
    // `competencyIds` is represented by `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, resolveContext])

  return enabled && settled && settled.key === key ? settled.byId : EMPTY
}

const EMPTY: Record<number, TaxonomyAssignment> = {}

export interface NeedsCategoryRowsState {
  loading: boolean
  error: string | null
  rows: TaxonomyListRow[]
  pagination: { total: number; per_page: number; last_page: number; page: number } | null
  retry: () => void
}

/** The "needs a category" queue as library-list rows, one page at a time. Nothing is read while `enabled` is false. */
export function useNeedsCategoryRows(
  params: { search: string; page: number; perPage: number },
  enabled: boolean,
  revision: number,
): NeedsCategoryRowsState {
  const resolveContext = useLaravelContext()
  const [reload, setReload] = useState(0)
  const key = `${revision}:${reload}:${params.search}:${params.page}:${params.perPage}`
  const [settled, setSettled] = useState<{ key: string; rows: TaxonomyListRow[]; pagination: NeedsCategoryRowsState['pagination']; error: string | null } | null>(null)

  useEffect(() => {
    if (!enabled) return
    const context = resolveContext()
    if (!isLaravelContextReady(context)) return

    let cancelled = false
    competencyTaxonomyService
      .competencies(context, { category_id: 'none', search: params.search, page: params.page, per_page: params.perPage })
      .then((response) => {
        if (cancelled) return
        const p = response?.pagination
        setSettled({
          key,
          rows: response?.data ?? [],
          pagination: p ? { total: p.total, per_page: p.per_page, last_page: p.last_page, page: p.page ?? p.current_page } : null,
          error: null,
        })
      })
      .catch((e: unknown) => {
        if (!cancelled) setSettled({ key, rows: [], pagination: null, error: toMessage(e, 'The competencies that need a category could not be loaded.') })
      })
    return () => {
      cancelled = true
    }
  }, [enabled, key, params.search, params.page, params.perPage, resolveContext])

  const retry = useCallback(() => setReload((n) => n + 1), [])
  const current = enabled && settled && settled.key === key ? settled : null

  return {
    loading: enabled && current === null,
    error: current?.error ?? null,
    rows: current?.rows ?? [],
    pagination: current?.pagination ?? null,
    retry,
  }
}
