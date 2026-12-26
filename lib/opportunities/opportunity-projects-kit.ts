import { productRow, project, type Project } from '../crm/org-projects-kit'
import { opportunity, options, pipelineAnswer } from './fixtures'
import { screenKit, type Call } from './screen-kit'

/**
 * Test support for the Products & Projects tab of an OPPORTUNITY (chain effort W11): a fake browser signed in with a menu whose Opportunities and Organizations rows carry the `can_*` flags the
 * server sends, and a stand-in for the part of the CRM API that connects projects to a deal (the list, the picker's options with `linked_to` and `other_organization`, link and unlink) and for the
 * bought products of the deal's organization (where the delivery projects come from), with a little state and a record of every call. It mirrors lib/crm/org-projects-kit.ts, which does the same for
 * an organization, and reuses its project and product rows. It has no tests of its own and never touches the network.
 */

export type { Call, Project }
export { productRow, project }

/** The deal the tests open (the opportunity fixture: id 31, on organization 5), another deal that may hold a project, and another organization that may own one. */
export const DEAL = { id: 31, name: 'Hillcrest ERP rollout', organizationId: 5 }
export const OTHER_DEAL = { id: 40, name: 'Hillcrest upsell' }
export const OTHER_ORGANIZATION = { id: 9, name: 'Sunrise Academy' }

export interface DealWorld {
  /** The projects tied to the deal (what `GET /crm/opportunities/31/projects` answers). */
  linked: Project[]
  /** Every open project of the tenant: the deal that holds it, and the Organization it belongs to, if any. The deal's own rows are filled in from `linked`. */
  catalog: Array<Project & { heldBy?: { id: number; name: string } | null; belongsTo?: { id: number; name: string } | null }>
  /** What the next link or unlink answers instead of success, as `[status, sentence]`. */
  refuseLink?: [number, string]
  refuseUnlink?: [number, string]
  /** The bought products of the deal's organization (`GET /crm/customer-products`), each may name its delivery project in `projectId`. None by default. */
  products?: Array<ReturnType<typeof productRow>>
  /** What the products list answers instead of the rows (a person with no right to read customer products gets 403). */
  refuseProducts?: [number, string]
}

export interface DealRights {
  /** The Opportunities row: its flags, `'bare'` for a row with no `can_*` flags at all (an older server), `null` for no row. Default: may view and edit. */
  opportunities?: { view?: boolean; edit?: boolean } | 'bare' | null
  /** The Organizations row; none by default. */
  organizations?: { view?: boolean; edit?: boolean } | null
}

/** Sales & Marketing with the Opportunities and Organizations rows, and Task Management with the Projects screen (where a project row of the tab leads). */
export function menuFor(rights: DealRights = {}) {
  const leaf = (id: number, label: string, access_link: string, extra: Record<string, unknown> = {}) => ({ id, label, icon: null, access_link, page_type: 'page', sort_order: id, parent_id: 199, children: [], ...extra })
  const flags = (row: { view?: boolean; edit?: boolean }) => ({ can_view: row.view === false ? 0 : 1, can_add: 0, can_edit: row.edit ? 1 : 0, can_delete: 0 })
  const opportunities = rights.opportunities === undefined ? { view: true, edit: true } : rights.opportunities
  const organizations = rights.organizations ?? null
  return [
    {
      id: 199, label: 'Sales & Marketing', icon: null, access_link: '/module/crm', page_type: null, sort_order: 1, parent_id: null,
      children: [
        ...(opportunities === null ? [] : [leaf(210, 'Opportunities', '/module/crm/sales/opportunities', opportunities === 'bare' ? {} : flags(opportunities))]),
        ...(organizations === null ? [] : [leaf(452, 'Organizations', '/module/crm/marketing/organizations', flags(organizations))]),
      ],
    },
    {
      id: 300, label: 'Task Management', icon: null, access_link: '/module/task-management', page_type: null, sort_order: 2, parent_id: null,
      children: [{ id: 301, label: 'Projects & Workstreams', icon: null, access_link: '/module/task-management/projects-and-workstreams', page_type: 'page', sort_order: 1, parent_id: 300, children: [] }],
    },
  ]
}

const refused = (status: number, message: string) => ({ __status: status, status: 0, message })

