'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Mail, MessageCircle, MessageSquare, Send, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { copyProblem, parseAddresses } from '@/lib/crm/email-copies'
import { CHANNEL_LIMITS, type MessageChannel, type MessageDraft } from '@/lib/crm/message-channels'
import { BOOKING_ADDED, BOOKING_HELP, BOOKING_PRESENT, hasBookingButton, withBookingButton } from '@/lib/signals/outreach-calls-model'
import { crmService } from '@/services/crm'
import type { CrmEmailTemplate, CrmRecipientMessages } from '@/types/crm'
import { MessageDraftPanel } from './message-draft-panel'

export type { MessageChannel }

/** The gated e-mail send (the Outreach send box) needs a message of at least this many characters: the server's own rule for a message it writes. */
const MIN_GATED_BODY = 20
const SHORT_EMAIL = 'An email needs at least 20 characters.'

/** What the dialog hands to a gated e-mail send: everything it knows about this send. */
export interface EmailSendInput {
  ids: string[]
  recipients?: RecipientInfo[]
  subject: string
  body: string
  messages?: CrmRecipientMessages
  /** The saved draft that is open, and the person it belongs to, when one is. */
  draftId?: number
  recipientId?: string
  cc: string[]
  bcc: string[]
}

/** The answer, in the shape the dialog already reads from the send route. */
export interface EmailSendAnswer {
  message: string
  data: { sent: number; failed: number; skipped: number; results?: unknown[] }
}

const CHANNEL_OPTIONS: { label: string; value: string }[] = [
  { label: 'Email (SMTP / Outlook)', value: 'email' },
  { label: 'SMS (SMS Gateway)', value: 'sms' },
  { label: 'WhatsApp (Meta Cloud API)', value: 'whatsapp' },
]

export interface RecipientInfo {
  id: string
  name?: string
  email?: string | null
  phone?: string | null
  /** A few lines about the recipient for the AI to write from, when they are not a CRM record. */
  context?: string
}

/** A message saved earlier (Outreach Messages) that can be picked, edited and sent from this box. It belongs to one recipient. */
export interface SavedDraft {
  id: number
  recipientId: string
  label: string
  subject: string
  body: string
  status: string
}

/** What the caller does around a direct send of a saved draft, so its stored status stays true. `start` runs BEFORE anything is dispatched (a refusal stops the send); `finish` after. */
export interface SavedDraftHooks {
  start: (input: { draftId: number; channel: MessageChannel; subject: string; body: string }) => Promise<void>
  finish: (input: { draftId: number; channel: MessageChannel; ok: boolean; detail: string }) => Promise<void>
}

