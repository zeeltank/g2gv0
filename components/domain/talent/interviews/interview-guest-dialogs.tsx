'use client'

/**
 * THE HR SIDE OF THE OUTSIDE-GUEST DOOR, in the Interviews tab (Talent interviewer programme, wave 3, 26 Dec 2026, slice S5).
 *
 *   AddGuestDialog       "Add guest interviewer": a name and an e-mail address (a plain refusal for a person who has an account). The answer says whether the details were e-mailed and, when they were not,
 *                        why. The passcode is never in that answer.
 *   GuestAccessDialog    "Access details", for ADMINISTRATORS AND HR ONLY (the screen mounts it for nobody else, and nothing is asked of the server before it is mounted): the link, the Interview ID, the
 *                        passcode, when the access ends and whether it was opened; Copy all (one block ready for WhatsApp or a mail); Send e-mail; Make new details (the old ones stop working at
 *                        once); Switch off. It works the same when e-mail is off: copy the details and send them yourself.
 *   GuestAccessNote      the words beside a guest's name in the list of who is on an interview, and the button that opens the dialog.
 *
 * THE LINK is built HERE, in the browser, from the address this screen is open at (`window.location.origin`) and the Interview ID: it opens the page of the same site whatever the server's own
 * FRONTEND_URL says (that setting is unset on production), and the server's link is never used. Copy buttons say "Copied" in WORDS. Both dialogs are opened from state, so the screen gives focus
 * back with `onCloseAutoFocus` (hooks/use-return-focus.ts).
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { interviewGuestsService, type GuestAccessDetails, type GuestAccessState } from '@/services/talent/interview-guests'
import { formatDay } from '../my-talent-shared'
import { BulkDialogFrame, FailureAlert } from '../recruitment/bulk-dialog-parts'

/* ------------------------------------------------------------------ *
 * Words and the pieces that are pure
 * ------------------------------------------------------------------ */

/** What a guest's access is, in words (never a colour alone). */
export function guestAccessWords(state: GuestAccessState, opened: boolean): string {
  switch (state) {
    case 'locked':
      return 'locked for a while after wrong passcodes'
    case 'expired':
      return 'access has ended'
    case 'revoked':
      return 'access switched off'
    default:
      return opened ? 'access on, opened' : 'access on, not opened yet'
  }
}

/** The address of the guest page, from the address THIS screen is open at (so it works even when the server's own front-end address is not set). */
export function guestLinkFor(accessId: string, origin: string): string {
  return `${origin.replace(/\/+$/, '')}/interview?id=${encodeURIComponent(accessId)}`
}

/** The block a person pastes into WhatsApp or a mail. No candidate, no job, no score: only what the guest needs to get in. */
export function copyAllText(details: Pick<GuestAccessDetails, 'name' | 'access_id' | 'passcode' | 'expires_at'>, origin: string): string {
  const lines = [`Guest interviewer access for ${details.name}`]
  if (details.access_id) lines.push(`Open this page: ${guestLinkFor(details.access_id, origin)}`, `Interview ID: ${details.access_id}`)
  if (details.passcode) lines.push(`Passcode: ${details.passcode}`)
  const ends = formatDay(details.expires_at)
  if (ends) lines.push(`The access ends on ${ends}.`)

  return lines.join('\n')
}

function stateSentence(details: GuestAccessDetails): string {
  switch (details.state) {
    case 'locked':
      return 'Locked for a while: too many wrong passcodes were typed. It opens again by itself, or make new details to clear it now.'
    case 'expired':
      return 'The access has ended. Make new details to give this guest three more days.'
    case 'revoked':
      return 'The access is switched off. Make new details to switch it on again.'
    default:
      return 'The access is on.'
  }
}

const openedSentence = (details: GuestAccessDetails): string => {
  const day = formatDay(details.last_opened_at)
  return day ? `Last opened on ${day}.` : 'Not opened yet.'
}

const originNow = (): string => (typeof window !== 'undefined' ? window.location.origin : '')

/** A plain sentence from whatever a call threw (the server's own words when it wrote some). */
function sentenceOf(error: unknown, fallback: string): string {
  // `fetch` itself rejects with a TypeError when there is no connection at all
  if (error instanceof TypeError) return 'The server could not be reached. Check your connection and try again.'

  return error instanceof Error && error.message && !/^API Error:\s*\d{3}/.test(error.message.trim()) ? error.message : fallback
}