/** The deal's projects API, answering from `world`, which a test may change between steps. `organizationId` is the deal's own Organization (null: the deal has none). */
export function dealApi(world: DealWorld, organizationId: number | null = DEAL.organizationId) {
  return (call: Call): unknown => {
    const path = call.path.replace(/^.*?\/(?=crm\/)/, '/')
    if (call.path.endsWith('/product-master/options')) return { status: 1, data: options }
    if (call.method === 'GET' && path === '/crm/opportunities/pipeline') return pipelineAnswer()
    if (call.method === 'GET' && path === `/crm/opportunities/${DEAL.id}/projects`) return { status: 1, message: 'ok', data: world.linked }
    if (call.method === 'GET' && path === `/crm/opportunities/${DEAL.id}/projects/options`) {
      const needle = (call.query.get('search') ?? '').toLowerCase()
      const rows = world.catalog
        .filter((p) => !needle || p.name.toLowerCase().includes(needle) || p.code.toLowerCase().includes(needle))
        .map((p) => ({
          id: p.id, code: p.code, name: p.name, status: p.status, priority: p.priority,
          linked_to: world.linked.some((l) => l.id === p.id) ? { id: DEAL.id, name: DEAL.name } : p.heldBy ?? null,
          // As the server answers: the Organization the project belongs to when it is not the deal's own.
          other_organization: p.belongsTo && p.belongsTo.id !== organizationId ? p.belongsTo : null,
        }))
      // The projects that can be linked come first.
      rows.sort((a, b) => Number(a.linked_to !== null || a.other_organization !== null) - Number(b.linked_to !== null || b.other_organization !== null))
      return { status: 1, message: 'ok', data: rows }
    }
    if (call.method === 'POST' && path === `/crm/opportunities/${DEAL.id}/projects`) {
      if (world.refuseLink) { const [status, message] = world.refuseLink; return refused(status, message) }
      const wanted = (call.body as { project_id?: number }).project_id
      const found = world.catalog.find((p) => p.id === wanted)
      if (!found) return refused(404, 'Project not found.')
      world.linked.push(project(found.id, found.name, { status: found.status, priority: found.priority }))
      return { status: 1, message: 'Project linked.', data: world.linked[world.linked.length - 1] }
    }
    const one = new RegExp(`^/crm/opportunities/${DEAL.id}/projects/(\\d+)$`).exec(path)
    if (call.method === 'DELETE' && one) {
      if (world.refuseUnlink) { const [status, message] = world.refuseUnlink; return refused(status, message) }
      const at = world.linked.findIndex((p) => String(p.id) === one[1])
      if (at < 0) return refused(404, 'That project is not linked to this opportunity.')
      world.linked.splice(at, 1)
      return { status: 1, message: 'Project unlinked.', data: { id: Number(one[1]) } }
    }
    if (call.method === 'GET' && path === '/crm/customer-products') {
      if (world.refuseProducts) { const [status, message] = world.refuseProducts; return refused(status, message) }
      const items = world.products ?? []
      return { status: 1, message: 'ok', data: { items, pagination: { current_page: 1, last_page: 1, per_page: 100, total: items.length } } }
    }
    return undefined
  }
}

/** Opens the deal's page in a fake browser (on the Details tab); `rights` are the person's rights on the menu rows, `deal` overrides what the opportunity fixture says (`organizationId: null` for a deal with none). */
export async function opportunityKit(setup: { rights?: DealRights; world: DealWorld; deal?: Record<string, unknown> }) {
  const deal = setup.deal ?? {}
  const organizationId = 'organizationId' in deal ? (deal.organizationId === null ? null : Number(deal.organizationId)) : DEAL.organizationId
  const api = dealApi(setup.world, organizationId)
  const screen = await screenKit({ pathname: `/module/crm/sales/opportunities/${DEAL.id}`, respond: (call) => api(call) })
  screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({ status_code: 200, message: 'ok', data: menuFor(setup.rights) }))
  const { OpportunityDetailPage } = await import('../../components/domain/crm/opportunity-detail-page')
  const { withOpportunityExtras } = await import('./model')
  const read = withOpportunityExtras(opportunity({ id: String(DEAL.id), ...deal }) as never)
  const picklists = { salesStage: [], leadSource: [], potentialType: [], forecastCategory: [] }
  await screen.mount(screen.k.h(OpportunityDetailPage, { opportunity: read, onSaved: () => undefined, onBack: () => undefined, picklists }), 60)
  const { k } = screen
  const callsTo = (pattern: RegExp, method?: string) => screen.calls.filter((c) => pattern.test(c.path) && (!method || c.method === method))
  /** Opens the Products & Projects tab and waits for what it asks for (the bought products of the deal's organization). */
  const openTab = async () => { await k.click(k.withText('Products & Projects', 'div.flex.gap-1.border-b button')!); await k.tick(100) }
  const tabs = () => k.all('div.flex.gap-1.border-b button').map((b) => b.textContent)
  return { ...screen, callsTo, openTab, tabs }
}
