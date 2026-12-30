'use client'

/**
 * Talent Management -> Offboarding -> an exit case: the way into the draft final dues.
 *
 * On the clearance checklist of an exit case the row "Final Dues Calculation" (the row with id `c7`, or any row whose words say final dues: an older case holds its own copy of the checklist)
 * gets one button, "Open draft". It opens the draft in a dialog, the way the case file opens its other detail boxes, and reads it only then. Every other row draws nothing. The dialog has a
 * "Close" button and no way to save, send, post or export anything.
 */

import * as React from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useReturnFocus } from '@/hooks/use-return-focus'
import type { LaravelContext } from '@/lib/laravel-context'
import { isFinalDuesRow } from '@/lib/talent/final-dues'
import type { ExitAccessService } from '@/services/talent/exit-access'
import { FinalDuesCard } from './final-dues-card'

export interface FinalDuesOpenerProps {
  /** A row of the clearance checklist. */
  task: { id?: string | number | null; item?: string | null }
  context: LaravelContext
  /** The exit case this is about (the id the offboarding endpoints take). */
  caseId: string | number
  /** Another service, for a test. */
  service?: ExitAccessService
}

export function FinalDuesOpener({ task, context, caseId, service }: FinalDuesOpenerProps) {
  const [open, setOpen] = React.useState(false)
  const focus = useReturnFocus()

  if (!isFinalDuesRow(task)) return null

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="mt-2 h-11 w-full sm:w-auto sm:self-start"
        onClick={(event) => {
          focus.remember(event.currentTarget)
          setOpen(true)
        }}
      >
        Open draft
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto" onCloseAutoFocus={focus.onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>Final dues</DialogTitle>
            <DialogDescription>A draft for HR to check. Nothing here is saved, sent or paid.</DialogDescription>
          </DialogHeader>

          {open && <FinalDuesCard context={context} caseId={caseId} service={service} />}

          <DialogFooter>
            <Button type="button" variant="outline" className="h-11 w-full sm:w-auto" onClick={() => setOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
