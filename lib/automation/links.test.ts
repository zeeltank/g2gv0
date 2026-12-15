import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { workflowHref, workflowTabRules, WORKFLOW_TABS } from '../platform/workflow-tabs'
import { HISTORY_TAB_ID, historyHref, withModuleHref } from './links'

const PATH = '/platform-services/workflow'

describe('the link to Run history', () => {
  it('goes to the History tab with the one workflow picked', () => {
    assert.equal(historyHref(PATH, new URLSearchParams(''), 7), `${PATH}?tab=history&workflow=7`)
  })

  it('keeps the module, so a module\'s screen stays that module\'s screen', () => {
    assert.equal(historyHref(PATH, new URLSearchParams('module=crm'), 7), `${PATH}?module=crm&tab=history&workflow=7`)
  })

  it('drops the filters of the tab it came from, which mean nothing on History', () => {
    const current = new URLSearchParams('module=hrms&tab=workflows&status=paused&scope=role&trigger=schedule&area=lms&mine=1&q=weekly&page=2')
    assert.equal(historyHref(PATH, current, 12), `${PATH}?module=hrms&tab=history&workflow=12`)
  })

  it('does not carry an earlier history filter along, so the workflow asked for is the one shown', () => {
    assert.equal(historyHref(PATH, new URLSearchParams('tab=history&outcome=done&workflow=3&range=7d'), 9), `${PATH}?tab=history&workflow=9`)
  })

  it('links to all workflows\' runs when no workflow is named', () => {
    assert.equal(historyHref(PATH, new URLSearchParams('module=lms&status=paused'), null), `${PATH}?module=lms&tab=history`)
  })

  it('keeps parameters it does not own', () => {
    assert.equal(historyHref(PATH, new URLSearchParams('foo=bar'), 1), `${PATH}?foo=bar&tab=history&workflow=1`)
  })

  it('lands on a tab the page really has: the id the link writes is one the page\'s own tab list registers, for the central view and for a module\'s view', () => {
    // The page's tab list (lib/platform/workflow-tabs.ts) is the other half of this link. A link to an id the list does not have would open the default tab instead.
    assert.ok(WORKFLOW_TABS.some((tab) => tab.id === HISTORY_TAB_ID), 'the list names a Run history tab with this id')
    for (const view of [null, 'lms', 'crm'] as const) assert.ok(workflowTabRules(view).ids.includes(HISTORY_TAB_ID as 'history'), `${view ?? 'the central view'} carries it`)
    assert.equal(historyHref('/platform-services/workflow', new URLSearchParams(), null), workflowHref(null, HISTORY_TAB_ID as 'history'), 'and both write the same address')
  })
})

describe('the link to a module view', () => {
  it('sets the module and keeps the tab and everything else', () => {
    assert.equal(withModuleHref(PATH, new URLSearchParams('tab=system-jobs'), 'hrms'), `${PATH}?tab=system-jobs&module=hrms`)
  })

  it('replaces a module that is already there', () => {
    assert.equal(withModuleHref(PATH, new URLSearchParams('module=crm&tab=system-jobs'), 'lms'), `${PATH}?module=lms&tab=system-jobs`)
  })
})
