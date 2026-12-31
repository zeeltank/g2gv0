import { aiRequest } from '@/lib/intelligence/client'

/**
 * Design-template data layer for G2G.
 *
 * Exposes the same functions and types as LMS K-12's `app/document-templates/api.ts`,
 * so the shared gallery and Craft.js designer (components/document-template/*) run
 * unchanged on both products. K-12 reads its own backend's `document_templates`; G2G
 * reads its own, through the AI API (`/api/ai/design-templates`), which resolves the
 * organisation on the server from the caller's token — nothing here names a tenant.
 */

export type TemplateCategory =
  | 'certificate'
  | 'id_card'
  | 'fees'
  | 'admission'
  | 'exam'
  | 'circular'
  | 'ai'
  | 'general'
  | 'email'

export type TemplateStatus = 'draft' | 'published' | 'archived'

export interface TemplateSummary {
  id: number
  name: string
  category: TemplateCategory
  description: string
  status: TemplateStatus
  version: number
  updatedAt: string
  /** A ready-made platform sample (read-only; customize saves a copy). */
  isSample: boolean
}

export interface TemplateDetail extends TemplateSummary {
  /** Craft.js serialized document. */
  content: string
}

export interface TemplateVersionSummary {
  id: number
  version: number
  name: string
  createdAt: string
}

export interface MergeFieldGroup {
  key: string
  label: string
  fields: { token: string; label: string }[]
}

export interface PreviewStudent {
  id: number
  name: string
  admissionId: string
  rollNo: string
  standard: string
  division: string
}

export interface TemplateInput {
  name: string
  category: TemplateCategory
  description?: string
  content: string
  status?: TemplateStatus
}

type Row = Record<string, unknown>

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0)

function mapSummary(row: Row): TemplateSummary {
  return {
    id: num(row.id),
    name: str(row.name),
    category: (str(row.category) || 'general') as TemplateCategory,
    description: str(row.description),
    status: (str(row.status) || 'draft') as TemplateStatus,
    version: num(row.version),
    updatedAt: str(row.updated_at),
    isSample: row.is_sample === true || row.is_sample === 1 || row.is_sample === '1',
  }
}

function mapDetail(row: Row): TemplateDetail {
  return { ...mapSummary(row), content: str(row.content) }
}

function payload(input: TemplateInput) {
  return {
    name: input.name,
    category: input.category,
    description: input.description ?? '',
    content: input.content,
    status: input.status ?? 'draft',
  }
}

const base = '/design-templates'

export async function fetchTemplates(
  filters: { category?: string; status?: string; q?: string } = {},
  _signal?: AbortSignal,
): Promise<{ templates: TemplateSummary[]; categories: Record<string, string> }> {
  const params = new URLSearchParams()
  if (filters.category) params.set('category', filters.category)
  if (filters.status) params.set('status', filters.status)
  if (filters.q) params.set('q', filters.q)
  const qs = params.toString()

  const data = await aiRequest<{ templates?: Row[]; categories?: Record<string, string> }>(
    `${base}${qs ? `?${qs}` : ''}`,
  )

  return { templates: (data.templates ?? []).map(mapSummary), categories: data.categories ?? {} }
}

export async function fetchTemplate(id: string | number, _signal?: AbortSignal): Promise<TemplateDetail> {
  const data = await aiRequest<{ template: Row }>(`${base}/${encodeURIComponent(String(id))}`)
  return mapDetail(data.template)
}

export async function createTemplate(input: TemplateInput): Promise<TemplateDetail> {
  const data = await aiRequest<{ template: Row }>(base, 'POST', payload(input))
  return mapDetail(data.template)
}

export async function updateTemplate(id: string | number, input: TemplateInput): Promise<TemplateDetail> {
  const data = await aiRequest<{ template: Row }>(`${base}/${encodeURIComponent(String(id))}`, 'PUT', payload(input))
  return mapDetail(data.template)
}

export async function deleteTemplate(id: string | number): Promise<void> {
  await aiRequest(`${base}/${encodeURIComponent(String(id))}`, 'DELETE')
}

