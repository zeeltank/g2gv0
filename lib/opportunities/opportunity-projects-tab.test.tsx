import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent, says } from '../agent/assertions'
import { opportunityKit, project, type DealRights, type DealWorld } from './opportunity-projects-kit'

/**
 * An OPPORTUNITY's Products & Projects tab (chain effort W11, 25 Dec 2026): the Sub-products tab and the Projects tab are one tab, with the Sub-products of interest first and the Task Management
 * projects tied to the deal under them. The projects section is the same component an organization's "Other projects" is, with the DEAL as the record the projects are connected to.
 *
 * What must hold here: the tab is one tab with both sections; a project row opens THAT project; and "Link project" and "Unlink" are there only for a person who may EDIT OPPORTUNITIES (the
 * Opportunities menu row's `can_edit`, the right the server asks for on every write of a deal): the right to edit organizations is not that right. The link, the unlink, the picker and the
 * delivery projects are in opportunity-projects-link.test.tsx.
 */

const world = (over: Partial<DealWorld> = {}): DealWorld => ({
  linked: [project(7, 'Kiosk rollout')],
  catalog: [project(7, 'Kiosk rollout'), project(12, 'Mobile app', { status: 'PLANNING' })],
  ...over,
})

const rows = (s: { k: { all: (selector: string) => HTMLElement[] } }) => s.k.all('[data-project-row]').map((row) => row.querySelector('p')?.textContent)
const trigger = (s: { k: { one: (selector: string) => HTMLElement | null } }) => s.k.one('[data-link-project-trigger]')

describe('an opportunity\'s Products & Projects tab', () => {
  afterEach(async () => { await disposeAll() })

  it('is one tab, named Products & Projects, with the Sub-products and the Projects sections in it and no tab of either name beside it', async () => {
    const s = await opportunityKit({ world: world() })
    assert.ok(s.tabs().includes('Products & Projects'))
    assert.ok(!s.tabs().includes('Sub-products') && !s.tabs().includes('Projects'), `the two old tabs are gone: ${JSON.stringify(s.tabs())}`)
    await s.openTab()
    const text = s.k.bodyText()
    says(text, 'Sub-products of Interest')
    says(text, 'Add Sub-product')
    says(text, 'Task Management projects tied to this opportunity.')
    assert.deepEqual(rows(s), ['Kiosk rollout'], 'and the projects are in the same tab')
    s.restore()
  })

  it('makes each project row a real link to THAT project: the Projects screen with ?project=<id>', async () => {
    const s = await opportunityKit({ world: world({ linked: [project(7, 'Kiosk rollout'), project(12, 'Mobile app')] }) })
    await s.openTab()
    const row = s.k.one('[data-project-row="12"]')!
    assert.equal(row.tagName, 'A', 'a link, not a button that navigates')
    assert.equal(row.getAttribute('href'), '/module/task-management/projects-and-workstreams?project=12')
    assert.equal(s.k.one('[data-project-row="7"]')!.getAttribute('href'), '/module/task-management/projects-and-workstreams?project=7')
    s.restore()
  })

  it('asks for the projects of the deal when the page opens, so the tab has them the moment it is clicked', async () => {
    const s = await opportunityKit({ world: world() })
    assert.equal(s.callsTo(/\/crm\/opportunities\/31\/projects$/, 'GET').length, 1)
    s.restore()
  })

  it('says nothing is connected when the deal has no project, with the Link project button for a person who may edit it', async () => {
    const s = await opportunityKit({ world: world({ linked: [] }) })
    await s.openTab()
    says(s.k.bodyText(), 'No projects are connected yet.')
    says(s.k.bodyText(), 'Link a Task Management project to this opportunity.')
    assert.ok(trigger(s), 'the button is in the empty state')
    assert.equal(s.k.all('[data-project-row]').length, 0)
    s.restore()
  })
})

describe('an opportunity\'s Products & Projects tab: who gets Link project and Unlink', () => {
  afterEach(async () => { await disposeAll() })

  async function opened(rights: DealRights, linked = [project(7, 'Kiosk rollout')]) {
    const s = await opportunityKit({ rights, world: world({ linked }) })
    await s.openTab()
    return s
  }

  it('gives both to a person who may edit opportunities, whatever she holds on organizations', async () => {
    const editors: DealRights[] = [{ opportunities: { view: true, edit: true } }, { opportunities: { view: true, edit: true }, organizations: { view: true, edit: false } }]
    for (const rights of editors) {
      const s = await opened(rights)
      assert.equal(trigger(s)!.textContent, 'Link project')
      assert.equal(s.k.one('[data-unlink="7"]')!.getAttribute('aria-label'), 'Unlink Kiosk rollout')
      says(s.k.bodyText(), '1 project')
      s.restore()
      await disposeAll()
    }
  })

  it('gives neither to a person who may only view opportunities, even one who may edit organizations', async () => {
    const s = await opened({ opportunities: { view: true, edit: false }, organizations: { view: true, edit: true } })
    assert.deepEqual(rows(s), ['Kiosk rollout'], 'the list itself is still there')
    absent(trigger(s), 'no Link project button')
    assert.equal(s.k.all('[data-unlink]').length, 0)
    assert.ok(!s.k.bodyText().includes('Link project'), 'the words are not on the page')
    assert.ok(!s.k.bodyText().includes('1 project'), 'and no header row: it is part of the actions')
    assert.equal(s.callsTo(/\/projects\/options$/).length, 0, 'the options are never asked for')
    s.restore()
  })

  it('gives neither a person whose Opportunities row names no flags (an older server), nor one who has no such row', async () => {
    const without: DealRights[] = [{ opportunities: 'bare' }, { opportunities: null, organizations: { view: true, edit: true } }]
    for (const rights of without) {
      const s = await opened(rights)
      absent(trigger(s), 'no Link project button')
      assert.equal(s.k.all('[data-unlink]').length, 0)
      s.restore()
      await disposeAll()
    }
  })

  it('shows no button in the empty state to a person who may only view the deal', async () => {
    const s = await opened({ opportunities: { view: true, edit: false } }, [])
    says(s.k.bodyText(), 'No projects are connected yet.')
    says(s.k.bodyText(), 'Link this record to a Task Management project from the project’s own edit form.')
    absent(trigger(s), 'no Link project button')
    s.restore()
  })
})