interface Props {
  /** Drafts saved earlier for these recipients. When given (with `savedDraftHooks`), a picker above the message fills it from one, and Send goes to that draft's recipient only. */
  savedDrafts?: SavedDraft[]
  savedDraftHooks?: SavedDraftHooks
  /**
   * When given, email gets a "Save as draft" button next to Send. It keeps the text without sending it, and returns the sentence to show afterwards.
   * Outreach uses it to put the message in its own Messages list for approval. `draftId` is set when a saved draft is open: it is then updated, not duplicated.
   */
  onSaveDraft?: (input: { ids: string[]; subject: string; body: string; messages?: CrmRecipientMessages; draftId?: number }) => Promise<string>
  isOpen: boolean
  onClose: () => void
  onSent: (message: string) => void
  /** `communication` = recipients that are not CRM records (Outreach people): their email and phone come in `recipients`. */
  relatedType: 'lead' | 'organization' | 'contact' | 'communication'
  ids: string[]
  recipients?: RecipientInfo[]
  initialChannel?: MessageChannel
  /**
   * When given, E-mail is sent by this function instead of the `/api/crm/bulk-message` route (the Outreach send box passes the server's gated send). The saved-draft hooks are then not
   * used for e-mail: the server claims and records the message itself. SMS and WhatsApp are unchanged.
   */
  sendEmail?: (input: EmailSendInput) => Promise<EmailSendAnswer>
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function hasContactFor(channel: MessageChannel, r: RecipientInfo): boolean {
  if (channel === 'email') return EMAIL_PATTERN.test((r.email || '').trim())
  return (r.phone || '').replace(/\D/g, '').length >= 10
}

export function BulkSendMessageDialog({
  savedDrafts,
  savedDraftHooks,
  onSaveDraft,
  isOpen,
  onClose,
  onSent,
  relatedType,
  ids: allIds,
  recipients: allRecipients,
  initialChannel = 'email',
  sendEmail,
}: Props) {
  const context = useMemo(() => getLaravelContext(), [])
  const [channel, setChannel] = useState<MessageChannel>(initialChannel)

  // Email state
  const [subject, setSubject] = useState('')
  const [emailBody, setEmailBody] = useState('')
  const [templates, setTemplates] = useState<CrmEmailTemplate[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState('')
  // The "Add booking button" helper (the Outreach send box only): what the last press did, and the box it adds to.
  const [bookingAction, setBookingAction] = useState<'added' | 'present' | null>(null)
  const emailBodyBox = useRef<HTMLTextAreaElement>(null)

  // SMS state
  const [smsMessage, setSmsMessage] = useState('')

  // WhatsApp state
  const [waMessage, setWaMessage] = useState('')

  // AI drafts for several recipients, one reviewed message each. Null = one shared message.
  const [drafts, setDrafts] = useState<MessageDraft[] | null>(null)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [prevOpen, setPrevOpen] = useState(false)

  const [directWaLink, setDirectWaLink] = useState<string | null>(null)

  // Cc and Bcc (e-mail only): the text typed; the lists are worked out from it below.
  const [copiesOpen, setCopiesOpen] = useState(false)
  const [ccText, setCcText] = useState('')
  const [bccText, setBccText] = useState('')

  // The saved draft open in the editor, if any. Its text is what is shown (and may be edited); sending it also claims and then finishes the stored draft.
  const [draftId, setDraftId] = useState<number | null>(null)
  const openDraft = draftId === null ? null : (savedDrafts ?? []).find((d) => d.id === draftId) ?? null
  // With a saved draft open, everything below (who is counted, drafted for, validated and sent to) is that draft's recipient and nobody else.
  const ids = useMemo(() => (openDraft ? [openDraft.recipientId] : allIds), [openDraft, allIds])
  const recipients = useMemo(() => (openDraft ? allRecipients?.filter((r) => String(r.id) === openDraft.recipientId) : allRecipients), [openDraft, allRecipients])

  // Sync state on open
  if (isOpen && !prevOpen) {
    setPrevOpen(true)
    setDraftId(null)
    setChannel(initialChannel)
    setError('')
    setDirectWaLink(null)
    setDrafts(null)
    setCopiesOpen(false)
    setCcText('')
    setBccText('')
    setBookingAction(null)
  } else if (!isOpen && prevOpen) {
    setPrevOpen(false)
  }

  // Pre-calculate recipient contact readiness for the active channel
  const recipientSummary = useMemo(() => {
    if (!recipients || recipients.length === 0) {
      return { total: ids.length, valid: ids.length, invalid: 0, missingContact: false }
    }
    const validCount = recipients.filter((r) => hasContactFor(channel, r)).length
    return {
      total: recipients.length,
      valid: validCount,
      invalid: recipients.length - validCount,
      missingContact: validCount === 0,
    }
  }, [recipients, ids.length, channel])

  // Records the AI can draft for: those reachable on this channel.
  const draftableIds = useMemo(() => {
    if (!recipients || recipients.length === 0) return ids
    return recipients.filter((r) => hasContactFor(channel, r)).map((r) => String(r.id))
  }, [recipients, ids, channel])

  const limit = CHANNEL_LIMITS[channel].body
  const singleText = channel === 'email' ? emailBody : channel === 'sms' ? smsMessage : waMessage

  // Load email templates when channel is email
  useEffect(() => {
    if (!isOpen || channel !== 'email' || !isLaravelContextReady(context)) return
    let active = true
    crmService
      .getEmailTemplates(context, { perPage: 100, sortBy: 'name', sortDir: 'asc' })
      .then((res) => {
        if (active) setTemplates(res.data.items || [])
      })
      .catch(() => {
        // Optional template picker falls back silently
      })
    return () => {
      active = false
    }
  }, [isOpen, channel, context])

  const applyTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId)
    const t = templates.find((item) => item.id === templateId)
    if (t) {
      setSubject(t.subject || '')
      setEmailBody(t.body || '')
    }
  }

