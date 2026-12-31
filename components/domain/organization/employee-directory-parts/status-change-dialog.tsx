'use client'

/**
 * Asking before somebody is deactivated or their access is restored (S2, 31 Dec 2026), in place of the browser's own confirm box.
 *
 *   const { ask, dialog } = useStatusChange(async (change) => { …write it, throw the server's sentence when it refuses… })
 *   ask({ employee, next: 0, from: 'menu' })      // opens the question
 *   return <>…{dialog}</>
 *
 * The question says what will happen in plain words (lib/organization/former-employees.ts). "Deactivate" and "Keep" for a deactivation (Keep is the button that is focused, so Enter does
 * nothing destructive); "Restore access" and "Cancel" for a restore. While the change is being written the buttons are off and the question cannot be dismissed. When the server
 * refuses (the last administrator, the person themselves), the question STAYS open and says the server's own sentence under the text, so what was refused is read where it was asked and
 * nothing behind it changed; the person answers Keep. When it works the question closes and `perform` has already updated the screen.
 */

import * as React from 'react'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { deactivateQuestion, restoreQuestion } from '@/lib/organization/former-employees'
import type { Employee } from '@/types/employee'

/** What is being asked: who, which way (0 deactivate, 1 restore), and where it was asked from (a row's menu, or the banner of the record). */
export interface StatusChange {
  employee: Employee
  next: 0 | 1
  from: 'menu' | 'drawer'
}

/** `afterClose` runs once the question has closed and focus has been given back: the screen uses it to bring the notice into view (focus must not scroll the page away from it). */
export function useStatusChange(perform: (change: StatusChange) => Promise<void>, afterClose?: () => void) {
  // The last question stays after it closes, so its words do not vanish while the dialog fades out.
  const [asked, setAsked] = React.useState<StatusChange | null>(null)
  const [open, setOpen] = React.useState(false)
  const [working, setWorking] = React.useState(false)
  const [error, setError] = React.useState('')

  const ask = React.useCallback((change: StatusChange) => {
    setAsked(change)
    setError('')
    setOpen(true)
  }, [])

  async function confirm() {
    if (!asked || working) return

    setWorking(true)
    setError('')
    try {
      await perform(asked)
      setOpen(false)
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'The change was not saved. Try again.')
    } finally {
      setWorking(false)
    }
  }

  // A question opened from a row's menu has no trigger of its own for Radix to give focus back to: it goes back to that row's menu button, and when the row has left the list (the person
  // was deactivated or restored) to the open tab, so a keyboard user is not dropped at the top of the page.
  const onCloseAutoFocus = (event: Event) => {
    if (asked?.from === 'menu') {
      const id = String(asked.employee.id)
      const trigger = Array.from(document.querySelectorAll<HTMLElement>('[data-row-actions]')).find((element) => element.getAttribute('data-row-actions') === id)
        ?? document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')

      if (trigger) {
        event.preventDefault()
        // Without preventScroll, focusing the open tab (at the top) would scroll the page up, away from the notice that says what just happened.
        trigger.focus({ preventScroll: true })
      }
    }
    afterClose?.()
  }

  const question = asked ? (asked.next === 0 ? deactivateQuestion(asked.employee.full_name) : restoreQuestion(asked.employee.full_name)) : null

  const dialog = (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next && !working) setOpen(false) }}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-lg" onCloseAutoFocus={onCloseAutoFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>{question?.title}</AlertDialogTitle>
          <AlertDialogDescription>{question?.body}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <AlertDialogCancel asChild>
            <Button variant="outline" className="h-11 w-full sm:h-8 sm:w-auto" disabled={working}>
              {question?.keep}
            </Button>
          </AlertDialogCancel>
          <Button
            variant={asked?.next === 0 ? 'destructive' : 'default'}
            className="h-11 w-full sm:h-8 sm:w-auto"
            onClick={() => void confirm()}
            disabled={working}
          >
            {working ? 'Working…' : question?.confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { ask, dialog }
}
