'use client'

import { useCallback, useMemo, useState } from 'react'
import { useListQuery } from '@/components/shared/scaffolds/use-list-query'
import {
  applyHistoryChange, applyWorkflowChange, HISTORY_LIST_CONFIG, historyFiltersFromQuery, historyFiltersToPatch, NO_HISTORY_FILTERS, NO_WORKFLOW_FILTERS,
  WORKFLOW_LIST_CONFIG, workflowFiltersFromQuery, workflowFiltersToPatch, type HistoryFilters, type WorkflowFilters,
} from '@/lib/automation/filters'

/**
 * Where a list's filters live. The same list is drawn in two places, and the rules for what a filter means are shared (lib/automation/filters.ts); only where the filters are
 * KEPT differs:
 *
 *  - on the Workflows page they are kept in the ADDRESS, so Back, a refresh and a pasted link open the same view. These need a Suspense boundary above them, like anything
 *    that reads the address (the page has one);
 *  - inside another screen they are kept in the component, because the address belongs to that screen and may already use `q`, `status` or `page` for itself.
 */
export interface FilterControl<T> {
  filters: T
  change: (change: Partial<T>) => void
  clear: () => void
}

export function useUrlWorkflowFilters(): FilterControl<WorkflowFilters> {
  const { query, setQuery } = useListQuery(WORKFLOW_LIST_CONFIG)
  const filters = useMemo(() => workflowFiltersFromQuery(query), [query])
  const change = useCallback((next: Partial<WorkflowFilters>) => setQuery(workflowFiltersToPatch(next)), [setQuery])
  const clear = useCallback(() => setQuery(workflowFiltersToPatch(NO_WORKFLOW_FILTERS)), [setQuery])

  return { filters, change, clear }
}

export function useLocalWorkflowFilters(): FilterControl<WorkflowFilters> {
  const [filters, setFilters] = useState<WorkflowFilters>(NO_WORKFLOW_FILTERS)
  const change = useCallback((next: Partial<WorkflowFilters>) => setFilters((current) => applyWorkflowChange(current, next)), [])
  const clear = useCallback(() => setFilters(NO_WORKFLOW_FILTERS), [])

  return { filters, change, clear }
}

export function useUrlHistoryFilters(): FilterControl<HistoryFilters> {
  const { query, setQuery } = useListQuery(HISTORY_LIST_CONFIG)
  const filters = useMemo(() => historyFiltersFromQuery(query), [query])
  const change = useCallback((next: Partial<HistoryFilters>) => setQuery(historyFiltersToPatch(next)), [setQuery])
  const clear = useCallback(() => setQuery(historyFiltersToPatch(NO_HISTORY_FILTERS)), [setQuery])

  return { filters, change, clear }
}

/** `initial` is how the panel opens on one workflow's runs when a person followed "See it in Run history" from that workflow. */
export function useLocalHistoryFilters(initial?: Partial<HistoryFilters>): FilterControl<HistoryFilters> {
  const [filters, setFilters] = useState<HistoryFilters>(() => applyHistoryChange(NO_HISTORY_FILTERS, initial ?? {}))
  const change = useCallback((next: Partial<HistoryFilters>) => setFilters((current) => applyHistoryChange(current, next)), [])
  const clear = useCallback(() => setFilters(NO_HISTORY_FILTERS), [])

  return { filters, change, clear }
}
