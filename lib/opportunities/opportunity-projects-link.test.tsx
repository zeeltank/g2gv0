import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent, same, says } from '../agent/assertions'
import { DEAL, OTHER_DEAL, OTHER_ORGANIZATION, opportunityKit, productRow, project, type DealRights, type DealWorld } from './opportunity-projects-kit'

/**
 * Connecting a Task Management project to a DEAL from the Projects section of its Products & Projects tab (chain effort W11, 25 Dec 2026). The real opportunity page, tab, popover, sidebar hook
 * and service client in the repo's fake browser; only the network is replaced by a small server that keeps the projects it was given and records every call.
 *
 * What must hold: "Link project" searches the tenant's open projects and talks to the DEAL's addresses (`/crm/opportunities/31/projects...`, never an organization's), with the project id as a
 * number; a project another deal holds ("Linked to <deal>"), one that belongs to an Organization that is not the deal's ("Belongs to <organization>") and one the deal already holds cannot be
 * chosen; a refusal of the server is its own sentence inside the popover or the question; a change is announced and the list is read again. A project that delivers a product the customer bought
 * (the bought products of the deal's organization name it) says "Delivery project" and has no Unlink; a person who may not read the customer products gets no marker and no error; a deal with no
 * organization asks for nothing.
 */

const world = (over: Partial<DealWorld> = {}): DealWorld => ({
  linked: [project(7, 'Kiosk rollout')],
  catalog: [
    project(7, 'Kiosk rollout'),
    project(12, 'Mobile app', { status: 'PLANNING' }),
    project(13, 'Mobile web', { status: 'PLANNING' }),
    { ...project(20, 'Campus network'), heldBy: OTHER_DEAL },
    { ...project(21, 'Sunrise plan'), belongsTo: OTHER_ORGANIZATION },
    { ...project(22, 'Hillcrest plan'), belongsTo: { id: DEAL.organizationId, name: 'Hillcrest Academy' } },
  ],
  ...over,
})

const rows = (s: { k: { all: (selector: string) => HTMLElement[] } }) => s.k.all('[data-project-row]').map((row) => row.querySelector('p')?.textContent)
const trigger = (s: { k: { one: (selector: string) => HTMLElement | null } }) => s.k.one('[data-link-project-trigger]')
const option = (s: { k: { one: (selector: string) => HTMLElement | null } }, id: number) => s.k.one(`[data-project-option="${id}"]`)
const unlinkable = (s: { k: { all: (selector: string) => HTMLElement[] } }) => s.k.all('[data-unlink]').map((button) => button.getAttribute('data-unlink'))
/** The words of a screen-reader announcement: the section's always-present polite status line (not the popover's own count of what a search found). */
const announced = (s: { k: { all: (selector: string) => HTMLElement[] } }) => s.k.all('[data-announcement]').map((el) => el.textContent).join('|')

async function type(s: Awaited<ReturnType<typeof opportunityKit>>, value: string) {
  await s.k.act(async () => {
    const input = s.k.one('[name="project-search"]') as HTMLInputElement
    Object.getOwnPropertyDescriptor(s.k.w.HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new s.k.w.Event('input', { bubbles: true }))
  })
}

async function opened(setup: { world?: DealWorld; rights?: DealRights; deal?: Record<string, unknown> } = {}) {
  const s = await opportunityKit({ world: setup.world ?? world(), rights: setup.rights, deal: setup.deal })
  await s.openTab()
  return s
}

