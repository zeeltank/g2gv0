'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { PlatformApiError } from '@/lib/platform/client'
import { decideApproval, getApprovalInbox, type ApprovalDecision, type ApprovalItem } from '@/lib/platform/approvals'
import { errorInfo } from '@/lib/automation/errors'
import { BUTTON_TOUCH, CHIP_BASE } from '../panel/look'
import { Notice, SignInAgain } from '../panel/Notice'

/** The server's own sentence for this refusal, said before asking so a person is not made to wait for the answer. */
export const REASON_NEEDED = 'Say why, so the person who started this knows.'

const LOAD_FAILED = 'Your approvals could not be loaded. Check your connection and try again.'
const SEND_FAILED = 'Your answer could not be sent. Check your connection and try again.'

interface Said {
  tone: 'success' | 'error'
  text: string
  signedOut?: boolean
}

/**
 * What a workflow has asked ME to decide, and the two buttons that answer it.
 *
 * The list is only the questions put to the signed-in person (the server decides which); this screen decides no rights. An answer is Approve or Reject, with a reason the
 * person may write (needed to reject when the workflow asked for one). The server wakes the workflow at once, so the screen takes the question off the list and says what
 * the server said. A question that moved on while the screen was open (somebody else answered, the workflow was cancelled) is a 404 or a 409: the sentence is shown and the
 * list is read again, so the screen never keeps showing a question that is not there.
 *
 * Never a toast (gone before it is read on a phone): the sentence stays on the page until the person does something else.
 */
