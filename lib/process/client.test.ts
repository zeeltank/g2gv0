import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { w } from '../scaffolds/dom-test-kit'
import {
  cancelRun, claimStep, completeStep, createGroup, createProcess, deleteProcess, fetchCatalog, fetchProcess, fetchProcesses, fetchQueue, fetchRun, fetchRuns, fetchVersions,
  previewImport, processParams, publishProcess, reassignStep, restoreVersion, saveDetails, saveGraph, skipStep, startRun,
} from './client'
import { STALE_SENTENCE, isDenied, isGone, isStale, staleMessage } from './errors'
import { detail } from './fixtures'
import { readCatalog, readDetail, readPreview, readRun, readVersion } from './read'

/**
 * The client in a fake browser with a fake `fetch`: what each call asks the server (the method, the path under /platform, the query and the body), and how a half-formed answer is read.
 * The test never builds an address with a login in it: the transport sends the token in a header, and this file only records what was asked.
 */

interface Asked {
  method: string
  path: string
  query: URLSearchParams
  body: Record<string, unknown> | undefined
}

let asked: Asked[] = []
let answer: (call: Asked) => { status?: number; message?: string; data?: unknown; errors?: unknown } = () => ({ data: {} })
const original = globalThis.fetch

beforeEach(() => {
  asked = []
  answer = () => ({ data: {} })
  w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 1, user_id: 5 }))
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Asked = { method: init?.method ?? 'GET', path: url.pathname.slice(url.pathname.indexOf('/platform') + '/platform'.length), query: url.searchParams, body: init?.body ? JSON.parse(init.body) : undefined }
    asked.push(call)
    const out = answer(call)
    const status = out.status ?? 200

    return new Response(JSON.stringify(status >= 400 ? { success: false, message: out.message ?? 'Failed', data: null, errors: out.errors ?? null } : { success: true, message: 'ok', data: out.data }), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
})

afterEach(() => {
  globalThis.fetch = original
})

describe('the list of processes', () => {
  it('asks for only what is set, and leaves page 1 and empty text out', () => {
    assert.deepEqual(processParams({ scope: 'module', module: 'hrms', q: '  onboard ', page: 1, limit: 25 }), { scope: 'module', module: 'hrms', submodule: undefined, department: undefined, group: undefined, status: undefined, q: 'onboard', templates: undefined, page: undefined, limit: 25 })
    assert.equal(processParams({ q: '   ' }).q, undefined)
    assert.equal(processParams({ page: 3, templates: true }).page, 3)
    assert.equal(processParams({ templates: true }).templates, 1)
  })

  it('goes to /process-builder/processes with the query, and reads a page of summaries', async () => {
    answer = () => ({ data: { rows: [{ id: '7', name: 'Exit', status: 'published', can: { edit: 1 }, step_count: '4' }], total: 41, page: 2, per_page: 25, has_more: true } })
    const page = await fetchProcesses({ scope: 'department', department: 12, group: 'u_a', status: 'draft', page: 2, limit: 25 })

    assert.deepEqual([asked[0].method, asked[0].path], ['GET', '/process-builder/processes'])
    assert.equal(asked[0].query.toString(), 'scope=department&department=12&group=u_a&status=draft&page=2&limit=25')
    assert.deepEqual([page.total, page.page, page.has_more], [41, 2, true])
    assert.deepEqual([page.rows[0].id, page.rows[0].status, page.rows[0].step_count, page.rows[0].can.edit, page.rows[0].can.delete], [7, 'active', 4, true, false])
  })

  it('reads an answer that is a bare list as one page', async () => {
    answer = () => ({ data: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }] })

    assert.deepEqual((await fetchProcesses()).rows.map((row) => row.name), ['A', 'B'])
  })
})