export async function duplicateTemplate(id: string | number): Promise<TemplateSummary> {
  const data = await aiRequest<{ template: Row }>(`${base}/${encodeURIComponent(String(id))}/duplicate`, 'POST', {})
  return mapSummary(data.template)
}

export async function fetchVersions(
  id: string | number,
  _signal?: AbortSignal,
): Promise<{ versions: TemplateVersionSummary[]; currentVersion: number }> {
  const data = await aiRequest<{ versions?: Row[]; current_version?: number }>(
    `${base}/${encodeURIComponent(String(id))}/versions`,
  )
  return {
    versions: (data.versions ?? []).map((v) => ({
      id: num(v.id),
      version: num(v.version),
      name: str(v.name),
      createdAt: str(v.created_at),
    })),
    currentVersion: num(data.current_version),
  }
}

export async function restoreVersion(id: string | number, version: number): Promise<TemplateDetail> {
  const data = await aiRequest<{ template: Row }>(
    `${base}/${encodeURIComponent(String(id))}/restore/${version}`,
    'POST',
    {},
  )
  return mapDetail(data.template)
}

// ---------------------------------------------------------------------------
// Merge fields — filling a template for one employee of the signed-in organisation.
// ---------------------------------------------------------------------------

/** What the records you fill a template for are called in this product. */
export const RECORD_LABEL = 'employee'

/**
 * Product-neutral tokens the built-in sample designs use. Each resolves to this
 * product's own field, so one sample works in every product.
 */
const TOKEN_ALIASES: Record<string, string> = {
  recipient_name: 'employee_name',
  full_name: 'employee_name',
  id_number: 'employee_no',
  phone: 'employee_mobile',
  date: 'document_date',
  email: 'employee_email',
  photo: 'employee_photo',
}

const COMMON_GROUP: MergeFieldGroup = {
  key: 'common',
  label: 'Common',
  fields: [
    { token: 'recipient_name', label: 'Recipient name' },
    { token: 'id_number', label: 'ID number' },
    { token: 'phone', label: 'Phone' },
    { token: 'date', label: 'Date' },
    { token: 'designation', label: 'Designation / class' },
    { token: 'photo', label: 'Photo (image)' },
  ],
}

export async function fetchMergeFields(_signal?: AbortSignal): Promise<MergeFieldGroup[]> {
  const data = await aiRequest<{ groups?: MergeFieldGroup[] }>(`${base}/merge-fields`)
  return [COMMON_GROUP, ...(data.groups ?? [])]
}

/** Resolved {{token}} → value map. Pass an employee (as `studentId`) to fill the employee group. */
export async function fetchMergeData(
  options: { studentId?: string; referenceNo?: string } = {},
  _signal?: AbortSignal,
): Promise<Record<string, string>> {
  const params = new URLSearchParams()
  if (options.studentId) params.set('person_id', options.studentId)
  if (options.referenceNo) params.set('reference_no', options.referenceNo)
  const qs = params.toString()

  const data = await aiRequest<{ values?: Record<string, unknown> }>(`${base}/merge-data${qs ? `?${qs}` : ''}`)
  const values = Object.fromEntries(Object.entries(data.values ?? {}).map(([k, v]) => [k, str(v)]))
  for (const [alias, target] of Object.entries(TOKEN_ALIASES)) {
    if (!(alias in values)) values[alias] = values[target] ?? ''
  }
  return values
}

/** Employees to fill a template for. Fields are mapped onto the shared student-shaped record. */
export async function searchPreviewStudents(query: string, _signal?: AbortSignal): Promise<PreviewStudent[]> {
  const data = await aiRequest<{ people?: Row[] }>(`${base}/people${query ? `?q=${encodeURIComponent(query)}` : ''}`)
  return (data.people ?? []).map((p) => ({
    id: num(p.id),
    name: str(p.name),
    admissionId: str(p.employee_no),
    rollNo: '',
    standard: str(p.designation),
    division: str(p.department),
  }))
}

