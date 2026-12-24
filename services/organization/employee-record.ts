import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'

/**
 * The Employee record's API client: the routes behind the Employee Details drawer that the
 * Employee Directory does not own (emergency contacts, level of responsibility and responsibilities,
 * reporting, certificates, history, options) and the sister-company routes of the Organisation Profile.
 *
 * Contract: docs/organization-management/CONTRACT.md in the hp_erp repository, sections 4 and 6.
 * This file is written from that contract by the integrator. Tracks import it and do not edit it.
 *
 * apiClient attaches the bearer token on every request, so no token goes in a query string.
 * Mutations throw on a refusal (`status: 0`); reads return what the server says so a screen can
 * show an empty or refused state in one plain sentence.
 */

type Envelope<T> = { status: number | string; message?: string; data: T }
type StatusOnly = { status?: number | string; message?: string }

/**
 * Nothing goes in the query string. `apiClient` sends the bearer token in a header, and these routes take the organisation from that token and never from the request
 * (CONTRACT 0.5 and 9): a token or an organisation number in an address would land in server logs and browser history. Kept as one function so every call site stays as it is
 * and a future need is added in one place.
 */
function baseParams(_context: LaravelContext): Record<string, string> {
  return {}
}

async function ensureSuccess<T extends StatusOnly>(request: Promise<T>): Promise<T> {
  const response = await request
  if (String(response.status) === '0') {
    throw new Error(response.message || 'The request was refused.')
  }
  return response
}

/* ── options ────────────────────────────────────────────────────────────── */

export type RelationshipOption = { code: string; label: string }
export type DialCodeOption = { country_code: string; dial_code: string; name: string }
export type ReportingMethodOption = { value: string; label: string }

export type EmployeeRecordOptions = {
  relationships: RelationshipOption[]
  dial_codes: DialCodeOption[]
  reporting_methods: ReportingMethodOption[]
  limits: { emergency_contacts: number; responsibilities: number }
}

/* ── emergency contacts ─────────────────────────────────────────────────── */

export type EmergencyContact = {
  id: number
  full_name: string
  relationship: string
  relationship_label: string
  relationship_other: string | null
  phone_country_code: string
  phone_number: string
  alt_phone_country_code: string | null
  alt_phone_number: string | null
  email: string | null
  is_primary: boolean
}

export type EmergencyContactInput = {
  full_name: string
  relationship: string
  relationship_other?: string | null
  phone_country_code: string
  phone_number: string
  alt_phone_country_code?: string | null
  alt_phone_number?: string | null
  email?: string | null
  is_primary?: boolean
}

export type EmergencyContactList = { items: EmergencyContact[]; can_edit: boolean; max: number }

/* ── level of responsibility and responsibilities ───────────────────────── */

export type ResponsibilityLevel = { number: number; name: string; essence?: string | null }

export type EmployeeResponsibility = {
  id: number
  level: number
  level_name: string
  title: string
  details: string | null
  created_at: string | null
}

export type EmployeeResponsibilityInput = { level: number; title: string; details?: string | null }

export type ResponsibilityOverview = {
  level: ResponsibilityLevel | null
  levels: Array<{ number: number; name: string }>
  items: EmployeeResponsibility[]
  can_edit: boolean
  max: number
}

/* ── reporting ──────────────────────────────────────────────────────────── */

export type ReportingPerson = { id: number; name: string; employee_no: string | null; department: string | null }

export type ReportingOverview = {
  manager: ReportingPerson | null
  method: { value: string; label: string; is_listed: boolean; other_value: string | null } | null
  chain: ReportingPerson[]
  direct_reports: ReportingPerson[]
  direct_report_count: number
  manager_receives: string[]
}

/* ── certificates ───────────────────────────────────────────────────────── */

export type CertificateState = 'valid' | 'expiring' | 'expired' | 'pending' | 'superseded' | 'revoked'

export type EmployeeCertificate = {
  id: string
  source: 'lms' | 'credential' | 'upload'
  title: string
  issuer: string | null
  number: string | null
  issued_on: string | null
  expires_on: string | null
  state: CertificateState
  days_to_expiry: number | null
  library_document_id: number | null
  download: { path: string } | null
}

export type EmployeeCertificateList = {
  items: EmployeeCertificate[]
  counts: { total: number; valid: number; expiring: number; expired: number }
}

/* ── history ────────────────────────────────────────────────────────────── */

export type HistoryGroup =
  | 'profile'
  | 'address'
  | 'job'
  | 'reporting'
  | 'status'
  | 'schedule'
  | 'transfer'
  | 'emergency'
  | 'responsibility'

export type HistoryChange = { label: string; from: string | null; to: string | null; hidden: boolean }

export type HistoryItem = {
  id: string
  group: HistoryGroup
  occurred_at: string
  title: string
  changes: HistoryChange[]
  note: string | null
  actor: { id: number; name: string } | null
}

export type EmployeeHistory = {
  items: HistoryItem[]
  next_cursor: string | null
  recorded_since: Record<HistoryGroup, string | null>
}

/* ── sister companies (Organisation Profile) ────────────────────────────── */

export type SisterCompanyInput = {
  legal_name: string
  cin?: string | null
  gstin?: string | null
  pan?: string | null
  registered_address?: string | null
  industry?: string | null
  employee_count?: number | string | null
  work_week?: string | null
  mobile_no?: string | null
  country_code?: string | null
  email?: string | null
  website?: string | null
}

