/**
 * Framework & Role Mapping Studio service.
 *
 * Backed by the additive Laravel studio API (token + sub_institute_id via
 * withLaravelParams, JSON envelope {status,message,data}) that reuses existing
 * tables plus two new studio tables:
 *   GET  /competency/studio/summary                      - 5 cards + coverage donut
 *   GET  /competency/studio/framework-structure          - framework -> competency -> KASBA bundle
 *   GET  /competency/studio/proficiency-scale            - s_proficiency_levels (+ KASA)
 *   GET/PUT /competency/studio/weights                   - default category weighting
 *   GET  /competency/frameworks                          - list (existing)
 *   POST /competency/frameworks                          - create (existing)
 *   GET/PUT/DELETE /competency/frameworks/{id}            - show / update / delete
 *   POST /competency/frameworks/{id}/clone               - clone
 *   GET/POST /competency/frameworks/{id}/items           - list / add item
 *   DELETE /competency/frameworks/{id}/items/{itemId}    - remove item
 *   GET  /competency/role-mapping/roles                  - roles ranked by mapping count
 *   GET  /competency/role-mapping/matrix                 - competency x role required levels
 *   PUT/DELETE /competency/role-mapping/cell             - set / clear one cell
 *   GET  /competency/mapping-reviews                     - approval queue (+ counts)
 *   POST /competency/mapping-reviews                     - submit for review
 *   PUT  /competency/mapping-reviews/{id}                - approve / reject
 *   POST /competency/mapping-reviews/bulk-approve        - approve many
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'
import type { AdoptionPreview, AdoptionResult } from '@/lib/competency/framework-adoption'
import type { CustomFieldsPayload } from '@/lib/fields/types'

export interface StudioApiResponse<T> {
  status: number
  message: string
  data: T
}

export interface StudioPagination {
  page: number
  per_page: number
  total: number
  last_page: number
}

export interface StudioListResponse<T> extends StudioApiResponse<T> {
  pagination: StudioPagination
}

/* ------------------------------------------------------------------ *
 * Summary
 * ------------------------------------------------------------------ */

export interface StudioMappingSummary {
  total_roles: number
  fully_mapped: number
  partially_mapped: number
  not_mapped: number
  fully_pct: number
  partial_pct: number
  not_pct: number
}

export interface StudioActiveFramework {
  id: number
  name: string
  status: string
  version: string
}

export interface StudioSummary {
  active_framework: StudioActiveFramework | null
  total_competencies: number
  roles_mapped: number
  total_roles: number
  coverage_percent: number
  last_published: string | null
  mapping_summary: StudioMappingSummary
}

/* ------------------------------------------------------------------ *
 * Framework structure / proficiency scale / weighting
 * ------------------------------------------------------------------ */

/**
 * FRAMEWORK -> COMPETENCY -> KASBA BUNDLE.
 *
 * This used to be a SKILL CATEGORY tree (`{ category, children: [{name, count}] }`)
 * read from `s_users_skills`, which is why a screen called Competency Framework
 * showed the skill taxonomy and why framework, competency and KASBA were
 * impossible to tell apart on it. The competency table was never consulted.
 */

/** One KASBA atom inside a competency's bundle. */
export interface FrameworkBundleItem {
  kasba_type: string
  /** Set when the item resolves into a library table; null when it is a held label. */
  item_id: number | null
  title: string | null
  /**
   * The id resolved to nothing — the library row was hard-deleted. A real
   * condition worth showing, not an empty cell to hide.
   */
  title_missing: boolean
  /** Drives the roll-up: level = Σ(weight × rating) ÷ Σ(weight measured). */
  weight: number
}

export interface FrameworkCompetency {
  competency_id: number
  name: string
  code: string | null
  /**
   * The framework's DEFAULT target level, or null if none is set.
   * A role may override it; effective target = role override ?? this.
   */
  framework_target: number | null
  items: FrameworkBundleItem[]
}

export interface FrameworkStructureNode {
  index: number
  framework_id: number
  name: string
  status: string
  version: string | null
  department_id: number | null
  jobrole_id: number | null
  jobrole: string | null
  /** How many competencies are filed under this framework. */
  count: number
  competencies: FrameworkCompetency[]
}

/**
 * What the tree does NOT contain, reported alongside it.
 *
 * Both numbers are broken links made visible rather than swallowed — a
 * structure view that omitted them would show a tidy tree while most of a
 * library sat outside it.
 */
