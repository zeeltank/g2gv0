'use client'

import { useEffect, useState } from 'react'
import { getAutomation, listAutomations } from '@/lib/platform/automations'

export interface WorkflowOption {
  id: number
  name: string
}

/** The most the server returns in one page. A person with more workflows than this is told the list is cut, instead of being shown a picker that looks complete. */
const LIMIT = 100

/**
 * The workflows a person can pick in Run history, by name.
 *
 * It reads one page of up to 100 (all of them for nearly every organisation) and says when there were more. A workflow that is picked but not in that page (a link from
 * elsewhere named it) is read on its own, so the picker always shows the name of what it is filtered to, never a number; if it cannot be read, it is named plainly as one
 * the person cannot see.
 */
export function useWorkflowOptions(module: string | null, selected: number | null) {
  const [options, setOptions] = useState<WorkflowOption[]>([])
  const [cut, setCut] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [extra, setExtra] = useState<WorkflowOption | null>(null)

  useEffect(() => {
    let alive = true
    queueMicrotask(() => {
      listAutomations({ ...(module ? { module } : {}), limit: LIMIT }).then(
        (page) => {
          if (!alive) return
          setOptions(page.rows.map((row) => ({ id: row.id, name: row.name })).sort((a, b) => a.name.localeCompare(b.name)))
          setCut(page.has_more)
          setLoaded(true)
        },
        () => { if (alive) { setOptions([]); setCut(false); setLoaded(true) } },
      )
    })

    return () => { alive = false }
  }, [module])

  // Only once the page has been read: before that every workflow looks missing, and each would be fetched for nothing.
  const missing = loaded && selected !== null && !options.some((option) => option.id === selected)

  useEffect(() => {
    if (!missing || selected === null) return
    let alive = true
    queueMicrotask(() => {
      getAutomation(selected).then(
        (detail) => { if (alive) setExtra({ id: selected, name: detail.name }) },
        () => { if (alive) setExtra({ id: selected, name: 'A workflow you cannot see' }) },
      )
    })

    return () => { alive = false }
  }, [missing, selected])

  const all = missing && extra && extra.id === selected ? [...options, extra] : options

  return { options: all, cut }
}