describe('one process', () => {
  it('reads a detail whose config is JSON text and whose lists are missing, without failing', async () => {
    answer = () => ({ data: { id: 3, name: 'X', etag: 'abc', steps: [{ node_key: 'a', step_type: 'task', title: 'A', config: '{"evidence":{"kind":"note"}}', sla_value: '2', sla_unit: 'days', assignee_type: 'nonsense' }] } })
    const one = await fetchProcess(3)

    assert.deepEqual([asked[0].method, asked[0].path], ['GET', '/process-builder/processes/3'])
    assert.deepEqual(one.edges, [])
    assert.deepEqual(one.validation, [])
    assert.deepEqual(one.steps[0].config, { evidence: { kind: 'note' } })
    assert.deepEqual([one.steps[0].sla_value, one.steps[0].assignee_type], [2, 'nonsense'], 'a way of naming a person that is not known is kept, not cleared')
    assert.equal(one.etag, 'abc')
  })

  it('creates with the contract\'s body and reads the detail back', async () => {
    answer = () => ({ data: { id: 11, name: 'New' } })
    const made = await createProcess({ name: 'New', scope_type: 'module', module_key: 'crm', submodule_key: 'crm/support', group_key: 'u_x', from: { kind: 'template', key: 'hr-onboarding' } })

    assert.deepEqual([asked[0].method, asked[0].path], ['POST', '/process-builder/processes'])
    assert.deepEqual(asked[0].body, { name: 'New', scope_type: 'module', module_key: 'crm', submodule_key: 'crm/support', group_key: 'u_x', from: { kind: 'template', key: 'hr-onboarding' } })
    assert.equal(made.id, 11)
  })

  it('saves the steps and edges with the etag it was opened with', async () => {
    answer = () => ({ data: { etag: 'etag-2', validation: [{ code: 'no_assignee', node_key: 'a', message: 'Step 1 has nobody.' }] } })
    const result = await saveGraph(5, { steps: [], edges: [] }, 'etag-1')

    assert.deepEqual([asked[0].method, asked[0].path], ['PUT', '/process-builder/processes/5/graph'])
    assert.deepEqual(asked[0].body, { steps: [], edges: [], etag: 'etag-1' })
    assert.equal(result.etag, 'etag-2')
    assert.deepEqual(result.validation.map((p) => p.code), ['no_assignee'])
    assert.equal(result.detail, null)
  })

  it('takes a full detail as the answer to a save, too', async () => {
    answer = () => ({ data: detail({ etag: 'etag-9' }) })

    assert.equal((await saveGraph(1, { steps: [], edges: [] }, 'etag-1')).detail?.etag, 'etag-9')
  })

  it('saves its details with the etag', async () => {
    await saveDetails(5, { name: 'Renamed', group_key: null }, 'etag-1')

    assert.deepEqual([asked[0].method, asked[0].path, asked[0].body], ['PUT', '/process-builder/processes/5', { name: 'Renamed', group_key: null, etag: 'etag-1' }])
  })

  it('a save that lost the race is a 409 the screens can tell apart, in the server\'s own words', async () => {
    answer = () => ({ status: 409, message: STALE_SENTENCE })
    const failure = await saveGraph(5, { steps: [], edges: [] }, 'old').catch((cause: unknown) => cause)

    assert.equal(isStale(failure), true)
    assert.equal(isDenied(failure), false)
    assert.equal(staleMessage(failure), STALE_SENTENCE)
  })

  it('tells a refusal for lack of a right from a missing process', async () => {
    answer = () => ({ status: 403, message: 'No.' })
    assert.equal(isDenied(await fetchProcess(1).catch((cause: unknown) => cause)), true)
    answer = () => ({ status: 404, message: 'No such process.' })
    assert.equal(isGone(await fetchProcess(1).catch((cause: unknown) => cause)), true)
  })

  it('falls back to the contract\'s sentence when a 409 comes without one', async () => {
    answer = () => ({ status: 409, message: '' })

    assert.equal(staleMessage(await saveGraph(1, { steps: [], edges: [] }, 'x').catch((cause: unknown) => cause)), STALE_SENTENCE)
    assert.equal(staleMessage(new Error('x')), STALE_SENTENCE)
  })

  it('publishes, restores, deletes and creates a group', async () => {
    answer = () => ({ data: { current_version: 3, status: 'active' } })
    assert.deepEqual(await publishProcess(5), { current_version: 3, status: 'active', validation: [] })
    assert.deepEqual([asked[0].method, asked[0].path], ['POST', '/process-builder/processes/5/publish'])

    await restoreVersion(5, 2)
    assert.deepEqual([asked[1].method, asked[1].path], ['POST', '/process-builder/processes/5/versions/2/restore'])

    answer = () => ({ data: { archived: true } })
    assert.deepEqual(await deleteProcess(5), { archived: true })
    assert.deepEqual([asked[2].method, asked[2].path], ['DELETE', '/process-builder/processes/5'])

    answer = () => ({ data: { id: 8, group_key: 'u_vendor_checks', label: 'Vendor checks', module_key: null } })
    const group = await createGroup({ label: 'Vendor checks' })
    assert.deepEqual(asked[3].body, { label: 'Vendor checks' })
    assert.deepEqual([group.key, group.is_custom], ['u_vendor_checks', true])
  })

  it('reads the versions newest first, with the steps of each, from a list or from {versions}', async () => {
    const one = (version: number) => ({ version, created_by_name: 'Priya', snapshot: { name: 'N', steps: [{ node_key: 'a', step_type: 'task', title: `v${version}` }], edges: [] } })
    answer = () => ({ data: { versions: [one(1), one(3), one(2)] } })
    const versions = await fetchVersions(5)

    assert.deepEqual(versions.map((v) => v.version), [3, 2, 1])
    assert.equal(versions[0].steps[0].title, 'v3')
    assert.equal(versions[0].name, 'N')
    answer = () => ({ data: [one(1)] })
    assert.equal((await fetchVersions(5)).length, 1)
  })
})

