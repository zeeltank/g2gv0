'use client'

/**
 * The organisation's words for its priorities, held once for the part of a page that prints them.
 *
 * A screen that already has the list (Workspace, My Tasks, the Backlog, the extension queue) wraps what it draws in `PriorityLabelsProvider`; the badge and the lists inside read the word
 * from it, so no row looks anything up by itself and the word is the same everywhere on the page. A screen that has no list of its own (a task's detail, a project's page) wraps what it draws
 * in `PriorityLabelsGate`, which reads the organisation's list once and only when nobody above has already supplied it. Without either, every priority is printed as it was stored.
 *
 * What is held here is only the word to read. The stored KEY is what every form field, filter, query string, option value and webhook still carries (lib/task/priority-choices.ts).
 */

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { NO_PRIORITY_LABELS, priorityLabel, priorityLabelMap, type PriorityLabels } from '@/lib/task/priority-choices'
import { taskService } from '@/services/task'
import type { TaskPriorityOption } from '@/types/task-management'

const PriorityLabelsContext = createContext<PriorityLabels | null>(null)

/** Gives everything inside it the words of the list the server sent. Pass the rows (`options`) or a lookup already built (`labels`). */
export function PriorityLabelsProvider({ options, labels, children }: {
  options?: readonly { name: string; label?: string | null }[] | null
  labels?: PriorityLabels
  children: ReactNode
}) {
  const built = useMemo(() => labels ?? priorityLabelMap(options), [labels, options])

  return <PriorityLabelsContext.Provider value={built}>{children}</PriorityLabelsContext.Provider>
}

/** The lookup in force here: the nearest provider's, or one that renames nothing. */
export function usePriorityLabels(): PriorityLabels {
  return useContext(PriorityLabelsContext) ?? NO_PRIORITY_LABELS
}

/** The word to print for one stored key, here. Never send it to the server. */
export function usePriorityText(key: string | null | undefined): string {
  return priorityLabel(key, usePriorityLabels())
}

/** Reads the organisation's list once, when the screen mounts; a failed read leaves every priority printed as it was stored. */
function LoadedPriorityLabels({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<TaskPriorityOption[] | null>(null)

  useEffect(() => {
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) return

    let current = true

    taskService.getPriorityOptions(context)
      .then((response) => {
        const rows = response?.data?.priorities

        if (current && Array.isArray(rows)) setOptions(rows)
      })
      .catch(() => {
        // The words are a nicety: without them the stored words are printed, and nothing else changes.
      })

    return () => { current = false }
  }, [])

  return <PriorityLabelsProvider options={options}>{children}</PriorityLabelsProvider>
}

/** Supplies the words only when nobody above has: for a screen that prints a priority but is not given the list. */
export function PriorityLabelsGate({ children }: { children: ReactNode }) {
  const supplied = useContext(PriorityLabelsContext)

  return supplied !== null ? <>{children}</> : <LoadedPriorityLabels>{children}</LoadedPriorityLabels>
}
