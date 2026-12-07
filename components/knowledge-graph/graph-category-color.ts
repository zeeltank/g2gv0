/**
 * Node colour for the Knowledge Graph canvas, keyed by the real Neo4j label
 * (`GraphNode.entityKey`) — one colour per `GraphSchema` family, grouped by
 * G2G's own authoritative 6-family model (`GraphSchema::families()`) rather
 * than fuzzy keyword matching, since G2G already has an exact family for
 * every one of its 32 labels.
 *
 * Hex values are chosen to coincide with G2G's own existing `--chart-*`
 * design tokens where one exists (blue/green/teal/orange/indigo/red — see
 * app/globals.css) — same hues the rest of the product already uses for
 * charts, so this isn't a new palette, just this feature's first consumer
 * of several of them. The two families with no existing chart token
 * (people, competency) use standard Tailwind palette colors already used
 * elsewhere in this component library for badges/pills.
 */
export interface CategoryColor {
  key: string
  label: string
  dot: string
}

const CATEGORY_COLOR: Record<string, CategoryColor> = {
  organization: { key: 'organization', label: 'Organization', dot: '#3b82f6' },
  people: { key: 'people', label: 'People', dot: '#06b6d4' },
  competency: { key: 'competency', label: 'Capability & Learning', dot: '#a855f7' },
  talent: { key: 'talent', label: 'Talent', dot: '#6366f1' },
  sales_crm_gtm: { key: 'sales_crm_gtm', label: 'Sales, CRM & GTM', dot: '#22c55e' },
  agentic_ai: { key: 'agentic_ai', label: 'Agentic AI', dot: '#f59e0b' },
  other: { key: 'other', label: 'Other', dot: '#64748b' },
}

const LABEL_FAMILY: Record<string, string> = {
  Organization: 'organization',
  Department: 'organization',
  RoleProfile: 'organization',
  Person: 'people',
  LeaveRequest: 'people',
  Task: 'people',
  JobRole: 'competency',
  JobRoleTask: 'competency',
  Framework: 'competency',
  Competency: 'competency',
  KasbaItem: 'competency',
  ProficiencyLevel: 'competency',
  Course: 'competency',
  Training: 'competency',
  Goal: 'competency',
  JobPosting: 'talent',
  JobApplication: 'talent',
  Offer: 'talent',
  PerformanceReview: 'talent',
  TalentPool: 'talent',
  CrmOrganization: 'sales_crm_gtm',
  CrmContact: 'sales_crm_gtm',
  CrmCampaign: 'sales_crm_gtm',
  CrmLead: 'sales_crm_gtm',
  CrmOpportunity: 'sales_crm_gtm',
  CrmQuote: 'sales_crm_gtm',
  CrmSalesOrder: 'sales_crm_gtm',
  CrmInvoice: 'sales_crm_gtm',
  MarketSignal: 'sales_crm_gtm',
  GtmAccount: 'sales_crm_gtm',
  GtmDeal: 'sales_crm_gtm',
  Agent: 'agentic_ai',
}

export function categoryColor(entityKey?: string | null): CategoryColor {
  if (!entityKey) return CATEGORY_COLOR.other!

  const family = LABEL_FAMILY[entityKey]

  return (family && CATEGORY_COLOR[family]) || CATEGORY_COLOR.other!
}

/** The distinct categories actually present, for the legend — never the full dictionary. */
export function categoriesPresent(entityKeys: Iterable<string | undefined | null>): Array<{ key: string; color: CategoryColor }> {
  const seen = new Map<string, CategoryColor>()

  for (const entityKey of entityKeys) {
    if (!entityKey) continue
    const color = categoryColor(entityKey)
    if (!seen.has(color.key)) seen.set(color.key, color)
  }

  return Array.from(seen.entries()).map(([key, color]) => ({ key, color }))
}