export interface FrameworkStructureMeta {
  frameworks: number
  competencies: number
  /** Competencies filed under no framework — 199 of them on tenant 1. */
  unfiled_count: number
  unfiled: { id: number; name: string; code: string | null }[]
  /**
   * Target rows describing a (framework, competency) pairing the competency
   * itself does not claim. `competency.framework_id` and
   * `s_competency_framework_items` have never once agreed — 0 overlap on both
   * databases — so this is the size of that disagreement.
   */
  orphan_targets: number
}

/** The structure call carries `meta`, which the shared envelope does not. */
export interface FrameworkStructureResponse {
  status: number
  message: string
  data: FrameworkStructureNode[]
  meta: FrameworkStructureMeta
}

export interface ProficiencyLevel {
  id?: number
  level: number
  label: string
  name: string | null
  description: string | null
}

export interface ProficiencyLevelPayload {
  name: string
  description?: string
  level?: number
  label?: string
}

export interface KasaItem {
  level: number
  descriptor: string | null
  indicators: string | null
}

export interface ProficiencyScale {
  levels: ProficiencyLevel[]
  kasa: {
    knowledge: KasaItem[]
    ability: KasaItem[]
    attitude: KasaItem[]
    behaviour: KasaItem[]
  }
}

export interface WeightRow {
  category: string
  weight: number
}

/* ------------------------------------------------------------------ *
 * Frameworks
 * ------------------------------------------------------------------ */

export interface FrameworkItem {
  id: number
  competency_id: number
  competency_name: string | null
  category: string | null
  sub_category: string | null
  competency_type: string | null
  required_proficiency: string | null
}

export interface Framework {
  id: number
  name: string
  description: string | null
  version: string
  status: string
  department_id: number | null
  /**
   * The role's NAME. Kept as the human label and as the fallback for the two
   * frameworks whose name is ambiguous — NOT the link. Read `jobrole_id`.
   */
  jobrole: string | null
  /**
   * THE LINK. `s_competency_frameworks.jobrole` was a name until 2026-08-24,
   * which meant renaming a role silently unhooked its framework and two roles
   * sharing a name could not be told apart. 30 of the 32 frameworks carrying a
   * name were backfilled to an id; the 2 ambiguous ones were deliberately left
   * NULL rather than guessed, so `null` here means "not linked yet", never
   * "no role".
   */
  jobrole_id: number | null
  created_at: string | null
  updated_at: string | null
  items?: FrameworkItem[]
}

export interface FrameworkPayload {
  name: string
  description?: string
  version?: string
  status?: string
  department_id?: string | number
  /** Sent alongside the id so the stored label stays readable. */
  jobrole?: string
  /**
   * The id the server keys on. It is validated against the caller's OWN roles —
   * another organisation's id is dropped to NULL rather than accepted, so this
   * cannot be used to link across tenants.
   */
  jobrole_id?: number | null
  /** The organisation's own answers (Platform Services > Field settings), checked and stored by the server with the framework. */
  custom_fields?: CustomFieldsPayload
}

/* ------------------------------------------------------------------ *
 * Role mapping matrix
 * ------------------------------------------------------------------ */

export interface RoleRow {
  jobrole: string
  department: string | null
  mapped_count: number
}

export interface MatrixCompetency {
  id: number
  title: string
  description: string | null
  category: string | null
  sub_category: string | null
  competency_type: string | null
  proficiency_level: string | null
}

export interface MatrixCell {
  id: number
  level: number | null
  raw: string | null
}

export interface Matrix {
  category: string | null
  roles: string[]
  competencies: MatrixCompetency[]
  /** cells[jobrole][skillTitle] */
  cells: Record<string, Record<string, MatrixCell>>
}

/* ------------------------------------------------------------------ *
 * Requirements matrix — the SAME idea as `Matrix` above, on a different
 * population and keyed differently, which is exactly why it gets its own
 * types rather than widening those.
 *
 * `Matrix`              rows = s_users_skills   cells[roleNAME][skillTITLE]
 * `RequirementsMatrix`  rows = competency       cells[roleID][competencyID]
 *
 * Conflating them is how a name-keyed cell ends up in an id-keyed map and
 * silently matches nothing.
 * ------------------------------------------------------------------ */

export interface RequirementsRole {
  id: number
  jobrole: string
  department: string | null
}

export interface RequirementsCompetency {
  id: number
  name: string
  code: string | null
  framework_id: number | null
  framework_name: string | null
  /** The role this competency's framework names, if any. Drives inheritance. */
  framework_jobrole_id: number | null
}

