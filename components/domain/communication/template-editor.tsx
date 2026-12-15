'use client'

import { useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Lock } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { StatusBadge } from '@/components/ui/status-badge'
import { Field, FormErrorSummary, PageTabs, TabPanel, splitFieldErrors, useConfirm } from '@/components/shared/scaffolds'
import { channelLabel, channelPhrase, presentMessageState } from '@/lib/communication/states'
import type {
  MessageChannel,
  MessageTypeRow,
  PreviewResult,
  SendResult,
  TemplateChannel,
  TemplateCompliance,
  TemplatePayload,
} from '@/lib/communication/types'
import { createDebouncer, describeSms, insertAtCursor, variableToken } from '@/lib/communication/variables'
import { PlatformApiError, describePlatformError } from '@/lib/platform/client'
import { fetchTemplate, previewTemplate, resetTemplate, saveTemplate, sendTemplateTest } from '@/services/communication'

import { useLoad } from './use-load'

/** How long typing must pause before the preview is asked for. */
const PREVIEW_WAIT_MS = 500

const MANDATORY_SENTENCE = 'People cannot switch this off.'

type ComplianceField = { key: keyof TemplateCompliance; label: string; hint: string }

/** The registration details a text message or a WhatsApp template needs before it can be sent. Shown only for those two channels. */
const COMPLIANCE_FIELDS: Partial<Record<MessageChannel, ComplianceField[]>> = {
  sms: [
    { key: 'dlt_entity_id', label: 'Registered sender ID', hint: 'The entity ID your SMS provider registered for you (DLT).' },
    { key: 'dlt_header', label: 'Registered sender name', hint: 'The header registered for this message.' },
    { key: 'dlt_template_id', label: 'Registered template ID', hint: 'Without this ID the message is saved but cannot be sent.' },
  ],
  whatsapp: [
    { key: 'wa_template_name', label: 'Template name in WhatsApp', hint: 'The name Meta approved the template under.' },
    { key: 'wa_category', label: 'Category', hint: 'For example utility or marketing.' },
    { key: 'wa_language', label: 'Language', hint: 'For example en or en_US.' },
    { key: 'wa_approval', label: 'Approval', hint: 'Type approved once Meta has approved it. Until then the message is saved but cannot be sent.' },
    { key: 'wa_params', label: 'Variables that fill {{1}}, {{2}}…', hint: 'The variable names, separated by commas, in the order of the blanks.' },
  ],
}

const SHOWS_SUBJECT = (channel: MessageChannel) => channel !== 'sms' && channel !== 'whatsapp'

interface PreviewState {
  loading: boolean
  data: PreviewResult | null
  error: string | null
}