  /** Puts the booking button on a line of its own at the end of the e-mail, once; when it is there already, says so and changes nothing. */
  const addBookingButton = () => {
    const next = withBookingButton(emailBody)
    setBookingAction(next.added ? 'added' : 'present')
    if (!next.added) return
    setEmailBody(next.text)
    queueMicrotask(() => {
      const box = emailBodyBox.current
      if (!box) return
      box.focus()
      box.setSelectionRange(next.text.length, next.text.length)
      box.scrollTop = box.scrollHeight
    })
  }

  const setSingleText = (value: string) => {
    if (channel === 'email') setEmailBody(value)
    else if (channel === 'sms') setSmsMessage(value)
    else setWaMessage(value)
  }

  const changeChannel = (next: MessageChannel) => {
    setChannel(next)
    setError('')
    // Drafts are written for one channel's format and limits, so they do not carry over.
    setDrafts(null)
  }

  const handleDrafts = (generated: MessageDraft[]) => {
    setError('')
    if (draftableIds.length === 1) {
      // One recipient: the draft goes straight into the normal fields to be edited.
      const only = generated[0]
      if (only?.error) {
        setError(only.error)
        return
      }
      if (channel === 'email' && only?.subject) setSubject(only.subject)
      setSingleText(only?.body ?? '')
      setDrafts(null)
      return
    }
    setDrafts(generated)
  }

  const updateDraft = (id: string, patch: Partial<MessageDraft>) =>
    setDrafts((current) => current?.map((d) => (d.id === id ? { ...d, ...patch } : d)) ?? current)

  // What Regenerate should improve rather than restart from.
  const existingText = useMemo<Record<string, string>>(() => {
    if (drafts) return Object.fromEntries(drafts.filter((d) => d.body).map((d) => [d.id, d.body]))
    return draftableIds.length === 1 && singleText.trim() ? { [draftableIds[0]]: singleText } : {}
  }, [drafts, draftableIds, singleText])

  // Drafts that are complete enough to send for this channel.
  const sendableDrafts = useMemo(
    () => (drafts ?? []).filter((d) => d.body.trim() && (channel !== 'email' || (d.subject || '').trim())),
    [drafts, channel],
  )

  const cc = useMemo(() => parseAddresses(ccText), [ccText])
  const bcc = useMemo(() => parseAddresses(bccText), [bccText])
  const copyError = channel === 'email' ? copyProblem(cc, bcc) : null
  const hasCopies = cc.length > 0 || bcc.length > 0
  // E-mail sent through `sendEmail` is made into an outreach message by the server, which asks for at least 20 characters.
  const gatedEmail = channel === 'email' && sendEmail !== undefined

  const validate = (): string | null => {
    if (!isLaravelContextReady(context)) {
      return 'Your ERP session is unavailable. Please sign in again.'
    }
    if (ids.length === 0) {
      return 'No recipients selected.'
    }
    if (recipientSummary.missingContact) {
      const channelDesc = channel === 'email' ? 'registered email address' : 'registered mobile number'
      return `Selected recipient(s) do not have a ${channelDesc} on file. Please select a record with contact information or edit the record to add it.`
    }
    if (copyError) {
      return copyError
    }
    if (drafts) {
      if (sendableDrafts.length === 0) {
        return channel === 'email'
          ? 'Each message needs a subject and a body. Edit the drafts or generate them again.'
          : 'No message is ready to send. Edit the drafts or generate them again.'
      }
      if (gatedEmail && sendableDrafts.some((d) => d.body.trim().length < MIN_GATED_BODY)) return SHORT_EMAIL
      return null
    }
    if (channel === 'email') {
      if (!subject.trim()) return 'An email subject is required.'
      if (!emailBody.trim()) return 'Email message content is required.'
      if (gatedEmail && emailBody.trim().length < MIN_GATED_BODY) return SHORT_EMAIL
    } else if (channel === 'sms') {
      if (!smsMessage.trim()) return 'An SMS message is required.'
    } else if (channel === 'whatsapp') {
      if (!waMessage.trim()) return 'A WhatsApp message is required.'
    }
    // A saved draft is not held to a channel's limit when it is filled in, so it is checked here, before anything is claimed or sent.
    if (channel !== 'email' && singleText.trim().length > limit) {
      return `This message is ${singleText.trim().length} characters; ${channel === 'sms' ? 'SMS' : 'WhatsApp'} allows ${limit}. Shorten it to send.`
    }
    return null
  }

