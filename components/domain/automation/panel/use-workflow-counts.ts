'use client'

import { useEffect, useState } from 'react'
import { listAutomations } from '@/lib/platform/automations'
import { NO_WORKFLOW_FILTERS, toAutomationFilters } from '@/lib/automation/filters'
import type { WorkflowCounts } from '@/lib/automation/tiles'

export interface CountsState {
  counts: WorkflowCounts
  /** Every count has been asked for (answered or not) since the list last changed. Until then the tiles are a quiet block, not zeros. */
  ready: boolean
}

const NONE: WorkflowCounts = { on: null, paused: null, draft: null }

/**
 * How many workflows are switched on, paused and drafts, for the summary row: three reads of ONE row each, because the server's own `total` is the count and a page of one
 * costs almost nothing. They are the whole picture (the person's other filters do not narrow them), and for a module's screen that module's picture.
 *
 * `version` is 0 while the list has not been read, then 1, and one more each time the person presses Refresh or an action reloads the list (`reloads` of use-workflow-list.ts
 * plus one): the counts are read again then, so Pause, Archive or a new workflow moves the tiles with the rows. A change of the person's FILTERS does not change them (the figures
 * are the whole picture), so typing in the search box costs no extra reads, and it is not the list's own clock that decides, which can stand still for a second. An answer that
 * arrives after a newer read began is thrown away, and a count that could not be read is `null`, never a zero.
 */
export function useWorkflowCounts(module: string | null, version: number): CountsState {
  const [state, setState] = useState<CountsState>({ counts: NONE, ready: false })

  useEffect(() => {
    if (version === 0) return
    let alive = true
    queueMicrotask(async () => {
      const total = (status: 'active' | 'paused' | 'draft') => listAutomations(toAutomationFilters({ ...NO_WORKFLOW_FILTERS, status }, module, 1, 1)).then((page) => page.total)
      const [on, paused, draft] = await Promise.allSettled([total('active'), total('paused'), total('draft')])
      if (!alive) return
      const figure = (answer: PromiseSettledResult<number>): number | null => (answer.status === 'fulfilled' && typeof answer.value === 'number' ? answer.value : null)
      setState({ counts: { on: figure(on), paused: figure(paused), draft: figure(draft) }, ready: true })
    })

    return () => { alive = false }
  }, [module, version])

  return state
}