function ChannelEditor({
  type,
  channel,
  template,
  moduleKey,
  onChanged,
}: {
  type: MessageTypeRow
  channel: MessageChannel
  /** Null when the type may use this channel but has no text for it yet. */
  template: TemplateChannel | null
  moduleKey?: string
  /** Called after a save or a reset, so the list can show the "customised" badge. */
  onChanged: () => void
}) {
  const { confirm, confirmDialog } = useConfirm()
  const [saved, setSaved] = useState<TemplateChannel | null>(template)
  const [subject, setSubject] = useState(template?.subject ?? '')
  const [body, setBody] = useState(template?.body ?? '')
  const [active, setActive] = useState(template ? template.status === 'active' : true)
  const [compliance, setCompliance] = useState<TemplateCompliance>(template?.compliance ?? {})
  const [busy, setBusy] = useState<null | 'save' | 'reset' | 'test'>(null)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [unplaced, setUnplaced] = useState<string[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [testOutcome, setTestOutcome] = useState<SendResult['results'][number] | null>(null)
  const [preview, setPreview] = useState<PreviewState>({ loading: true, data: null, error: null })

  const subjectRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const lastField = useRef<'subject' | 'body'>('body')
  const pendingCursor = useRef<{ field: 'subject' | 'body'; at: number } | null>(null)
  const sequence = useRef(0)

  const showsSubject = SHOWS_SUBJECT(channel)
  const mandatory = saved?.mandatory ?? false
  const customised = saved?.source === 'organisation'
  const registration = COMPLIANCE_FIELDS[channel] ?? []
  const variables = saved?.variables ?? type.variables
  // A WhatsApp body is written with Meta's numbered blanks, not with variable names.
  const usesChips = channel !== 'whatsapp'

  const dirty =
    body !== (saved?.body ?? '') ||
    (showsSubject && subject !== (saved?.subject ?? '')) ||
    active !== (saved ? saved.status === 'active' : true) ||
    JSON.stringify(compliance) !== JSON.stringify(saved?.compliance ?? {})

  // The live preview: one request when typing pauses, and only the newest answer is drawn.
  useEffect(() => {
    const debouncer = createDebouncer(PREVIEW_WAIT_MS)
    const mine = ++sequence.current

    debouncer.call(() => {
      // Nothing typed, nothing to preview: the server would only answer that the text is empty.
      if (body.trim() === '') {
        setPreview({ loading: false, data: null, error: null })
        return
      }

      setPreview((current) => ({ ...current, loading: true }))

      previewTemplate(type.key, channel, { ...(showsSubject ? { subject } : {}), body }, moduleKey)
        .then((data) => {
          if (mine === sequence.current) setPreview({ loading: false, data, error: null })
        })
        .catch((cause: unknown) => {
          if (mine === sequence.current) {
            setPreview((current) => ({ ...current, loading: false, error: describePlatformError(cause, 'The preview could not be made. Check your connection and try again.') }))
          }
        })
    })

    return () => debouncer.cancel()
  }, [type.key, channel, moduleKey, subject, body, showsSubject])

  // A chip puts its variable where the cursor was; the cursor then goes back to just after it, once the new text is on screen.
  useEffect(() => {
    const target = pendingCursor.current
    if (!target) return

    pendingCursor.current = null
    const element = target.field === 'subject' ? subjectRef.current : bodyRef.current
    element?.focus()
    element?.setSelectionRange(target.at, target.at)
  }, [subject, body])

  function insertVariable(key: string) {
    const field = showsSubject && lastField.current === 'subject' ? 'subject' : 'body'
    const element = field === 'subject' ? subjectRef.current : bodyRef.current
    const current = field === 'subject' ? subject : body
    const result = insertAtCursor(current, element?.selectionStart ?? null, element?.selectionEnd ?? null, variableToken(key))

    pendingCursor.current = { field, at: result.cursor }
    if (field === 'subject') setSubject(result.value)
    else setBody(result.value)
  }

  function showFailure(cause: unknown, fallback: string) {
    if (cause instanceof PlatformApiError) {
      const split = splitFieldErrors(cause.fieldErrors, ['subject', 'body', 'status', 'compliance'])
      setErrors(split.byField)
      setUnplaced(split.unplaced.length > 0 ? split.unplaced : Object.keys(split.byField).length === 0 ? [cause.message] : [])
    } else {
      setUnplaced([describePlatformError(cause, fallback)])
    }
  }

  async function save() {
    setBusy('save')
    setErrors({})
    setUnplaced([])
    setNotice(null)

    try {
      const next = await saveTemplate(
        type.key,
        channel,
        {
          ...(showsSubject ? { subject } : {}),
          body,
          status: active ? 'active' : 'inactive',
          ...(registration.length > 0 ? { compliance } : {}),
        },
        moduleKey,
      )

      setSaved(next)
      setNotice('Saved. This text is now used for your organisation.')
      onChanged()
    } catch (cause) {
      showFailure(cause, 'This could not be saved. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  async function reset() {
    const yes = await confirm({
      title: 'Go back to the platform text?',
      description: 'The text your organisation wrote for this message on this channel is removed, and the platform default is used again.',
      confirmLabel: 'Reset to default',
    })
    if (!yes) return

    setBusy('reset')
    setErrors({})
    setUnplaced([])
    setNotice(null)

    try {
      await resetTemplate(type.key, channel, moduleKey)
      const fresh: TemplatePayload = await fetchTemplate(type.key, moduleKey)
      const next = fresh.channels[channel] ?? null
      setSaved(next)
      setSubject(next?.subject ?? '')
      setBody(next?.body ?? '')
      setActive(next ? next.status === 'active' : true)
      setCompliance(next?.compliance ?? {})
      setNotice('The platform text is back.')
      onChanged()
    } catch (cause) {
      showFailure(cause, 'The text could not be reset. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  async function sendTest() {
    setBusy('test')
    setTestOutcome(null)
    setUnplaced([])
    setErrors({})

    try {
      const answer = await sendTemplateTest(type.key, channel, { ...(showsSubject ? { subject } : {}), body }, moduleKey)
      setTestOutcome(answer.result)
    } catch (cause) {
      showFailure(cause, 'The test could not be sent. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  const outcomeChip = testOutcome ? presentMessageState(testOutcome) : null

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge variant={customised ? 'primary' : 'default'}>{customised ? 'Customised for your organisation' : 'Platform default'}</StatusBadge>
          {dirty && <span className="text-xs text-muted-foreground">You have changes that are not saved.</span>}
        </div>

        <FormErrorSummary messages={unplaced} />

        {showsSubject && (
          <Field label="Subject" error={errors.subject}>
            {(control) => (
              <Input
                {...control}
                ref={subjectRef}
                className="h-10"
                value={subject}
                onFocus={() => { lastField.current = 'subject' }}
                onChange={(event) => setSubject(event.target.value)}
              />
            )}
          </Field>
        )}

        <Field
          label="Message"
          error={errors.body}
          hint={usesChips
            ? 'Click a variable below to put it where your cursor is.'
            : 'Write the blanks the way WhatsApp numbers them: {{1}}, {{2}}. Say which variable fills each blank under Registration details.'}
        >
          {(control) => (
            <Textarea
              {...control}
              ref={bodyRef}
              className="min-h-44"
              value={body}
              onFocus={() => { lastField.current = 'body' }}
              onChange={(event) => setBody(event.target.value)}
            />
          )}
        </Field>

        {usesChips && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground" id={`variables-${channel}`}>Variables you can use</p>
            {variables.length === 0 ? (
              <p className="text-sm text-muted-foreground">This message has no variables.</p>
            ) : (
              <ul aria-labelledby={`variables-${channel}`} className="flex flex-wrap gap-2">
                {variables.map((variable) => (
                  <li key={variable.key}>
                    <Button type="button" variant="outline" className="min-h-10" title={`Example: ${variable.example}`} onClick={() => insertVariable(variable.key)}>
                      {variable.label}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {registration.length > 0 && (
          <details className="rounded-lg border border-border px-4 py-3" open={Object.values(errors).length > 0}>
            <summary className="min-h-6 cursor-pointer text-sm font-medium text-foreground">Registration details</summary>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {registration.map((item) => (
                <Field key={item.key} label={item.label} hint={item.hint} error={errors[`compliance.${item.key}`] ?? errors.compliance}>
                  {(control) => (
                    <Input
                      {...control}
                      className="h-10"
                      value={compliance[item.key] ?? ''}
                      onChange={(event) => setCompliance((current) => ({ ...current, [item.key]: event.target.value }))}
                    />
                  )}
                </Field>
              ))}
            </div>
          </details>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-h-10 items-center gap-3 text-sm text-foreground">
            <Switch
              checked={active}
              disabled={mandatory}
              aria-describedby={`active-help-${channel}`}
              onChange={(event) => setActive(event.target.checked)}
            />
            Send this message {channelPhrase(channel)}
          </label>
          <p id={`active-help-${channel}`} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {mandatory
              ? <><Lock className="size-3.5" aria-hidden="true" />{MANDATORY_SENTENCE}</>
              : 'Switched off means this message is not sent this way.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" className="min-h-10" disabled={busy !== null || !dirty} onClick={() => void save()}>
            {busy === 'save' ? 'Saving…' : 'Save'}
          </Button>
          <Button type="button" variant="outline" className="min-h-10" disabled={busy !== null || !customised} onClick={() => void reset()}>
            {busy === 'reset' ? 'Resetting…' : 'Reset to default'}
          </Button>
          <Button type="button" variant="outline" className="min-h-10" disabled={busy !== null || body.trim() === ''} onClick={() => void sendTest()}>
            {busy === 'test' ? 'Sending…' : 'Send a test to me'}
          </Button>
        </div>

        <div aria-live="polite" className="space-y-1 text-sm">
          {notice && (
            <p className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
              <span>{notice}</span>
            </p>
          )}
          {testOutcome && outcomeChip && (
            <p className="flex items-start gap-2">
              {outcomeChip.tone === 'error' || outcomeChip.tone === 'warning'
                ? <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />}
              <span>
                <span className="font-medium">{outcomeChip.label}. </span>
                {testOutcome.sentence}
              </span>
            </p>
          )}
        </div>
      </div>

      <section aria-labelledby={`preview-${channel}`} className="min-w-0 space-y-3 rounded-lg border border-border bg-muted/30 p-4">
        <h3 id={`preview-${channel}`} className="text-sm font-semibold text-foreground">Preview</h3>
        <p className="text-xs text-muted-foreground">Shown with example values, not real people&apos;s details.</p>

        {preview.error && (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{preview.error}</span>
          </p>
        )}

        {!preview.data && preview.loading && <Skeleton className="h-32 w-full" />}

        {preview.data && (
          <div className={preview.loading ? 'space-y-3 opacity-70' : 'space-y-3'}>
            {preview.data.subject !== null && preview.data.subject !== '' && (
              <p className="break-words text-sm font-medium text-foreground">{preview.data.subject}</p>
            )}
            <p className="whitespace-pre-wrap break-words text-sm text-foreground">{preview.data.body}</p>
            {describeSms(preview.data.sms) && <p className="text-xs text-muted-foreground">{describeSms(preview.data.sms)}</p>}
            {preview.data.whatsapp && preview.data.whatsapp.params.length > 0 && (
              <p className="text-xs text-muted-foreground">The blanks are filled with: {preview.data.whatsapp.params.join(', ')}.</p>
            )}
            {preview.data.warnings.length > 0 && (
              <ul className="space-y-1 text-sm text-foreground">
                {preview.data.warnings.map((warning) => (
                  <li key={warning} className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                    <span>{warning}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {confirmDialog}
    </div>
  )
}

/**
 * The editor for one message type: a tab for each channel the type may use, and in each the text, its variables, a live preview and the buttons.
 *
 * A channel is its own editor (`ChannelEditor`, keyed by type and channel), so the text typed on one channel is never carried to another and a save on one cannot
 * touch the rest.
 */
export function TemplateEditor({ type, moduleKey, onChanged }: { type: MessageTypeRow; moduleKey?: string; onChanged: () => void }) {
  const template = useLoad<TemplatePayload>(() => fetchTemplate(type.key, moduleKey), 'The message text could not be loaded.', `${type.key}|${moduleKey ?? ''}`)
  const [channel, setChannel] = useState<string>(type.channels[0] ?? 'email')

  if (template.loading && !template.data) return <Skeleton className="h-72 w-full" />

  if (!template.data) {
    return <ErrorState title="The message text could not be loaded" description={template.error ?? 'Check your connection and try again.'} retry={template.reload} />
  }

  const data = template.data
  const tabs = type.channels.map((id) => ({ id, label: channelLabel(id) }))
  const active = type.channels.includes(channel as MessageChannel) ? channel : (type.channels[0] ?? '')

  return (
    <div className="space-y-4">
      {tabs.length > 1 && <PageTabs tabs={tabs} active={active} onChange={setChannel} label="Channels" idPrefix="template-channel" />}
      {tabs.map((tab) => (
        <TabPanel key={tab.id} id={tab.id} active={active} idPrefix="template-channel">
          <ChannelEditor
            key={`${type.key}:${tab.id}:${moduleKey ?? ''}`}
            type={type}
            channel={tab.id as MessageChannel}
            template={data.channels[tab.id as MessageChannel] ?? null}
            moduleKey={moduleKey}
            onChanged={onChanged}
          />
        </TabPanel>
      ))}
      {tabs.length === 0 && <p className="text-sm text-muted-foreground">This message is not sent on any channel yet.</p>}
    </div>
  )
}