  /** Puts a saved draft into the editor (or, with "none", leaves it). The draft's recipient becomes the only recipient. */
  const pickSavedDraft = (value: string) => {
    setError('')
    if (value === 'none') {
      setDraftId(null)
      return
    }
    const picked = (savedDrafts ?? []).find((d) => String(d.id) === value)
    if (!picked) return
    setDraftId(picked.id)
    setDrafts(null)
    setSubject(picked.subject)
    setEmailBody(picked.body)
    setSmsMessage(picked.body)
    setWaMessage(picked.body)
  }

  const handleSubmit = async () => {
    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }

    setSubmitting(true)
    setError('')
    setDirectWaLink(null)

    // A saved draft is claimed first: that stores the text on screen and refuses a draft that is already being sent or was sent, so nothing goes out twice. Nothing is dispatched if it refuses.
    // Through `sendEmail` the server claims and records the message itself, so a saved draft is not claimed here.
    const claimed = !(channel === 'email' && sendEmail) && openDraft && savedDraftHooks ? openDraft : null
    const sentText = singleText.trim()
    if (claimed && savedDraftHooks) {
      try {
        await savedDraftHooks.start({ draftId: claimed.id, channel, subject: channel === 'email' ? subject.trim() : claimed.subject, body: sentText })
      } catch (err) {
        setError(err instanceof Error ? err.message : 'This draft cannot be sent right now.')
        setSubmitting(false)
        return
      }
    }
    // Records how the channel answered on the stored draft. Returns a sentence to add when that could not be saved (the message itself HAS gone out, or failed, either way).
    const finishClaim = async (ok: boolean, detail: string): Promise<string> => {
      if (!claimed || !savedDraftHooks) return ''
      try {
        await savedDraftHooks.finish({ draftId: claimed.id, channel, ok, detail })
        return ''
      } catch (err) {
        return ` The saved draft's status could not be updated (${err instanceof Error ? err.message : 'unknown error'}); check it in Messages.`
      }
    }

    // With reviewed per-recipient drafts, only those recipients are sent to, each with their own text.
    const targetIds = drafts ? sendableDrafts.map((d) => d.id) : ids
    const targetRecipients = drafts ? recipients?.filter((r) => targetIds.includes(String(r.id))) : recipients
    const messages: CrmRecipientMessages | undefined = drafts
      ? Object.fromEntries(sendableDrafts.map((d) => [d.id, { subject: d.subject?.trim(), body: d.body.trim() }]))
      : undefined

    try {
      let res: any = null
      if (channel === 'email' && sendEmail) {
        // With reviewed drafts the shared fields are hidden, so the first reviewed message stands in for them (the server needs a subject and a body; each person still gets their own).
        const first = drafts ? sendableDrafts[0] : undefined
        res = await sendEmail({
          ids: targetIds,
          recipients: targetRecipients,
          subject: (first?.subject || subject).trim(),
          body: (first?.body ?? emailBody).trim(),
          messages,
          draftId: openDraft?.id,
          recipientId: openDraft?.recipientId,
          cc,
          bcc,
        })
      } else if (channel === 'email') {
        res = await crmService.bulkSendEmail(context, {
          relatedType,
          ids: targetIds,
          recipients: targetRecipients,
          subject: subject.trim(),
          body: emailBody.trim(),
          templateId: selectedTemplateId || undefined,
          messages,
          ...(cc.length > 0 ? { cc } : {}),
          ...(bcc.length > 0 ? { bcc } : {}),
        })
      } else if (channel === 'sms') {
        res = await crmService.bulkSendSms(context, relatedType, targetIds, smsMessage.trim(), targetRecipients, messages)
      } else if (channel === 'whatsapp') {
        res = await crmService.bulkSendWhatsapp(context, relatedType, targetIds, waMessage.trim(), targetRecipients, messages)
      }

      if (res?.data?.sent > 0) {
        const note = await finishClaim(true, String(res.message ?? ''))
        onSent(`${res.message}${claimed ? ' The saved draft is now marked as sent.' : ''}${note}`)
        onClose()
      } else if (res?.data?.failed > 0 || (res?.data?.skipped > 0 && res?.data?.sent === 0)) {
        const note = await finishClaim(false, String(res.message ?? ''))
        setError(`${res.message}${note}`)
        const firstDirectLink = res?.data?.results?.find((r: any) => r.directLink)?.directLink
        if (firstDirectLink) {
          setDirectWaLink(firstDirectLink)
        }
      } else {
        // No count came back, so nothing proves it was delivered: the draft is left failed, not sent.
        const note = await finishClaim(false, String(res?.message ?? 'The channel gave no delivery answer.'))
        onSent(`${res?.message || 'Message dispatch completed.'}${note}`)
        onClose()
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unable to send messages. Please try again.'
      const note = await finishClaim(false, reason)
      setError(`${reason}${note}`)
    } finally {
      setSubmitting(false)
    }
  }

