import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent, same, says } from '../agent/assertions'
import { OTHER, organizationKit, project, type ProjectsWorld } from './org-projects-kit'

/**
 * Connecting a Task Management project to an organization from the organization's own Projects tab. The real organization page, tab, popover, sidebar hook and service client in the repo's
 * fake browser; only the network is replaced by a small server that keeps the projects it was given and records every call.
 *
 * The rules that matter here: the actions ("Link project", "Unlink") exist only for a person who may edit the organization; a project another organization holds is shown with its holder and
 * cannot be chosen; a refusal of the server is its own sentence inside the popover or the question; a change is announced and the list is read again.
 */

const world = (over: Partial<ProjectsWorld> = {}): ProjectsWorld => ({
  linked: [project(7, 'Kiosk rollout')],
  catalog: [
    project(7, 'Kiosk rollout'),
    project(12, 'Mobile app', { status: 'PLANNING' }),
    project(13, 'Mobile web', { status: 'PLANNING' }),
    { ...project(20, 'Campus network'), heldBy: OTHER },
  ],
  ...over,
})

const rows = (s: { k: { all: (selector: string) => HTMLElement[] } }) => s.k.all('[data-project-row]').map((row) => row.querySelector('p')?.textContent)
const trigger = (s: { k: { one: (selector: string) => HTMLElement | null } }) => s.k.one('[data-link-project-trigger]')
const option = (s: { k: { one: (selector: string) => HTMLElement | null } }, id: number) => s.k.one(`[data-project-option="${id}"]`)
/** The words of a screen-reader announcement: the tab's always-present polite status line (not the popover's own count of what a search found). */
const announced = (s: { k: { all: (selector: string) => HTMLElement[] } }) => s.k.all('[data-announcement]').map((el) => el.textContent).join('|')

async function type(s: Awaited<ReturnType<typeof organizationKit>>, value: string) {
  await s.k.act(async () => {
    const input = s.k.one('[name="project-search"]') as HTMLInputElement
    Object.getOwnPropertyDescriptor(s.k.w.HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new s.k.w.Event('input', { bubbles: true }))
  })
}