describe('the catalogue', () => {
  it('reads modules with sub-modules, departments, groups and templates, and fills in what is missing', async () => {
    answer = () => ({
      data: {
        modules: [{ module_key: 'crm/support', name: 'Support', children: [{ submodule_key: 'crm/support/tickets', name: 'Tickets' }], can: { view: true, add: false } }, { key: '', label: 'dropped' }],
        departments: [{ department_id: 4, department_name: 'HR' }, { id: 0, name: 'dropped' }],
        groups: [{ group_key: 'u_a', label: 'A' }, { key: 'onboarding', label: 'Onboarding', is_custom: false }],
        templates: [{ template_key: 't', name: 'T', steps: [{ title: 'Start', step_type: 'start' }, { title: 'Do', step_type: 'task', actor: 'HR' }, { title: 'End', step_type: 'end' }] }],
      },
    })
    const found = await fetchCatalog()

    assert.equal(asked[0].path, '/process-builder/catalog')
    assert.deepEqual(found.modules.map((m) => [m.key, m.label, m.submodules.map((s) => s.key)]), [['crm/support', 'Support', ['crm/support/tickets']]])
    assert.deepEqual([found.modules[0].can.add, found.modules[0].can.view], [false, true])
    assert.deepEqual(found.departments, [{ id: 4, name: 'HR', process_count: null }])
    assert.deepEqual(found.groups.map((g) => [g.key, g.is_custom]), [['u_a', true], ['onboarding', false]])
    assert.deepEqual(found.templates[0].steps.map((s) => s.title), ['Do'], 'the template\'s Start and End are not steps a person sees')
    assert.equal(found.templates[0].step_count, 1)
  })

  it('reads the whole organisation and a department from where the server really puts them: organization {process_count, can} and department_can', () => {
    const none = { view: true, add: false, edit: false, delete: false }
    const real = {
      organization: { label: 'Whole organisation', process_count: 5, can: none },
      department_can: none,
      modules: [{ key: 'hrit-solutions', label: 'HRIT Management', process_count: 2, can: { view: true, add: true, edit: true, delete: false }, submodules: [] }],
      departments: [{ id: 4, name: 'HR', process_count: 1 }],
    }
    const found = readCatalog(real)

    assert.equal(found.organization_process_count, 5, 'the count beside "Whole organisation"')
    assert.deepEqual([found.organization_can.add, found.department_can.add], [false, false])
    assert.equal(found.can_add, true, 'one module allows it')
    assert.equal(readCatalog({ ...real, modules: [{ ...real.modules[0], can: none }] }).can_add, false, 'no place allows it: a view-only person')
    assert.equal(readCatalog({ ...real, organization: { ...real.organization, can: { ...none, add: true } }, modules: [{ ...real.modules[0], can: none }] }).can_add, true, 'the whole organisation alone is enough')
  })

  it('reads nothing as an empty catalogue that asks the server about rights', () => {
    const empty = readCatalog(null)

    assert.deepEqual([empty.modules, empty.departments, empty.groups, empty.templates], [[], [], [], []])
    assert.equal(empty.can_add, true)
    assert.equal(readCatalog({ modules: [{ key: 'm', label: 'M' }] }).modules[0].can.add, true, 'a module with no rights stated is not hidden')
  })
})