  const handleSaveDraft = async () => {
    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const targetIds = drafts ? sendableDrafts.map((d) => d.id) : draftableIds
      const messages: CrmRecipientMessages | undefined = drafts
        ? Object.fromEntries(sendableDrafts.map((d) => [d.id, { subject: d.subject?.trim(), body: d.body.trim() }]))
        : undefined
      const text = await onSaveDraft!({ ids: targetIds, subject: subject.trim(), body: emailBody.trim(), messages, draftId: openDraft?.id })
      onSent(text)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The drafts could not be saved.')
    } finally {
      setSubmitting(false)
    }
  }

  const channelLabel = channel === 'email' ? 'Email' : channel === 'sms' ? 'SMS' : 'WhatsApp'
  const sendCount = drafts ? sendableDrafts.length : ids.length

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              {channel === 'email' && <Mail className="size-4" aria-hidden="true" />}
              {channel === 'sms' && <MessageSquare className="size-4" aria-hidden="true" />}
              {channel === 'whatsapp' && <MessageCircle className="size-4 text-emerald-600" aria-hidden="true" />}
            </div>
            <div>
              <DialogTitle>Send Message</DialogTitle>
              <DialogDescription>
                Select your preferred delivery channel and dispatch messages directly to selected records.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Channel Selector Dropdown */}
          <div className="space-y-1.5">
            <Label htmlFor="delivery-channel">Delivery Channel *</Label>
            <Select
              id="delivery-channel"
              value={channel}
              onChange={(val) => changeChannel(val as MessageChannel)}
              options={CHANNEL_OPTIONS}
            />
          </div>

          {/* Recipient Count & Readiness Badges */}
          <div className="space-y-1.5 rounded-lg border border-border/60 bg-muted/20 p-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <Users className="size-3.5" aria-hidden="true" />
                <span>
                  {ids.length} {ids.length === 1 ? 'recipient' : 'recipients'} selected
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {recipientSummary.valid > 0 && (
                  <Badge variant="outline" className="text-emerald-700 dark:text-emerald-400 border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/20">
                    ✓ {recipientSummary.valid} ready to send
                  </Badge>
                )}
                {recipientSummary.invalid > 0 && (
                  <Badge variant="outline" className="text-amber-700 dark:text-amber-400 border-amber-500/30 bg-amber-50 dark:bg-amber-950/20">
                    ⚠ {recipientSummary.invalid} missing {channel === 'email' ? 'email' : 'mobile'}
                  </Badge>
                )}
              </div>
            </div>

            {recipientSummary.missingContact ? (
              <p className="text-destructive font-medium">
                ⚠️ None of the selected recipient(s) have a registered {channel === 'email' ? 'email address' : 'mobile number'}. Please select records with registered contact details or edit the record to add them.
              </p>
            ) : (
              <p className="text-muted-foreground">
                {channel === 'email' && 'Emails are dispatched via your configured SMTP / Outlook mailbox.'}
                {channel === 'sms' && 'SMS messages are delivered to registered mobile numbers via your configured SMS Gateway.'}
                {channel === 'whatsapp' && 'WhatsApp messages are delivered via the Meta WhatsApp Cloud API.'}
              </p>
            )}
          </div>

          {/* Saved drafts (Outreach Messages): pick one to review, edit and send from here. Picking never sends. */}
          {savedDraftHooks && !drafts && (savedDrafts?.length ?? 0) > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="saved-draft-picker">Saved drafts (Optional)</Label>
              <Select
                id="saved-draft-picker"
                aria-label="Saved drafts"
                value={draftId === null ? 'none' : String(draftId)}
                onChange={pickSavedDraft}
                options={[
                  { label: '(Write a new message)', value: 'none' },
                  ...(savedDrafts ?? []).map((d) => ({ label: `${d.label}: ${d.subject || '(no subject)'} (${d.status.replace('_', ' ')})`, value: String(d.id) })),
                ]}
              />
              {openDraft && (
                <p className="text-xs text-muted-foreground">
                  Opened from a saved draft for {openDraft.label}. Edit it if you like: Send goes to this person only, and the draft is marked sent once it is delivered.
                </p>
              )}
            </div>
          )}

          {/* AI drafting: produces text for review, never sends */}
          {isLaravelContextReady(context) && !recipientSummary.missingContact && (
            <MessageDraftPanel
              context={context}
              channel={channel}
              relatedType={relatedType}
              recipients={recipients?.map((r) => ({ id: String(r.id), name: r.name, context: r.context }))}
              ids={draftableIds}
              existing={existingText}
              hasDrafts={drafts !== null || Object.keys(existingText).length > 0}
              disabled={submitting}
              onDrafts={handleDrafts}
            />
          )}

          {/* Cc and Bcc (e-mail only): the same message to more addresses */}
          {channel === 'email' && (
            <div className="space-y-2">
              {!copiesOpen && !hasCopies ? (
                <Button type="button" variant="ghost" size="sm" className="-ml-2 px-2 text-xs max-sm:h-11" aria-expanded={false} aria-controls="email-copies-panel" onClick={() => setCopiesOpen(true)}>
                  Add Cc / Bcc
                </Button>
              ) : (
                <div id="email-copies-panel" className="space-y-3 rounded-lg border border-border/60 p-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="email-cc">Cc</Label>
                    <Input
                      id="email-cc"
                      autoFocus
                      value={ccText}
                      onChange={(e) => setCcText(e.target.value)}
                      placeholder="name@example.com, other@example.com"
                      aria-invalid={copyError ? true : undefined}
                      aria-describedby="email-copies-note"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="email-bcc">Bcc</Label>
                    <Input
                      id="email-bcc"
                      value={bccText}
                      onChange={(e) => setBccText(e.target.value)}
                      placeholder="name@example.com, other@example.com"
                      aria-invalid={copyError ? true : undefined}
                      aria-describedby="email-copies-note"
                    />
                  </div>
                  <div id="email-copies-note" aria-live="polite" className="space-y-1 text-xs">
                    {copyError && <p className="font-medium text-destructive">{copyError}</p>}
                    <p className="text-muted-foreground">Separate several addresses with commas. Everyone can see who is in Cc; Bcc stays hidden.</p>
                    {hasCopies && ids.length > 1 && <p className="text-muted-foreground">Every message is copied to these addresses.</p>}
                    {hasCopies && onSaveDraft && <p className="text-muted-foreground">Cc and Bcc are used when you send. A saved draft keeps only the text.</p>}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── PER-RECIPIENT DRAFTS (several recipients) ── */}
          {drafts && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-foreground">
                  Review each message ({sendableDrafts.length} of {drafts.length} ready)
                </p>
                <Button type="button" variant="ghost" size="sm" onClick={() => setDrafts(null)}>
                  Write one message for all
                </Button>
              </div>
              {drafts.map((d) => (
                <div key={d.id} className="space-y-1.5 rounded-lg border border-border/60 p-2.5">
                  <p className="text-xs font-medium">{d.name}</p>
                  {d.error ? (
                    <p className="text-xs text-destructive">{d.error}</p>
                  ) : null}
                  {channel === 'email' && (
                    <Input
                      aria-label={`Subject for ${d.name}`}
                      value={d.subject || ''}
                      maxLength={CHANNEL_LIMITS.email.subject}
                      onChange={(e) => updateDraft(d.id, { subject: e.target.value, error: undefined })}
                      placeholder="Subject"
                    />
                  )}
                  <Textarea
                    aria-label={`Message for ${d.name}`}
                    rows={channel === 'email' ? 5 : 3}
                    maxLength={limit}
                    value={d.body}
                    onChange={(e) => updateDraft(d.id, { body: e.target.value, error: undefined })}
                    placeholder="Write a message for this recipient, or leave it empty to skip them."
                  />
                  {channel !== 'email' && (
                    <p className="text-right text-xs text-muted-foreground">{d.body.length}/{limit}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* ── CHANNEL SPECIFIC FIELDS (one shared message, or the single recipient's draft) ── */}
          {!drafts && channel === 'email' && (
            <div className="space-y-3">
              {templates.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="email-template-picker">Template (Optional)</Label>
                  <Select
                    id="email-template-picker"
                    value={selectedTemplateId || 'none'}
                    onChange={(v) => applyTemplate(v === 'none' ? '' : v)}
                    options={[
                      { label: '(Blank email - no template)', value: 'none' },
                      ...templates.map((tpl) => ({ label: tpl.name, value: tpl.id })),
                    ]}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="email-subject">Subject *</Label>
                <Input
                  id="email-subject"
                  value={subject}
                  maxLength={CHANNEL_LIMITS.email.subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Enter email subject"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="email-body">Email Body *</Label>
                <Textarea
                  id="email-body"
                  ref={emailBodyBox}
                  rows={5}
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                  placeholder="Type your email message..."
                />
                {sendEmail && (
                  <p className="text-xs leading-5 text-muted-foreground">
                    Your email is sent in your organisation&apos;s design, with your logo, name and an Unsubscribe button. To format it: start a line with <code className="rounded bg-muted px-1">- </code> for a list,{' '}
                    <code className="rounded bg-muted px-1">1. </code> for steps, <code className="rounded bg-muted px-1">&gt; </code> for a quote, or write <code className="rounded bg-muted px-1">Button text | https://link</code> on its own line for a button.
                  </p>
                )}
                {sendEmail && (
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <Button type="button" variant="ghost" size="sm" className="-ml-2 px-2 text-xs max-sm:h-11" onClick={addBookingButton}>Add booking button</Button>
                      <span className="text-xs leading-5 text-muted-foreground">{BOOKING_HELP}</span>
                    </div>
                    <p role="status" aria-live="polite" data-booking-note className="text-xs font-medium text-foreground">
                      {bookingAction && hasBookingButton(emailBody) ? (bookingAction === 'added' ? BOOKING_ADDED : BOOKING_PRESENT) : ''}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {!drafts && channel === 'sms' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="sms-message">SMS Message *</Label>
                <Textarea
                  id="sms-message"
                  rows={4}
                  maxLength={limit}
                  value={smsMessage}
                  onChange={(e) => setSmsMessage(e.target.value)}
                  placeholder="Type your text message..."
                  autoFocus
                />
                <p className="text-right text-xs text-muted-foreground">{smsMessage.length}/{limit}</p>
              </div>
            </div>
          )}

          {!drafts && channel === 'whatsapp' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="wa-message">WhatsApp Message *</Label>
                <Textarea
                  id="wa-message"
                  rows={4}
                  maxLength={limit}
                  value={waMessage}
                  onChange={(e) => setWaMessage(e.target.value)}
                  placeholder="Type your WhatsApp message..."
                  autoFocus
                />
                <p className="text-right text-xs text-muted-foreground">{waMessage.length}/{limit}</p>
                <p className="text-xs text-muted-foreground">
                  Sent through your approved WhatsApp template, so line breaks are joined into one paragraph.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="space-y-2">
              <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                {error}
              </p>
              {directWaLink && (
                <a
                  href={directWaLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-emerald-600 hover:text-emerald-700 font-medium underline"
                >
                  <MessageCircle className="size-3.5" /> Open in WhatsApp Web / App to send directly
                </a>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          {onSaveDraft && channel === 'email' && (
            <Button variant="outline" onClick={() => void handleSaveDraft()} disabled={submitting || recipientSummary.missingContact}>
              Save as draft
            </Button>
          )}
          <Button
            onClick={() => void handleSubmit()}
            disabled={submitting || recipientSummary.missingContact}
          >
            {submitting ? (
              <Loader2 className="mr-2 size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="mr-2 size-3.5" aria-hidden="true" />
            )}
            {drafts && sendCount > 1 ? `Send ${sendCount} ${channelLabel} messages` : `Send ${channelLabel}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