export interface RequirementsCell {
  /** The `jobrole_competency_map` row id — null when the level is inherited. */
  id: number | null
  level: number | null
  is_mandatory: boolean
  /**
   * Where the level came from.
   *
   *   'role'      somebody set this for this role
   *   'framework' inherited from the framework's default
   *
   * These must not render identically. An inherited default shown as though it
   * were chosen makes an author believe a decision exists that nobody made.
   */
  source: 'role' | 'framework'
}

export interface RequirementsMatrix {
  department: string | null
  framework_id: number | null
  roles: RequirementsRole[]
  competencies: RequirementsCompetency[]
  /** cells[jobroleId][competencyId] */
  cells: Record<string, Record<string, RequirementsCell>>
}

export interface RequirementsMatrixMeta {
  role_total: number
  roles_shown: number
  /** Columns were dropped. Say so — never imply those roles have no requirements. */
  roles_truncated: boolean
  competencies: number
  inherited_cells: number
}

export interface RequirementsMatrixResponse {
  status: number
  message: string
  data: RequirementsMatrix
  meta: RequirementsMatrixMeta
}

/* ------------------------------------------------------------------ *
 * Reconciliation — the broken links between frameworks and roles.
 * ------------------------------------------------------------------ */

/** The framework expects it of this role; no requirement row exists. */
export interface ReconNotApplied {
  framework_id: number
  framework_name: string | null
  jobrole_id: number
  jobrole: string | null
  competency_id: number
  competency_name: string | null
  framework_target: number | null
}

/** A role requires a competency that no framework backs. */
export interface ReconNoFramework {
  jobrole_id: number
  jobrole: string | null
  competency_id: number
  competency_name: string | null
  role_target: number | null
  /** FO9: not_filed = the competency sits in no framework; framework_missing = its framework is gone; competency_missing = the competency itself is gone. */
  reason?: 'not_filed' | 'framework_missing' | 'competency_missing'
}

/** Both exist and disagree — legitimate as an override, but it must be a choice. */
export interface ReconContradicts extends ReconNotApplied {
  role_target: number
}

/** A target row for a pairing the competency itself does not claim. */
export interface ReconOrphanTarget {
  framework_id: number
  framework_name: string | null
  competency_id: number
  competency_name: string | null
  competency_filed_under: number | null
  /** The competency no longer exists at all — a different repair entirely. */
  competency_missing: boolean
}

export interface Reconciliation {
  not_applied: ReconNotApplied[]
  no_framework: ReconNoFramework[]
  contradicts: ReconContradicts[]
  orphan_targets: ReconOrphanTarget[]
}

export interface ReconciliationMeta {
  not_applied: number
  no_framework: number
  contradicts: number
  orphan_targets: number
  clean: boolean
  /** FO9: how many "not applied" rows the framework gave a default level for - the ones adopting the framework can add. Absent on an older back end. */
  not_applied_with_default?: number
  /** FO9: 'competency.framework_id' once membership is the competency's own filing. Absent on an older back end. */
  source?: string
}

export interface ReconciliationResponse {
  status: number
  message: string
  data: Reconciliation
  meta: ReconciliationMeta
}

/* ------------------------------------------------------------------ *
 * Mapping reviews (workflow)
 * ------------------------------------------------------------------ */

export interface MappingReview {
  id: number
  jobrole: string
  department: string | null
  framework_id: number | null
  submitted_by_name: string | null
  status: string
  changes_count: number
  changes: string | null
  note: string | null
  submitted_at: string | null
  reviewed_at: string | null
  /** The chain this pending review is actually waiting on, when competency.assessment.review has an active chain. */
  approval?: { pending: boolean; step_name: string | null; approver_role: string | null; step: number | null; of: number | null } | null
}

export interface ReviewCounts {
  pending: number
  approved: number
  rejected: number
}

export interface ReviewListResponse extends StudioListResponse<MappingReview[]> {
  counts: ReviewCounts
}

/* ------------------------------------------------------------------ *
 * Remediation governance — tenant default due-date policy for the
 * capability-gap auto-assignment flow (competency.rating_changed ->
 * learning.auto_assigned / capability.course_gap_flagged).
 * ------------------------------------------------------------------ */

export interface RemediationConfig {
  due_days_mandatory: number
  due_days_optional: number
  auto_assign_enabled: boolean
  suggest_course_creation_enabled: boolean
  reflag_cooldown_days: number
}

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

function toStringParams(input: Record<string, string | number | undefined | null>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue
    const normalized = String(value).trim()
    if (normalized === '') continue
    out[key] = normalized
  }
  return out
}