describe('the Projects tab of an organization: Link project', () => {
  afterEach(async () => { await disposeAll() })

  it('lists the connected projects, with a header that counts them and a Link project button for a person who may edit', async () => {
    const s = await organizationKit({ projects: world() })
    await s.openTab()
    assert.deepEqual(rows(s), ['Kiosk rollout'])
    says(s.k.bodyText(), '1 project')
    assert.equal(trigger(s)!.textContent, 'Link project')
    assert.equal(s.k.one('[data-unlink="7"]')!.getAttribute('aria-label'), 'Unlink Kiosk rollout')
    s.restore()
  })

  it('searches as you type, shows who holds a project another organization has, and cannot choose it', async () => {
    const s = await organizationKit({ projects: world() })
    await s.openTab()
    await s.k.click(trigger(s)!)
    await s.k.tick(40)
    const first = s.callsTo(/\/projects\/options$/, 'GET')
    assert.equal(first.length, 1)
    assert.equal(first[0].query.get('search'), null, 'the first list is asked for with no search word')
    assert.ok(option(s, 12) && option(s, 13) && option(s, 20), 'every project of the tenant is on offer, the held ones too')
    assert.ok(option(s, 20)!.textContent!.includes('Linked to Sunrise Academy'), 'the holder is named')
    assert.equal(option(s, 20)!.getAttribute('aria-disabled'), 'true')
    assert.ok(option(s, 7)!.textContent!.includes('Already linked here'), 'a project this organization holds says so')
    assert.equal(option(s, 7)!.getAttribute('aria-disabled'), 'true')
    assert.equal(option(s, 12)!.getAttribute('aria-disabled'), null, 'a free project can be chosen')

    await s.k.click(option(s, 20)!)
    await s.k.click(option(s, 7)!)
    await s.k.tick(20)
    assert.equal(s.callsTo(/\/crm\/organizations\/135\/projects$/, 'POST').length, 0, 'choosing a project that is held sends nothing')

    await type(s, 'mobile')
    assert.equal(s.callsTo(/\/projects\/options$/, 'GET').length, 1, 'nothing is asked before the pause')
    await s.k.tick(320)
    const searched = s.callsTo(/\/projects\/options$/, 'GET')
    assert.equal(searched.length, 2)
    assert.equal(searched[1].query.get('search'), 'mobile')
    assert.deepEqual(s.k.all('[data-project-option]').map((el) => el.getAttribute('data-project-option')), ['12', '13'])
    s.restore()
  })

  it('links the chosen project with one request, closes, reads the list again and announces it', async () => {
    const w = world()
    const s = await organizationKit({ projects: w })
    await s.openTab()
    await s.k.click(trigger(s)!)
    await s.k.tick(40)
    const listsBefore = s.callsTo(/\/crm\/organizations\/135\/projects$/, 'GET').length
    await s.k.click(option(s, 12)!)
    await s.k.tick(80)

    const posts = s.callsTo(/\/crm\/organizations\/135\/projects$/, 'POST')
    assert.equal(posts.length, 1)
    assert.equal((posts[0].body as { project_id: number }).project_id, 12, 'the id goes as a number')
    absent(s.k.one('[role="dialog"][aria-label="Link a project"]'), 'the popover closed')
    assert.ok(s.callsTo(/\/crm\/organizations\/135\/projects$/, 'GET').length > listsBefore, 'the list was read again')
    assert.deepEqual(rows(s), ['Kiosk rollout', 'Mobile app'])
    assert.equal(announced(s), 'Project linked.')
    says(s.k.bodyText(), '2 projects')
    same(s.k.w.document.activeElement, s.k.one('[data-project-row="12"]'), 'focus lands on the project that was linked')
    s.restore()
  })

  it('shows the server\'s own sentence inside the popover when the link is refused, and stays open', async () => {
    const w = world({ refuseLink: [422, 'This project is already linked to another organization.'] })
    const s = await organizationKit({ projects: w })
    await s.openTab()
    await s.k.click(trigger(s)!)
    await s.k.tick(40)
    const listsBefore = s.callsTo(/\/crm\/organizations\/135\/projects$/, 'GET').length
    await s.k.click(option(s, 12)!)
    await s.k.tick(60)

    assert.equal(s.k.one('[role="dialog"] [role="alert"]')!.textContent, 'This project is already linked to another organization.')
    assert.ok(s.k.one('[role="dialog"][aria-label="Link a project"]'), 'still open')
    assert.equal(s.callsTo(/\/crm\/organizations\/135\/projects$/, 'GET').length, listsBefore, 'the tab\'s list is not read again for a refusal')
    assert.equal(announced(s), '', 'nothing was linked, so nothing is announced')
    assert.deepEqual(rows(s), ['Kiosk rollout'])
    s.restore()
  })

  it('closes on Escape and returns to the button', async () => {
    const s = await organizationKit({ projects: world() })
    await s.openTab()
    await s.k.click(trigger(s)!)
    await s.k.tick(40)
    assert.ok(s.k.one('[role="dialog"][aria-label="Link a project"]'), 'the popover is open')
    await s.k.press('Escape', s.k.one('[name="project-search"]')!)
    await s.k.tick(10)
    absent(s.k.one('[role="dialog"][aria-label="Link a project"]'), 'the popover is closed')
    same(s.k.w.document.activeElement, trigger(s), 'focus returns to the button')
    s.restore()
  })

  it('has the Link project button inside the empty state, with the sentence, when nothing is connected', async () => {
    const s = await organizationKit({ projects: world({ linked: [] }) })
    await s.openTab()
    says(s.k.bodyText(), 'No projects are connected yet.')
    assert.ok(trigger(s), 'the button is there for an editor')
    assert.equal(s.k.all('[data-project-row]').length, 0)
    s.restore()
  })
})

