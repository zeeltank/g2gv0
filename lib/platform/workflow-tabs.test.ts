import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { MODULE_LABEL, type DecentralizedModuleKey } from './access-links'
import { readTab } from '../../components/shared/scaffolds/url-tab'
import {
  AUTOMATIONS_HREF,
  CENTRAL_TAB_IDS,
  CRM_TAB_IDS,
  MODULE_TAB_IDS,
  WORKFLOW_TABS,
  workflowHref,
  workflowTabRules,
} from './workflow-tabs'

/**
 * The tabs of the Workflows page. Since the schedules and the workflows became one system (decision D15 of the Workflows and Schedules work) every view starts with the new
 * Workflows tab, then Approvals, then Run history. Sales & Marketing keeps its two old tabs, renamed Sales automations and Sales runs (they read the tenant's GTM engine,
 * which has no split by module); the central view also carries System jobs, the old Schedules page. The old tab ids (`automations`, `approvals`, `runs`) are unchanged, so
 * no existing link or test of those changes.
 */

const OTHER_MODULES = (Object.keys(MODULE_LABEL) as DecentralizedModuleKey[]).filter((key) => key !== 'crm')

describe('the tabs of the Workflows page', () => {
  it('shows six tabs in the central view and opens Workflows', () => {
    const rules = workflowTabRules(null)
    assert.deepEqual(rules.tabs.map((tab) => tab.id), ['workflows', 'approvals', 'history', 'automations', 'runs', 'system'])
    assert.deepEqual(rules.tabs.map((tab) => tab.label), ['Workflows', 'Approvals', 'Run history', 'Sales automations', 'Sales runs', 'System jobs'])
    assert.equal(rules.defaultTab, 'workflows')
    assert.equal(rules.showTabBar, true)
  })

  it('shows five tabs for Sales & Marketing, the two Sales tabs included and System jobs left out, and opens Workflows', () => {
    const rules = workflowTabRules('crm')
    assert.deepEqual(rules.tabs.map((tab) => tab.id), ['workflows', 'approvals', 'history', 'automations', 'runs'])
    assert.equal(rules.defaultTab, 'workflows')
    assert.equal(rules.showTabBar, true)
  })

  it('shows Workflows, Approvals and Run history for every other module, and no Sales or System tab', () => {
    assert.ok(OTHER_MODULES.length >= 6, 'the six other modules are covered')
    for (const key of OTHER_MODULES) {
      const rules = workflowTabRules(key)
      assert.deepEqual(rules.tabs.map((tab) => tab.id), ['workflows', 'approvals', 'history'], key)
      assert.equal(rules.defaultTab, 'workflows', key)
      assert.equal(rules.showTabBar, true, key)
      assert.deepEqual(rules.ids, ['workflows', 'approvals', 'history'], key)
    }
  })

  it('makes the first id the one a plain address opens, as useUrlTab does, and keeps the id lists stable (they are a dependency of the hook)', () => {
    assert.equal(workflowTabRules('crm').ids, CRM_TAB_IDS)
    assert.equal(workflowTabRules(null).ids, CENTRAL_TAB_IDS)
    assert.equal(workflowTabRules('hrms').ids, MODULE_TAB_IDS)
    assert.equal(workflowTabRules('crm').ids, workflowTabRules('crm').ids)
    for (const ids of [CRM_TAB_IDS, CENTRAL_TAB_IDS, MODULE_TAB_IDS]) assert.equal(ids[0], 'workflows')
  })

  it('opens the default tab for a missing or unknown ?tab=, and the named one when it exists in that view', () => {
    assert.equal(readTab(new URLSearchParams('module=crm'), CRM_TAB_IDS, CRM_TAB_IDS[0]), 'workflows')
    assert.equal(readTab(new URLSearchParams('module=crm&tab=runs'), CRM_TAB_IDS, CRM_TAB_IDS[0]), 'runs')
    assert.equal(readTab(new URLSearchParams('tab=system'), CENTRAL_TAB_IDS, CENTRAL_TAB_IDS[0]), 'system')
    assert.equal(readTab(new URLSearchParams('tab=nonsense'), CENTRAL_TAB_IDS, CENTRAL_TAB_IDS[0]), 'workflows')
    // Another module has no Sales or System tab: a link that names one still opens Workflows.
    for (const stray of ['runs', 'automations', 'system']) {
      assert.equal(readTab(new URLSearchParams(`module=hrms&tab=${stray}`), MODULE_TAB_IDS, MODULE_TAB_IDS[0]), 'workflows', stray)
    }
    // And Sales & Marketing has no System jobs tab.
    assert.equal(readTab(new URLSearchParams('module=crm&tab=system'), CRM_TAB_IDS, CRM_TAB_IDS[0]), 'workflows')
  })

  it('leaves System jobs out of the central view for a person who holds no Platform Services right, and keeps the id list stable', () => {
    const rules = workflowTabRules(null, { showSystem: false })
    assert.deepEqual(rules.tabs.map((tab) => tab.id), ['workflows', 'approvals', 'history', 'automations', 'runs'])
    assert.equal(rules.defaultTab, 'workflows')
    assert.equal(rules.ids, workflowTabRules(null, { showSystem: false }).ids, 'the same array each time: useUrlTab takes it as a dependency')
    assert.equal(workflowTabRules(null, { showSystem: true }).ids, CENTRAL_TAB_IDS)
    assert.equal(workflowTabRules(null).ids, CENTRAL_TAB_IDS, 'the default is to show it')
    assert.equal(readTab(new URLSearchParams('tab=system'), rules.ids, rules.defaultTab), 'workflows', 'a link that names System jobs opens Workflows for them')
    // A module's view never had it, whatever the option says.
    assert.deepEqual(workflowTabRules('hrms', { showSystem: false }).ids, ['workflows', 'approvals', 'history'])
  })

  it('keeps the three old ids, so no link to the Sales tabs or to Approvals changes', () => {
    const ids = WORKFLOW_TABS.map((tab) => tab.id)
    for (const old of ['automations', 'approvals', 'runs']) assert.ok(ids.includes(old as never), old)
  })

  it('lists exactly the six tabs, each once', () => {
    assert.deepEqual(WORKFLOW_TABS.map((tab) => tab.id).sort(), ['approvals', 'automations', 'history', 'runs', 'system', 'workflows'])
    assert.deepEqual([...CENTRAL_TAB_IDS].sort(), ['approvals', 'automations', 'history', 'runs', 'system', 'workflows'])
  })
})

describe('the addresses of the page', () => {
  it('writes the module and the tab, and nothing else', () => {
    assert.equal(workflowHref(null), '/platform-services/workflow')
    assert.equal(workflowHref('hrms'), '/platform-services/workflow?module=hrms')
    assert.equal(workflowHref('crm', 'runs'), '/platform-services/workflow?module=crm&tab=runs')
    assert.equal(workflowHref(null, 'approvals'), '/platform-services/workflow?tab=approvals')
    assert.equal(workflowHref('hrms', 'history'), '/platform-services/workflow?module=hrms&tab=history')
    assert.equal(workflowHref(null, 'system'), '/platform-services/workflow?tab=system')
  })

  it('sends the two retired addresses to the Automations tab of Sales & Marketing', () => {
    assert.equal(AUTOMATIONS_HREF, '/platform-services/workflow?module=crm&tab=automations')
  })
})