/** Puts text on the clipboard; false when the browser will not let it. */
async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    // an older browser, or a page that is not secure: a hidden box and the old command
    try {
      const box = document.createElement('textarea')
      box.value = value
      box.setAttribute('readonly', '')
      box.style.position = 'fixed'
      box.style.opacity = '0'
      document.body.appendChild(box)
      box.select()
      const done = document.execCommand('copy')
      document.body.removeChild(box)
      return done
    } catch {
      return false
    }
  }
}

/** A button that copies one thing and says "Copied" (or "Could not copy") in words for a moment. `idle` is what it says before it is pressed. */
function CopyButton({ label, value, idle = 'Copy', primary = false }: { label: string; value: string; idle?: string; primary?: boolean }) {
  const [said, setSaid] = React.useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  React.useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const press = async () => {
    const done = await copyText(value)
    setSaid(done ? 'copied' : 'failed')
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setSaid('idle'), 2500)
  }

  return (
    <Button type="button" variant={primary ? 'default' : 'outline'} size="sm" onClick={() => void press()} aria-label={said === 'idle' && !primary ? `Copy ${label}` : undefined}>
      {said === 'copied' ? 'Copied' : said === 'failed' ? 'Could not copy' : idle}
    </Button>
  )
}

/* ------------------------------------------------------------------ *
 * Add guest
 * ------------------------------------------------------------------ */

