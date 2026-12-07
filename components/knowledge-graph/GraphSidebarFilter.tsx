'use client'

/** The left "Filter submodules..." sidebar — one row per label, each tagged Mapped/not based on its live node count. */

import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'

import type { GraphSubmodule } from '@/lib/intelligence/knowledge-graph'

export function GraphSidebarFilter({
  submodules,
  selectedKey,
  onSelect,
}: {
  submodules: GraphSubmodule[]
  selectedKey: string | null
  onSelect: (key: string) => void
}) {
  const [filter, setFilter] = useState('')

  const filtered = useMemo(() => {
    const needle = filter.trim().toLowerCase()

    if (needle === '') return submodules

    return submodules.filter((s) => s.label.toLowerCase().includes(needle))
  }, [submodules, filter])

  return (
    <div className="flex w-[260px] shrink-0 flex-col gap-3 border-r border-border pr-4">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter submodules..."
          className="w-full rounded-md border border-border bg-background py-1.5 pr-2.5 pl-8 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <ul className="flex flex-col gap-1">
        {filtered.map((submodule) => {
          const mapped = submodule.node_count > 0
          const active = submodule.key === selectedKey

          return (
            <li key={submodule.key}>
              <button
                type="button"
                onClick={() => onSelect(submodule.key)}
                className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors ${
                  active ? 'bg-primary/10 font-medium text-primary' : 'text-foreground hover:bg-muted'
                }`}
              >
                <span className="truncate">{submodule.label}</span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    mapped
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {mapped ? 'Mapped' : 'Empty'}
                </span>
              </button>
            </li>
          )
        })}

        {filtered.length === 0 && <li className="px-2.5 py-4 text-sm text-muted-foreground">No submodules match.</li>}
      </ul>
    </div>
  )
}
