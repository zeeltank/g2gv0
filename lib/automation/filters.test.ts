import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { patchListQuery, readListQuery, writeListQuery } from '@/components/shared/scaffolds/list-query'
import {
  applyHistoryChange, applyWorkflowChange, HISTORY_LIST_CONFIG, historyFiltersFromQuery, historyFiltersToPatch, isFilteredHistory, isFilteredView, needsClientFilter,
  NO_HISTORY_FILTERS, NO_WORKFLOW_FILTERS, OUTCOME_STATUSES, rangeFrom, statusesFor, toAutomationFilters, toRunFilters, WORKFLOW_LIST_CONFIG, workflowFiltersFromQuery,
  workflowFiltersToPatch, type WorkflowFilters,
} from './filters'

const read = (search: string) => workflowFiltersFromQuery(readListQuery(new URLSearchParams(search), WORKFLOW_LIST_CONFIG))

/** What the address becomes when a change is made to the filters it describes, as the screen does it (useListQuery: read, patch, write). */
function change(search: string, patch: Partial<WorkflowFilters>): string {
  const base = new URLSearchParams(search)
  const current = readListQuery(base, WORKFLOW_LIST_CONFIG)

  return writeListQuery(base, patchListQuery(current, workflowFiltersToPatch(patch), WORKFLOW_LIST_CONFIG), WORKFLOW_LIST_CONFIG).toString()
}

describe('the Workflows filters in the address', () => {
  it('reads an empty address as "everything"', () => {
    assert.deepEqual(read(''), NO_WORKFLOW_FILTERS)
    assert.deepEqual(read('module=crm&tab=workflows'), NO_WORKFLOW_FILTERS, 'the page\'s own parameters are not filters')
  })

  it('reads every filter the address names, including the "Only mine" switch as mine=1', () => {
    assert.deepEqual(read('status=paused&scope=department&trigger=schedule&mine=1&q=weekly&area=lms'), {
      q: 'weekly', status: 'paused', scope: 'department', trigger: 'schedule', area: 'lms', mine: true,
    })
    assert.equal(read('status=attention').status, 'attention')
  })

  it('falls back to the default for a value that is not one of the choices, instead of passing it to the screen or the server', () => {
    assert.deepEqual(read('status=bogus&scope=galaxy&trigger=never&mine=yes'), NO_WORKFLOW_FILTERS)
  })

  it('writes a changed filter and keeps the page\'s own parameters (module, tab) exactly as they were', () => {
    assert.equal(change('module=crm&tab=workflows', { status: 'paused' }), 'module=crm&tab=workflows&status=paused')
    assert.equal(change('module=crm&tab=workflows', { mine: true }), 'module=crm&tab=workflows&mine=1')
    assert.equal(change('module=crm', { q: '  weekly  ' }), 'module=crm&q=weekly', 'the search is trimmed')
  })

  it('leaves a value that equals its default out of the address, so the default view has a clean address', () => {
    assert.equal(change('module=crm&status=paused&mine=1', { status: 'all', mine: false }), 'module=crm')
    assert.equal(change('status=paused', { status: 'all' }), '')
  })

  it('goes back to the first page when a filter changes, and the filters survive a round trip through the address', () => {
    const search = change('', { status: 'draft', scope: 'role', trigger: 'event', area: 'hrms', mine: true, q: 'new hire' })
    assert.deepEqual(read(search), { q: 'new hire', status: 'draft', scope: 'role', trigger: 'event', area: 'hrms', mine: true })
  })
})

describe('the same changes made to filters held in a component (the embedded panel)', () => {
  it('cleans a change the way an address would', () => {
    assert.deepEqual(applyWorkflowChange(NO_WORKFLOW_FILTERS, { q: '  hello ', status: 'paused' }), { ...NO_WORKFLOW_FILTERS, q: 'hello', status: 'paused' })
    assert.equal(applyWorkflowChange(NO_WORKFLOW_FILTERS, { status: 'nonsense' as never }).status, 'all')
    assert.equal(applyWorkflowChange(NO_WORKFLOW_FILTERS, { scope: 'galaxy' as never }).scope, 'all')
    assert.equal(applyWorkflowChange(NO_WORKFLOW_FILTERS, { area: '  ' }).area, 'all')
  })
})

