import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'

/**
 * Creating an organisation — the internal operator's endpoint.
 *
 * ── ONE CALL, NOT TWO ───────────────────────────────────────────────────────
 *
 * This used to be `POST /api/school-setup` followed by `POST /api/user-signup`,
 * both anonymous, with a database lookup in between to find the profile id the
 * second one needed. Nothing correlated them and neither was transactional, so a
 * failure on the second left an organisation nobody could sign into.
 *
 * `POST /api/platform/organizations` does the whole thing in one transaction and
 * returns the profile ids, so this file never has to go looking for anything.
 *
 * ── WHO CAN CALL IT ─────────────────────────────────────────────────────────
 *
 * `platform.owner` — a row in `platform_owners`, not any tenant role. An
 * ordinary administrator receives 404, deliberately: there is no reason to tell
 * them a tenant-creation endpoint exists.
 */

/**
 * ── INDUSTRY PACKS ─────────────────────────────────────────────────────────
 *
 * Ready-made starting content for an industry (departments, job roles, tasks,
 * skills, KASBA items, competencies). The contract is
 * hp_erp/Docs/industry-packs/API-CONTRACT.md. Creating an organisation never
 * applies a pack inline: the response names the components and the screen
 * applies them one request at a time, so each request stays short and a
 * failure is isolated to one component.
 */
export type PackComponentKey =
  | 'departments'
  | 'roles'
  | 'tasks'
  | 'skills'
  | 'kasba'
  | 'competencies'
  | 'taxonomy'
  | 'frameworks'
  | 'levels'

/** `none`: nothing applied. `partial`: some of the pack's components are not yet done. */
export type IndustryPackOverall = 'none' | 'partial' | 'complete'

export type IndustryPackSummary = {
  industry: string
  pack_id: number | null
  version: number | null
  /** Rows each component would add to an empty organisation. A component with no content is absent. */
  components: Partial<Record<PackComponentKey, number>>
}

export type PackCollision = { name: string; reason: string }

export type PackApplyResult = {
  component: PackComponentKey
  status: 'done' | 'dry_run' | 'failed'
  created: number
  existing: number
  collisions: PackCollision[]
  collisions_total: number
  run_id?: string | null
  notes: string[]
  error?: string | null
}

export type PackAppliedRow = {
  component: PackComponentKey
  status: 'done' | 'failed' | 'skipped'
  created: number
  existing: number
  collisions: number
  run_id: string | null
  applied_at: string | null
  error: string | null
}

export type IndustryPackApplyInput = {
  components: PackComponentKey[] | 'all'
  dry_run: boolean
  /** The pack to use. Defaults to the organisation's own industry. */
  industry?: string
}

export type PlatformOrganization = {
  id: number
  name: string
  short_code: string | null
  email: string | null
  industry: string | null
  created_at: string | null
  expires_on: string | null
  /** Whether App\Support\MailGate lets this organisation's own mail actually leave. */
  outbound_email_enabled: boolean
  people: number
  departments: number
  /** What the organisation has received from its industry pack. Absent on a server that predates packs. */
  industry_pack_status?: IndustryPackOverall
}

export type CreateOrganizationInput = {
  name: string
  short_code?: string
  contact_person?: string
  mobile?: string
  email?: string
  industry?: string
  admin_first_name: string
  admin_last_name?: string
  admin_email: string
  admin_mobile?: string
  admin_password: string
  /** What the person ticked. Absent or empty means no pack. */
  pack_components?: PackComponentKey[]
}

export type CreateOrganizationResponse = {
  status: boolean
  message: string
  data: {
    tenant_id: number
    name: string
    short_code: string
    admin_user_id: number
    admin_email: string
    profiles: Record<string, number>
    rights_granted: number
    /** `null` when no pack was asked for or the industry has none. `components` is dependency-ordered. */
    pack?: {
      industry: string
      pack_id: number
      version: number
      components: PackComponentKey[]
    } | null
  }
}

export type IndustryPackApplyResponse = {
  status: boolean
  data: {
    tenant_id: number
    industry: string
    pack: { pack_id: number; version: number } | null
    dry_run: boolean
    results: PackApplyResult[]
  }
}

export type OrganizationIndustryPackResponse = {
  status: boolean
  data: {
    tenant_id: number
    industry: string | null
    pack: IndustryPackSummary | null
    applied: PackAppliedRow[]
    overall: IndustryPackOverall
  }
}

function params(context: LaravelContext) {
  return {
    ...(context.token ? { type: 'api', token: context.token } : {}),
  }
}

export const platformOrganizationsService = {
  list: (context: LaravelContext) =>
    apiClient.get<{ status: boolean; data: { organizations: PlatformOrganization[] } }>(
      '/platform/organizations',
      params(context),
    ),

  create: (context: LaravelContext, input: CreateOrganizationInput) =>
    apiClient.post<CreateOrganizationResponse>('/platform/organizations', {
      ...params(context),
      ...input,
    }),

  setOutboundEmail: (context: LaravelContext, id: number, enabled: boolean) =>
    apiClient.patch<{ status: boolean; message: string; data: { id: number; outbound_email_enabled: boolean } }>(
      `/platform/organizations/${id}/outbound-email`,
      { ...params(context), enabled },
    ),

  /** Every industry of the list, with the counts of what its pack offers (`{}` when it offers nothing). */
  listIndustryPacks: (context: LaravelContext) =>
    apiClient.get<{ status: boolean; data: { industries: IndustryPackSummary[] } }>(
      '/platform/industry-packs',
      params(context),
    ),

  /** What one organisation has received from its pack, and whether that is `none`, `partial` or `complete`. */
  getIndustryPack: (context: LaravelContext, tenant: number) =>
    apiClient.get<OrganizationIndustryPackResponse>(
      `/platform/organizations/${tenant}/industry-pack`,
      params(context),
    ),

  /**
   * Applies (or, with `dry_run`, previews) components. The screens send ONE component per request in
   * dependency order. A component that fails comes back as HTTP 200 with `status: 'failed'` on its result.
   */
  applyIndustryPack: (context: LaravelContext, tenant: number, input: IndustryPackApplyInput) =>
    apiClient.post<IndustryPackApplyResponse>(`/platform/organizations/${tenant}/industry-pack/apply`, {
      ...params(context),
      ...input,
    }),
}
