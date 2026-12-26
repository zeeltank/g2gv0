import { screenKit, type Call } from '../facts/screen-kit'
import { crmApi, organization, type World } from '../people-tab/kit'

/**
 * Test support for the Products & Projects tab of an organization (its "Other projects" section): a fake browser signed in with a menu whose Organizations row carries the `can_*` flags the
 * server sends, and a stand-in for the part of the CRM API that connects projects (the list, the options with `linked_to`, link and unlink) and for the bought products the tab lists, with a
 * little state and a record of every call. Everything else the organization page asks for is answered by the People tab's stand-in (lib/people-tab/kit.ts). It has no tests of its own and never
 * touches the network.
 */

export type { Call }

export interface Project { id: number; code: string; name: string; status: string; priority: string | null }
export interface Option extends Project { linked_to: null | { id: number; name: string } }

/** One bought product as `GET /crm/customer-products` answers it; `projectId` is its delivery project, if its implementation was started. */
export const productRow = (over: Record<string, unknown> = {}) => ({
  id: '5', organizationId: '135', organizationName: 'Hillcrest Academy', productId: '3', productName: 'Attendance Suite', status: 'in_progress', statusLabel: 'Being set up', ownerId: null, ownerName: null,
  purchasedOn: '2026-12-01', startDate: null, promisedDate: null, targetDate: null, delayReason: null, wentLiveOn: null, projectId: null, projectName: null, projectCode: null, opportunityId: null,
  opportunityName: null, progress: { done: 0, total: 0, percent: 0 }, work: { done: 0, total: 0, percent: 0 }, openTickets: 0, waitingOnCustomer: 0, overdue: false, portalVisible: true, notes: null,
  createdAt: null, ...over,
})

export const ORG = { id: 135, name: 'Hillcrest Academy' }
export const OTHER = { id: 200, name: 'Sunrise Academy' }

export const project = (id: number, name: string, over: Partial<Project> = {}): Project => ({ id, code: `PRJ-${String(id).padStart(5, '0')}`, name, status: 'IN PROGRESS', priority: 'High', ...over })

export interface ProjectsWorld {
  /** The projects connected to the organization (what `GET /crm/organizations/135/projects` answers). */
  linked: Project[]
  /** Every open project of the tenant with the organization that holds it (this one's own rows are filled in from `linked`). */
  catalog: Array<Project & { heldBy?: { id: number; name: string } | null }>
  /** What the next link or unlink answers instead of success, as `[status, sentence]`. */
  refuseLink?: [number, string]
  refuseUnlink?: [number, string]
  /** The bought products the tab lists (`GET /crm/customer-products`). None by default. */
  products?: Array<ReturnType<typeof productRow>>
  /** What the products list answers instead of the rows, as `[status, sentence]` (a person with no right gets 403, a broken server 500). */
  refuseProducts?: [number, string]
  /** Held back until this promise settles: the products list that has not arrived yet. */
  holdProducts?: Promise<unknown>
}

/** The part of the menu these screens use: Sales & Marketing with the Organizations row and the rights on it (`null`: no Organizations row at all). */
export function menuWithOrganizations(rights: { view?: boolean; edit?: boolean } | null) {
  const leaf = (id: number, label: string, access_link: string, extra: Record<string, unknown> = {}) => ({ id, label, icon: null, access_link, page_type: 'page', sort_order: id, parent_id: 199, children: [], ...extra })
  const children = [
    ...(rights ? [leaf(452, 'Organizations', '/module/crm/marketing/organizations', { can_view: rights.view === false ? 0 : 1, can_add: 0, can_edit: rights.edit ? 1 : 0, can_delete: 0 })] : []),
    leaf(461, 'Opportunities', '/module/crm/sales/opportunities'),
  ]
  return [
    { id: 199, label: 'Sales & Marketing', icon: null, access_link: '/module/crm', page_type: null, sort_order: 1, parent_id: null, children },
    // Task Management, where a project row of the tab leads.
    { id: 210, label: 'Task Management', icon: null, access_link: '/module/task-management', page_type: null, sort_order: 2, parent_id: null, children: [
      { id: 212, label: 'Projects & Workstreams', icon: null, access_link: '/module/task-management/projects-and-workstreams', page_type: 'page', sort_order: 1, parent_id: 210, children: [] },
    ] },
  ]
}

const refused = (status: number, message: string) => ({ __status: status, status: 0, message })