describe('import', () => {
  it('asks the server to read the text and keeps the line number and the sentence of every line it could not read', async () => {
    answer = () => ({ data: { steps: [{ title: 'Raise the request', step_type: 'task', actor_hint: 'IT' }, { title: 'Sign off', step_type: 'approval' }], edges: [], issues: [{ line: 7, text: 'see the form', message: 'Start a step with a number or a dash.' }, { line_number: 9, reason: 'This line is empty.' }] } })
    const preview = await previewImport('1. Raise the request (IT)\n2. [approval] Sign off', { scope_type: 'module' })

    assert.deepEqual([asked[0].method, asked[0].path], ['POST', '/process-builder/import-preview'])
    assert.deepEqual(asked[0].body, { source_text: '1. Raise the request (IT)\n2. [approval] Sign off', scope_type: 'module' })
    assert.deepEqual(preview.steps.map((s) => [s.title, s.step_type, s.actor_hint]), [['Raise the request', 'task', 'IT'], ['Sign off', 'approval', null]])
    assert.deepEqual(preview.issues, [{ line: 7, text: 'see the form', message: 'Start a step with a number or a dash.', severity: 'problem' }, { line: 9, text: null, message: 'This line is empty.', severity: 'problem' }])
    assert.deepEqual(readPreview(undefined), { steps: [], issues: [] })
    assert.equal(readPreview({ steps: [{ title: 'Collect the documents', step_type: 'task', config: { actor_hint: 'HR' } }] }).steps[0].actor_hint, 'HR', 'the hint of a pasted step, as the server stores it, is shown beside the step')
  })

  it('does not say the line number twice: the "Line 3: " the server puts in front of a sentence is taken off the sentence the screen shows after the number', () => {
    const preview = readPreview({ issues: [{ line: 2, text: 'Some words', message: 'Line 2: I could not read this as a step.' }, { line: 3, text: null, message: 'line 3:  Check this.' }, { line: 4, text: null, message: 'Line 4:' }, { line: 5, text: null, message: 'See line 5: it is odd.' }] })

    assert.deepEqual(preview.issues.map((issue) => issue.message), ['I could not read this as a step.', 'Check this.', 'This line could not be read.', 'See line 5: it is odd.'], 'only a number at the very start goes; a blank sentence gets the plain one; a mention in the middle stays')
  })
})