export const competencyStudioService = {
  /* -- read models -- */
  getSummary: (context: LaravelContext) =>
    apiClient.get<StudioApiResponse<StudioSummary>>(
      '/competency/studio/summary',
      withLaravelParams(context),
    ),

  getFrameworkStructure: (context: LaravelContext, search?: string) =>
    apiClient.get<FrameworkStructureResponse>(
      '/competency/studio/framework-structure',
      withLaravelParams(context, toStringParams({ search })),
    ),

  getProficiencyScale: (context: LaravelContext) =>
    apiClient.get<StudioApiResponse<ProficiencyScale>>(
      '/competency/studio/proficiency-scale',
      withLaravelParams(context),
    ),

  createLevel: (context: LaravelContext, payload: ProficiencyLevelPayload) =>
    apiClient.post<StudioApiResponse<{ id: number }>>('/competency/studio/proficiency-scale', {
      ...withLaravelParams(context),
      ...payload,
    }),

  updateLevel: (context: LaravelContext, id: number, payload: ProficiencyLevelPayload) =>
    apiClient.put<StudioApiResponse<null>>(`/competency/studio/proficiency-scale/${id}`, {
      ...withLaravelParams(context),
      ...payload,
    }),

  deleteLevel: (context: LaravelContext, id: number) =>
    apiClient.delete<StudioApiResponse<null>>(
      `/competency/studio/proficiency-scale/${id}`,
      withLaravelParams(context),
    ),

  getWeights: (context: LaravelContext) =>
    apiClient.get<StudioApiResponse<WeightRow[]>>(
      '/competency/studio/weights',
      withLaravelParams(context),
    ),

  saveWeights: (context: LaravelContext, weights: WeightRow[]) =>
    apiClient.put<StudioApiResponse<null>>('/competency/studio/weights', {
      ...withLaravelParams(context),
      weights,
    }),

  /* -- frameworks -- */
  listFrameworks: (context: LaravelContext, params?: { search?: string; status?: string; per_page?: number }) =>
    apiClient.get<StudioListResponse<Framework[]>>(
      '/competency/frameworks',
      withLaravelParams(context, toStringParams({ per_page: 100, ...params })),
    ),

  getFramework: (context: LaravelContext, id: number) =>
    apiClient.get<StudioApiResponse<Framework>>(
      `/competency/frameworks/${id}`,
      withLaravelParams(context),
    ),

  createFramework: (context: LaravelContext, payload: FrameworkPayload) =>
    apiClient.post<StudioApiResponse<{ id: number }>>('/competency/frameworks', {
      ...withLaravelParams(context),
      ...payload,
    }),

  updateFramework: (context: LaravelContext, id: number, payload: FrameworkPayload) =>
    apiClient.put<StudioApiResponse<{ id: number }>>(`/competency/frameworks/${id}`, {
      ...withLaravelParams(context),
      ...payload,
    }),

  cloneFramework: (context: LaravelContext, id: number, name?: string) =>
    apiClient.post<StudioApiResponse<{ id: number; name: string }>>(`/competency/frameworks/${id}/clone`, {
      ...withLaravelParams(context),
      ...(name ? { name } : {}),
    }),

  deleteFramework: (context: LaravelContext, id: number) =>
    apiClient.delete<StudioApiResponse<null>>(
      `/competency/frameworks/${id}`,
      withLaravelParams(context),
    ),

  addFrameworkItem: (context: LaravelContext, id: number, competencyId: number, requiredProficiency?: string) =>
    apiClient.post<StudioApiResponse<{ id: number }>>(`/competency/frameworks/${id}/items`, {
      ...withLaravelParams(context),
      competency_id: competencyId,
      ...(requiredProficiency ? { required_proficiency: requiredProficiency } : {}),
    }),

  removeFrameworkItem: (context: LaravelContext, id: number, itemId: number) =>
    apiClient.delete<StudioApiResponse<null>>(
      `/competency/frameworks/${id}/items/${itemId}`,
      withLaravelParams(context),
    ),

  /* -- role mapping matrix -- */
  getRoles: (context: LaravelContext, params?: { search?: string; category?: string; page?: number; per_page?: number }) =>
    apiClient.get<StudioListResponse<RoleRow[]>>(
      '/competency/role-mapping/roles',
      withLaravelParams(context, toStringParams({ ...params })),
    ),

  /**
   * The requirements grid on COMPETENCIES. Separate from `getMatrix`, which
   * serves the skill grid and its export — 84,380 rows still sit behind that.
   */
  getRequirementsMatrix: (
    context: LaravelContext,
    params: { department?: string; framework_id?: number; jobrole_ids?: number[] } = {},
  ) =>
    apiClient.get<RequirementsMatrixResponse>(
      '/competency/studio/requirements-matrix',
      withLaravelParams(context, toStringParams({
        department: params.department,
        framework_id: params.framework_id,
        jobrole_ids: params.jobrole_ids?.join(','),
      })),
    ),

  /** The broken links between frameworks and roles, as rows rather than counts. */
  getReconciliation: (context: LaravelContext) =>
    apiClient.get<ReconciliationResponse>(
      '/competency/studio/reconciliation',
      withLaravelParams(context),
    ),

  /** FO9: what adopting this framework would do for one role. Writes nothing. A 404 that is not "Framework not found" means this back end has no adoption routes. */
  getAdoptionPreview: (context: LaravelContext, frameworkId: number, jobroleId: number) =>
    apiClient.get<StudioApiResponse<AdoptionPreview>>(
      `/competency/frameworks/${frameworkId}/adopt-preview`,
      withLaravelParams(context, toStringParams({ jobrole_id: jobroleId })),
    ),

  /** FO9: add ONLY these members to the role, at the framework's own default levels. The server refuses the whole call if one id is not addable. */
  adoptFramework: (context: LaravelContext, frameworkId: number, jobroleId: number, competencyIds: number[]) =>
    apiClient.post<StudioApiResponse<AdoptionResult>>(`/competency/frameworks/${frameworkId}/adopt`, {
      ...withLaravelParams(context),
      jobrole_id: jobroleId,
      competency_ids: competencyIds,
    }),

  getMatrix: (context: LaravelContext, params: { category?: string; jobroles: string[] }) =>
    apiClient.get<StudioApiResponse<Matrix>>(
      '/competency/role-mapping/matrix',
      withLaravelParams(context, toStringParams({
        category: params.category,
        jobroles: params.jobroles.join(','),
      })),
    ),

  saveCell: (context: LaravelContext, jobrole: string, skill: string, proficiencyLevel: string) =>
    apiClient.put<StudioApiResponse<{ id: number }>>('/competency/role-mapping/cell', {
      ...withLaravelParams(context),
      jobrole,
      skill,
      proficiency_level: proficiencyLevel,
    }),

  clearCell: (context: LaravelContext, jobrole: string, skill: string) =>
    apiClient.delete<StudioApiResponse<null>>(
      '/competency/role-mapping/cell',
      withLaravelParams(context, toStringParams({ jobrole, skill })),
    ),

  /* -- mapping reviews -- */
  listReviews: (context: LaravelContext, status: string) =>
    apiClient.get<ReviewListResponse>(
      '/competency/mapping-reviews',
      withLaravelParams(context, toStringParams({ status })),
    ),

  submitReview: (context: LaravelContext, payload: { jobrole: string; department?: string; framework_id?: number; changes_count?: number; changes?: string }) =>
    apiClient.post<StudioApiResponse<{ id: number }>>('/competency/mapping-reviews', {
      ...withLaravelParams(context),
      ...payload,
    }),

  reviewAction: (context: LaravelContext, id: number, action: 'approve' | 'reject', note?: string) =>
    apiClient.put<StudioApiResponse<null>>(`/competency/mapping-reviews/${id}`, {
      ...withLaravelParams(context),
      action,
      ...(note ? { note } : {}),
    }),

  bulkApprove: (context: LaravelContext, ids?: number[]) =>
    apiClient.post<StudioApiResponse<{ approved: number }>>('/competency/mapping-reviews/bulk-approve', {
      ...withLaravelParams(context),
      ...(ids && ids.length ? { ids } : {}),
    }),

  /* -- remediation governance -- */

  /** GET /competency/studio/remediation-config */
  getRemediationConfig: (context: LaravelContext) =>
    apiClient.get<StudioApiResponse<{ settings: RemediationConfig }>>(
      '/competency/studio/remediation-config',
      withLaravelParams(context),
    ),

  /** PUT /competency/studio/remediation-config — admin+hr. Any subset of the keys. */
  updateRemediationConfig: (context: LaravelContext, settings: Partial<RemediationConfig>) =>
    apiClient.put<StudioApiResponse<{ settings: RemediationConfig }>>(
      '/competency/studio/remediation-config',
      { ...withLaravelParams(context), ...settings },
    ),
}
