'use client'

import { useState } from 'react'
import { AlertCircle, CheckCircle2, XCircle } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { RecordDrawer } from '@/components/shared/scaffolds'
import { channelLabel } from '@/lib/communication/states'
import type { MessageDetail } from '@/lib/communication/types'
import { describePlatformError } from '@/lib/platform/client'
import { fetchMessage, retryMessage } from '@/services/communication'

import { MessageStateBadge } from './state-badge'
import { useLoad } from './use-load'

/**
 * One message in full: where it is now, what happened to it in order, and why it went out through the account it did.
 *
 * Retry is offered only when the API says it may be (`can.retry`); otherwise the API's own sentence is shown in its place ("Check with the provider"), because a message
 * whose outcome is unknown must not be sent again by reflex.
 */
export function MessageDrawer({
  id,
  moduleKey,
  onClose,
  onChanged,
}: {
  id: number | string
  moduleKey?: string
  onClose: () => void
  /** Called after a retry, so the list behind the drawer shows the new state. */
  onChanged: () => void
}) {
  const message = useLoad<MessageDetail>(() => fetchMessage(id, moduleKey), 'The message could not be loaded.', `${id}|${moduleKey ?? ''}`)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const detail = message.data

  async function retry() {
    setBusy(true)
    setNotice(null)
    setProblem(null)

    try {
      await retryMessage(id, moduleKey)
      setNotice('It is queued to be sent again.')
      message.reload()
      onChanged()
    } catch (cause) {
      // A 409 carries the reason as one sentence ("This message already reached the provider"): it is shown as it came.
      setProblem(describePlatformError(cause, 'It could not be sent again. Check your connection and try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <RecordDrawer
      open
      onClose={onClose}
      title={detail ? detail.type_label : 'Message'}
      description={detail ? `${channelLabel(detail.channel)} to ${detail.recipient_label}` : undefined}
      busy={busy}
      width="lg"
    >
      {message.loading && !detail && (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}

      {!detail && !message.loading && (
        <ErrorState className="py-8" title="The message could not be loaded" description={message.error ?? 'Check your connection and try again.'} retry={message.reload} />
      )}

      {detail && (
        <div className="space-y-6">
          <section className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <MessageStateBadge state={detail.state} channel={detail.channel} label={detail.state_label} />
              <span className="text-sm text-muted-foreground">{detail.created_at_label}</span>
            </div>
            {detail.reason_sentence && <p className="text-sm text-foreground">{detail.reason_sentence}</p>}
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Sent through</dt>
                <dd className="text-foreground">{detail.account_label ?? 'No account was used'}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Handed to</dt>
                <dd className="text-foreground">{detail.provider_label}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Attempts</dt>
                <dd className="text-foreground">{detail.attempts}</dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="message-timeline" className="space-y-2">
            <h3 id="message-timeline" className="text-sm font-semibold text-foreground">What happened</h3>
            {detail.timeline.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing has happened to this message yet.</p>
            ) : (
              <ol className="space-y-3 border-l border-border pl-4">
                {detail.timeline.map((step, index) => (
                  <li key={`${step.at_label}-${index}`} className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <MessageStateBadge state={step.state} channel={detail.channel} />
                      <span className="text-xs text-muted-foreground">{step.at_label}</span>
                    </div>
                    <p className="text-sm text-foreground">{step.sentence}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section aria-labelledby="message-why" className="space-y-2">
            <h3 id="message-why" className="text-sm font-semibold text-foreground">Why this account</h3>
            {detail.why.length === 0 ? (
              <p className="text-sm text-muted-foreground">No reason was recorded for the choice of account.</p>
            ) : (
              <ol className="space-y-2">
                {detail.why.map((step, index) => (
                  <li key={`${step.step}-${index}`} className="flex items-start gap-2 text-sm">
                    {step.passed
                      ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                      : <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />}
                    <span className="text-foreground">
                      <span className="sr-only">{step.passed ? 'Passed: ' : 'Did not pass: '}</span>
                      {step.sentence}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {detail.body && (
            <section aria-labelledby="message-body" className="space-y-2">
              <h3 id="message-body" className="text-sm font-semibold text-foreground">The message</h3>
              <p className="whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/30 p-3 text-sm text-foreground">{detail.body}</p>
            </section>
          )}

          <section className="space-y-2">
            {detail.can.retry ? (
              <Button type="button" className="min-h-10" disabled={busy} onClick={() => void retry()}>
                {busy ? 'Retrying…' : 'Retry'}
              </Button>
            ) : (
              detail.can.retry_sentence && <p className="text-sm text-muted-foreground">{detail.can.retry_sentence}</p>
            )}
            <div aria-live="polite" className="text-sm">
              {notice && <p className="text-foreground">{notice}</p>}
              {problem && (
                <p className="flex items-start gap-2 text-destructive">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>{problem}</span>
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </RecordDrawer>
  )
}