export function ApprovalsInbox() {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [items, setItems] = useState<ApprovalItem[]>([])
  const [loadProblem, setLoadProblem] = useState<Said | null>(null)
  const [page, setPage] = useState<Said | null>(null)
  const [reasons, setReasons] = useState<Readonly<Record<number, string>>>({})
  const [notes, setNotes] = useState<Readonly<Record<number, Said>>>({})
  const [busy, setBusy] = useState<ReadonlySet<number>>(() => new Set())
  const inFlight = useRef(new Set<number>())

  // The same pattern as the workflow list: the read is started from a microtask, so no state is set synchronously inside the effect, and `load()` asks for another read by
  // moving a token. Refresh and "the question moved on" both use it, and a read that finishes after the screen has gone is ignored.
  const [token, setToken] = useState(0)
  useEffect(() => {
    let gone = false
    queueMicrotask(async () => {
      try {
        const inbox = await getApprovalInbox()
        if (gone) return
        setItems(inbox.items)
        setLoadProblem(null)
        setState('ready')
      } catch (cause) {
        if (gone) return
        const info = errorInfo(cause, LOAD_FAILED)
        setLoadProblem({ tone: 'error', text: info.message, signedOut: info.signedOut })
        setState((previous) => (previous === 'ready' ? 'ready' : 'failed'))
      }
    })

    return () => {
      gone = true
    }
  }, [token])
  const load = useCallback(() => setToken((value) => value + 1), [])

  const mark = (id: number, on: boolean) =>
    setBusy((previous) => {
      const next = new Set(previous)
      if (on) next.add(id)
      else next.delete(id)

      return next
    })

  const note = (id: number, said: Said | null) =>
    setNotes((previous) => {
      const next = { ...previous }
      if (said) next[id] = said
      else delete next[id]

      return next
    })

  async function answer(item: ApprovalItem, decision: ApprovalDecision) {
    if (inFlight.current.has(item.id)) return
    const reason = (reasons[item.id] ?? '').trim()
    if (decision === 'rejected' && item.require_comment && reason === '') {
      note(item.id, { tone: 'error', text: REASON_NEEDED })

      return
    }

    inFlight.current.add(item.id)
    mark(item.id, true)
    note(item.id, null)
    setPage(null)
    try {
      const result = await decideApproval(item.id, decision, reason)
      setItems((previous) => previous.filter((row) => row.id !== item.id))
      setPage({ tone: 'success', text: `${item.title}: ${result.message}` })
    } catch (cause) {
      const info = errorInfo(cause, SEND_FAILED)
      const moved = cause instanceof PlatformApiError && (cause.status === 404 || cause.status === 409)
      if (moved) {
        // The question is not the truth any more: say so on the page (the row is about to leave) and read the list again.
        setPage({ tone: 'error', text: `${item.title}: ${info.message}` })
        load()
      } else {
        note(item.id, { tone: 'error', text: info.message, signedOut: info.signedOut })
      }
    } finally {
      inFlight.current.delete(item.id)
      mark(item.id, false)
    }
  }

  return (
    <section aria-label="My approvals" className="space-y-4" aria-busy={state === 'loading'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {state === 'ready' ? (items.length === 1 ? '1 request is waiting for you' : `${items.length} requests are waiting for you`) : ''}
        </p>
        <Button type="button" variant="ghost" className={BUTTON_TOUCH} onClick={load} disabled={state === 'loading'}>
          <RefreshCw className="size-4" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {page ? <Notice tone={page.tone}>{page.text}</Notice> : null}
      {loadProblem ? (
        <Notice tone="error">
          {loadProblem.text}
          {loadProblem.signedOut ? <SignInAgain /> : null}
        </Notice>
      ) : null}

      {state === 'loading' ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {state === 'ready' && items.length === 0 ? <p className="text-sm text-muted-foreground">Nothing is waiting for you.</p> : null}

      <ul className="space-y-3">
        {items.map((item) => {
          const said = notes[item.id]
          const working = busy.has(item.id)
          const reasonId = `approval-reason-${item.id}`

          return (
            <li key={item.id} data-approval={item.id} aria-labelledby={`approval-title-${item.id}`} className="space-y-3 rounded-lg border border-border bg-card p-4">
              <div className="space-y-1">
                <h2 id={`approval-title-${item.id}`} className="text-base font-medium text-foreground">
                  {item.title}
                </h2>
                {item.body !== '' ? <p className="whitespace-pre-line text-sm text-muted-foreground">{item.body}</p> : null}
                <p className="text-xs text-muted-foreground">
                  {[`From “${item.workflow.name}”`, item.asked_at ? `asked ${item.asked_at.label}` : null, item.about ? `about ${item.about}` : null].filter(Boolean).join(' · ')}
                </p>
                {item.reminded || item.escalated ? (
                  <p className="flex flex-wrap gap-2 pt-1">
                    {item.reminded ? <span className={`${CHIP_BASE} border-border`}>Reminder sent</span> : null}
                    {item.escalated ? <span className={`${CHIP_BASE} border-border`}>Passed up</span> : null}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1">
                <label htmlFor={reasonId} className="text-sm text-foreground">
                  {item.require_comment ? 'Reason (needed to reject)' : 'Reason (optional)'}
                </label>
                <Textarea
                  id={reasonId}
                  rows={2}
                  maxLength={255}
                  value={reasons[item.id] ?? ''}
                  disabled={working}
                  onChange={(event) => {
                    const value = event.target.value
                    setReasons((previous) => ({ ...previous, [item.id]: value }))
                    if (said) note(item.id, null)
                  }}
                  aria-invalid={said?.tone === 'error' && !said.signedOut ? true : undefined}
                />
              </div>

              {said ? (
                <Notice tone={said.tone}>
                  {said.text}
                  {said.signedOut ? <SignInAgain /> : null}
                </Notice>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button type="button" className={BUTTON_TOUCH} disabled={working} onClick={() => void answer(item, 'approved')} aria-label={`Approve: ${item.title}`}>
                  Approve
                </Button>
                <Button type="button" variant="outline" className={BUTTON_TOUCH} disabled={working} onClick={() => void answer(item, 'rejected')} aria-label={`Reject: ${item.title}`}>
                  Reject
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
