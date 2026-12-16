'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { formatSpan, parseDay } from '@/lib/gantt/dates'
import { fitsInOneBatch, MAX_BATCH_MOVES, type MoveDependentsProposal } from '@/lib/gantt/deps'
import type { DateWindow } from '@/lib/gantt/model'

/**
 * "MOVE DEPENDENTS": A PREVIEW, THEN ONE BATCH (CONTRACT D6, DT-16; lib/gantt/deps.ts `proposeMoveDependents`).
 *
 * Nothing is ever moved by itself: a drag that breaks a line draws the line broken and the strip says so, and the person decides. This popover lists exactly which tasks would move and
 * where (and for how many days), which ones cannot move and why, and one button that sends them all in ONE request: all or nothing. A proposal longer than the route takes (100) is not
 * split, because a split would break "all or nothing": it says so instead.
 */

export interface MoveDependentsProps {
  /** Worked out when the popover opens, from the dates on screen at that moment. */
  compute: () => MoveDependentsProposal | null
  referenceYear: number
  /** Sends the batch. Resolves with the sentence that refused it, or null when it was applied. */
  onApply: (proposal: MoveDependentsProposal) => Promise<string | null>
}

function spanOf(window: DateWindow, referenceYear: number): string {
  const due = window.due === null ? null : parseDay(window.due)
  const start = window.start === null ? null : parseDay(window.start)
  if (due === null) return 'no date'
  return start === null ? `due ${formatSpan(due, due, referenceYear)}` : formatSpan(start, due, referenceYear)
}

export function MoveDependents({ compute, referenceYear, onApply }: MoveDependentsProps) {
  const [open, setOpen] = useState(false)
  const [proposal, setProposal] = useState<MoveDependentsProposal | null>(null)
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)

  const change = (next: boolean) => {
    setOpen(next)
    if (next) {
      setProposal(compute())
      setRefusal(null)
    }
  }

  const apply = async () => {
    if (!proposal) return
    setBusy(true)
    const answer = await onApply(proposal)
    setBusy(false)
    if (answer === null) setOpen(false)
    else setRefusal(answer)
  }

  const moves = proposal?.moves ?? []
  const blocked = proposal?.blocked ?? []
  const tooMany = moves.length > MAX_BATCH_MOVES

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" data-gantt-move-dependents>
          Move dependents
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" data-gantt-preview className="w-96 space-y-3 text-sm">
        {moves.length === 0 && blocked.length === 0 && <p>Nothing needs to move: every task already starts after the one it depends on.</p>}
        {moves.length > 0 && (
          <>
            <p className="font-medium">{moves.length === 1 ? 'Move 1 task later' : `Move ${moves.length} tasks later`}</p>
            <ul className="max-h-56 space-y-1.5 overflow-y-auto">
              {moves.map((move) => (
                <li key={move.taskId} data-gantt-preview-move={move.taskId}>
                  <span className="font-medium">{move.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    Now {spanOf(move.from, referenceYear)}
                    <span className="block">
                      Then {spanOf(move.to, referenceYear)}, {move.deltaDays === 1 ? '1 day' : `${move.deltaDays} days`} later
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        {blocked.length > 0 && (
          <div className="space-y-1">
            <p className="font-medium">Cannot be moved</p>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              {blocked.map((entry) => (
                <li key={entry.taskId} data-gantt-preview-blocked={entry.taskId}>
                  <span className="text-foreground">{entry.title}</span>: {entry.reason}
                </li>
              ))}
            </ul>
          </div>
        )}
        {tooMany && <p role="alert">Too many tasks to move at once ({moves.length}, at most {MAX_BATCH_MOVES}). Move some of them by hand.</p>}
        {refusal && (
          <p role="alert" data-gantt-preview-refusal className="text-destructive">
            {refusal}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => change(false)}>
            Cancel
          </Button>
          <Button type="button" size="sm" disabled={busy || !proposal || !fitsInOneBatch(proposal)} onClick={() => void apply()} data-gantt-preview-apply>
            {busy ? 'Moving…' : moves.length === 1 ? 'Move 1 task' : `Move ${moves.length} tasks`}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
