/**
 * The Accounts tab's pure rules: which group an account is listed under, and the request bodies of the add and edit forms.
 *
 * ── AN EDIT SENDS ONLY WHAT THE PERSON TYPED ────────────────────────────────
 *
 * The list gives an account's identity already masked, and never a secret, so an edit form cannot be pre-filled with the stored values. The server keeps a field that
 * is left out (CONTRACT 9b answer 6: a secret left out or empty keeps the stored one, and so does any non-secret field). So the form opens blank with the line
 * "leave blank to keep what is saved", and only the boxes somebody filled go in the body. Sending an empty string for a box nobody touched would be read as an
 * instruction to clear it.
 */

import type {
  AccountChannel,
  AccountFields,
  CommunicationAccount,
  CreateAccountBody,
  UpdateAccountBody,
} from './types'

export type AccountGroupId = 'email' | 'sms' | 'whatsapp' | 'push' | 'google'

export interface AccountGroup {
  id: AccountGroupId
  title: string
  /** One sentence under the title, saying what the accounts in the group are for. */
  about: string
  accounts: CommunicationAccount[]
  /** The channel the "Add account" action opens with for this group, or null when a group cannot be added to here (push and Google). */
  addChannel: AccountChannel | null
}

const GROUPS: ReadonlyArray<Omit<AccountGroup, 'accounts'>> = [
  { id: 'email', title: 'E-mail', about: 'The mailboxes messages are sent from. A module without its own mailbox uses the organisation default.', addChannel: 'email' },
  { id: 'sms', title: 'SMS', about: 'The text message gateway.', addChannel: 'sms' },
  { id: 'whatsapp', title: 'WhatsApp', about: 'The WhatsApp Business number.', addChannel: 'whatsapp' },
  { id: 'push', title: 'Push', about: 'Alerts on phones that have the app.', addChannel: null },
  { id: 'google', title: 'Google sign-in', about: 'Messages sent through a Google account that someone signed in with.', addChannel: null },
]

/** The Google card is recognised by its driver, never by its channel (9b answer 2). */
export function groupIdOf(account: Pick<CommunicationAccount, 'channel' | 'driver'>): AccountGroupId {
  if (account.driver === 'google_send') return 'google'
  if (account.channel === 'sms' || account.channel === 'whatsapp' || account.channel === 'push') return account.channel

  return 'email'
}

/**
 * Accounts by group, in the order of the screen. The three channels a person can add to are always listed (an empty group says what to do); push and Google appear
 * only when the API lists such an account, so there is no dead heading and no dead button.
 */
export function groupAccounts(accounts: readonly CommunicationAccount[], addable: readonly AccountChannel[]): AccountGroup[] {
  const buckets = new Map<AccountGroupId, CommunicationAccount[]>()

  for (const account of accounts) {
    const id = groupIdOf(account)
    buckets.set(id, [...(buckets.get(id) ?? []), account])
  }

  return GROUPS
    .map((group) => ({
      ...group,
      accounts: buckets.get(group.id) ?? [],
      addChannel: group.addChannel !== null && addable.includes(group.addChannel) ? group.addChannel : null,
    }))
    .filter((group) => group.accounts.length > 0 || group.addChannel !== null)
}

// ── The forms ────────────────────────────────────────────────────────────────

/** Every box of the three forms as the text typed into it. */
export interface AccountFormValues {
  label: string
  module_key: string
  from_address: string
  from_name: string
  server: string
  port: string
  password: string
  url: string
  pram: string
  mobile_var: string
  text_var: string
  last_var: string
  user_whatsapp_no: string
  phone_number_id: string
  access_token: string
  app_secret: string
}

export const EMPTY_ACCOUNT_FORM: AccountFormValues = {
  label: '',
  module_key: '',
  from_address: '',
  from_name: '',
  server: '',
  port: '',
  password: '',
  url: '',
  pram: '',
  mobile_var: '',
  text_var: '',
  last_var: '',
  user_whatsapp_no: '',
  phone_number_id: '',
  access_token: '',
  app_secret: '',
}

