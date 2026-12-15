import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import type { DecentralizedModuleKey } from './access-links'

/**
 * The shell of the Workflows page in a fake browser with a stand-in router that keeps the address: which tabs a module is shown, which one opens, what the address says
 * once a tab is chosen, and that only the open tab is built (so a tab that reads data reads it when it is opened). The panels are stand-ins, because this is the shell's job
 * alone; each tab is tested with its own screen.
 */

async function setup(search: string, moduleKey: DecentralizedModuleKey | null, showSystem = true) {
  const k = await kit()
  const router = await routerHarness(search, '/platform-services/workflow')
  const { WorkflowTabs } = await import('../../app/platform-services/workflow/_components/WorkflowTabs')
  const built: string[] = []
  const Panel = ({ name }: { name: string }) => {
    built.push(name)
    return k.h('p', { 'data-panel': name }, `the ${name} panel`)
  }

  await k.render(router.wrap(k.h(WorkflowTabs, {
    moduleKey,
    showSystem,
    panels: Object.fromEntries(['workflows', 'approvals', 'history', 'automations', 'runs', 'system'].map((name) => [name, k.h(Panel, { name })])) as never,
  })))
  await k.tick(10)

  const tabs = () => k.all('[role="tab"]')
  const selected = () => tabs().filter((tab) => tab.getAttribute('aria-selected') === 'true').map((tab) => tab.textContent)
  const open = () => k.all('[data-panel]').map((panel) => panel.getAttribute('data-panel'))

  return { k, router, built, tabs, selected, open }
}

describe('the Workflows page shell', () => {
  afterEach(disposeAll)

  const SIX = ['Workflows', 'Approvals', 'Run history', 'Sales automations', 'Sales runs', 'System jobs']

  it('shows the six tabs in the central view and opens Workflows', async () => {
    const s = await setup('', null)
    assert.deepEqual(s.tabs().map((tab) => tab.textContent), SIX)
    assert.deepEqual(s.selected(), ['Workflows'])
    assert.deepEqual(s.open(), ['workflows'])
    assert.equal(s.k.one('[role="tablist"]')!.getAttribute('aria-label'), 'Workflow sections')
  })

  it('shows five tabs for Sales & Marketing (no System jobs) and opens Workflows', async () => {
    const s = await setup('module=crm', 'crm')
    assert.deepEqual(s.tabs().map((tab) => tab.textContent), SIX.slice(0, 5))
    assert.deepEqual(s.selected(), ['Workflows'])
    assert.deepEqual(s.open(), ['workflows'])
  })

  for (const key of ['organization', 'hrms', 'talent', 'lms', 'competency', 'task'] as const) {
    it(`shows Workflows, Approvals and Run history for ${key}, and opens Workflows`, async () => {
      const s = await setup(`module=${key}`, key)
      assert.deepEqual(s.tabs().map((tab) => tab.textContent), SIX.slice(0, 3))
      assert.deepEqual(s.selected(), ['Workflows'])
      assert.deepEqual(s.open(), ['workflows'])
    })
  }

  it('opens the tab the address names, and the default for one it does not know', async () => {
    assert.deepEqual((await setup('module=crm&tab=runs', 'crm')).selected(), ['Sales runs'])
    await disposeAll()
    assert.deepEqual((await setup('module=crm&tab=nonsense', 'crm')).selected(), ['Workflows'])
    await disposeAll()
    assert.deepEqual((await setup('tab=system', null)).selected(), ['System jobs'])
    await disposeAll()
    assert.deepEqual((await setup('tab=approvals', null)).selected(), ['Approvals'])
    await disposeAll()
    // A module that has no Sales or System tab opens Workflows even when the link names one.
    const other = await setup('module=hrms&tab=runs', 'hrms')
    assert.deepEqual(other.open(), ['workflows'])
    await disposeAll()
    assert.deepEqual((await setup('module=crm&tab=system', 'crm')).open(), ['workflows'])
  })

  it('draws no System jobs tab for a person with no Platform Services right, and opens Workflows when a link names it', async () => {
    const s = await setup('tab=system', null, false)
    assert.deepEqual(s.tabs().map((tab) => tab.textContent), SIX.slice(0, 5))
    assert.deepEqual(s.selected(), ['Workflows'])
    assert.deepEqual(s.open(), ['workflows'])
  })

  it('writes the tab into the address, keeping the module, when a tab is chosen, and leaves the default tab out', async () => {
    const s = await setup('module=crm', 'crm')
    await s.k.click(s.tabs().find((tab) => tab.textContent === 'Sales runs')!)
    assert.equal(s.router.lastSearch(), 'module=crm&tab=runs')
    assert.deepEqual(s.selected(), ['Sales runs'])
    assert.deepEqual(s.open(), ['runs'])
    await s.k.click(s.tabs().find((tab) => tab.textContent === 'Workflows')!)
    assert.equal(s.router.lastSearch(), 'module=crm', 'the first tab is the default and is left out')
  })

  it('writes the tab for the central view too, with Workflows as the one left out', async () => {
    const s = await setup('', null)
    await s.k.click(s.tabs().find((tab) => tab.textContent === 'Sales automations')!)
    assert.equal(s.router.lastSearch(), 'tab=automations')
    await s.k.click(s.tabs().find((tab) => tab.textContent === 'Workflows')!)
    assert.equal(s.router.lastSearch(), '')
  })

  it('builds only the open tab, so the tabs that read data read it when they are opened', async () => {
    const s = await setup('module=crm', 'crm')
    assert.deepEqual([...new Set(s.built)], ['workflows'])
    await s.k.click(s.tabs().find((tab) => tab.textContent === 'Sales runs')!)
    assert.deepEqual([...new Set(s.built)], ['workflows', 'runs'])
  })

  it('links each tab to its panel and moves between tabs with the arrow keys, as the tabs pattern asks', async () => {
    const s = await setup('module=crm', 'crm')
    const first = s.tabs()[0]
    assert.ok(s.k.w.document.getElementById(first.getAttribute('aria-controls')!), 'the tab controls a real panel')
    first.focus()
    await s.k.press('ArrowRight', first)
    assert.deepEqual(s.selected(), ['Approvals'])
    await s.k.press('End')
    assert.deepEqual(s.selected(), ['Sales runs'])
  })
})
