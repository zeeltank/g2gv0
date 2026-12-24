'use client'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { HelpEntry } from '@/services/help-guides/types'
import { placeText, type GuideGroup } from './guide-model'

/**
 * The list of guides: one row each, no cards.
 *
 * A row is one button. It says what the guide is (the title), what the reader will be able to do (the one-line summary) and where it sits
 * (the module and screen), and pressing it opens the guide. Nothing else is on the row, so there is one thing to do and it is obvious.
 *
 * Rows are separated by space and a quiet divider, not boxes. The selected row takes a tint and a full hairline; there is no bar down one side.
 */

export interface GuideListProps {
  groups: readonly GuideGroup[]
  selectedId: number | null
  onSelect: (entry: HelpEntry) => void
  /**
   * What the second line of a row says. In a module the heading above the rows already says "Start here" or "How to", so a row names its screen;
   * across modules (a search, "All guides") the module is what tells two rows apart, so a row names that too.
   */
  meta: 'screen' | 'module-and-type'
  /** An accessible name for the whole list, for a person using a screen reader. */
  label: string
}

export function GuideList({ groups, selectedId, onSelect, meta, label }: GuideListProps) {
  return (
    <div role="group" aria-label={label} className="space-y-1">
      {groups.map((group) => (
        <section key={group.key} aria-label={group.label}>
          {group.label && <h3 className="px-3 pt-4 pb-1 text-xs font-medium text-muted-foreground">{group.label}</h3>}
          <ul>
            {group.entries.map((entry) => (
              <GuideRow key={entry.id} entry={entry} selected={entry.id === selectedId} meta={meta} onSelect={onSelect} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function GuideRow({
  entry,
  selected,
  meta,
  onSelect,
}: {
  entry: HelpEntry
  selected: boolean
  meta: GuideListProps['meta']
  onSelect: (entry: HelpEntry) => void
}) {
  const where = meta === 'screen' ? (entry.place_name ?? 'The whole module') : placeText(entry)
  const draft = entry.status === 'draft'

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(entry)}
        aria-current={selected ? 'true' : undefined}
        className={cn(
          'flex min-h-14 w-full touch-manipulation flex-col gap-1 rounded-lg px-3 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
          // Selected: tint plus a full inset ring. The text on it is the foreground colour (14.92:1 on the 10% tint); the primary blue was 4.32:1 and the muted
          // grey 4.28:1 there, under the 4.5:1 AA asks of small text, so the secondary lines take the foreground at 70% (6.05:1).
          selected ? 'bg-primary/10 ring-1 ring-primary/25 ring-inset' : 'hover:bg-muted',
        )}
      >
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 text-sm font-medium break-words text-foreground">{entry.title}</span>
          {draft && (
            <Badge variant="muted" className="shrink-0">
              Draft
            </Badge>
          )}
        </span>
        {entry.summary && <span className={cn('line-clamp-2 text-[13px] leading-5', selected ? 'text-foreground/70' : 'text-muted-foreground')}>{entry.summary}</span>}
        <span className={cn('text-xs', selected ? 'text-foreground/70' : 'text-muted-foreground')}>
          {meta === 'module-and-type' ? `${entry.content_type_label} · ${where}` : where}
        </span>
      </button>
    </li>
  )
}
