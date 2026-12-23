'use client'

/**
 * "Projects | Timeline": the two ways to look at every project, as one small switch in the header of Projects & Workstreams.
 *
 * Radio semantics with the arrow keys, because that is what it is: exactly one of two views is on. Quiet on purpose, the chosen one is a tint and a darker text, so it never out-shouts the
 * "New Project" button beside it. The state lives in the address (`?view=timeline`, see project-link.ts), so a link opens the same view.
 */

import { useRef } from 'react'
import { cn } from '@/lib/utils'
import type { ProjectsView } from './project-link'

const CHOICES: ReadonlyArray<{ id: ProjectsView; label: string }> = [
  { id: 'projects', label: 'Projects' },
  { id: 'timeline', label: 'Timeline' },
]

export function ProjectsViewSwitch({ value, onChange }: { value: ProjectsView; onChange: (next: ProjectsView) => void }) {
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({})

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const index = CHOICES.findIndex((choice) => choice.id === value)
    const target = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? index - 1 : null
    if (target === null) return
    event.preventDefault()
    const next = CHOICES[(target + CHOICES.length) % CHOICES.length]
    onChange(next.id)
    buttons.current[next.id]?.focus()
  }

  return (
    <div role="radiogroup" aria-label="Show projects as" onKeyDown={onKeyDown} className="inline-flex gap-1 rounded-lg border border-border bg-card p-0.5">
      {CHOICES.map((choice) => {
        const on = choice.id === value
        return (
          <button
            key={choice.id}
            ref={(element) => { buttons.current[choice.id] = element }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(choice.id)}
            className={cn(
              'inline-flex h-8 items-center rounded-md px-3 text-sm font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              on ? 'bg-primary/10 text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {choice.label}
          </button>
        )
      })}
    </div>
  )
}
