'use client'

import { useId, useState } from 'react'
import { ChevronRight } from 'lucide-react'

import { NativeSelect } from '@/components/shared/scaffolds'
import type { WhereNode, WhereSection } from '@/lib/process/catalog'
import { cn } from '@/lib/utils'
import { Glyph } from '../glyph'

/**
 * "Where": the column on the left of the hub that says where a process belongs and how many there are, and becomes one select on a phone.
 *
 * The places are the catalogue's, so a module added to the product turns up here without a change to this file. A module with sub-modules opens to show them; the one holding
 * the place being looked at is open already. The current place is marked with `aria-current` and a tint, never with a bar down the side.
 */
export function WhereNav({ sections, value, onChange }: { sections: WhereSection[]; value: string; onChange: (value: string) => void }) {
  const selectId = useId()
  const [toggled, setToggled] = useState<Record<string, boolean>>({})

  const children = new Map<string, WhereNode[]>()
  for (const section of sections) for (const node of section.nodes) if (node.parent) children.set(node.parent, [...(children.get(node.parent) ?? []), node])

  const holdsSelection = (module: string) => value === module || (children.get(module) ?? []).some((child) => child.value === value)
  const isOpen = (module: string) => toggled[module] ?? holdsSelection(module)

  const row = (node: WhereNode) => {
    const selected = node.value === value
    const kids = children.get(node.value) ?? []
    const open = isOpen(node.value)

    return (
      <li key={node.value}>
        <div className={cn('flex items-center rounded-md', node.parent && 'ml-5')}>
          {kids.length > 0 ? (
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${open ? 'Hide' : 'Show'} the parts of ${node.label}`}
              onClick={() => setToggled((previous) => ({ ...previous, [node.value]: !open }))}
              className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Glyph icon={ChevronRight} className={cn('transition-transform motion-reduce:transition-none', open && 'rotate-90')} />
            </button>
          ) : node.parent ? null : (
            <span className="size-6 shrink-0" aria-hidden="true" />
          )}
          <button
            type="button"
            aria-current={selected ? 'true' : undefined}
            onClick={() => onChange(node.value)}
            className={cn(
              'flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              selected ? 'bg-primary/10 font-medium text-foreground' : 'text-foreground/80',
            )}
          >
            <span className="truncate" title={node.label}>{node.label}</span>
            {node.count !== null ? <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{node.count}</span> : null}
          </button>
        </div>
        {kids.length > 0 && open ? <ul className="mt-0.5 space-y-0.5">{kids.map((child) => row(child))}</ul> : null}
      </li>
    )
  }

  return (
    <>
      <nav aria-label="Where" className="hidden md:block">
        <p className="px-2 pb-2 text-xs text-muted-foreground">Where</p>
        {sections.map((section) => (
          <div key={section.heading ?? 'top'} className="mb-4">
            {section.heading ? <p className="px-2 pb-1 text-xs text-muted-foreground">{section.heading}</p> : null}
            <ul className="space-y-0.5">{section.nodes.filter((node) => !node.parent).map((node) => row(node))}</ul>
          </div>
        ))}
      </nav>

      <div className="md:hidden">
        <label htmlFor={selectId} className="mb-1 block text-xs text-muted-foreground">
          Where
        </label>
        <NativeSelect id={selectId} value={value} onChange={(event) => onChange(event.target.value)}>
          {sections.map((section) => {
            const options = section.nodes.map((node) => (
              <option key={node.value} value={node.value}>
                {node.parent ? `  ${node.label}` : node.label}
                {node.count !== null ? ` (${node.count})` : ''}
              </option>
            ))

            return section.heading ? (
              <optgroup key={section.heading} label={section.heading}>
                {options}
              </optgroup>
            ) : (
              options
            )
          })}
        </NativeSelect>
      </div>
    </>
  )
}
