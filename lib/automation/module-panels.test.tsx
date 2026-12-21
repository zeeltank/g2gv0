import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { automationRow } from './fixtures'
import { realServer } from './real-server'
import { mountWorld } from './screen-kit'

afterEach(async () => {
  await disposeAll()
  mock.restoreAll()
})

/** One embedded panel per module screen: the module it must be pinned to, the host that must render it, and a workflow of that module and of another one. */
const PANELS = [
  { name: 'HrWorkflowsPanel', file: '../../components/domain/main-dashboard/hr/hr-workflows-panel', module: 'hrms', other: 'lms', host: 'components/domain/main-dashboard/hr/hr-dashboard.tsx', tag: '<HrWorkflowsPanel />' },
  { name: 'CapabilityWorkflowsPanel', file: '../../components/domain/competency/capability-workflows-panel', module: 'competency', other: 'hrms', host: 'components/domain/competency/cm-command-center.tsx', tag: '<CapabilityWorkflowsPanel />' },
  { name: 'PerformanceWorkflowsPanel', file: '../../components/domain/talent/performance/performance-workflows-panel', module: 'talent', other: 'lms', host: 'components/domain/talent/performance/performance-center.tsx', tag: '<PerformanceWorkflowsPanel />' },
  { name: 'LmsWorkflowsPanel', file: '../../components/domain/lms/dashboard/lms-workflows-panel', module: 'lms', other: 'hrms', host: 'components/domain/lms/dashboard/lms-dashboard.tsx', tag: '<LmsWorkflowsPanel />' },
] as const

describe('module screens embed the one workflow panel', () => {
  for (const panel of PANELS) {
    it(`${panel.name} asks only for ${panel.module} workflows and keeps ${panel.other} out`, async () => {
      const world = realServer({
        automations: [
          automationRow({ id: 31, name: 'Own module workflow', module: panel.module, modules: [panel.module] }),
          automationRow({ id: 32, name: 'Other module workflow', module: panel.other, modules: [panel.other] }),
        ],
      })
      const m = await mountWorld(world)
      const mod = await import(panel.file)

      await m.k.render(m.k.h(mod[panel.name], null))
      for (let i = 0; i < 3; i += 1) await m.k.tick(30)

      const list = m.calls.find((call) => call.method === 'GET' && call.path === '/automations')
      assert.ok(list, 'the embedded panel asks the workflow API for its list')
      assert.equal(list.query.get('module'), panel.module)
      assert.deepEqual(m.rows().map((row) => row.getAttribute('data-automation')), ['31'])
      assert.doesNotMatch(m.k.bodyText(), /Other module workflow/)
    })

    it(`the ${panel.name} is rendered by its module screen`, () => {
      const source = readFileSync(new URL(`../../${panel.host}`, import.meta.url), 'utf8')
      assert.ok(source.includes(panel.tag), `${panel.host} must render ${panel.tag}`)
    })
  }

  it('the Performance centre offers the panel as the Workflows tab and keeps saved views on the reviews list', () => {
    const source = readFileSync(new URL('../../components/domain/talent/performance/performance-center.tsx', import.meta.url), 'utf8')
    assert.match(source, /\{ id: 'workflows', label: 'Workflows' \}/)
    assert.match(source, /activeTab === 'workflows' && <PerformanceWorkflowsPanel \/>/)
    assert.match(source, /activeTab === 'nine-box' \|\| activeTab === 'workflows' \? 'reviews' : activeTab/)
  })
})
