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

export type TemplateStatus = 'draft' | 'published' | 'archived'

export interface TemplateSummary {
  id: number
  name: string
  category: TemplateCategory
  description: string
  status: TemplateStatus
  version: number
  updatedAt: string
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
// Merge fields
//
// K-12 resolves {{student.*}} style tokens against its student tables. G2G has no
// such record to merge against yet, so the catalogue is organisation-agnostic and
// empty: the designer's panel renders "no fields" rather than offering tokens that
// would print blank.
// ---------------------------------------------------------------------------

export async function fetchMergeFields(_signal?: AbortSignal): Promise<MergeFieldGroup[]> {
  return []
}

export async function fetchMergeData(
  _options: { studentId?: string; referenceNo?: string } = {},
  _signal?: AbortSignal,
): Promise<Record<string, string>> {
  return {}
}

export async function searchPreviewStudents(_query: string, _signal?: AbortSignal): Promise<PreviewStudent[]> {
  return []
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
