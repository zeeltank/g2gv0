'use client'

import { useId } from 'react'

import { Button } from '@/components/ui/button'
import { releaseDay, railSections } from '@/lib/releases/group'
import { cn } from '@/lib/utils'
import type { Release } from '@/services/releases/types'
import { Notice } from './release-parts'
import { FOCUS, HEIGHT } from './styles'

/**
 * The versions, newest first, with "Upcoming" above them when there is any. From 1024px it is a column of rows (the version in tabular figures, its date, its title); below that it is
 * a native select, which is what a phone does best. Both are in the page and CSS shows one, so a window that is resized never loses its place.
 *
 * The current version is marked in words, never in colour: "Current" beside its number. The chosen row says so to a screen reader with `aria-current`. A platform owner also gets
 * Drafts and Withdrawn, and the one primary button of the screen: "New release".
 */
export function ReleaseRail({ rows, selected, canManage, onSelect, onNew, loading, failed, onRetry, hasMore, loadingMore, onMore, now }: {
  rows: readonly Release[]
  selected: string | null
  canManage: boolean
  onSelect: (version: string) => void
  onNew: () => void
  loading?: boolean
  failed?: boolean
  onRetry?: () => void
  hasMore?: boolean
  loadingMore?: boolean
  onMore?: () => void
  now?: Date
}) {
  const selectId = useId()
  const sections = railSections(rows)
  const headings = sections.length > 1

  const more = hasMore && onMore && (
    <Button type="button" variant="ghost" className={cn(HEIGHT, 'mt-2 w-full justify-start px-3 text-muted-foreground hover:text-foreground')} disabled={loadingMore} onClick={onMore}>
      {loadingMore ? 'Loading older versions' : 'Show older versions'}
    </Button>
  )

  return (
    <>
      <nav aria-label="Versions" className="hidden lg:sticky lg:top-4 lg:block lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto">
        <div className="mb-2 flex min-h-8 items-center justify-between gap-3 px-3">
          <h2 className="text-sm font-medium text-foreground">Versions</h2>
          {canManage && (
            <Button type="button" className={HEIGHT} onClick={onNew}>
              New release
            </Button>
          )}
        </div>

        {loading && rows.length === 0 && <p role="status" className="px-3 text-sm text-muted-foreground">Loading versions</p>}
        {failed && onRetry && <Notice tone="error" message="The versions could not be loaded" action={{ label: 'Try again', onClick: onRetry }} />}

        {sections.map((section, index) => (
          <div key={section.key} data-section={section.key} className={index === 0 ? undefined : 'mt-6'}>
            {headings && <h3 className="mb-2 px-3 text-xs text-muted-foreground">{section.heading}</h3>}
            <ul className="flex flex-col gap-1">
              {section.rows.map((row) => (
                <li key={row.id}>
                  <RailRow row={row} active={row.version === selected} onSelect={onSelect} now={now} />
                </li>
              ))}
            </ul>
          </div>
        ))}

        {more}
      </nav>

      <div className="flex flex-wrap items-end gap-3 lg:hidden">
        {/* The column above is hidden in a narrow window, and a failed list there is a select with one version in it: the sentence and the way to try again are on this side too. */}
        {failed && onRetry && (
          <div className="w-full">
            <Notice tone="error" message="The versions could not be loaded" action={{ label: 'Try again', onClick: onRetry }} />
          </div>
        )}

        <div className="min-w-0 flex-1 basis-56">
          <label htmlFor={selectId} className="mb-1 block text-xs text-muted-foreground">
            Version
          </label>
          <select
            id={selectId}
            value={selected ?? ''}
            onChange={(event) => onSelect(event.target.value)}
            className={cn('w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground', HEIGHT, FOCUS)}
          >
            {selected !== null && !rows.some((row) => row.version === selected) && <option value={selected}>{selected}</option>}
            {sections.map((section) => (
              <optgroup key={section.key} label={section.heading}>
                {section.rows.map((row) => (
                  <option key={row.id} value={row.version}>
                    {optionText(row, now)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        {canManage && (
          <Button type="button" className={HEIGHT} onClick={onNew}>
            New release
          </Button>
        )}
        {more && <div className="w-full">{more}</div>}
      </div>
    </>
  )
}

const optionText = (row: Release, now?: Date): string =>
  [row.version, row.is_current ? 'Current' : null, releaseDay(row, now) || null, row.title].filter(Boolean).join(' · ')

function RailRow({ row, active, onSelect, now }: { row: Release; active: boolean; onSelect: (version: string) => void; now?: Date }) {
  const day = releaseDay(row, now)

  return (
    <button
      type="button"
      data-version={row.version}
      aria-current={active ? 'true' : undefined}
      onClick={() => onSelect(row.version)}
      className={cn(
        'flex min-h-10 w-full flex-col gap-1 rounded-lg px-3 py-2 text-left transition-colors sm:min-h-8',
        FOCUS,
        // The chosen row: a tint and a full inset ring. Its text stays the foreground colour, because the primary blue on its own 10% tint is 4.32:1 and the small text here needs 4.5:1.
        active ? 'bg-primary/10 ring-1 ring-primary/25 ring-inset' : 'hover:bg-muted',
      )}
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="flex items-baseline gap-2">
          <span className="text-sm font-medium text-foreground tabular-nums">{row.version}</span>
          {row.is_current && <span className="text-xs text-muted-foreground">Current</span>}
        </span>
        {day && <span className="text-xs text-muted-foreground tabular-nums">{day}</span>}
      </span>
      <span className="truncate text-sm text-foreground">{row.title}</span>
    </button>
  )
}
