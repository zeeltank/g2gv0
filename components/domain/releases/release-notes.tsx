'use client'

import { useId, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { filterLines, GENERAL, groupByKind, hasFilter, isLineKind, kindOptions, KIND_WORD, moduleOptions, shownText, type LineFilter } from '@/lib/releases/group'
import { cn } from '@/lib/utils'
import type { ModuleOption, ReleaseDetail, ReleaseLine } from '@/services/releases/types'
import { FOCUS, HEIGHT } from './styles'

// On a phone each select keeps a width that shows its words and the row wraps (the count and the search button go to the line below); from `sm` they are as wide as their words.
const SELECT = cn('min-w-32 max-w-full flex-1 basis-32 rounded-lg border border-input bg-background px-3 text-sm text-foreground sm:max-w-56 sm:flex-none sm:basis-auto', HEIGHT, FOCUS)

/**
 * The changes of one release, ruled like a log: a group for each kind that has changes (new features first, removals last), and in each group one change to a line. The module a
 * change belongs to stands in the left column, the title and its detail beside it. A change that needs an administrator to do something says so under its title, in one quiet line.
 * Platform owners also see which pull requests a change came from.
 *
 * What is in `release.items` is exactly what this reader may see: the filters here only narrow that, they never reveal anything.
 */
export function ReleaseNotes({ release, modules, filter, onFilter, canManage, trailing }: {
  release: ReleaseDetail
  modules: readonly ModuleOption[]
  filter: LineFilter
  onFilter: (patch: Partial<LineFilter>) => void
  canManage: boolean
  /** The search button, which sits at the end of the row of filters. */
  trailing?: ReactNode
}) {
  const id = useId()
  const lines = filterLines(release.items, filter)
  const groups = groupByKind(lines)
  const filtered = hasFilter(filter)
  const clear = () => onFilter({ module: null, kind: null })

  return (
    <div data-notes={release.version}>
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Module"
          value={filter.module ?? ''}
          onChange={(event) => onFilter({ module: event.target.value || null })}
          className={SELECT}
        >
          <option value="">All modules</option>
          {moduleOptions(release.items, modules, filter.module).map((module) => (
            <option key={module.link} value={module.link}>
              {module.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Type of change"
          value={filter.kind ?? ''}
          onChange={(event) => onFilter({ kind: isLineKind(event.target.value) ? event.target.value : null })}
          className={SELECT}
        >
          <option value="">All types</option>
          {kindOptions(release.counts, filter.kind).map((kind) => (
            <option key={kind} value={kind}>
              {KIND_WORD[kind]}
            </option>
          ))}
        </select>

        {filtered && (
          <Button type="button" variant="ghost" className={cn(HEIGHT, 'px-3 text-muted-foreground hover:text-foreground')} onClick={clear}>
            Clear filters
          </Button>
        )}

        <div className="flex w-full items-center justify-between gap-4 sm:ml-auto sm:w-auto sm:justify-end">
          <p aria-live="polite" data-shown className="text-sm text-muted-foreground tabular-nums">
            {release.items.length > 0 ? shownText(lines.length, release.items.length) : ''}
          </p>
          {trailing}
        </div>
      </div>

      {release.items.length === 0 && <p className="mt-8 text-sm text-muted-foreground">No changes are listed for this version</p>}

      {release.items.length > 0 && lines.length === 0 && (
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted-foreground">No changes match these filters</p>
          <Button type="button" variant="outline" className={HEIGHT} onClick={clear}>
            Clear filters
          </Button>
        </div>
      )}

      {groups.map((group) => (
        <section key={group.kind} data-kind={group.kind} aria-labelledby={`${id}-${group.kind}`} className="mt-8">
          <h3 id={`${id}-${group.kind}`} className="flex items-baseline gap-2 text-base font-medium text-foreground">
            {group.heading}
            <span className="text-sm font-normal text-muted-foreground tabular-nums">{group.lines.length}</span>
          </h3>
          <ul className="mt-3 border-t border-border">
            {group.lines.map((line) => (
              <LineRow key={line.id} line={line} showRefs={canManage} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function LineRow({ line, showRefs }: { line: ReleaseLine; showRefs: boolean }) {
  return (
    <li data-line={line.id} className="grid gap-x-8 gap-y-1 border-b border-border py-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <p data-module className="text-sm text-muted-foreground">{line.module_label ?? GENERAL}</p>
      <div className="min-w-0 break-words">
        <p className="text-sm font-medium text-foreground">{line.title}</p>
        {line.detail && <p className="mt-1 text-sm text-muted-foreground">{line.detail}</p>}
        {line.admin_action && (
          <p data-admin-action className="mt-2 text-sm text-foreground">
            <span className="font-medium">Administrators:</span> {line.admin_action}
          </p>
        )}
        {showRefs && line.refs && (
          <p data-refs className="mt-2 font-mono text-xs text-muted-foreground">
            <span className="sr-only">Pull requests: </span>
            {line.refs}
          </p>
        )}
      </div>
    </li>
  )
}
