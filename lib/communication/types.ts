/**
 * The shapes of the Communication API (`/api/platform/communication`), written from CONTRACT sections 9, 9a and 9b.
 *
 * Where the contract table and 9b disagree, 9b wins (a list endpoint answers an object holding a named array, never a bare array). A field the contract does not
 * name is not declared here: if a screen needs one, it is listed under "Needs from the lead" in the T2 report rather than guessed.
 *
 * Times arrive already formatted (`*_label`). The `*_at` keys are ISO instants for sorting only and are never put on screen.
 */

/** The rights the caller holds on one object. Booleans, on every object that carries one. */
export interface CommunicationCan {
  view: boolean
  add: boolean
  edit: boolean
  delete: boolean
}

export type MessageChannel = 'email' | 'sms' | 'whatsapp' | 'push' | 'inapp'

/** The channels an account can be added for. */
export type AccountChannel = 'email' | 'sms' | 'whatsapp'

/** CONTRACT section 4: the nine states a message can be in. */
export type MessageState =
  | 'waiting'
  | 'sending'
  | 'unknown'
  | 'accepted'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'bounced'
  | 'not_sent'

/** 9b answer 1: the closed list of account states. */
export type AccountState = 'connected' | 'needs_attention' | 'needs_reconnect' | 'disabled'

export type ClockState = 'running' | 'late' | 'stopped' | 'never'
export type FloorState = 'enforce' | 'shadow' | 'off'
export type CommunicationMode = 'observe' | 'sandbox' | 'live'

// ── GET /overview ────────────────────────────────────────────────────────────

export interface CommunicationOverview {
  clock: {
    state: ClockState
    last_tick_at: string | null
    seconds_since: number | null
    /** 9b answer 10: the whole sentence. No screen words the clock itself. */
    sentence: string
  }
  floor: { state: FloorState; why: string; sentence?: string }
  mode: { value: CommunicationMode; sentence: string }
  accounts: { connected: number; needs_attention: number }
  messages_7d: Partial<Record<MessageState, number>>
  can: CommunicationCan
}

// ── Accounts ─────────────────────────────────────────────────────────────────

export interface CommunicationAccount {
  key: string
  channel: MessageChannel
  /** `smtp`, `google_send`, `sms_http`, `whatsapp_cloud`, `fcm`, or the platform mailer. The Google card is `google_send` (9b answer 2). */
  driver: string
  label: string
  owner: { kind: string; ref: string | number | null; label: string }
  /** Already masked by the API. Never a secret. */
  identity: string | null
  state: AccountState
  /** The short word for the chip (9b answer 1). */
  state_label?: string
  /** The long form. */
  state_sentence: string
  last_ok_at?: string | null
  last_ok_at_label?: string | null
  last_error_sentence: string | null
  sent_7d: number
  used_by: Array<{ module: string; label: string }>
  can: { edit: boolean; test: boolean; disable: boolean; delete: boolean }
  /** What the account is set up with, for the edit form: the boxes that are not secret (the module, from address, server, port, the SMS parameter names, the WhatsApp number). Never a secret. */
  fields?: Record<string, string | number | null>
}

export interface EmailModuleOption {
  key: string
  label: string
  /** The organisation already has a mailbox for this module: one mailbox per module. */
  taken: boolean
}

export interface AccountsPayload {
  accounts: CommunicationAccount[]
  other_connections: Array<{ key: string; label: string; status: string }>
  options: { email_modules: EmailModuleOption[]; channels: AccountChannel[] }
}

/** `fields` of `POST /accounts` and `PUT /accounts/{key}`, by channel (9a). A secret that is empty or left out keeps the stored one. */
export interface EmailAccountFields {
  module_key?: string
  from_address?: string
  from_name?: string
  server?: string
  port?: number | string
  password?: string
}

export interface SmsAccountFields {
  url?: string
  pram?: string
  mobile_var?: string
  text_var?: string
  last_var?: string
  is_active?: 0 | 1
}

export interface WhatsappAccountFields {
  user_whatsapp_no?: string
  phone_number_id?: string
  access_token?: string
  api_version?: string
  app_secret?: string
  is_active?: 0 | 1
}

/**
 * The three forms above are what the contract names. The union ends with the loose record because a form builds its body from the boxes that have text, key by key,
 * and the server (not this file) decides which keys a channel accepts.
 */
export type AccountFields = EmailAccountFields | SmsAccountFields | WhatsappAccountFields | Record<string, string | number>

export interface CreateAccountBody {
  channel: AccountChannel
  label?: string
  fields: AccountFields
}

export interface UpdateAccountBody {
  label?: string
  fields: AccountFields
}

export interface AccountTestResult {
  ok: boolean
  sentence: string
  checked_at_label: string
}

// ── Message types and templates ──────────────────────────────────────────────

export interface TemplateVariable {
  key: string
  label: string
  example: string
}

