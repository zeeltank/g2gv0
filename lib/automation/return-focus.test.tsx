import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { automationRow, automationRun } from './fixtures'
import { realServer } from './real-server'
import { mountWorld, type World } from './screen-kit'

/**
 * Where keyboard focus goes when a drawer closes. Found in a real browser on 15 Dec 2026: the run drawer, the workflow drawer and the builder are opened by a button of the page
 * (not by a trigger the drawer knows about), so when one closed, focus fell to the top of the page and a person using the keyboard had to tab through the whole page to get back
 * to where they were. Each drawer now hands focus back to the control that opened it.
 */

const NOW = '2026-12-19T06:00:00Z'
beforeEach(() => { mock.timers.enable({ apis: ['Date'], now: Date.parse(NOW) }) })
afterEach(async () => { await disposeAll(); mock.timers.reset() })

const active = (m: { k: { w: Window } }) => m.k.w.document.activeElement as HTMLElement | null

async function openHistory(world: World) {
  const m = await mountWorld(realServer(world), '')
  const { HistoryTab } = await import('../../app/platform-services/workflow/engine/HistoryTab')
  await m.k.render(m.router.wrap(m.k.h(HistoryTab, { moduleKey: null })))
  for (let i = 0; i < 4; i += 1) await m.k.tick(30)

  return m
}

async function openWorkflows(world: World) {
  const m = await mountWorld(realServer(world), '')
  const { WorkflowsTab } = await import('../../app/platform-services/workflow/engine/WorkflowsTab')
  await m.k.render(m.router.wrap(m.k.h(WorkflowsTab, { moduleKey: null })))
  for (let i = 0; i < 4; i += 1) await m.k.tick(30)

  return m
}

describe('focus goes back to what opened a drawer', () => {
  it('the run drawer: Escape returns to the run that was opened', async () => {
    const m = await openHistory({ runs: [automationRun({ id: 12 })] })
    const opener = m.buttonStarting('Open this run', m.k.one('li[data-run="12"]')!)!
    opener.focus()
    await m.press(opener)
    assert.ok(m.k.all('[role="dialog"]').length === 1, 'the drawer is open')
    await m.k.press('Escape')
    await m.k.tick(30)
    assert.ok(m.k.all('[role="dialog"]').length === 0, 'the drawer is closed')
    assert.ok(active(m) === opener, 'focus is back on the run button, not on the top of the page')
  })

  it('the run drawer: its Close button returns there too', async () => {
    const m = await openHistory({ runs: [automationRun({ id: 12 })] })
    const opener = m.buttonStarting('Open this run', m.k.one('li[data-run="12"]')!)!
    opener.focus()
    await m.press(opener)
    await m.press(m.k.all('[role="dialog"] button').find((b) => (b.textContent ?? '').trim() === 'Close')!)
    await m.k.tick(30)
    assert.ok(active(m) === opener, 'focus is back on the run button')
  })

  it('the workflow drawer: Escape returns to the workflow that was opened', async () => {
    const m = await openWorkflows({ automations: [automationRow({ id: 5, name: 'Weekly team review' })] })
    const opener = m.k.one('[data-automation="5"] button')!
    opener.focus()
    await m.press(opener)
    assert.ok(m.k.all('[role="dialog"]').length === 1, 'the drawer is open')
    await m.k.press('Escape')
    await m.k.tick(30)
    assert.ok(m.k.all('[role="dialog"]').length === 0, 'the drawer is closed')
    assert.ok(active(m) === opener, 'focus is back on the workflow name')
  })

  it('the builder: closing it returns to the New workflow button', async () => {
    const m = await openWorkflows({ automations: [automationRow({ id: 5 })] })
    const opener = m.button('New workflow')!
    opener.focus()
    await m.press(opener)
    assert.ok(m.k.all('[role="dialog"]').length === 1, 'the builder is open')
    await m.press(m.k.all('[role="dialog"] button').find((b) => (b.textContent ?? '').trim() === 'Cancel')!)
    await m.k.tick(30)
    assert.ok(m.k.all('[role="dialog"]').length === 0, 'the builder is closed')
    assert.ok(active(m) === opener, 'focus is back on New workflow')
  })
})
