'use client'

import { useId } from 'react'

import { cn } from '@/lib/utils'
import type { HelpModule } from '@/services/help-guides/types'

/**
 * The modules, with how many guides each has. Two shapes of the same control: a vertical list where there is room for one beside the guides,
 * and a plain select where there is not (a phone, a narrow window). Both read and write the same `selected` link, so the address is the one state.
 *
 * A module with no guides is not listed, so the first-time reader sees only places that have something to read. The module that is open is
 * always listed, even at zero, because a list that drops the thing you are standing on is disorienting.
 */

export interface ModuleNavProps {
  modules: readonly HelpModule[]
  /** The module link that is open, or null for "All guides". */
  selected: string | null
  onSelect: (link: string | null) => void
  /** What the first row, and the first option, is called. */
  allLabel?: string
}

function visibleModules(modules: readonly HelpModule[], selected: string | null) {
  return modules.filter((module) => module.count > 0 || module.link === selected)
}

function totalOf(modules: readonly HelpModule[]) {
  return modules.reduce((sum, module) => sum + module.count, 0)
}

export function ModuleRail({ modules, selected, onSelect, allLabel = 'All guides' }: ModuleNavProps) {
  return (
    <nav aria-label="Modules">
      <ul className="space-y-0.5">
        <RailRow label={allLabel} count={totalOf(modules)} active={selected === null} onClick={() => onSelect(null)} />
        {visibleModules(modules, selected).map((module) => (
          <RailRow
            key={module.link}
            label={module.name}
            count={module.count}
            active={selected === module.link}
            onClick={() => onSelect(module.link)}
          />
        ))}
      </ul>
    </nav>
  )
}

function RailRow({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? 'true' : undefined}
        title={label}
        className={cn(
          'flex h-10 w-full touch-manipulation items-center justify-between gap-2 rounded-lg px-3 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
          // Selected: the tint and a full inset ring say so; the text stays the foreground colour, because the primary blue on its own 10% tint is 4.32:1 and
          // the text here is small (AA needs 4.5:1). The count is the foreground at 70%, 6.05:1 on the tint.
          active ? 'bg-primary/10 font-medium text-foreground ring-1 ring-primary/25 ring-inset' : 'text-foreground hover:bg-muted',
        )}
      >
        <span className="min-w-0 truncate">{label}</span>
        <span className={cn('shrink-0 text-xs tabular-nums', active ? 'text-foreground/70' : 'text-muted-foreground')}>{count}</span>
      </button>
    </li>
  )
}

export function ModuleSelect({ modules, selected, onSelect, allLabel = 'All guides', className }: ModuleNavProps & { className?: string }) {
  const id = useId()

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-xs text-muted-foreground">
        Module
      </label>
      <select
        id={id}
        name="module"
        value={selected ?? ''}
        onChange={(event) => onSelect(event.target.value || null)}
        className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20"
      >
        <option value="">{`${allLabel} (${totalOf(modules)})`}</option>
        {visibleModules(modules, selected).map((module) => (
          <option key={module.link} value={module.link}>{`${module.name} (${module.count})`}</option>
        ))}
      </select>
    </div>
  )
}
