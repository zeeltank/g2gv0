'use client'

import { useState } from 'react'
import { AlertCircle, CheckCircle2, MinusCircle } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { Field } from '@/components/shared/scaffolds'
import { explainView, newIdempotencyKey, outcomeLines, sendAllowed } from '@/lib/communication/explain'
import type { ExplainResult, MessageTypeRow, Recipient, SendResult } from '@/lib/communication/types'
import { PlatformApiError, describePlatformError } from '@/lib/platform/client'
import { explainSend, fetchMessageTypes, sendMessage } from '@/services/communication'

import { useLoad } from './use-load'

type Explained = { result: ExplainResult } | { error: string }

interface Prepared {
  type: MessageTypeRow | null
  explained: Explained[]
}

const recipientName = (recipient: Recipient, index: number) => recipient.name ?? recipient.address ?? `Recipient ${index + 1}`

async function prepare(module: string, typeKey: string, recipients: readonly Recipient[]): Promise<Prepared> {
  const [types, explained] = await Promise.all([
    fetchMessageTypes({ module }),
    // ONE recipient per call (CONTRACT 9b answer 9): a dialog with several asks once for each.
    Promise.all(
      recipients.map(async (recipient): Promise<Explained> => {
        try {
          return {
            result: await explainSend({
              type_key: typeKey,
              recipient: { ...(recipient.user_id !== undefined ? { user_id: recipient.user_id } : {}), ...(recipient.address ? { address: recipient.address } : {}) },
              module,
            }),
          }
        } catch (cause) {
          return { error: describePlatformError(cause, 'It could not be checked how this would be sent. Try again.') }
        }
      }),
    ),
  ])

  return { type: types.types.find((row) => row.key === typeKey) ?? null, explained }
}