export function AddGuestDialog({ interviewId, onClose, onAdded, onCloseAutoFocus }: { interviewId: number; onClose: () => void; onAdded: () => Promise<void> | void; onCloseAutoFocus?: (event: Event) => void }) {
  const ids = React.useId()
  const [name, setName] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [sendEmail, setSendEmail] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [failure, setFailure] = React.useState<string | null>(null)
  const [result, setResult] = React.useState<{ name: string; sent: boolean; reason: string | null } | null>(null)
  const sending = React.useRef(false)

  const ready = name.trim().length >= 2 && name.trim().length <= 120 && /^\S+@\S+\.\S+$/.test(email.trim()) && email.trim().length <= 150

  async function submit() {
    if (!ready || sending.current) return
    sending.current = true
    setBusy(true)
    setFailure(null)

    try {
      const answer = await interviewGuestsService.addGuest(interviewId, { name: name.trim(), email: email.trim(), sendEmail })
      setResult({ name: answer.participant.name, sent: answer.email_sent, reason: answer.email_reason })
      setName('')
      setEmail('')
      try {
        await onAdded()
      } catch {
        /* the list asks again by itself next time */
      }
    } catch (cause) {
      setFailure(sentenceOf(cause, 'The guest could not be added. Nothing was changed.'))
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  return (
    <BulkDialogFrame
      title="Add guest interviewer"
      description="An outside expert who has no account here. They get a link, an Interview ID and a passcode."
      busy={busy}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        <>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            {result ? 'Done' : 'Cancel'}
          </Button>
          <Button type="button" disabled={busy || !ready} onClick={() => void submit()}>
            {busy ? 'Adding' : result ? 'Add another guest' : 'Add guest'}
          </Button>
        </>
      }
    >
      <FailureAlert sentence={failure} />
      {result ? (
        <div role="status" className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground" data-testid="add-guest-result">
          <p>{result.name} was added.</p>
          <p className="mt-1 text-muted-foreground">{result.sent ? 'The details were e-mailed to them.' : `The details were not e-mailed. ${result.reason ?? ''} Open Access details to copy them and send them yourself.`.replace(/\s+/g, ' ')}</p>
        </div>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${ids}-name`} className="text-sm font-medium text-foreground">
          Name
        </label>
        <Input id={`${ids}-name`} value={name} disabled={busy} maxLength={120} autoComplete="off" placeholder="Dr. Asha Rao" onChange={(event) => { setName(event.target.value); if (failure) setFailure(null) }} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${ids}-email`} className="text-sm font-medium text-foreground">
          E-mail
        </label>
        <Input id={`${ids}-email`} type="email" value={email} disabled={busy} maxLength={150} autoComplete="off" placeholder="name@example.com" onChange={(event) => { setEmail(event.target.value); if (failure) setFailure(null) }} />
        <p className="text-xs text-muted-foreground">Not a person who works here: they would sign in with their own account.</p>
      </div>
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input type="checkbox" checked={sendEmail} disabled={busy} onChange={(event) => setSendEmail(event.target.checked)} className="size-4 rounded border-input" />
        E-mail the details now
      </label>
    </BulkDialogFrame>
  )
}

/* ------------------------------------------------------------------ *
 * Access details (administrators and HR only)
 * ------------------------------------------------------------------ */

type Asking = 'none' | 'renew' | 'off'

export function GuestAccessDialog({
  interviewId,
  participantId,
  name,
  onClose,
  onChanged,
  onCloseAutoFocus,
}: {
  interviewId: number
  participantId: number
  name: string
  onClose: () => void
  /** The details changed (new ones made, switched off): the screen asks for the interviews again. */
  onChanged?: () => Promise<void> | void
  onCloseAutoFocus?: (event: Event) => void
}) {
  const [details, setDetails] = React.useState<GuestAccessDetails | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [failure, setFailure] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [asking, setAsking] = React.useState<Asking>('none')
  const [note, setNote] = React.useState<string | null>(null)
  const [mailReason, setMailReason] = React.useState<string | null>(null)
  const [attempt, setAttempt] = React.useState(0)

  // ONE read when the dialog opens (and one more only if the person asks to try again): every read is a line in the audit log
  React.useEffect(() => {
    let cancelled = false
    void interviewGuestsService
      .access(interviewId, participantId)
      .then((answer) => {
        if (!cancelled) setDetails(answer.access)
      })
      .catch((cause) => {
        if (!cancelled) setFailure(sentenceOf(cause, 'The access details could not be read. Try again in a moment.'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [interviewId, participantId, attempt])

  const changed = async () => {
    try {
      await onChanged?.()
    } catch {
      /* the list asks again by itself next time */
    }
  }

  const act = async (what: 'renew' | 'off') => {
    if (busy) return
    setBusy(true)
    setFailure(null)
    setNote(null)

    try {
      const answer = what === 'renew' ? await interviewGuestsService.regenerate(interviewId, participantId) : await interviewGuestsService.revoke(interviewId, participantId)
      setDetails(answer.access)
      setMailReason(null)
      setNote(what === 'renew' ? 'New details are made. The old ID and passcode no longer work. Copy the new ones or send the e-mail.' : 'Switched off. This guest can no longer open the interview.')
      setAsking('none')
      await changed()
    } catch (cause) {
      setFailure(sentenceOf(cause, 'That could not be done. Nothing was changed.'))
    } finally {
      setBusy(false)
    }
  }

  const sendMail = async () => {
    if (busy) return
    setBusy(true)
    setFailure(null)
    setNote(null)

    try {
      const answer = await interviewGuestsService.resend(interviewId, participantId)
      if (answer.sent) {
        setMailReason(null)
        setNote('The details were e-mailed to the guest.')
      } else {
        setMailReason(answer.reason ?? 'The e-mail could not be sent.')
      }
      await changed()
    } catch (cause) {
      setFailure(sentenceOf(cause, 'The e-mail could not be sent. Copy the details and send them yourself.'))
    } finally {
      setBusy(false)
    }
  }

  const origin = originNow()
  const live = details !== null && details.access_id !== null
  const link = live && details.access_id ? guestLinkFor(details.access_id, origin) : null

  return (
    <BulkDialogFrame
      title="Access details"
      description={`${details?.name ?? name}, guest interviewer`}
      busy={busy}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Close
        </Button>
      }
    >
      {loading ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading the access details
        </p>
      ) : null}

      <FailureAlert sentence={failure} />
      {failure && details === null && !loading ? (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setLoading(true)
              setFailure(null)
              setAttempt((count) => count + 1)
            }}
          >
            Try again
          </Button>
        </div>
      ) : null}

      {note ? (
        <p role="status" className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground">
          {note}
        </p>
      ) : null}

      {details ? (
        <>
          <div className="space-y-0.5 text-sm">
            <p className="text-foreground">{stateSentence(details)}</p>
            <p className="text-muted-foreground">{openedSentence(details)}</p>
          </div>

          <dl className="grid grid-cols-1 gap-3">
            {/* a switched-off access has nothing to hand out: the old link, ID and passcode stop working, so they are not shown (Make new details brings them back) */}
            {details.state === 'revoked' ? null : (
              <>
                <div>
                  <dt className="text-xs text-muted-foreground">Link</dt>
                  <dd className="mt-0.5 flex flex-wrap items-center justify-between gap-2 text-sm text-foreground">
                    <span className="min-w-0 break-all" data-testid="guest-link">{link ?? 'No link: the access was cleared. Make new details.'}</span>
                    {link ? <CopyButton label="the link" value={link} /> : null}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Interview ID</dt>
                  <dd className="mt-0.5 flex flex-wrap items-center justify-between gap-2 text-sm text-foreground">
                    <span data-testid="guest-id">{details.access_id ?? 'None'}</span>
                    {details.access_id ? <CopyButton label="the Interview ID" value={details.access_id} /> : null}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Passcode</dt>
                  <dd className="mt-0.5 flex flex-wrap items-center justify-between gap-2 text-sm text-foreground">
                    <span className="tabular-nums" data-testid="guest-passcode">{details.passcode ?? 'None'}</span>
                    {details.passcode ? <CopyButton label="the passcode" value={details.passcode} /> : null}
                  </dd>
                </div>
              </>
            )}
            <div>
              <dt className="text-xs text-muted-foreground">Access ends</dt>
              <dd className="mt-0.5 text-sm text-foreground">{formatDay(details.expires_at) ?? 'Not set'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">E-mail</dt>
              <dd className="mt-0.5 break-all text-sm text-foreground">{details.email || 'None'}</dd>
            </div>
          </dl>

          {details.state === 'revoked' ? null : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <CopyButton label="everything" idle="Copy all" primary value={copyAllText(details, origin)} />
                <Button type="button" variant="outline" size="sm" disabled={busy || mailReason !== null || !live} onClick={() => void sendMail()}>
                  Send e-mail
                </Button>
              </div>
              {mailReason ? (
                <p role="status" className="text-sm text-muted-foreground" data-testid="mail-reason">
                  The e-mail was not sent. {mailReason}
                </p>
              ) : null}
            </>
          )}

          {asking === 'none' ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setAsking('renew')}>
                Make new details
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={busy || details.state === 'revoked'} onClick={() => setAsking('off')}>
                Switch off
              </Button>
            </div>
          ) : (
            <div role="group" aria-label={asking === 'renew' ? 'Make new details' : 'Switch off'} className="space-y-3 border-t border-border pt-3">
              <p className="text-sm text-foreground">
                {asking === 'renew'
                  ? 'This makes a new passcode. The old ID and passcode stop working at once, also for a guest who is signed in now, and you will need to send the new ones.' + (details.state === 'revoked' ? ' It also switches the access on again.' : '')
                  : 'This guest will no longer be able to open the interview, and a guest who is signed in now is signed out. You can switch it on again by making new details.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" disabled={busy} onClick={() => void act(asking === 'renew' ? 'renew' : 'off')}>
                  {busy ? 'Working' : asking === 'renew' ? 'Make new details' : 'Switch off'}
                </Button>
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setAsking('none')}>
                  {asking === 'renew' ? 'Keep the old ones' : 'Keep it on'}
                </Button>
              </div>
            </div>
          )}
        </>
      ) : null}
    </BulkDialogFrame>
  )
}

/* ------------------------------------------------------------------ *
 * The note beside a guest's name in the list of who is on an interview
 * ------------------------------------------------------------------ */

/** "(guest, access on, not opened yet)" and, for administrators and HR, the button that opens the dialog. A recruiter reads the words and has no button. */
export function GuestAccessNote({ name, accessState, opened, canSeeDetails, onShowDetails }: { name: string; accessState: GuestAccessState | null; opened: boolean; canSeeDetails: boolean; onShowDetails: (opener: HTMLElement) => void }) {
  return (
    <>
      <span>; guest{accessState ? `, ${guestAccessWords(accessState, opened)}` : ''}</span>
      {canSeeDetails ? (
        <button
          type="button"
          onClick={(event) => onShowDetails(event.currentTarget)}
          aria-label={`Access details of ${name}`}
          className="ml-2 inline-flex min-h-6 items-center rounded-sm text-xs text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Access details
        </button>
      ) : null}
    </>
  )
}
