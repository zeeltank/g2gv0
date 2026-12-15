'use client'

import { useRef, type KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'

export interface TabDef<Id extends string> {
  id: Id
  label: string
}

/** The id of a tab button and of its panel, so the two can point at each other. */
export const tabId = (base: string, id: string) => `${base}-tab-${id}`
export const panelId = (base: string, id: string) => `${base}-panel-${id}`

/**
 * The strip of tabs, with the full keyboard pattern: only the selected tab is in the tab order, the arrow keys move between tabs (wrapping), Home and End jump to the
 * first and last, and every tab names the panel it controls. The shared `Tabs` in `components/shared/business/shared.tsx` stops at "every tab is a button"; this screen
 * has three panels with different permissions, so it does the whole pattern. The look is the same: an underline in the primary colour under the selected tab.
 */
export function TabStrip<Id extends string>({
  base,
  label,
  tabs,
  active,
  onChange,
}: {
  base: string
  label: string
  tabs: readonly TabDef<Id>[]
  active: Id
  onChange: (id: Id) => void
}) {
  const buttons = useRef(new Map<string, HTMLButtonElement>())

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = tabs.length - 1
    let next: number | null = null

    if (event.key === 'ArrowRight') next = index === last ? 0 : index + 1
    else if (event.key === 'ArrowLeft') next = index === 0 ? last : index - 1
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = last

    if (next === null) return

    event.preventDefault()
    onChange(tabs[next].id)
    buttons.current.get(tabs[next].id)?.focus()
  }

  return (
    <div role="tablist" aria-label={label} className="flex items-center gap-1 overflow-x-auto border-b border-border">
      {tabs.map((tab, index) => {
        const selected = tab.id === active

        return (
          <button
            key={tab.id}
            ref={(node) => {
              if (node) buttons.current.set(tab.id, node)
              else buttons.current.delete(tab.id)
            }}
            type="button"
            role="tab"
            id={tabId(base, tab.id)}
            aria-selected={selected}
            aria-controls={panelId(base, tab.id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              'relative -mb-px h-10 shrink-0 px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
              selected ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {tab.label}
            {selected && <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" />}
          </button>
        )
      })}
    </div>
  )
}