describe('an opportunity\'s Products & Projects tab: Link project', () => {
  afterEach(async () => { await disposeAll() })

  it('searches as you type, shows who holds a project and which organization it belongs to, and cannot choose those', async () => {
    const s = await opened()
    await s.k.click(trigger(s)!)
    await s.k.tick(40)
    const first = s.callsTo(/\/projects\/options$/, 'GET')
    assert.equal(first.length, 1)
    assert.match(first[0].path, /\/crm\/opportunities\/31\/projects\/options$/, 'the deal\'s own address, not an organization\'s')
    assert.equal(first[0].query.get('search'), null, 'the first list is asked for with no search word')
    assert.ok([7, 12, 13, 20, 21, 22].every((id) => option(s, id)), 'every open project of the tenant is on offer, the unavailable ones too')

    assert.ok(option(s, 20)!.textContent!.includes('Linked to Hillcrest upsell'), 'the deal that holds it is named')
    assert.equal(option(s, 20)!.getAttribute('aria-disabled'), 'true')
    assert.ok(option(s, 21)!.textContent!.includes('Belongs to Sunrise Academy'), 'the organization that owns it is named')
    assert.equal(option(s, 21)!.getAttribute('aria-disabled'), 'true')
    assert.ok(option(s, 7)!.textContent!.includes('Already linked here'), 'a project this deal holds says so')
    assert.equal(option(s, 7)!.getAttribute('aria-disabled'), 'true')
    for (const id of [12, 13, 22]) assert.equal(option(s, id)!.getAttribute('aria-disabled'), null, `project ${id} can be chosen`)
    assert.ok(!option(s, 22)!.textContent!.includes('Belongs to'), 'a project of the deal\'s own organization is not "somewhere else"')

    await s.k.click(option(s, 20)!)
    await s.k.click(option(s, 21)!)
    await s.k.click(option(s, 7)!)
    await s.k.tick(20)
    assert.equal(s.callsTo(/\/crm\/opportunities\/31\/projects$/, 'POST').length, 0, 'choosing a project that is not on offer sends nothing')

    await type(s, 'mobile')
    assert.equal(s.callsTo(/\/projects\/options$/, 'GET').length, 1, 'nothing is asked before the pause')
    await s.k.tick(320)
    const searched = s.callsTo(/\/projects\/options$/, 'GET')
    assert.equal(searched.length, 2)
    assert.equal(searched[1].query.get('search'), 'mobile')
    assert.deepEqual(s.k.all('[data-project-option]').map((el) => el.getAttribute('data-project-option')), ['12', '13'])
    s.restore()
  })

  it('links the chosen project with one request to the deal, the id as a number, closes, reads the list again and announces it', async () => {
    const s = await opened()
    await s.k.click(trigger(s)!)
    await s.k.tick(40)
    const listsBefore = s.callsTo(/\/crm\/opportunities\/31\/projects$/, 'GET').length
    await s.k.click(option(s, 12)!)
    await s.k.tick(80)

    const posts = s.callsTo(/\/crm\/opportunities\/31\/projects$/, 'POST')
    assert.equal(posts.length, 1)
    assert.equal((posts[0].body as { project_id: number }).project_id, 12, 'the id goes as a number')
    assert.equal(s.callsTo(/\/crm\/organizations\//).length, 0, 'nothing is sent to an organization\'s address')
    absent(s.k.one('[role="dialog"][aria-label="Link a project"]'), 'the popover closed')
    assert.ok(s.callsTo(/\/crm\/opportunities\/31\/projects$/, 'GET').length > listsBefore, 'the list was read again')
    assert.deepEqual(rows(s), ['Kiosk rollout', 'Mobile app'])
    assert.equal(announced(s), 'Project linked.')
    says(s.k.bodyText(), '2 projects')
    same(s.k.w.document.activeElement, s.k.one('[data-project-row="12"]'), 'focus lands on the project that was linked')
    s.restore()
  })

  it('shows the server\'s own sentence inside the popover when the link is refused, and stays open', async () => {
    const sentence = 'This project belongs to Sunrise Academy, not to the organization of this opportunity.'
    const s = await opened({ world: world({ refuseLink: [422, sentence] }) })
    await s.k.click(trigger(s)!)
    await s.k.tick(40)
    const listsBefore = s.callsTo(/\/crm\/opportunities\/31\/projects$/, 'GET').length
    await s.k.click(option(s, 12)!)
    await s.k.tick(60)

    assert.equal(s.k.one('[role="dialog"] [role="alert"]')!.textContent, sentence)
    assert.ok(s.k.one('[role="dialog"][aria-label="Link a project"]'), 'still open')
    assert.equal(s.callsTo(/\/crm\/opportunities\/31\/projects$/, 'GET').length, listsBefore, 'the section\'s list is not read again for a refusal')
    assert.equal(announced(s), '', 'nothing was linked, so nothing is announced')
    assert.deepEqual(rows(s), ['Kiosk rollout'])
    s.restore()
  })

  it('has the Link project button inside the empty state, and a person who may edit the deal can use it', async () => {
    const s = await opened({ world: world({ linked: [] }) })
    says(s.k.bodyText(), 'No projects are connected yet.')
    await s.k.click(trigger(s)!)
    await s.k.tick(40)
    await s.k.click(option(s, 13)!)
    await s.k.tick(80)
    assert.deepEqual(rows(s), ['Mobile web'])
    assert.equal(announced(s), 'Project linked.')
    s.restore()
  })
})

describe('an opportunity\'s Products & Projects tab: Unlink', () => {
  afterEach(async () => { await disposeAll() })

  it('asks first, in one line, and changes nothing on Cancel', async () => {
    const s = await opened()
    await s.k.click(s.k.one('[data-unlink="7"]')!)
    await s.k.tick(10)
    const text = s.k.one('[role="group"][aria-label="Unlink Kiosk rollout"]')!.textContent!
    assert.match(text, /Unlink Kiosk rollout\? The project stays; only the connection is removed\./)
    assert.equal(s.k.w.document.activeElement?.textContent, 'Cancel', 'the safe button holds focus')
    await s.k.click(s.k.withText('Cancel')!)
    await s.k.tick(10)
    assert.equal(s.callsTo(/\/projects\/7$/, 'DELETE').length, 0)
    assert.deepEqual(rows(s), ['Kiosk rollout'])
    same(s.k.w.document.activeElement, s.k.one('[data-unlink="7"]'), 'focus returns to the button that asked')
    s.restore()
  })

  it('unlinks with one request to the deal, reads the list again, announces it, and keeps the project itself', async () => {
    const w = world()
    const s = await opened({ world: w })
    await s.k.click(s.k.one('[data-unlink="7"]')!)
    await s.k.tick(10)
    await s.k.click(s.k.withText('Unlink')!)
    await s.k.tick(80)

    const deletes = s.callsTo(/\/crm\/opportunities\/31\/projects\/7$/, 'DELETE')
    assert.equal(deletes.length, 1)
    assert.deepEqual([deletes[0].query.get('token'), deletes[0].query.get('sub_institute_id')], ['test-token', '1'])
    assert.equal(s.callsTo(/\/crm\/organizations\//).length, 0, 'nothing is sent to an organization\'s address')
    assert.deepEqual(rows(s), [])
    assert.equal(announced(s), 'Project unlinked.')
    says(s.k.bodyText(), 'No projects are connected yet.')
    assert.ok(w.catalog.some((p) => p.id === 7), 'the project is still there')
    s.restore()
  })

  it('shows the server\'s sentence inside the question when the unlink is refused, and keeps the row', async () => {
    const sentence = 'This project delivers a product the customer bought, so it stays linked. Remove the product to unlink it.'
    const w = world({ refuseUnlink: [422, sentence] })
    const s = await opened({ world: w })
    await s.k.click(s.k.one('[data-unlink="7"]')!)
    await s.k.tick(10)
    await s.k.click(s.k.withText('Unlink')!)
    await s.k.tick(60)
    assert.equal(s.k.one('[role="group"] [role="alert"]')!.textContent, sentence)
    assert.equal(w.linked.length, 1)
    assert.equal(announced(s), '')
    s.restore()
  })
})

describe('an opportunity\'s Products & Projects tab: a product\'s delivery project', () => {
  afterEach(async () => { await disposeAll() })

  /** The ordinary project 7 beside project 30, the delivery project of a product the deal's organization bought. */
  const withDelivery = (over: Partial<DealWorld> = {}): DealWorld => world({
    linked: [project(7, 'Kiosk rollout'), project(30, 'Attendance Suite - Hillcrest')],
    products: [productRow({ projectId: '30', projectName: 'Attendance Suite - Hillcrest', projectCode: 'PRJ-00030' })],
    ...over,
  })
  const products = (s: Awaited<ReturnType<typeof opportunityKit>>) => s.callsTo(/\/crm\/customer-products$/, 'GET')

  it('asks for the bought products of the deal\'s organization when the tab is opened, and not before', async () => {
    const s = await opportunityKit({ world: withDelivery() })
    assert.equal(products(s).length, 0, 'the page opens on Details: nothing is asked yet')
    await s.openTab()
    assert.equal(products(s).length, 1)
    assert.equal(products(s)[0].query.get('organizationId'), String(DEAL.organizationId), 'the deal\'s own organization')
    assert.equal(products(s)[0].query.get('per_page'), '100')
    s.restore()
  })

  it('says "Delivery project" on the row and gives it no Unlink, while the ordinary project keeps its Unlink', async () => {
    const s = await opened({ world: withDelivery() })
    assert.deepEqual(rows(s), ['Kiosk rollout', 'Attendance Suite - Hillcrest'], 'both stay on the deal\'s list: the page does not hide the delivery project, it protects it')
    assert.deepEqual(unlinkable(s), ['7'], 'only the ordinary project can be unlinked')
    assert.ok(s.k.one('[data-project-row="30"]')!.textContent!.includes('Delivery project'))
    assert.ok(!s.k.one('[data-project-row="7"]')!.textContent!.includes('Delivery project'))
    says(s.k.bodyText(), '2 projects')
    s.restore()
  })

  it('says it to a person who may only view the deal as well: it is a fact about the project, not an action', async () => {
    const s = await opened({ world: withDelivery(), rights: { opportunities: { view: true, edit: false } } })
    assert.ok(s.k.one('[data-project-row="30"]')!.textContent!.includes('Delivery project'))
    assert.deepEqual(unlinkable(s), [])
    s.restore()
  })

  it('gives no marker and no error to a person who may not read the customer products (403), or when they cannot be read at all, and lets the server decide', async () => {
    for (const refusal of [[403, 'Your role does not have access to this screen.'], [500, 'The server is busy.']] as Array<[number, string]>) {
      const s = await opened({ world: withDelivery({ refuseProducts: refusal }) })
      assert.equal(products(s).length, 1, 'it did ask')
      assert.deepEqual(rows(s), ['Kiosk rollout', 'Attendance Suite - Hillcrest'])
      assert.ok(!s.k.bodyText().includes('Delivery project'), 'nothing is marked: nothing is known')
      assert.ok(!s.k.bodyText().includes(refusal[1]), 'and nothing is said about the refusal')
      assert.deepEqual(unlinkable(s), ['7', '30'], 'every row keeps its Unlink: the server refuses the one that must stay')
      s.restore()
      await disposeAll()
    }
  })

  it('asks for nothing when the deal has no organization (it has no bought products), and still lists its projects', async () => {
    const s = await opened({ world: withDelivery(), deal: { organizationId: null, organizationName: null } })
    assert.equal(products(s).length, 0)
    assert.deepEqual(rows(s), ['Kiosk rollout', 'Attendance Suite - Hillcrest'])
    assert.deepEqual(unlinkable(s), ['7', '30'])
    s.restore()
  })

  it('keeps the delivery project protected after another project is linked', async () => {
    const w = withDelivery()
    const s = await opened({ world: w })
    await s.k.click(trigger(s)!)
    await s.k.tick(40)
    await s.k.click(option(s, 12)!)
    await s.k.tick(100)
    assert.deepEqual(rows(s), ['Kiosk rollout', 'Attendance Suite - Hillcrest', 'Mobile app'])
    assert.deepEqual(unlinkable(s), ['7', '12'], 'the new row can be unlinked, the delivery project still cannot')
    s.restore()
  })
})