describe('the Projects tab of an organization: Unlink', () => {
  afterEach(async () => { await disposeAll() })

  it('asks first, in one line, and changes nothing on Cancel', async () => {
    const s = await organizationKit({ projects: world() })
    await s.openTab()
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

  it('unlinks with one request, reads the list again, announces it, and keeps the project itself', async () => {
    const w = world()
    const s = await organizationKit({ projects: w })
    await s.openTab()
    await s.k.click(s.k.one('[data-unlink="7"]')!)
    await s.k.tick(10)
    await s.k.click(s.k.withText('Unlink')!)
    await s.k.tick(80)

    const deletes = s.callsTo(/\/crm\/organizations\/135\/projects\/7$/, 'DELETE')
    assert.equal(deletes.length, 1)
    assert.deepEqual([deletes[0].query.get('token'), deletes[0].query.get('sub_institute_id')], ['test-token', '1'])
    assert.deepEqual(rows(s), [])
    assert.equal(announced(s), 'Project unlinked.')
    says(s.k.bodyText(), 'No projects are connected yet.')
    assert.ok(w.catalog.some((p) => p.id === 7), 'the project is still there')
    s.restore()
  })

  it('shows the server\'s sentence inside the question when the unlink is refused, and keeps the row', async () => {
    const w = world({ refuseUnlink: [403, 'You are not allowed to edit this organization.'] })
    const s = await organizationKit({ projects: w })
    await s.openTab()
    await s.k.click(s.k.one('[data-unlink="7"]')!)
    await s.k.tick(10)
    await s.k.click(s.k.withText('Unlink')!)
    await s.k.tick(60)
    assert.equal(s.k.one('[role="group"] [role="alert"]')!.textContent, 'You are not allowed to edit this organization.')
    assert.equal(w.linked.length, 1)
    assert.equal(announced(s), '')
    s.restore()
  })
})

describe('the Projects tab of an organization: who gets the actions', () => {
  afterEach(async () => { await disposeAll() })

  it('shows neither Link project nor Unlink to a person who may only view the organization', async () => {
    const s = await organizationKit({ rights: { view: true, edit: false }, projects: world() })
    await s.openTab()
    assert.deepEqual(rows(s), ['Kiosk rollout'], 'the list itself is still there')
    absent(trigger(s), 'no Link project button')
    assert.equal(s.k.all('[data-unlink]').length, 0)
    assert.ok(!s.k.bodyText().includes('Link project'), 'the words are not on the page')
    s.restore()
  })

  it('shows no button in the empty state either, and never asks for the options', async () => {
    const s = await organizationKit({ rights: { view: true, edit: false }, projects: world({ linked: [] }) })
    await s.openTab()
    says(s.k.bodyText(), 'No projects are connected yet.')
    absent(trigger(s), 'no Link project button')
    assert.equal(s.callsTo(/\/projects\/options$/).length, 0)
    s.restore()
  })

  it('shows no actions while the menu has no Organizations row at all', async () => {
    const s = await organizationKit({ rights: null, projects: world() })
    await s.openTab()
    absent(trigger(s), 'no Link project button')
    assert.equal(s.k.all('[data-unlink]').length, 0)
    s.restore()
  })

  it('makes each row a real link to THAT project: the Projects screen with ?project=<id> (so a new tab and a copied link work)', async () => {
    const s = await organizationKit({ projects: world({ linked: [project(7, 'Kiosk rollout'), project(12, 'Mobile app')] }) })
    await s.openTab()
    const row = s.k.one('[data-project-row="12"]')!
    assert.equal(row.tagName, 'A', 'a link, not a button that navigates')
    assert.equal(row.getAttribute('href'), '/module/task-management/projects-and-workstreams?project=12', 'the screen’s own route from the menu, with the project in it')
    assert.equal(s.k.one('[data-project-row="7"]')!.getAttribute('href'), '/module/task-management/projects-and-workstreams?project=7')
    s.restore()
  })
})