describe('is this a narrowed view', () => {
  it('is not for the defaults, and is for each filter on its own', () => {
    assert.equal(isFilteredView(NO_WORKFLOW_FILTERS), false)
    for (const patch of [{ q: 'a' }, { status: 'paused' }, { scope: 'role' }, { trigger: 'manual' }, { mine: true }, { area: 'lms' }] as Array<Partial<WorkflowFilters>>) {
      assert.equal(isFilteredView({ ...NO_WORKFLOW_FILTERS, ...patch }), true, JSON.stringify(patch))
    }
  })

  it('does not count the area on a screen that fixes the module, because nobody can change it there', () => {
    assert.equal(isFilteredView({ ...NO_WORKFLOW_FILTERS, area: 'lms' }, { moduleFixed: true }), false)
    assert.equal(isFilteredView({ ...NO_WORKFLOW_FILTERS, mine: true }, { moduleFixed: true }), true)
  })
})

describe('what the Workflows list asks the server', () => {
  it('asks for nothing but the page when no filter is on, and the fixed module when there is one', () => {
    assert.deepEqual(toAutomationFilters(NO_WORKFLOW_FILTERS, null, 1, 25), { page: 1, limit: 25 })
    assert.deepEqual(toAutomationFilters(NO_WORKFLOW_FILTERS, 'lms', 2, 25), { page: 2, limit: 25, module: 'lms' })
  })

  it('sends each filter under the name the server knows it by', () => {
    assert.deepEqual(
      toAutomationFilters({ q: ' weekly ', status: 'paused', scope: 'department', trigger: 'schedule', area: 'all', mine: true }, null, 1, 25),
      { page: 1, limit: 25, status: 'paused', scope: 'department', trigger: 'schedule', q: 'weekly', mine: 1 },
    )
  })

  it('lets the area box choose the module on the central screen, and never overrides a fixed module', () => {
    assert.equal(toAutomationFilters({ ...NO_WORKFLOW_FILTERS, area: 'hrms' }, null, 1, 25).module, 'hrms')
    assert.equal(toAutomationFilters({ ...NO_WORKFLOW_FILTERS, area: 'hrms' }, 'lms', 1, 25).module, 'lms')
  })

  it('sends no status for "Needs attention", which is not a status, and says the rows must be filtered here', () => {
    const filters = { ...NO_WORKFLOW_FILTERS, status: 'attention' as const }
    assert.equal(toAutomationFilters(filters, null, 1, 100).status, undefined)
    assert.equal(needsClientFilter(filters), true)
    assert.equal(needsClientFilter({ ...NO_WORKFLOW_FILTERS, status: 'paused' }), false)
  })
})

describe('the Run history filters', () => {
  const readHistory = (search: string) => historyFiltersFromQuery(readListQuery(new URLSearchParams(search), HISTORY_LIST_CONFIG))

  it('reads defaults, and each filter the address names', () => {
    assert.deepEqual(readHistory(''), NO_HISTORY_FILTERS)
    assert.deepEqual(readHistory('outcome=attention&workflow=12&range=7d'), { outcome: 'attention', workflow: 12, range: '7d' })
  })

  it('refuses a workflow that is not a whole positive number, and a choice that does not exist', () => {
    assert.equal(readHistory('workflow=abc').workflow, null)
    assert.equal(readHistory('workflow=0').workflow, null)
    assert.equal(readHistory('workflow=-3').workflow, null)
    assert.equal(readHistory('workflow=12abc').workflow, null)
    assert.deepEqual(readHistory('outcome=nope&range=forever'), NO_HISTORY_FILTERS)
  })

  it('writes a change into the address and takes it out again when it goes back to the default', () => {
    const base = new URLSearchParams('module=crm&tab=history')
    const config = HISTORY_LIST_CONFIG
    const once = writeListQuery(base, patchListQuery(readListQuery(base, config), historyFiltersToPatch({ outcome: 'done', workflow: 7 }), config), config)
    assert.equal(once.toString(), 'module=crm&tab=history&outcome=done&workflow=7')
    const again = writeListQuery(once, patchListQuery(readListQuery(once, config), historyFiltersToPatch({ outcome: 'all', workflow: null }), config), config)
    assert.equal(again.toString(), 'module=crm&tab=history')
  })

  it('cleans a change made to filters held in a component', () => {
    assert.deepEqual(applyHistoryChange(NO_HISTORY_FILTERS, { outcome: 'done', workflow: 4 }), { outcome: 'done', workflow: 4, range: 'any' })
    assert.equal(applyHistoryChange(NO_HISTORY_FILTERS, { workflow: -1 }).workflow, null)
    assert.equal(applyHistoryChange(NO_HISTORY_FILTERS, { range: 'forever' as never }).range, 'any')
  })

  it('knows when the view is narrowed', () => {
    assert.equal(isFilteredHistory(NO_HISTORY_FILTERS), false)
    assert.equal(isFilteredHistory({ ...NO_HISTORY_FILTERS, range: 'today' }), true)
    assert.equal(isFilteredHistory({ ...NO_HISTORY_FILTERS, workflow: 3 }), true)
    assert.equal(isFilteredHistory({ ...NO_HISTORY_FILTERS, outcome: 'skipped' }), true)
  })
})