/** The projects API of one organization (135), answering from `world`, which a test may change between steps. */
export function projectsApi(world: ProjectsWorld) {
  return (call: Call): unknown => {
    const path = call.path.replace(/^.*?\/(?=crm\/)/, '/')
    if (call.method === 'GET' && path === `/crm/organizations/${ORG.id}/projects`) return { status: 1, message: 'ok', data: world.linked }
    if (call.method === 'GET' && path === `/crm/organizations/${ORG.id}/projects/options`) {
      const needle = (call.query.get('search') ?? '').toLowerCase()
      const held = (p: Project & { heldBy?: { id: number; name: string } | null }) => (world.linked.some((l) => l.id === p.id) ? ORG : p.heldBy ?? null)
      const rows: Option[] = world.catalog
        .filter((p) => !needle || p.name.toLowerCase().includes(needle) || p.code.toLowerCase().includes(needle))
        .map((p) => ({ id: p.id, code: p.code, name: p.name, status: p.status, priority: p.priority, linked_to: held(p) }))
        .sort((a, b) => Number(a.linked_to !== null) - Number(b.linked_to !== null))
      return { status: 1, message: 'ok', data: rows }
    }
    if (call.method === 'POST' && path === `/crm/organizations/${ORG.id}/projects`) {
      if (world.refuseLink) { const [status, message] = world.refuseLink; return refused(status, message) }
      const wanted = (call.body as { project_id?: number }).project_id
      const found = world.catalog.find((p) => p.id === wanted)
      if (!found) return refused(404, 'Project not found.')
      world.linked.push(project(found.id, found.name, { status: found.status, priority: found.priority }))
      return { status: 1, message: 'Project linked.', data: world.linked[world.linked.length - 1] }
    }
    if (call.method === 'GET' && path === '/crm/customer-products') {
      const answer = () => {
        if (world.refuseProducts) { const [status, message] = world.refuseProducts; return refused(status, message) }
        const items = world.products ?? []
        return { status: 1, message: 'ok', data: { items, pagination: { current_page: 1, last_page: 1, per_page: 100, total: items.length } } }
      }
      return world.holdProducts ? world.holdProducts.then(answer) : answer()
    }
    const product = /^\/crm\/customer-products\/(\d+)$/.exec(path)
    if (call.method === 'GET' && product) {
      const found = (world.products ?? []).find((row) => row.id === product[1])
      return found ? { status: 1, message: 'ok', data: { ...found, items: [], updates: [] } } : refused(404, 'Customer product not found.')
    }
    const one = new RegExp(`^/crm/organizations/${ORG.id}/projects/(\\d+)$`).exec(path)
    if (call.method === 'DELETE' && one) {
      if (world.refuseUnlink) { const [status, message] = world.refuseUnlink; return refused(status, message) }
      const at = world.linked.findIndex((p) => String(p.id) === one[1])
      if (at < 0) return refused(404, 'That project is not linked to this organization.')
      world.linked.splice(at, 1)
      return { status: 1, message: 'Project unlinked.', data: { id: Number(one[1]) } }
    }
    return undefined
  }
}

/** Opens the organization page in a fake browser; `rights` are the person's rights on the Organizations menu rows, `search` the address's query (`?tab=projects`). */
export async function organizationKit(options: { rights?: { view?: boolean; edit?: boolean } | null; projects: ProjectsWorld; world?: Partial<World>; search?: string }) {
  const world: World = { people: [], ...options.world }
  const projects = projectsApi(options.projects)
  const people = crmApi(world)
  const screen = await screenKit({
    pathname: `/module/crm/marketing/organizations/${ORG.id}`,
    search: options.search,
    respond: (call) => projects(call) ?? people(call),
  })
  const rights = options.rights === undefined ? { view: true, edit: true } : options.rights
  screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({ status_code: 200, message: 'ok', data: menuWithOrganizations(rights) }))
  // The page reads its tab from the address once, when it opens.
  if (options.search) screen.k.w.history.replaceState({}, '', `/module/crm/marketing/organizations/${ORG.id}${options.search}`)
  const callsTo = (pattern: RegExp, method?: string) => screen.calls.filter((c) => pattern.test(c.path) && (!method || c.method === method))
  const { OrganizationDetailPage } = await import('../../components/domain/crm/organization-detail-page')
  await screen.mount(screen.k.h(OrganizationDetailPage, { organization: organization({ id: String(ORG.id), name: ORG.name }), onSaved: () => undefined, onBack: () => undefined, picklists: { accountType: [], industry: [], rating: [] } }), 80)
  const { k } = screen
  // The Projects tab is part of Products & Projects now: opening it reads the bought products first (the section waits for them), then draws "Other projects".
  const openTab = async () => { await k.click(k.one('[data-tab="products"]')!); await k.tick(80) }
  return { ...screen, world, callsTo, openTab }
}
