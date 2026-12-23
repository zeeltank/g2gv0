'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { applyAnswer, noteFor, readAnswer, type SlaFill, type SlaNote } from '@/lib/task/sla-default'
import { taskService } from '@/services/task'

/**
 * The due date the server suggests for a priority, on the Create Task form.
 *
 * `ask(priority, assigneeId?)` is called when a person picks a priority, or changes the one person the task is for. The server counts the working hours; the answer goes into the
 * form's own `dueDate` (and `timeEnd`) only where the rules of `lib/task/sla-default.ts` allow: never over a day or time a person typed or picked. The hook keeps what it filled so
 * it can tell its own value from a person's, and gives back `note`, the line that says what happened, only while the form still holds what it filled.
 *
 * An answer to a pick that a later pick has replaced is dropped, and so is a failed call: neither changes anything, and neither says anything. `enabled` is false when a task is being
 * edited: an existing task's due date is never suggested over. `reset` is for when the form is emptied or closed.
 */
export function useSlaDefault({ enabled, dueDate, timeEnd, setDueDate, setTimeEnd }: {
  enabled: boolean
  dueDate: string
  timeEnd: string
  setDueDate: (value: string) => void
  setTimeEnd: (value: string) => void
}) {
  const [fill, setFill] = useState<SlaFill | null>(null)
  // What the form holds NOW, for the answer that arrives later: the values of the render it was asked in may be out of date by then. Written after each render, read only in the answer.
  const latest = useRef({ dueDate, timeEnd, fill })
  // The number of the newest question. An answer carries the number it was asked with; one that is not the newest is out of date.
  const newest = useRef(0)

  useEffect(() => {
    latest.current = { dueDate, timeEnd, fill }
  })

  const ask = useCallback((priority: string, assigneeId?: string) => {
    const ticket = ++newest.current
    if (!enabled || priority.trim() === '') return

    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) return

    taskService.getSlaDefault(context, { priority, assigneeId })
      .then((response) => {
        if (ticket !== newest.current) return

        const before = latest.current
        const outcome = applyAnswer({ dueDate: before.dueDate, timeEnd: before.timeEnd }, before.fill, readAnswer(response.data))

        // Remembered at once, so a second answer that lands before the next render reads what this one did.
        latest.current = { dueDate: outcome.fields.dueDate, timeEnd: outcome.fields.timeEnd, fill: outcome.fill }
        if (outcome.fields.dueDate !== before.dueDate) setDueDate(outcome.fields.dueDate)
        if (outcome.fields.timeEnd !== before.timeEnd) setTimeEnd(outcome.fields.timeEnd)
        setFill(outcome.fill)
      })
      .catch(() => {
        // A failed call changes nothing and says nothing: the due date is simply the person's to type.
      })
  }, [enabled, setDueDate, setTimeEnd])

  /** Forget what was filled and drop any answer still on its way. */
  const reset = useCallback(() => {
    newest.current += 1
    setFill(null)
  }, [])

  const note: SlaNote | null = noteFor({ dueDate, timeEnd }, fill)

  return { ask, reset, note }
}
