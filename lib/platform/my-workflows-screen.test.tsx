import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { automationRow } from '../automation/fixtures'
import { mountWorld } from '../automation/screen-kit'

/**
 * "My workflows": the page an ordinary employee is given when an administrator ticks the personal right for their role. It is the embeddable panel with the module fixed to
 * "platform" (a personal workflow uses only the core steps, so it is always filed there) and the builder limited to personal workflows: nothing about another person's work,
 * a department or the whole organisation is offered. What the person may see and do is whatever the server says.
 */

beforeEach(() => { mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-19T06:00:00Z') }) })

describe('the My workflows page', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  it('names itself, asks only for personal-area workflows, and offers the New workflow button', async () => {
    const mine = automationRow({ id: 31, name: 'Monday reminder', module: 'platform', scope_type: 'personal', scope_ref: 5, scope_label: 'Just the owner' })
    const m = await mountWorld({ automations: [mine] })
    const { default: MyWorkflowsPage } = await import('../../app/platform-services/my-workflows/page')
    await m.k.render(m.k.h(MyWorkflowsPage, {}))
    for (let i = 0; i < 3; i += 1) await m.k.tick(30)

    assert.deepEqual(m.k.all('h1').map((h) => h.textContent), ['My workflows'])
    assert.ok(m.text().includes('Monday reminder'), 'the person\'s own workflow is listed')
    assert.ok(m.button('New workflow'), 'and a new one can be started')
    const lists = m.calls.filter((c) => c.method === 'GET' && c.path === '/automations')
    assert.ok(lists.length > 0)
    assert.ok(lists.every((c) => c.query.get('module') === 'platform'), 'only the personal filing is asked for')
  })
})