// ---------------------------------------------------------------------------
// Edit with AI — the instruction and the current document go to the AI API, which
// answers with the changed document. Nothing is saved by this call.
// ---------------------------------------------------------------------------

export const AI_EDIT_AVAILABLE = true

export async function aiEditTemplate(
  instruction: string,
  content: string,
): Promise<{ content: string; summary: string }> {
  const data = await aiRequest<{ content: string; summary?: string }>(`${base}/ai-edit`, 'POST', {
    instruction,
    content,
  })
  return { content: data.content, summary: data.summary || 'Design updated.' }
}

// ── E-mail templates (31 Dec 2026) ───────────────────────────────────────────────
// A category of the same gallery. Its `content` is a small JSON text, not a Craft.js drawing: which design, which accent colour and an optional footer line.
// The organisation's own logo and name are put at the top of every mail by the server; every mail ends with an Unsubscribe button.

export interface EmailDesign {
  key: string
  name: string
  description: string
}

/** What an e-mail template's content says. */
export interface EmailLook {
  design: string
  accent: string
  footerNote: string
}

export interface EmailPreviews {
  /** The e-mail itself (HTML, the organisation's own logo and name in it) per template id. */
  previews: Record<number, string>
  /** The template Outreach uses now, or null for the default look. */
  inUseTemplateId: number | null
  designs: EmailDesign[]
  defaultAccent: string
  branding: { name: string | null; logoUrl: string | null }
}

export const EMAIL_FOOTER_MAX = 300
export const EMAIL_DEFAULT_LOOK: EmailLook = { design: 'editorial', accent: '#2563eb', footerNote: '' }
export const EMAIL_HEX = /^#[0-9a-fA-F]{6}$/

export function parseEmailContent(content: string): EmailLook {
  try {
    const data = JSON.parse(content) as Record<string, unknown>
    return {
      design: typeof data.design === 'string' ? data.design : EMAIL_DEFAULT_LOOK.design,
      accent: typeof data.accent === 'string' && EMAIL_HEX.test(data.accent) ? data.accent.toLowerCase() : EMAIL_DEFAULT_LOOK.accent,
      footerNote: typeof data.footer_note === 'string' ? data.footer_note : '',
    }
  } catch {
    return { ...EMAIL_DEFAULT_LOOK }
  }
}

export function encodeEmailContent(look: EmailLook): string {
  return JSON.stringify({ v: 1, kind: 'email', design: look.design, accent: look.accent, footer_note: look.footerNote.trim() })
}

export async function fetchEmailPreviews(): Promise<EmailPreviews> {
  const data = await aiRequest<{
    previews?: Record<string, string>
    in_use_template_id?: number | null
    designs?: EmailDesign[]
    default_accent?: string
    branding?: { name?: string | null; logo_url?: string | null }
  }>(`${base}/email/previews`)
  const previews: Record<number, string> = {}
  for (const [id, html] of Object.entries(data.previews ?? {})) previews[Number(id)] = html
  return {
    previews,
    inUseTemplateId: data.in_use_template_id ?? null,
    designs: data.designs ?? [],
    defaultAccent: data.default_accent ?? EMAIL_DEFAULT_LOOK.accent,
    branding: { name: data.branding?.name ?? null, logoUrl: data.branding?.logo_url ?? null },
  }
}

/** All designs in one accent colour and footer line, as the e-mail itself. Saves nothing. */
export async function previewEmailDesigns(accent: string, footerNote: string): Promise<Record<string, string>> {
  const data = await aiRequest<{ designs: Record<string, string> }>(`${base}/email/preview`, 'POST', { accent, footer_note: footerNote })
  return data.designs
}

/** Chooses (null: clears) the template Outreach uses. Administrators only; the server says so in words when it is refused. */
export async function setEmailTemplateInUse(templateId: number | null): Promise<number | null> {
  const data = await aiRequest<{ in_use_template_id: number | null }>(`${base}/email/default`, 'PUT', { template_id: templateId })
  return data.in_use_template_id ?? null
}