export interface MessageTypeRow {
  key: string
  module: string
  label: string
  category: string
  /** The channels the type may use. */
  channels: MessageChannel[]
  variables: TemplateVariable[]
  /** Channel to "this organisation has its own text for it". */
  customised: Partial<Record<MessageChannel, boolean>>
}

export interface TemplateCompliance {
  dlt_entity_id?: string
  dlt_header?: string
  dlt_template_id?: string
  wa_template_name?: string
  wa_category?: string
  wa_language?: string
  wa_approval?: string
  wa_params?: string
}

export interface TemplateChannel {
  subject: string | null
  body: string
  source: 'platform' | 'organisation'
  status: 'active' | 'inactive'
  active: boolean
  mandatory: boolean
  variables: TemplateVariable[]
  action_path?: string | null
  compliance?: TemplateCompliance
}

export interface TemplatePayload {
  /** The contract writes `{type, channels}` without saying whether `type` is the key or the row. The screens never read it. */
  type?: unknown
  channels: Partial<Record<MessageChannel, TemplateChannel>>
}

export interface SaveTemplateBody {
  subject?: string
  body: string
  status: 'active' | 'inactive'
  action_path?: string
  compliance?: TemplateCompliance
}

export interface PreviewBody {
  subject?: string
  body: string
  values?: Record<string, string>
}

export interface PreviewResult {
  subject: string | null
  body: string
  sms?: { encoding: 'GSM-7' | 'UCS-2'; characters: number; segments: number; per_segment?: number }
  whatsapp?: { params: string[] }
  warnings: string[]
}

// ── Messages (Activity) ──────────────────────────────────────────────────────

export interface MessageRow {
  id: number | string
  created_at_label: string
  module: string
  type_label: string
  channel: MessageChannel
  recipient_label: string
  state: MessageState
  state_label: string
  reason_sentence: string | null
  account_label: string | null
  can: { retry: boolean }
}

export interface MessageFilters {
  module?: string
  state?: string
  channel?: string
  from?: string
  to?: string
  q?: string
  page?: number
}

export interface MessagesPayload {
  rows: MessageRow[]
  page: number
  per_page: number
  total: number
  has_more?: boolean
}

export interface MessageDetail extends Omit<MessageRow, 'can'> {
  provider_label: string
  attempts: number
  timeline: Array<{ at_label: string; state: MessageState; sentence: string; source: string }>
  why: Array<{ step: string; passed: boolean; sentence: string }>
  /** Only when the caller may see it. */
  body?: string | null
  can: { retry: boolean; retry_sentence?: string | null }
}

// ── Rules ────────────────────────────────────────────────────────────────────

export interface CapLine {
  limit: number | null
  used_today: number
}

export interface RulesPayload {
  mode: {
    value: CommunicationMode
    sentence: string
    options: Array<{ value: CommunicationMode; label: string; sentence: string }>
  }
  floor: { state: FloorState; sentence: string; why: string }
  inherit_from_parent: boolean
  caps: { email: CapLine; sms: CapLine; whatsapp: CapLine }
  quiet: { enabled: boolean; from: string; to: string }
  allowlist_masked: { emails: string[]; phones: string[] }
  mandatory_types: Array<{ key: string; label: string; module: string }>
  can: CommunicationCan
}

export interface SaveRulesBody {
  mode?: CommunicationMode
  inherit_from_parent?: boolean
  caps?: { email?: number | null; sms?: number | null; whatsapp?: number | null }
  quiet?: { enabled: boolean; from: string; to: string }
  confirm_live?: true
}

// ── Explain and send ─────────────────────────────────────────────────────────

export interface Recipient {
  user_id?: number | string
  address?: string
  name?: string
}

export interface ExplainBody {
  type_key: string
  channel?: MessageChannel
  recipient: { user_id?: number | string; address?: string }
  module?: string
}

export type ExplainOutcome = 'send' | 'capture' | 'hold' | 'refuse'

export interface ExplainResult {
  outcome: ExplainOutcome
  sentence: string
  account_label?: string
  steps: Array<{ step: string; passed: boolean; sentence: string }>
}

export interface SendBody {
  type_key: string
  recipients: Recipient[]
  variables: Record<string, string>
  module: string
  idempotency_key: string
}

export interface SendResultRow {
  recipient_label: string
  channel: MessageChannel
  state: MessageState
  state_label: string
  sentence: string
  message_id?: number | string
}

export interface SendResult {
  results: SendResultRow[]
}

// ── My Profile > Notifications (the account envelope, not the platform one) ──

export interface PreferenceCell {
  on: boolean
  locked: boolean
  reason: string | null
}

export type PreferenceChannel = 'email' | 'sms' | 'whatsapp' | 'inapp'

export interface PreferenceCategory {
  key: string
  label: string
  description: string
  channels: Partial<Record<PreferenceChannel, PreferenceCell>>
}

export interface CommunicationPreferences {
  categories: PreferenceCategory[]
  my_accounts: CommunicationAccount[]
}
