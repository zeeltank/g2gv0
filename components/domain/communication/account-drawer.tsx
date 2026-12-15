'use client'

import { useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Field,
  FormErrorSummary,
  FormLayout,
  FormSection,
  NativeSelect,
  RecordDrawer,
  splitFieldErrors,
  type FieldControlProps,
} from '@/components/shared/scaffolds'
import {
  buildCreateBody,
  buildUpdateBody,
  EMPTY_ACCOUNT_FORM,
  formFieldNames,
  hasChanges,
  initialAccountForm,
  type AccountFormValues,
} from '@/lib/communication/accounts'
import { applyPreset, EMAIL_PRESETS, type EmailPreset } from '@/lib/communication/presets'
import { channelLabel } from '@/lib/communication/states'
import type { AccountChannel, CommunicationAccount, EmailModuleOption } from '@/lib/communication/types'
import { PlatformApiError, describePlatformError } from '@/lib/platform/client'
import { createAccount, updateAccount } from '@/services/communication'

const FORM_ID = 'communication-account-form'

/** What a person adds: the three channels with a form. The label is the person's word for the channel, not the driver's. */
const CHANNEL_CHOICES: ReadonlyArray<{ id: AccountChannel; name: string }> = [
  { id: 'email', name: 'E-mail' },
  { id: 'sms', name: 'SMS' },
  { id: 'whatsapp', name: 'WhatsApp' },
]

/**
 * A secret box. A secret is write-only: once one is saved the screen says "Saved" and offers Replace, and never shows or asks for the value again unless the person
 * chooses to replace it. Leaving it alone sends nothing, and the server keeps the stored one.
 */