/** The boxes each channel's form has, in the contract's field names. `secret` boxes are write-only. */
export const ACCOUNT_FIELDS: Record<AccountChannel, ReadonlyArray<{ key: keyof AccountFormValues; secret: boolean }>> = {
  email: [
    { key: 'module_key', secret: false },
    { key: 'from_address', secret: false },
    { key: 'from_name', secret: false },
    { key: 'server', secret: false },
    { key: 'port', secret: false },
    { key: 'password', secret: true },
  ],
  sms: [
    { key: 'url', secret: false },
    { key: 'pram', secret: true },
    { key: 'mobile_var', secret: false },
    { key: 'text_var', secret: false },
    { key: 'last_var', secret: false },
  ],
  whatsapp: [
    { key: 'user_whatsapp_no', secret: false },
    { key: 'phone_number_id', secret: false },
    { key: 'access_token', secret: true },
    { key: 'app_secret', secret: true },
  ],
}

/** The field names the forms render, for splitting a 422 into "under this box" and "for the whole form". */
export function formFieldNames(channel: AccountChannel): string[] {
  return ['label', ...ACCOUNT_FIELDS[channel].map((field) => field.key)]
}

function typed(values: AccountFormValues, channel: AccountChannel, creating: boolean, initial: AccountFormValues = EMPTY_ACCOUNT_FORM): AccountFields {
  const out: Record<string, string | number> = {}

  for (const field of ACCOUNT_FIELDS[channel]) {
    // A mailbox's module is read-only once it exists: changing it is remove and add (9b answer 6).
    if (field.key === 'module_key' && !creating) continue

    const text = values[field.key].trim()

    if (text === '') continue
    // On an edit a box that still holds what the form opened with is not an instruction: the server keeps what it has.
    if (!creating && text === initial[field.key].trim()) continue

    out[field.key] = field.key === 'port' && /^\d+$/.test(text) ? Number(text) : text
  }

  return out
}

/** The body of `POST /accounts`: every box that has text. The server answers 422, field by field, for one that is required and empty. */
export function buildCreateBody(channel: AccountChannel, values: AccountFormValues): CreateAccountBody {
  const label = values.label.trim()

  return { channel, ...(label !== '' ? { label } : {}), fields: typed(values, channel, true) }
}

/** The body of `PUT /accounts/{key}`: only what the person changed from `initial`, and never the module of a mailbox. */
export function buildUpdateBody(channel: AccountChannel, values: AccountFormValues, initial: AccountFormValues = EMPTY_ACCOUNT_FORM): UpdateAccountBody {
  const label = values.label.trim()

  return { ...(label !== '' && label !== initial.label.trim() ? { label } : {}), fields: typed(values, channel, false, initial) }
}

/**
 * The form of an account that is being changed: its name and the boxes the list returns for it, the rest blank. A secret box is never filled: the list does not return one,
 * and one that somehow arrived would still be left out here.
 */
export function initialAccountForm(account: Pick<CommunicationAccount, 'label' | 'fields'>): AccountFormValues {
  const out: AccountFormValues = { ...EMPTY_ACCOUNT_FORM, label: account.label }
  const secret = new Set<string>(Object.values(ACCOUNT_FIELDS).flatMap((list) => list.filter((field) => field.secret).map((field) => field.key as string)))

  for (const [key, value] of Object.entries(account.fields ?? {})) {
    if (key in EMPTY_ACCOUNT_FORM && !secret.has(key) && value !== null && value !== undefined) out[key as keyof AccountFormValues] = String(value)
  }

  return out
}

/** True when the form differs from what it opened with (an edit with nothing changed has nothing to save). */
export function hasChanges(values: AccountFormValues, initial: AccountFormValues): boolean {
  return (Object.keys(values) as Array<keyof AccountFormValues>).some((key) => values[key].trim() !== initial[key].trim())
}

/** True when the form holds anything the person typed; an edit with nothing typed has nothing to save. */
export function hasTypedText(values: AccountFormValues): boolean {
  return Object.values(values).some((value) => value.trim() !== '')
}

/** The channel an existing account's edit form uses. Only the three writable channels have one. */
export function editChannelOf(account: Pick<CommunicationAccount, 'channel' | 'driver'>): AccountChannel | null {
  if (account.driver === 'google_send') return null

  return account.channel === 'email' || account.channel === 'sms' || account.channel === 'whatsapp' ? account.channel : null
}

/** The status words of "Other connections" (the platform's declared connections that are not mail, SMS or WhatsApp), in plain words. A status this list does not know is shown as it came. */
export function connectionStatusWord(status: string): string {
  const words: Record<string, string> = {
    configured: 'Connected',
    not_configured: 'Not set up',
    error: 'Needs attention',
    unknown: 'Not checked',
  }

  return words[status] ?? status
}