describe('runs', () => {
  it('starts a run with the key that makes it idempotent, and drops what the person left blank', async () => {
    answer = () => ({ data: { run_id: 90 } })
    const id = await startRun(5, { subject_label: '  Asha Verma joins  ', name: '', idempotency_key: 'k-1' })

    assert.equal(id, 90)
    assert.deepEqual([asked[0].method, asked[0].path, asked[0].body], ['POST', '/process-builder/processes/5/runs', { idempotency_key: 'k-1', subject_label: 'Asha Verma joins' }])
    answer = () => ({ data: { run: { id: 91 } } })
    assert.equal(await startRun(5, { idempotency_key: 'k-2' }), 91)
  })

  it('completes, claims, skips, reassigns and cancels with the paths and bodies the contract gives', async () => {
    await completeStep(9, 'a b', { outcome: 'Approved', notes: ' done ', override_reason: '' })
    await claimStep(9, 's2')
    await skipStep(9, 's2', 'Not needed')
    await reassignStep(9, 's2', 14, 'On leave')
    await cancelRun(9, '')

    assert.deepEqual(asked.map((call) => [call.method, call.path, call.body]), [
      ['POST', '/process-builder/runs/9/steps/a%20b/complete', { outcome: 'Approved', notes: 'done' }],
      ['POST', '/process-builder/runs/9/steps/s2/claim', {}],
      ['POST', '/process-builder/runs/9/steps/s2/skip', { reason: 'Not needed' }],
      ['POST', '/process-builder/runs/9/steps/s2/reassign', { user_id: 14, reason: 'On leave' }],
      ['POST', '/process-builder/runs/9/cancel', {}],
    ])
  })

  it('reads a run: the state of each step, the task it holds and the snapshot', async () => {
    answer = () => ({
      data: {
        id: 9, status: 'running', progress: { done: '1', total: '3' }, started_by: '5',
        steps: [{ node_key: 'a', title: 'A', status: 'completed' }, { node_key: 'b', title: 'B', state: 'now', task: { id: 301, status: 'PENDING' }, attention: 'needs_person' }, { node_key: 'c', title: 'C', task: null }],
        definition: { steps: [{ node_key: 'a', step_type: 'task', title: 'A' }], edges: [{ source_node_key: 'a', target_node_key: 'b', label: ' Yes ' }] },
      },
    })
    const found = await fetchRun(9)

    assert.deepEqual(found.steps.map((s) => s.state), ['done', 'now', 'upcoming'])
    assert.deepEqual([found.steps[1].task, found.steps[1].attention, found.steps[2].task], [{ id: 301, status: 'PENDING' }, 'needs_person', null])
    assert.deepEqual([found.progress, found.started_by], [{ done: 1, total: 3 }, 5])
    assert.equal(found.definition.edges[0].label, ' Yes ')
    assert.equal(readRun(undefined).status, 'running')
  })

  it('lists the runs of one process and the steps waiting for a role', async () => {
    answer = (call) => ({ data: call.path.endsWith('/queue') ? [{ run_id: 3, node_key: 's2', step_title: 'Review', process_name: 'Exit', role_label: 'HR manager' }] : { rows: [{ id: 4, process_id: 5, process_name: 'Exit', status: 'completed' }], total: 1 } })
    const runs = await fetchRuns({ process_id: 5, status: 'running', page: 2, limit: 10 })
    const queue = await fetchQueue()

    assert.equal(asked[0].query.toString(), 'process_id=5&status=running&page=2&limit=10')
    assert.deepEqual([runs.rows[0].id, runs.rows[0].status], [4, 'completed'])
    assert.deepEqual(queue.map((item) => [item.run_id, item.step_title, item.role_label]), [[3, 'Review', 'HR manager']])
  })

  it('reads a detail with no fields at all', () => {
    assert.equal(readDetail({}).steps.length, 0)
  })

  it('reads whether there is something to publish, and takes an answer that does not say as "yes"', () => {
    assert.equal(readDetail({}).unpublished_changes, true, 'an older server does not send it')
    assert.equal(readDetail({ unpublished_changes: null }).unpublished_changes, true)
    assert.equal(readDetail({ unpublished_changes: true }).unpublished_changes, true)
    for (const no of [false, 0, '0']) assert.equal(readDetail({ unpublished_changes: no }).unpublished_changes, false, String(no))
    for (const yes of [1, '1']) assert.equal(readDetail({ unpublished_changes: yes }).unpublished_changes, true, String(yes))
  })

  it('carries what the server said about unpublished changes through a real fetch of the process', async () => {
    answer = () => ({ data: { ...detail({ id: 5 }), unpublished_changes: false } })
    assert.equal((await fetchProcess(5)).unpublished_changes, false)

    const { unpublished_changes: _left, ...older } = detail({ id: 5 })
    answer = () => ({ data: older })
    assert.equal((await fetchProcess(5)).unpublished_changes, true)
  })

  it('reads the server\'s own sentence about what a version changed, from the `summary` of its `changes`', () => {
    const wire = { version: 3, changes: { summary: '3 steps changed.', steps_added: [], steps_removed: [], steps_changed: [], connections_added: [], connections_removed: [] } }

    assert.equal(readVersion(wire).summary, '3 steps changed.')
    assert.equal(readVersion(wire).changes, null, 'an object is not a list of sentences, so the comparison is still made on screen')
  })

  it('has no sentence when the server sent none, or a list of sentences, or a blank', () => {
    assert.equal(readVersion({ version: 3 }).summary, null)
    assert.equal(readVersion({ version: 3, changes: ['Added Step 2'] }).summary, null)
    assert.deepEqual(readVersion({ version: 3, changes: ['Added Step 2'] }).changes, ['Added Step 2'])
    assert.equal(readVersion({ version: 3, changes: { summary: '   ' } }).summary, null)
    assert.equal(readVersion({ version: 3, changes: { summary: null } }).summary, null)
  })

  it('keeps a kind of step it does not know instead of turning it into a task, so a save does not rewrite what nobody touched', () => {
    const read = readDetail({ steps: [{ node_key: 'a', step_type: 'script_hook', title: 'Run it' }, { node_key: 'b', title: 'No kind written' }] })

    assert.deepEqual(read.steps.map((step) => step.step_type), ['script_hook', 'task'])
  })
})