describe('what Run history asks the server', () => {
  it('maps each chip to its run statuses: "Needs attention" is failed and missed, "Running and waiting" is three', () => {
    assert.deepEqual(statusesFor('all'), null)
    assert.deepEqual(statusesFor('attention'), ['failed', 'missed'])
    assert.deepEqual(statusesFor('active'), ['queued', 'running', 'waiting'])
    assert.deepEqual(statusesFor('done'), ['succeeded'])
    assert.deepEqual(statusesFor('skipped'), ['skipped'])
    assert.equal(OUTCOME_STATUSES.all.length, 0)
  })

  it('does not drop a status: every run status except "cancelled" belongs to a chip, and cancelled is reached through "All"', () => {
    const covered = new Set(Object.values(OUTCOME_STATUSES).flat())
    for (const status of ['queued', 'running', 'waiting', 'succeeded', 'failed', 'skipped', 'missed'] as const) assert.ok(covered.has(status), status)
    assert.equal(covered.has('cancelled'), false)
  })

  it('writes one call per status with the workflow and the start of the range', () => {
    assert.deepEqual(toRunFilters(NO_HISTORY_FILTERS, undefined, undefined, 1, 25), { page: 1, limit: 25 })
    assert.deepEqual(
      toRunFilters({ outcome: 'attention', workflow: 9, range: 'today' }, 'failed', '2026-12-17T18:30:00Z', 2, 25),
      { page: 2, limit: 25, status: 'failed', automation_id: 9, from: '2026-12-17T18:30:00Z' },
    )
  })

  it("asks the server for a module's own runs with `module`, and for no module when none is given", () => {
    assert.deepEqual(toRunFilters(NO_HISTORY_FILTERS, undefined, undefined, 1, 25, 'lms'), { page: 1, limit: 25, module: 'lms' })
    assert.deepEqual(toRunFilters(NO_HISTORY_FILTERS, 'failed', undefined, 3, 25, undefined), { page: 3, limit: 25, status: 'failed' })
    assert.deepEqual(toRunFilters({ outcome: 'all', workflow: 4, range: 'any' }, undefined, undefined, 1, 25), { page: 1, limit: 25, automation_id: 4 })
  })

  it('starts "Today" at the organisation\'s midnight, which in India is the evening before in UTC, and "Any time" at nothing', () => {
    const now = new Date('2026-12-18T10:30:00Z')
    assert.equal(rangeFrom('any', 'Asia/Kolkata', now), undefined)
    assert.equal(rangeFrom('today', 'Asia/Kolkata', now), '2026-12-17T18:30:00Z')
    assert.equal(rangeFrom('7d', 'Asia/Kolkata', now), '2026-12-11T18:30:00Z', 'today and the six days before it')
    assert.equal(rangeFrom('30d', 'Asia/Kolkata', now), '2026-11-18T18:30:00Z')
    assert.equal(rangeFrom('today', 'America/New_York', now), '2026-12-18T05:00:00Z')
  })
})
