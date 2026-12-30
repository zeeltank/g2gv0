'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { getLaravelContext } from '@/lib/laravel-context'
import { dutyLinksService, type DutySuggestion } from '@/services/task/duty-links'

/**
 * "LOOKS LIKE THIS DUTY" while a task is being assigned (S1, 30 Dec 2026, item B).
 *
 * After a title is typed for ONE person, the server proposes up to three duties of that person's roles that look like it. Nothing is chosen for the person: each one has an Attach button and an Ignore button,
 * and only Attach changes what is sent with the task (`jobrole_task_id`, which the server checks against the organisation before it trusts it). A title typed from scratch used to carry no duty at all, so the
 * written procedure of the duty never reached the task.
 *
 * It helps and never blocks: a failed or empty answer draws nothing. The attachment is remembered WITH the title and the person it was made for, so editing the title or changing the person takes it back
 * (`attachedDutyFor`): a link made for one sentence never travels with another.
 */

/** A duty the person chose for this title and this assignee. */
export type DutyAttachment = { id: string; duty: string; title: string; assigneeId: string }

/** The duty id to send with the task: only while the title and the person are still the ones it was attached for, and only for ONE person (a duty belongs to a role). */
export function attachedDutyFor(attached: DutyAttachment | null, title: string, assignees: readonly string[]): string {
  return attached !== null && assignees.length === 1 && assignees[0] === attached.assigneeId && title.trim() === attached.title ? attached.id : ''
}

/** A title shorter than this is still being typed: nothing is asked for it. */
export const MIN_TITLE = 8

/** How long the typing has to rest before the server is asked. */
export const REST_MS = 350

export function DutySuggestions({ title, assigneeId, attached, onAttach }: {
  title: string
  /** The one person the task is for; null for nobody or for several (a duty belongs to a role, so there is nothing to propose then). */
  assigneeId: string | null
  attached: DutyAttachment | null
  onAttach: (attachment: DutyAttachment | null) => void
}) {
  const text = title.trim()
  const key = assigneeId !== null && assigneeId !== '' && text.length >= MIN_TITLE ? `${assigneeId}|${text}` : ''
  const [answer, setAnswer] = useState<{ key: string; items: DutySuggestion[] }>({ key: '', items: [] })
  const [ignored, setIgnored] = useState<readonly string[]>([])

  useEffect(() => {
    if (key === '' || assigneeId === null) return
    let stale = false
    const timer = setTimeout(async () => {
      try {
        const response = await dutyLinksService.suggestions(getLaravelContext(), text, assigneeId)
        if (!stale) setAnswer({ key, items: Array.isArray(response?.data) ? response.data : [] })
      } catch {
        if (!stale) setAnswer({ key, items: [] })   // a help, never a blocker
      }
    }, REST_MS)
    return () => { stale = true; clearTimeout(timer) }
  }, [key, text, assigneeId])

  const holding = attached !== null && attached.assigneeId === assigneeId && attached.title === text
  if (holding) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid="duty-attached">
        <span>Linked to the duty <span className="font-medium text-foreground">{attached.duty}</span>.</span>
        <Button type="button" variant="link" size="xs" className="h-auto p-0" onClick={() => onAttach(null)}>Remove link</Button>
      </p>
    )
  }

  const shown = answer.key === key && key !== '' ? answer.items.filter((item) => !ignored.includes(`${key}|${item.id}`)) : []
  if (shown.length === 0 || assigneeId === null) return null

  return (
    <div role="group" aria-label="Duties that look like this task" className="space-y-2 rounded-lg border border-primary/20 bg-primary/5 p-3">
      <p className="text-xs text-muted-foreground">This looks like a duty of this person&apos;s role. Attach one and the task carries the duty&apos;s procedure.</p>
      <ul className="space-y-2">
        {shown.map((item) => (
          <li key={item.id} className="flex items-start justify-between gap-3 text-sm">
            <span className="min-w-0">
              <span className="block break-words">{item.duty}</span>
              <span className="text-xs text-muted-foreground">{item.jobrole}</span>
            </span>
            <span className="flex shrink-0 gap-1">
              <Button type="button" size="sm" aria-label={`Attach the duty: ${item.duty}`} onClick={() => onAttach({ id: String(item.id), duty: item.duty, title: text, assigneeId })}>Attach</Button>
              <Button type="button" size="sm" variant="ghost" aria-label={`Ignore the duty: ${item.duty}`} onClick={() => setIgnored((previous) => [...previous, `${key}|${item.id}`])}>Ignore</Button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
