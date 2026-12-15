'use client'

import { useState } from 'react'
import { CheckCircle2, Lock } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Field, FormErrorSummary, splitFieldErrors, useConfirm } from '@/components/shared/scaffolds'
import { SectionCard } from '@/components/shared/console-ui'
import { moduleLabel } from '@/lib/communication/modules'
import {
  MODE_NAME,
  MODE_ORDER,
  buildRulesBody,
  draftFromRules,
  draftProblems,
  modeNeedsConfirmation,
  type RulesDraft,
} from '@/lib/communication/rules'
import type { CommunicationMode, RulesPayload } from '@/lib/communication/types'
import { PlatformApiError, describePlatformError } from '@/lib/platform/client'
import { fetchRules, saveRules } from '@/services/communication'
import { cn } from '@/lib/utils'

import { useLoad } from './use-load'

const CAP_CHANNELS = [
  { id: 'email', label: 'E-mail' },
  { id: 'sms', label: 'SMS' },
  { id: 'whatsapp', label: 'WhatsApp' },
] as const

const FIELD_NAMES = ['mode', 'inherit_from_parent', 'caps.email', 'caps.sms', 'caps.whatsapp', 'caps', 'quiet.from', 'quiet.to', 'quiet']

function RulesForm({ initial, moduleKey }: { initial: RulesPayload; moduleKey?: string }) {
  const { confirm, confirmDialog } = useConfirm()
  const [rules, setRules] = useState(initial)
  const [draft, setDraft] = useState<RulesDraft>(() => draftFromRules(initial))
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [unplaced, setUnplaced] = useState<string[]>([])
  const [saved, setSaved] = useState(false)

  const editable = rules.can.edit
  const problems = draftProblems(draft)
  const body = buildRulesBody(rules, draft, true)
  const canSave = editable && !busy && body !== null && Object.keys(problems).length === 0

  const patch = (change: Partial<RulesDraft>) => {
    setDraft((current) => ({ ...current, ...change }))
    setSaved(false)
  }

  async function save() {
    let confirmedLive = false

    if (modeNeedsConfirmation(rules.mode.value, draft.mode)) {
      const live = rules.mode.options.find((option) => option.value === 'live')
      const yes = await confirm({
        title: 'Switch to live?',
        description: live?.sentence ?? 'Messages will be sent to real people.',
        confirmLabel: 'Switch to live',
        tone: 'default',
      })
      if (!yes) return
      confirmedLive = true
    }

    const request = buildRulesBody(rules, draft, confirmedLive)
    if (!request) return

    setBusy(true)
    setErrors({})
    setUnplaced([])
    setSaved(false)

    try {
      const next = await saveRules(request, moduleKey)
      setRules(next)
      setDraft(draftFromRules(next))
      setSaved(true)
    } catch (cause) {
      if (cause instanceof PlatformApiError) {
        const split = splitFieldErrors(cause.fieldErrors, FIELD_NAMES)
        setErrors(split.byField)
        setUnplaced(split.unplaced.length > 0 ? split.unplaced : Object.keys(split.byField).length === 0 ? [cause.message] : [])
      } else {
        setUnplaced([describePlatformError(cause, 'The rules could not be saved. Check your connection and try again.')])
      }
    } finally {
      setBusy(false)
    }
  }

  const modeSentence = (value: CommunicationMode) => rules.mode.options.find((option) => option.value === value)?.sentence ?? ''

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      {!editable && (
        <p className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
          <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          You can see these rules but you cannot change them.
        </p>
      )}

      <FormErrorSummary messages={unplaced} title="The rules could not be saved" />

      <SectionCard title="How this organisation sends" description="This decides whether messages that are created here really reach people.">
        <fieldset className="space-y-2" disabled={!editable}>
          <legend className="sr-only">How this organisation sends</legend>
          {MODE_ORDER.map((value) => {
            const selected = draft.mode === value

            return (
              <label
                key={value}
                className={cn(
                  'flex min-h-10 cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                  selected ? 'border-primary bg-primary/5' : 'border-border',
                  !editable && 'cursor-not-allowed opacity-70',
                )}
              >
                <input
                  type="radio"
                  name="communication-mode"
                  className="mt-1 size-4 shrink-0 accent-primary"
                  checked={selected}
                  onChange={() => patch({ mode: value })}
                />
                <span>
                  <span className="block font-medium text-foreground">{MODE_NAME[value]}</span>
                  <span className="block text-muted-foreground">{modeSentence(value)}</span>
                </span>
              </label>
            )
          })}
        </fieldset>
        {errors.mode && <p className="mt-2 text-xs text-destructive">{errors.mode.join(' ')}</p>}
      </SectionCard>

      <SectionCard title="Safety floor" description="A check that stands in front of every message. You can read it here; it is not changed on this screen.">
        <p className="text-sm text-foreground">{rules.floor.sentence}</p>
        {rules.floor.why && <p className="mt-1 text-sm text-muted-foreground">{rules.floor.why}</p>}
      </SectionCard>

      <SectionCard title="Accounts">
        <label className="flex min-h-10 items-center gap-3 text-sm text-foreground">
          <Switch checked={draft.inherit} disabled={!editable} onChange={(event) => patch({ inherit: event.target.checked })} />
          Use my group&apos;s account when this organisation has none
        </label>
        {errors.inherit_from_parent && <p className="mt-2 text-xs text-destructive">{errors.inherit_from_parent.join(' ')}</p>}
      </SectionCard>

      <SectionCard title="Daily limits" description="The most messages one channel may send in a day. Leave a box empty for no limit.">
        <div className="grid gap-4 sm:grid-cols-3">
          {CAP_CHANNELS.map((channel) => (
            <Field
              key={channel.id}
              label={channel.label}
              error={problems[`caps.${channel.id}`] ?? errors[`caps.${channel.id}`] ?? errors.caps}
              hint={`${rules.caps[channel.id].used_today} sent today`}
            >
              {(control) => (
                <Input
                  {...control}
                  className="h-10"
                  inputMode="numeric"
                  disabled={!editable}
                  value={draft.caps[channel.id]}
                  onChange={(event) => patch({ caps: { ...draft.caps, [channel.id]: event.target.value } })}
                />
              )}
            </Field>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="Quiet hours" description="Messages that are not urgent wait until the quiet hours are over.">
        <label className="flex min-h-10 items-center gap-3 text-sm text-foreground">
          <Switch checked={draft.quiet.enabled} disabled={!editable} onChange={(event) => patch({ quiet: { ...draft.quiet, enabled: event.target.checked } })} />
          Hold messages during quiet hours
        </label>
        {draft.quiet.enabled && (
          <div className="mt-3 grid max-w-md gap-4 sm:grid-cols-2">
            <Field label="From" error={problems['quiet.from'] ?? errors['quiet.from']}>
              {(control) => (
                <Input {...control} className="h-10" type="time" disabled={!editable} value={draft.quiet.from} onChange={(event) => patch({ quiet: { ...draft.quiet, from: event.target.value } })} />
              )}
            </Field>
            <Field label="Until" error={problems['quiet.to'] ?? errors['quiet.to']}>
              {(control) => (
                <Input {...control} className="h-10" type="time" disabled={!editable} value={draft.quiet.to} onChange={(event) => patch({ quiet: { ...draft.quiet, to: event.target.value } })} />
              )}
            </Field>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Test recipients" description="While messages are not live, only these addresses and numbers receive anything. They are partly hidden here.">
        {rules.allowlist_masked.emails.length === 0 && rules.allowlist_masked.phones.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody is on the test list.</p>
        ) : (
          <ul className="space-y-1 text-sm text-foreground">
            {[...rules.allowlist_masked.emails, ...rules.allowlist_masked.phones].map((entry) => <li key={entry} className="break-all">{entry}</li>)}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Messages people cannot switch off" description="These are always sent, whatever a person chooses in their own settings.">
        {rules.mandatory_types.length === 0 ? (
          <p className="text-sm text-muted-foreground">No message is fixed in this way.</p>
        ) : (
          <ul className="space-y-1 text-sm text-foreground">
            {rules.mandatory_types.map((type) => (
              <li key={type.key} className="flex flex-wrap gap-x-2">
                <span>{type.label}</span>
                <span className="text-muted-foreground">{moduleLabel(type.module)}</span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="min-h-10" disabled={!canSave}>{busy ? 'Saving…' : 'Save rules'}</Button>
        <div aria-live="polite" className="text-sm">
          {saved && (
            <p className="flex items-center gap-2">
              <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
              The rules are saved.
            </p>
          )}
        </div>
      </div>

      {confirmDialog}
    </form>
  )
}

/** Rules: the organisation's mode, daily limits, quiet hours and the read-only facts around them. */
export function RulesTab({ module: moduleKey }: { module?: string }) {
  const rules = useLoad(() => fetchRules(moduleKey), 'The rules could not be loaded.', moduleKey ?? '')

  if (rules.loading && !rules.data) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }

  if (!rules.data) {
    return <ErrorState title="The rules could not be loaded" description={rules.error ?? 'Check your connection and try again.'} retry={rules.reload} />
  }

  return <RulesForm initial={rules.data} moduleKey={moduleKey} />
}
