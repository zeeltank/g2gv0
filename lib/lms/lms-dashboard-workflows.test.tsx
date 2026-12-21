import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { automationRow } from '../automation/fixtures'
import { realServer } from '../automation/real-server'
import { mountWorld } from '../automation/screen-kit'

afterEach(async () => {
  await disposeAll()
  mock.restoreAll()
})

describe('LMS dashboard workflow panel', () => {
  it('requests only LMS workflows and keeps another module out of the LMS screen', async () => {
    const world = realServer({
      automations: [
        automationRow({ id: 21, name: 'Learning nudge', module: 'lms', modules: ['lms'] }),
        automationRow({ id: 22, name: 'HR review', module: 'hrms', modules: ['hrms'] }),
      ],
    })
    const m = await mountWorld(world)
    const { LmsWorkflowsPanel } = await import('../../components/domain/lms/dashboard/lms-workflows-panel')

    await m.k.render(m.k.h(LmsWorkflowsPanel, null))
    for (let i = 0; i < 3; i += 1) await m.k.tick(30)

    const list = m.calls.find((call) => call.method === 'GET' && call.path === '/automations')
    assert.ok(list, 'the embedded panel asks the workflow API for its list')
    assert.equal(list.query.get('module'), 'lms')
    assert.deepEqual(m.rows().map((row) => row.getAttribute('data-automation')), ['21'])
    assert.doesNotMatch(m.k.bodyText(), /HR review/)
    const tabs = m.k.all('[role="tab"]')
    assert.deepEqual(tabs.map((tab) => tab.textContent), ['Workflows', 'History'])
    assert.ok(tabs.every((tab) => /min-h-\[40px\]/.test(tab.className)), 'the LMS workflow tabs remain 40px touch targets')
    const runButton = m.rows()[0].querySelector('button[aria-label^="Run now"]')
    assert.ok(runButton, 'the LMS workflow row exposes Run now')
    assert.match(runButton.className, /h-\[40px\]/, 'the LMS workflow action remains a 40px touch target')
  })
})
