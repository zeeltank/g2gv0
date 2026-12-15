'use client'

import { ChevronDown, ChevronUp } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import type { FieldRow as FieldRowData, MoveDirection } from '@/lib/fields/types'
import { COPY } from './copy'
import { chipsOf, typeTitle } from './editor-model'
import { TypeIcon } from './type-icon'

export interface FieldRowItemProps {
  row: FieldRowData
  /** Position in its list, from 0, and how long the list is: the first row cannot go up and the last cannot go down. */
  index: number
  count: number
  /** May this person reorder it. */
  movable: boolean
  /** A change to this row is on its way. */
  busy: boolean
  onOpen: (row: FieldRowData) => void
  onMove?: (row: FieldRowData, direction: MoveDirection) => void
  /** Present on a hidden row: puts it back on the forms. */
  onShow?: (row: FieldRowData) => void
}

/**
 * One custom field in its place: a type icon, the name, chips for what is unusual about it, and Up and Down buttons.
 *
 * Reordering is two buttons of 32 px and not a drag, so it works from a keyboard, a switch and a thumb (WCAG 2.5.7), and no drag library is needed. A button at
 * the end of its list says it cannot move with `aria-disabled` and stays focusable: a disabled button would drop focus to the page the moment a field reaches
 * the top, and the person pressing Up again would have to find their place.
 */
export function FieldRowItem({ row, index, count, movable, busy, onOpen, onMove, onShow }: FieldRowItemProps) {
  const chips = chipsOf(row)
  const hidden = row.state === 'hidden'
  const first = index === 0
  const last = index === count - 1

  const move = (direction: MoveDirection, blocked: boolean) => {
    if (!blocked && !busy) onMove?.(row, direction)
  }

  return (
    <li className="flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-card px-3 py-2">
      <button
        type="button"
        onClick={() => onOpen(row)}
        className="flex min-h-8 min-w-48 flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <TypeIcon type={row.type} className="text-muted-foreground" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-foreground">{row.label}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {typeTitle(row.type)}
            {hidden && row.answers > 0 ? ` · ${COPY.answersCount(row.answers)}` : ''}
          </span>
        </span>
      </button>

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {chips.map((chip) => (
            <Badge key={chip} variant="muted">
              {chip}
            </Badge>
          ))}
        </div>
      )}

      {hidden && onShow && (
        <Button type="button" variant="outline" size="sm" aria-label={COPY.showAgainFor(row.label)} onClick={() => onShow(row)}>
          {COPY.showAgain}
        </Button>
      )}

      {!hidden && movable && (
        <div className="flex items-center gap-1">
          <IconButton type="button" variant="ghost" aria-label={COPY.moveUp(row.label)} aria-disabled={first || busy ? true : undefined} onClick={() => move('up', first)} className={first ? 'opacity-40' : undefined}>
            <ChevronUp className="size-4" aria-hidden="true" />
          </IconButton>
          <IconButton type="button" variant="ghost" aria-label={COPY.moveDown(row.label)} aria-disabled={last || busy ? true : undefined} onClick={() => move('down', last)} className={last ? 'opacity-40' : undefined}>
            <ChevronDown className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
      )}
    </li>
  )
}
