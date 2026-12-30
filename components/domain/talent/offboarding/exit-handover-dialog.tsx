'use client'

/**
 * Talent Management -> Offboarding -> an exit case: the "Hand over" box of one row of the handover list.
 *
 * It asks who takes over (the organisation's current employees, from the same pick-list the task screens use, which no longer offers anybody who left, and without the person who is leaving),
 * then asks one plain question naming them and how many, and only then hands over EVERY id of the row. What comes back is passed on for the list to show: the server may refuse some tasks
 * (HR may not move every one), and says why for each.
 */

import * as React from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Skeleton } from '@/components/ui/skeleton'
import type { LaravelContext } from '@/lib/laravel-context'
import { failureView, handOverWords, reportsOutcome, taskOutcome, type HandOverOutcome, type RowView } from '@/lib/talent/exit-access'
import type { ExitAccessService, PickablePerson } from '@/services/talent/exit-access'

type People = { phase: 'loading' } | { phase: 'ready'; list: PickablePerson[] } | { phase: 'failed'; message: string }

export interface ExitHandoverDialogProps {
  row: RowView
  /** The person who is leaving: named in the words, and not offered as the one to take over. */
  from: { id: string | null; name: string }
  context: LaravelContext
  service: ExitAccessService
  onClose: () => void
  /** Called with what happened once the hand over has gone through. */
  onDone: (outcome: HandOverOutcome, row: RowView) => void
  /** Where focus goes when the box closes (hooks/use-return-focus.ts). */
  onCloseAutoFocus?: (event: Event) => void
}

export function ExitHandoverDialog({ row, from, context, service, onClose, onDone, onCloseAutoFocus }: ExitHandoverDialogProps) {
  const pickerId = React.useId()
  const [people, setPeople] = React.useState<People>({ phase: 'loading' })
  const [attempt, setAttempt] = React.useState(0)
  const [chosen, setChosen] = React.useState('')
  const [asking, setAsking] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [trouble, setTrouble] = React.useState<string | null>(null)

  React.useEffect(() => {
    let alive = true

    service.getPeople(context).then(
      (list) => {
        if (alive) setPeople({ phase: 'ready', list })
      },
      (error: unknown) => {
        if (alive) setPeople({ phase: 'failed', message: failureView(error, 'The list of people could not be loaded.').sentence })
      },
    )

    return () => {
      alive = false
    }
  }, [service, context, attempt])

  const retry = () => {
    setPeople({ phase: 'loading' })
    setAttempt((count) => count + 1)
  }

  const options = people.phase === 'ready' ? people.list.filter((person) => person.value !== from.id) : []
  const who = options.find((option) => option.value === chosen)?.label ?? 'the person you chose'
  const words = handOverWords(row, from.name, who)

  const hand = async () => {
    if (chosen === '' || busy) return

    setBusy(true)
    setTrouble(null)

    try {
      const outcome =
        row.key === 'reports'
          ? reportsOutcome(await service.handOverReports(context, row.ids, chosen), row.ids, who)
          : taskOutcome(await service.handOverTasks(context, row.ids, chosen), row.ids, row.titles, who)

      onDone(outcome, row)
    } catch (error) {
      setTrouble(failureView(error, 'The hand over did not work, and nothing was changed.').sentence)
    } finally {
      setBusy(false)
      setAsking(false)
    }
  }

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open && !busy) onClose()
        }}
      >
        <DialogContent
          className="w-[calc(100%-2rem)] max-w-lg"
          onCloseAutoFocus={onCloseAutoFocus}
          // The list of people is not a layer of the box: Escape closes the list first, and only the next Escape closes the box.
          onEscapeKeyDown={(event) => {
            if (document.querySelector('[role="combobox"][aria-expanded="true"]')) event.preventDefault()
          }}
        >
          <DialogHeader>
            <DialogTitle>{words.dialogTitle}</DialogTitle>
            <DialogDescription>{words.dialogHelp}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <span id={pickerId} className="text-xs font-semibold text-muted-foreground">
              {words.pickerLabel}
            </span>

            {people.phase === 'loading' && <Skeleton role="status" aria-label="Loading people" className="h-11 w-full motion-reduce:animate-none" />}

            {people.phase === 'failed' && (
              <div role="alert" className="flex flex-col gap-2 rounded-md border border-destructive/30 bg-card p-3">
                <p className="break-words text-sm text-foreground">{people.message}</p>
                <Button type="button" variant="outline" className="h-11 w-full sm:w-auto sm:self-start" onClick={retry}>
                  Try again
                </Button>
              </div>
            )}

            {people.phase === 'ready' && options.length === 0 && <p className="text-sm text-muted-foreground">There is nobody to hand over to.</p>}

            {people.phase === 'ready' && options.length > 0 && (
              <SearchableSelect
                aria-label={words.pickerLabel}
                options={options}
                value={chosen}
                onChange={(value) => {
                  setChosen(value)
                  setTrouble(null)
                }}
                placeholder="Choose a person"
                searchPlaceholder="Type a name"
                emptyMessage="Nobody with that name"
                className="[&>button]:h-11"
              />
            )}
          </div>

          {trouble && (
            <p role="alert" className="break-words rounded-md border border-destructive/30 bg-card px-3 py-2 text-sm text-foreground">
              {trouble}
            </p>
          )}

          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" className="h-11 w-full sm:w-auto" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" className="h-11 w-full sm:w-auto" disabled={chosen === '' || busy} onClick={() => setAsking(true)}>
              Hand over
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={asking}
        onOpenChange={(open) => {
          if (!open && !busy) setAsking(false)
        }}
        title={words.question.title}
        description={words.question.description}
        confirmLabel={words.question.confirmLabel}
        tone={words.question.tone}
        busy={busy}
        onConfirm={() => void hand()}
      />
    </>
  )
}
