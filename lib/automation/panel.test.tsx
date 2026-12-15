import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { automationRow, automationRun } from './fixtures'
import { realServer } from './real-server'
import { mountWorld, type World } from './screen-kit'

/**
 * The embeddable panel in a fake browser, with NO router around it: it must work inside a screen whose address it does not own, so it may not read or write the address.
 * The server behind it answers in the real server's shapes (lib/automation/real-server.ts).
 */

beforeEach(() => { mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-19T06:00:00Z') }) })

interface PanelProps { module: string; title?: string; initialView?: 'workflows' | 'history'; allowedScopes?: string[] }

async function open(world: World, props: PanelProps) {
  const m = await mountWorld(realServer(world))
  const { AutomationsPanel } = await import('../../components/domain/automation/panel/AutomationsPanel')
  // No router: the panel must not need one.
  await m.k.render(m.k.h(AutomationsPanel, props))
  for (let i = 0; i < 3; i += 1) await m.k.tick(30)

  return m
}

const LMS = automationRow({ id: 20, name: 'Learning nudge', module: 'lms', status: 'active' })
const LMS_PAUSED = automationRow({
  id: 21, name: 'Quiz reminder', module: 'lms', status: 'paused', needs_attention: true, paused_reason: 'Paused by hand.', next_run_at: null, can: { edit: true, run: false, pause: true, archive: true },
})
const HR = automationRow({ id: 1, name: 'Weekly team review', module: 'hrms' })
const lists = (m: Awaited<ReturnType<typeof open>>) => m.calls.filter((c) => c.method === 'GET' && c.path === '/automations')
const runLists = (m: Awaited<ReturnType<typeof open>>) => m.calls.filter((c) => c.method === 'GET' && c.path === '/automations/runs')
const tabs = (m: Awaited<ReturnType<typeof open>>) => m.k.all('[role="tab"]')

describe('the embeddable panel', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  it('shows the clock strip, a switch between Workflows and History, the New workflow button and only its module\'s workflows', async () => {
    const m = await open({ automations: [LMS, HR] }, { module: 'lms' })
    assert.ok(m.text().includes('The clock is running.'), 'the clock strip')
    assert.deepEqual(tabs(m).map((t) => t.textContent), ['Workflows', 'History'])
    assert.deepEqual(tabs(m).map((t) => t.getAttribute('aria-selected')), ['true', 'false'])
    assert.ok(m.button('New workflow'))
    assert.equal(lists(m)[0].query.get('module'), 'lms')
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['20'])
  })

  it('fixes the module: there is no area to choose, the rows do not repeat it, and nothing from another module is asked for', async () => {
    const m = await open({ automations: [LMS, HR] }, { module: 'lms' })
    assert.equal(m.selectIn('Area'), null)
    assert.ok(!m.rows()[0].textContent!.includes('Area:'))
    assert.ok(lists(m).every((c) => c.query.get('module') === 'lms'))
  })

  it("names its section by the title it is given, draws that title as the one visible heading, and says 'Workflows' when it has none", async () => {
    // What is the PANEL's (and not its views'): the section's name, and the one visible heading. Each view adds a heading that only a screen reader sees, so the headings under it
    // (the days of the history) have a level above them; those belong to the views and are not counted here.
    const visible = (m: Awaited<ReturnType<typeof open>>) => m.k.all('h2').filter((h) => !h.classList.contains('sr-only')).map((h) => h.textContent)
    const plain = await open({ automations: [LMS] }, { module: 'lms' })
    assert.deepEqual(visible(plain), [], 'no heading of its own without a title')
    assert.equal(plain.k.one('section[aria-label]')!.getAttribute('aria-label'), 'Workflows', 'but the section is still named')
    await disposeAll()
    const titled = await open({ automations: [LMS] }, { module: 'lms', title: 'Learning workflows' })
    assert.deepEqual(visible(titled), ['Learning workflows'])
    assert.equal(titled.k.one('section[aria-label="Learning workflows"]')?.querySelector('h2')?.textContent, 'Learning workflows', 'the heading is inside the section it names')
  })

  it('keeps its filters in the panel, not in an address it does not own', async () => {
    const m = await open({ automations: [LMS, LMS_PAUSED] }, { module: 'lms' })
    await m.press(m.button('Paused'))
    assert.equal(lists(m).at(-1)!.query.get('status'), 'paused')
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['21'])
    assert.equal(m.router.written.length, 0, 'the address was never written')
    assert.equal(m.k.w.location.search, '', 'and is as it was')
  })

  it('switches to History for the module, and back, keeping the filters it was given', async () => {
    const runs = [
      automationRun({ id: 9, automation: { id: 20, name: 'Learning nudge', module: 'lms' } }),
      automationRun({ id: 8, automation: { id: 1, name: 'Weekly team review', module: 'hrms' } }),
    ]
    const m = await open({ automations: [LMS, LMS_PAUSED], runs }, { module: 'lms' })
    await m.press(m.button('Paused'))
    await m.press(tabs(m)[1])
    assert.deepEqual(tabs(m).map((t) => t.getAttribute('aria-selected')), ['false', 'true'])
    assert.deepEqual(m.runRows().map((r) => r.getAttribute('data-run')), ['9'], 'only this module\'s runs')
    assert.equal(m.router.written.length, 0)

    await m.press(tabs(m)[0])
    assert.equal(m.button('Paused')!.getAttribute('aria-pressed'), 'true', 'the filter was kept')
  })

  it('opens on History when asked to', async () => {
    const m = await open({ automations: [LMS], runs: [automationRun({ id: 9, automation: { id: 20, name: 'Learning nudge', module: 'lms' } })] }, { module: 'lms', initialView: 'history' })
    assert.deepEqual(tabs(m).map((t) => t.getAttribute('aria-selected')), ['false', 'true'])
    assert.equal(m.runRows().length, 1)
  })

  it('"See it in Run history" on a workflow switches the panel to History, filtered to that workflow', async () => {
    const runs = [
      automationRun({ id: 9, automation: { id: 20, name: 'Learning nudge', module: 'lms' } }),
      automationRun({ id: 7, automation: { id: 21, name: 'Quiz reminder', module: 'lms' } }),
    ]
    const m = await open({ automations: [LMS, LMS_PAUSED], runs }, { module: 'lms' })
    await m.press(m.button('Run now: Learning nudge'))
    const link = m.button('See it in Run history')!
    assert.equal(link.tagName, 'BUTTON', 'inside a screen it switches the view; it is not an address')
    await m.press(link)
    assert.deepEqual(tabs(m).map((t) => t.getAttribute('aria-selected')), ['false', 'true'])
    assert.equal(runLists(m).at(-1)!.query.get('automation_id'), '20')
    assert.deepEqual(m.runRows().map((r) => r.getAttribute('data-run')), ['901', '9'], "the run that was just started, and the one before it: this workflow's only")
    assert.equal(m.router.written.length, 0)
  })

  it("ties each tab to its own panel, and builds only the open one: History reads nothing until it is opened, and Workflows is gone from the page while History is open", async () => {
    // The arrow keys of the tab list are the scaffold's (components/shared/scaffolds/page-tabs.tsx, tested there). What is the panel's is what it puts behind each tab.
    const m = await open({ automations: [LMS], runs: [automationRun({ id: 9, automation: { id: 20, name: 'Learning nudge', module: 'lms' } })] }, { module: 'lms' })
    const [workflows, history] = tabs(m)
    const panelOf = (tab: HTMLElement) => m.k.one(`[role="tabpanel"][id="${tab.getAttribute('aria-controls')}"]`)!
    assert.equal(panelOf(workflows).getAttribute('aria-labelledby'), workflows.id, 'the Workflows panel is named by its tab')
    assert.equal(panelOf(history).getAttribute('aria-labelledby'), history.id, 'the History panel is named by its tab')
    assert.equal(panelOf(history).hasAttribute('hidden'), true)
    assert.equal(panelOf(history).children.length, 0, 'nothing of History is built while Workflows is open')
    assert.equal(runLists(m).length, 0, 'and History has read nothing')
    assert.ok(panelOf(workflows).querySelector('li[data-automation]'), 'the list is in the Workflows panel')

    await m.press(history)
    assert.equal(runLists(m).length, 1, 'History reads when it is opened')
    assert.equal(panelOf(workflows).hasAttribute('hidden'), true)
    assert.equal(panelOf(workflows).children.length, 0, 'Workflows is not built any more')
    assert.ok(panelOf(history).querySelector('li[data-run]'), 'the runs are in the History panel')
    assert.equal(runLists(m)[0].query.get('module'), 'lms', 'and it asked for its module only')
  })

  it('shows what the server says for the module: no workflows is an invitation, and a refusal is its sentence', async () => {
    const empty = await open({ automations: [] }, { module: 'lms' })
    assert.ok(empty.text().includes('No workflows yet'))
    await disposeAll()
    const refused = await open({ answers: { 'GET /automations': { __status: 403, message: 'You may not see the workflows of this area.' } } }, { module: 'lms' })
    assert.ok(refused.text().includes('You may not see the workflows of this area.'))
    assert.equal(refused.button('Sign in again'), null)
  })
})