function Body({
  module: moduleKey,
  typeKey,
  recipients,
  variables,
  onClose,
}: {
  module: string
  typeKey: string
  recipients: readonly Recipient[]
  variables: Record<string, string>
  onClose: () => void
}) {
  const prepared = useLoad<Prepared>(() => prepare(moduleKey, typeKey, recipients), 'It could not be checked how this would be sent.', `${moduleKey}|${typeKey}|${JSON.stringify(recipients)}`)
  // One key for this dialog: pressing Send twice asks the server for one send, not two.
  const [idempotencyKey] = useState(() => newIdempotencyKey())
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [sent, setSent] = useState<SendResult | null>(null)

  const data = prepared.data
  const fields = data?.type?.variables ?? []
  const valueOf = (key: string) => typed[key] ?? variables[key] ?? ''
  const allowed = data ? sendAllowed(data.explained.map((entry) => ('result' in entry ? entry.result : null))) : false

  async function send() {
    setBusy(true)
    setProblem(null)
    setErrors({})

    try {
      const merged: Record<string, string> = { ...variables }
      for (const field of fields) merged[field.key] = valueOf(field.key)

      setSent(await sendMessage({ type_key: typeKey, recipients: [...recipients], variables: merged, module: moduleKey, idempotency_key: idempotencyKey }))
    } catch (cause) {
      if (cause instanceof PlatformApiError && Object.keys(cause.fieldErrors).length > 0) {
        setErrors(cause.fieldErrors)
        setProblem(cause.message)
      } else {
        setProblem(describePlatformError(cause, 'It could not be sent. Check your connection and try again.'))
      }
    } finally {
      setBusy(false)
    }
  }

  const lines = sent ? outcomeLines(sent.results) : []

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader className="shrink-0">
          <DialogTitle>{data?.type ? `Send: ${data.type.label}` : 'Send a message'}</DialogTitle>
          <DialogDescription>{sent ? 'This is what happened to each message.' : 'Check how it will be sent, then press Send.'}</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-1 py-1">
          {prepared.loading && !data && (
            <div className="space-y-2" aria-busy="true">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          )}

          {!data && !prepared.loading && (
            <ErrorState className="py-8" title="This could not be checked" description={prepared.error ?? 'Check your connection and try again.'} retry={prepared.reload} />
          )}

          {data && !sent && (
            <>
              {data.type === null && <p className="text-sm text-destructive">This kind of message is not available here.</p>}

              {fields.length > 0 && (
                <div className="space-y-3">
                  {fields.map((field) => (
                    <Field key={field.key} label={field.label} hint={`For example: ${field.example}`} error={errors[field.key] ?? errors[`variables.${field.key}`]}>
                      {(control) => (
                        <Input {...control} className="h-10" value={valueOf(field.key)} onChange={(event) => setTyped((current) => ({ ...current, [field.key]: event.target.value }))} />
                      )}
                    </Field>
                  ))}
                </div>
              )}

              <ul className="space-y-3">
                {recipients.map((recipient, index) => {
                  const entry = data.explained[index]
                  const view = entry && 'result' in entry ? explainView(entry.result) : null

                  return (
                    <li key={`${recipient.user_id ?? recipient.address ?? index}`} className="space-y-1 rounded-lg border border-border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="break-all text-sm font-medium text-foreground">{recipientName(recipient, index)}</p>
                        {view && <StatusBadge variant={view.tone === 'good' ? 'success' : view.tone === 'warn' ? 'warning' : 'error'}>{view.heading}</StatusBadge>}
                      </div>
                      {/* The sentence is the server's, in full: which account it will go out through, or why it will not go. */}
                      {entry && 'result' in entry && <p className="text-sm text-foreground">{entry.result.sentence}</p>}
                      {entry && 'error' in entry && <p className="text-sm text-destructive">{entry.error}</p>}
                    </li>
                  )
                })}
              </ul>

              {problem && (
                <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>{problem}</span>
                </p>
              )}
            </>
          )}

          {sent && (
            <ul className="space-y-3" aria-live="polite">
              {lines.map((line, index) => (
                <li key={`${line.recipient}-${index}`} className="space-y-1 rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="break-all text-sm font-medium text-foreground">{line.recipient}</p>
                    <StatusBadge
                      variant={line.tone}
                      icon={line.tone === 'error' ? <AlertCircle className="size-3.5" aria-hidden /> : line.tone === 'warning' ? <MinusCircle className="size-3.5" aria-hidden /> : <CheckCircle2 className="size-3.5" aria-hidden />}
                    >
                      {line.label}
                    </StatusBadge>
                  </div>
                  <p className="text-sm text-foreground">{line.sentence}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <DialogFooter className="shrink-0">
          {sent ? (
            <Button type="button" className="min-h-10" onClick={onClose}>Close</Button>
          ) : (
            <>
              <Button type="button" variant="outline" className="min-h-10" disabled={busy} onClick={onClose}>Cancel</Button>
              <Button type="button" className="min-h-10" disabled={busy || !allowed || data?.type === null} onClick={() => void send()}>
                {busy ? 'Sending…' : 'Send'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Sends one kind of message to the people it is given, from any screen.
 *
 * ── THE DECISION IS SHOWN BEFORE THE BUTTON ─────────────────────────────────
 *
 * On opening, `POST /explain` is asked once for each recipient, and its sentence is drawn under the name: "Will be sent from the HR mailbox because HR has its own
 * mailbox", or the refusal in words. Send is offered only when at least one of them can be sent. The words are the server's, never composed here.
 *
 * The caller supplies `variables` it already knows (a name, a date); the dialog asks for the rest of what the message needs. The body is rebuilt each time the dialog
 * opens, so nothing typed in one send is carried into the next.
 */
export function SendMessageDialog({
  open,
  onClose,
  module,
  typeKey,
  recipients,
  variables = {},
}: {
  open: boolean
  onClose: () => void
  module: string
  typeKey: string
  recipients: readonly Recipient[]
  variables?: Record<string, string>
}) {
  if (!open) return null

  return <Body module={module} typeKey={typeKey} recipients={recipients} variables={variables} onClose={onClose} />
}