export type SisterCompanyRow = SisterCompanyInput & { id: number; logo: string | null }

function sisterForm(input: Partial<SisterCompanyInput>, logo?: File | null, removeLogo?: boolean) {
  const form = new FormData()
  Object.entries(input).forEach(([key, value]) => {
    if (value !== undefined && value !== null) form.append(key, String(value))
  })
  if (logo) form.append('logo', logo)
  if (removeLogo) form.append('remove_logo', '1')
  return form
}

/* ── the client ─────────────────────────────────────────────────────────── */

export const employeeRecordService = {
  options: (context: LaravelContext) =>
    apiClient.get<Envelope<EmployeeRecordOptions>>('/employee-record/options', baseParams(context)),

  emergencyContacts: {
    list: (context: LaravelContext, employeeId: number | string) =>
      apiClient.get<Envelope<EmergencyContactList>>(
        `/employee-record/${employeeId}/emergency-contacts`,
        baseParams(context),
      ),
    add: (context: LaravelContext, employeeId: number | string, input: EmergencyContactInput) =>
      ensureSuccess(
        apiClient.post<Envelope<{ item: EmergencyContact }>>(
          `/employee-record/${employeeId}/emergency-contacts`,
          input,
          { params: baseParams(context) },
        ),
      ),
    update: (
      context: LaravelContext,
      employeeId: number | string,
      contactId: number,
      input: Partial<EmergencyContactInput>,
    ) =>
      ensureSuccess(
        apiClient.put<Envelope<{ item: EmergencyContact }>>(
          `/employee-record/${employeeId}/emergency-contacts/${contactId}`,
          input,
          { params: baseParams(context) },
        ),
      ),
    remove: (context: LaravelContext, employeeId: number | string, contactId: number) =>
      ensureSuccess(
        apiClient.delete<StatusOnly>(
          `/employee-record/${employeeId}/emergency-contacts/${contactId}`,
          baseParams(context),
        ),
      ),
  },

  responsibility: {
    get: (context: LaravelContext, employeeId: number | string) =>
      apiClient.get<Envelope<ResponsibilityOverview>>(
        `/employee-record/${employeeId}/responsibility`,
        baseParams(context),
      ),
    setLevel: (context: LaravelContext, employeeId: number | string, level: number | null) =>
      ensureSuccess(
        apiClient.put<Envelope<{ level: ResponsibilityLevel | null }>>(
          `/employee-record/${employeeId}/level`,
          { level },
          { params: baseParams(context) },
        ),
      ),
  },

  responsibilities: {
    add: (context: LaravelContext, employeeId: number | string, input: EmployeeResponsibilityInput) =>
      ensureSuccess(
        apiClient.post<Envelope<{ item: EmployeeResponsibility }>>(
          `/employee-record/${employeeId}/responsibilities`,
          input,
          { params: baseParams(context) },
        ),
      ),
    update: (
      context: LaravelContext,
      employeeId: number | string,
      responsibilityId: number,
      input: Partial<EmployeeResponsibilityInput>,
    ) =>
      ensureSuccess(
        apiClient.put<Envelope<{ item: EmployeeResponsibility }>>(
          `/employee-record/${employeeId}/responsibilities/${responsibilityId}`,
          input,
          { params: baseParams(context) },
        ),
      ),
    remove: (context: LaravelContext, employeeId: number | string, responsibilityId: number) =>
      ensureSuccess(
        apiClient.delete<StatusOnly>(
          `/employee-record/${employeeId}/responsibilities/${responsibilityId}`,
          baseParams(context),
        ),
      ),
  },

  reporting: (context: LaravelContext, employeeId: number | string) =>
    apiClient.get<Envelope<ReportingOverview>>(`/employee-record/${employeeId}/reporting`, baseParams(context)),

  certificates: (context: LaravelContext, employeeId: number | string) =>
    apiClient.get<Envelope<EmployeeCertificateList>>(
      `/employee-record/${employeeId}/certificates`,
      baseParams(context),
    ),

  history: (
    context: LaravelContext,
    employeeId: number | string,
    options: { cursor?: string | null; group?: HistoryGroup | null } = {},
  ) =>
    apiClient.get<Envelope<EmployeeHistory>>(`/employee-record/${employeeId}/history`, {
      ...baseParams(context),
      ...(options.cursor ? { cursor: options.cursor } : {}),
      ...(options.group ? { group: options.group } : {}),
    }),

  sisterCompanies: {
    add: (context: LaravelContext, input: SisterCompanyInput, logo?: File | null) =>
      ensureSuccess(
        apiClient.postForm<Envelope<{ item: SisterCompanyRow }>>(
          `/organization/sister-companies?${new URLSearchParams(baseParams(context)).toString()}`,
          sisterForm(input, logo),
        ),
      ),
    update: (
      context: LaravelContext,
      id: number,
      input: Partial<SisterCompanyInput>,
      options: { logo?: File | null; removeLogo?: boolean } = {},
    ) =>
      ensureSuccess(
        apiClient.postForm<Envelope<{ item: SisterCompanyRow }>>(
          `/organization/sister-companies/${id}?${new URLSearchParams(baseParams(context)).toString()}`,
          sisterForm(input, options.logo, options.removeLogo),
        ),
      ),
    remove: (context: LaravelContext, id: number) =>
      ensureSuccess(apiClient.delete<StatusOnly>(`/organization/sister-companies/${id}`, baseParams(context))),
  },
}