function SecretBox({
  control,
  name,
  saved,
  value,
  onChange,
}: {
  control: FieldControlProps
  /** What the secret is, for the name of the Replace button: "password". */
  name: string
  saved: boolean
  value: string
  onChange: (next: string) => void
}) {
  const [replacing, setReplacing] = useState(false)

  if (saved && !replacing) {
    return (
      <div className="flex min-h-10 flex-wrap items-center gap-3">
        <span className="text-sm text-foreground">Saved</span>
        <Button id={control.id} type="button" variant="outline" className="min-h-10" aria-label={`Replace the saved ${name}`} onClick={() => setReplacing(true)}>
          Replace
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        {...control}
        type="password"
        autoComplete="new-password"
        className="h-10 min-w-0 flex-1"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {saved && (
        <Button
          type="button"
          variant="ghost"
          className="min-h-10"
          onClick={() => {
            onChange('')
            setReplacing(false)
          }}
        >
          Keep the saved one
        </Button>
      )}
    </div>
  )
}

interface DrawerProps {
  /** Present when editing; absent when adding. */
  account: CommunicationAccount | null
  /** The channel an add starts on. */
  startChannel: AccountChannel
  emailModules: readonly EmailModuleOption[]
  channels: readonly AccountChannel[]
  moduleKey?: string
  onClose: () => void
  /** The row the server answered with, after a save. */
  onSaved: (account: CommunicationAccount, created: boolean) => void
}

/**
 * Add an account, or change one.
 *
 * ── AN EDIT OPENS WITH WHAT IS SAVED, EXCEPT SECRETS ────────────────────────
 *
 * The list returns the boxes that are not secret (`fields`), so an edit opens with them and only what the person changes goes to the server. A secret is never returned: its
 * box says "Saved" and offers Replace (lib/communication/accounts.ts).
 */
export function AccountDrawer({ account, startChannel, emailModules, channels, moduleKey, onClose, onSaved }: DrawerProps) {
  const editing = account !== null
  const [channel, setChannel] = useState<AccountChannel>(startChannel)
  const initial = useMemo(() => (account === null ? EMPTY_ACCOUNT_FORM : initialAccountForm(account)), [account])
  const [values, setValues] = useState<AccountFormValues>(initial)
  const [preset, setPreset] = useState<EmailPreset['id'] | null>(null)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [unplaced, setUnplaced] = useState<string[]>([])

  const set = (key: keyof AccountFormValues) => (next: string) => setValues((current) => ({ ...current, [key]: next }))
  const text = (key: keyof AccountFormValues) => ({
    value: values[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => set(key)(event.target.value),
  })

  const dirty = hasChanges(values, initial)
  const presetNote = EMAIL_PRESETS.find((option) => option.id === preset)?.note ?? null
  const keep = editing ? ' Leave it empty to keep what is saved.' : ''

  function choosePreset(id: EmailPreset['id']) {
    setPreset(id)
    setValues((current) => ({ ...current, ...applyPreset(id, { server: current.server, port: current.port }) }))
  }

  async function save() {
    setBusy(true)
    setErrors({})
    setUnplaced([])

    try {
      const answer = editing
        ? await updateAccount(account.key, buildUpdateBody(channel, values, initial), moduleKey)
        : await createAccount(buildCreateBody(channel, values), moduleKey)

      onSaved(answer.account, !editing)
    } catch (cause) {
      if (cause instanceof PlatformApiError) {
        const split = splitFieldErrors(cause.fieldErrors, formFieldNames(channel))
        setErrors(split.byField)
        // A refusal with no field of its own (a right the person does not hold, a clash) is shown at the top, in the server's own sentence.
        setUnplaced(split.unplaced.length > 0 ? split.unplaced : Object.keys(split.byField).length === 0 ? [cause.message] : [])
      } else {
        setUnplaced([describePlatformError(cause, 'The account could not be saved. Check your connection and try again.')])
      }
    } finally {
      setBusy(false)
    }
  }

  const title = editing ? `Change ${account.label}` : 'Add an account'
  const secretSaved = editing

  return (
    <RecordDrawer
      open
      onClose={onClose}
      title={title}
      description={editing ? 'Change what you need. The password stays as it is unless you replace it.' : 'Choose what it sends, then fill in the details your provider gave you.'}
      dirty={dirty}
      busy={busy}
      footer={(requestClose) => (
        <>
          <Button type="button" variant="outline" className="min-h-10" onClick={requestClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} className="min-h-10" disabled={busy || (editing && !dirty)}>
            {busy ? 'Saving…' : editing ? 'Save changes' : 'Add account'}
          </Button>
        </>
      )}
    >
      <FormLayout id={FORM_ID} onSubmit={() => void save()}>
        <FormErrorSummary messages={unplaced} />

        {!editing && (
          <Field label="What does it send?" required>
            {(control) => (
              <NativeSelect {...control} className="h-10" value={channel} onChange={(event) => setChannel(event.target.value as AccountChannel)}>
                {CHANNEL_CHOICES.filter((choice) => channels.includes(choice.id)).map((choice) => (
                  <option key={choice.id} value={choice.id}>{choice.name}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
        )}

        <FormSection title={editing ? `${channelLabel(channel)} details` : `${channelLabel(channel)} account`}>
          <Field label="Name" required={!editing} error={errors.label} hint={editing ? 'A name you will recognise.' : 'A name you will recognise, for example "HR mailbox".'} wide>
            {(control) => <Input {...control} className="h-10" {...text('label')} />}
          </Field>

          {channel === 'email' && (
            <>
              {!editing && (
                <Field label="Which module is it for?" required error={errors.module_key} hint="Each module can have one mailbox of its own. A module that is taken is greyed out." wide>
                  {(control) => (
                    <NativeSelect {...control} className="h-10" value={values.module_key} onChange={(event) => set('module_key')(event.target.value)}>
                      <option value="">Choose a module</option>
                      {emailModules.map((option) => (
                        <option key={option.key} value={option.key} disabled={option.taken}>
                          {option.taken ? `${option.label} (taken)` : option.label}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </Field>
              )}
              {editing && (
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  The module cannot be changed here. To use this mailbox for another module, remove it and add it again.
                </p>
              )}

              <div className="space-y-2 sm:col-span-2">
                <p className="text-sm font-medium text-foreground" id="preset-label">Mail provider</p>
                <div role="group" aria-labelledby="preset-label" className="flex flex-wrap gap-2">
                  {EMAIL_PRESETS.map((option) => (
                    <Button
                      key={option.id}
                      type="button"
                      variant={preset === option.id ? 'default' : 'outline'}
                      aria-pressed={preset === option.id}
                      className="min-h-10"
                      onClick={() => choosePreset(option.id)}
                    >
                      {option.label}
                    </Button>
                  ))}
                </div>
                {presetNote && <p className="text-xs text-muted-foreground">{presetNote}</p>}
                <p className="text-xs text-muted-foreground">Choosing a provider only fills in the mail server and the port below.</p>
              </div>

              <Field label="From address" required={!editing} error={errors.from_address} hint="This is also the name used to sign in to the mail server." wide>
                {(control) => <Input {...control} className="h-10" type="email" autoComplete="off" {...text('from_address')} />}
              </Field>
              <Field label="Display name" error={errors.from_name} hint="The name people see on the message.">
                {(control) => <Input {...control} className="h-10" {...text('from_name')} />}
              </Field>
              <Field label="Mail server" required={!editing} error={errors.server} hint="For example smtp.gmail.com.">
                {(control) => <Input {...control} className="h-10" autoComplete="off" {...text('server')} />}
              </Field>
              <Field label="Port" required={!editing} error={errors.port} hint="Usually 587.">
                {(control) => <Input {...control} className="h-10" inputMode="numeric" {...text('port')} />}
              </Field>
              <Field label="Password" required={!editing} error={errors.password} hint={preset === 'gmail' ? 'Use the app password, not your normal Gmail password.' : 'It is stored encrypted and never shown again.'} wide>
                {(control) => <SecretBox control={control} name="password" saved={secretSaved} value={values.password} onChange={set('password')} />}
              </Field>
            </>
          )}

          {channel === 'sms' && (
            <>
              <Field label="Gateway address" required={!editing} error={errors.url} hint={`The web address your SMS provider gave you, for example https://sms.provider.com/API/SendSMS.aspx?${keep}`} wide>
                {(control) => <Input {...control} className="h-10" autoComplete="off" {...text('url')} />}
              </Field>
              <Field label="Fixed parameters" required={!editing} error={errors.pram} hint="The part of the request that never changes: your account name and key, the sender id, the message type. It is stored encrypted and never shown again." wide>
                {(control) => <SecretBox control={control} name="fixed parameters" saved={secretSaved} value={values.pram} onChange={set('pram')} />}
              </Field>
              <Field label="Mobile-number parameter" required={!editing} error={errors.mobile_var} hint="The name your provider gives the phone number in the request, for example &PhoneNumber=">
                {(control) => <Input {...control} className="h-10" autoComplete="off" {...text('mobile_var')} />}
              </Field>
              <Field label="Message parameter" required={!editing} error={errors.text_var} hint="The name your provider gives the message text, for example &Text=">
                {(control) => <Input {...control} className="h-10" autoComplete="off" {...text('text_var')} />}
              </Field>
              <Field label="Extra parameters" error={errors.last_var} hint="Added at the end of every request, for example &templateid=… Optional." wide>
                {(control) => <Input {...control} className="h-10" autoComplete="off" {...text('last_var')} />}
              </Field>
            </>
          )}

          {channel === 'whatsapp' && (
            <>
              <Field label="WhatsApp number" required={!editing} error={errors.user_whatsapp_no} hint="The business number, with the country code.">
                {(control) => <Input {...control} className="h-10" inputMode="tel" autoComplete="off" {...text('user_whatsapp_no')} />}
              </Field>
              <Field label="Phone-number ID" required={!editing} error={errors.phone_number_id} hint="In your Meta app: WhatsApp, then API Setup, then Phone number ID. It is a number.">
                {(control) => <Input {...control} className="h-10" inputMode="numeric" autoComplete="off" {...text('phone_number_id')} />}
              </Field>
              <Field label="Access token" required={!editing} error={errors.access_token} hint="A permanent token from a Meta system user that may send WhatsApp messages. It is stored encrypted and never shown again." wide>
                {(control) => <SecretBox control={control} name="access token" saved={secretSaved} value={values.access_token} onChange={set('access_token')} />}
              </Field>
              <Field label="Meta app secret" error={errors.app_secret} hint={`Optional. It lets delivery and read reports from WhatsApp be checked as genuine.${keep}`} wide>
                {(control) => <SecretBox control={control} name="Meta app secret" saved={false} value={values.app_secret} onChange={set('app_secret')} />}
              </Field>
            </>
          )}
        </FormSection>
      </FormLayout>
    </RecordDrawer>
  )
}
