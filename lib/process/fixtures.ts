/**
 * Test support: payloads shaped as CONTRACT section 5 writes them, for the pure tests and the screen tests. Imported only by tests; nothing here ships.
 * Keys are readable (`s1`, `start`, `end`) so a failing assertion names the step it is about.
 */

import type { Catalog, EdgeRow, ProcessDetail, ProcessSummary, Run, RunStep, StepRow } from './types'

export function stepRow(over: Partial<StepRow> & { node_key: string }): StepRow {
  return {
    step_type: 'task',
    title: over.node_key,
    description: null,
    assignee_type: 'role',
    assignee_value: 'hr_manager',
    assignee_label: null,
    sla_value: 3,
    sla_unit: 'days',
    linked_sop_id: null,
    linked_policy_id: null,
    linked_rule_id: null,
    is_required: true,
    config: {},
    position_x: 0,
    position_y: 0,
    order: 0,
    ...over,
  }
}

export function edgeRow(source: string, target: string, label: string | null = null, order = 0): EdgeRow {
  return { source_node_key: source, target_node_key: target, label, order }
}

/** Start, one task per title (keys s1, s2, ...), End, joined in a line. */
export function linearGraph(titles: string[]): { steps: StepRow[]; edges: EdgeRow[] } {
  const steps: StepRow[] = [
    stepRow({ node_key: 'start', step_type: 'start', title: 'Start', assignee_type: null, assignee_value: null, sla_value: null, sla_unit: null, order: 0 }),
    ...titles.map((title, index) => stepRow({ node_key: `s${index + 1}`, title, order: index + 1 })),
    stepRow({ node_key: 'end', step_type: 'end', title: 'End', assignee_type: null, assignee_value: null, sla_value: null, sla_unit: null, order: titles.length + 1 }),
  ]
  const edges = steps.slice(0, -1).map((step, index) => edgeRow(step.node_key, steps[index + 1].node_key, null, index))

  return { steps, edges }
}

export function summary(over: Partial<ProcessSummary> = {}): ProcessSummary {
  return {
    id: 1,
    name: 'Onboard a new joiner',
    code: null,
    description: null,
    scope_type: 'module',
    module_key: 'hrit-solutions',
    module_label: 'HRMS',
    submodule_key: 'hrit-solutions/recruitment',
    submodule_label: 'Recruitment',
    department_id: 0,
    department_name: null,
    group_key: 'onboarding',
    group_label: 'Onboarding',
    group_is_custom: false,
    status: 'draft',
    current_version: 0,
    is_template: false,
    start_policy: 'builders',
    step_count: 3,
    running_runs: 0,
    updated_at: '2026-12-14T06:00:00Z',
    updated_by_name: 'Priya Shah',
    can: { edit: true, delete: true, start: true, publish: true },
    ...over,
  }
}

export function detail(over: Partial<ProcessDetail> = {}, titles = ['Collect documents', 'Set up laptop', 'Welcome call']): ProcessDetail {
  // `unpublished_changes` is true unless a test says otherwise: it is what an older server's answer is read as, so most screens are tested in that case.
  return { ...summary(), ...linearGraph(titles), validation: [], unpublished_changes: true, etag: 'etag-1', ...over, step_count: over.step_count ?? titles.length }
}

export function catalog(over: Partial<Catalog> = {}): Catalog {
  const can = { view: true, add: true, edit: true, delete: true }

  return {
    modules: [
      { key: 'hrit-solutions', label: 'HRMS', process_count: 5, can, submodules: [{ key: 'hrit-solutions/recruitment', label: 'Recruitment', process_count: 3 }, { key: 'hrit-solutions/leave', label: 'Leave', process_count: 2 }] },
      { key: 'task-management', label: 'Task management', process_count: 1, can, submodules: [] },
      { key: 'crm', label: 'Sales and marketing', process_count: 0, can, submodules: [{ key: 'crm/support', label: 'Support', process_count: 0 }] },
    ],
    departments: [{ id: 12, name: 'People operations', process_count: 2 }, { id: 14, name: 'Finance', process_count: 0 }],
    groups: [
      { key: 'onboarding', label: 'Onboarding', module_key: null, is_custom: false },
      { key: 'offboarding', label: 'Offboarding', module_key: null, is_custom: false },
      { key: 'u_vendor_checks', label: 'Vendor checks', module_key: null, is_custom: true },
      { key: 'u_hr_only', label: 'HR only', module_key: 'hrit-solutions', is_custom: true },
    ],
    templates: [
      { key: 'hr-onboarding', name: 'New joiner onboarding', description: null, group_key: 'onboarding', module_key: 'hrit-solutions', step_count: 3, steps: [{ title: 'Collect documents', step_type: 'task', actor_hint: 'HR' }, { title: 'Set up a laptop', step_type: 'task', actor_hint: 'IT' }, { title: 'Approve the seat', step_type: 'approval', actor_hint: 'Facilities head' }] },
      { key: 'hr-exit', name: 'Exit interview', description: null, group_key: 'offboarding', module_key: 'hrit-solutions', step_count: 2, steps: [{ title: 'Schedule the interview', step_type: 'task', actor_hint: 'HR' }, { title: 'File the notes', step_type: 'task', actor_hint: 'HR' }] },
      { key: 'task-kickoff', name: 'Project kick-off', description: null, group_key: null, module_key: 'task-management', step_count: 2, steps: [{ title: 'Agree the scope', step_type: 'task', actor_hint: null }, { title: 'Sign off the plan', step_type: 'approval', actor_hint: null }] },
      { key: 'general-review', name: 'Yearly review', description: null, group_key: null, module_key: null, step_count: 2, steps: [{ title: 'Collect feedback', step_type: 'task', actor_hint: null }, { title: 'Write the summary', step_type: 'task', actor_hint: null }] },
    ],
    step_types: [],
    assignee_types: [{ key: 'role', label: 'Anyone with a role', options: [{ value: 'hr_manager', label: 'HR Manager' }, { value: 'auditor', label: 'Auditor' }] }],
    organization_process_count: 1,
    organization_can: { view: true, add: true, edit: true, delete: true },
    department_can: { view: true, add: true, edit: true, delete: true },
    can_add: true,
    ...over,
  }
}

export function runStep(over: Partial<RunStep> & { node_key: string }): RunStep {
  return {
    id: 1,
    title: over.node_key,
    step_type: 'task',
    state: 'upcoming',
    status: null,
    assignee_user_id: null,
    assignee_name: null,
    assignee_label: null,
    due_at: null,
    started_at: null,
    completed_at: null,
    completed_by_name: null,
    outcome: null,
    notes: null,
    task: null,
    attention: null,
    can: null,
    ...over,
  }
}

/** A run in step 2 of 4: the first step done, the second waiting on person 7, the third next, the fourth upcoming. */
export function run(over: Partial<Run> = {}): Run {
  const graph = linearGraph(['Collect documents', 'Set up laptop', 'Approve the seat', 'Welcome call'])

  return {
    id: 90,
    process_id: 1,
    process_name: 'Onboard a new joiner',
    process_version: 2,
    scope_type: 'module',
    module_key: 'hrit-solutions',
    department_id: 0,
    subject_type: null,
    subject_id: null,
    subject_label: 'Asha Verma joins on 4 Jan',
    name: null,
    status: 'running',
    progress: { done: 1, total: 4 },
    started_by: 5,
    started_by_name: 'Meera Joshi',
    started_at: '2026-12-14T06:00:00Z',
    completed_at: null,
    waiting_on: [{ node_key: 's2', title: 'Set up laptop', assignee_id: 7, assignee_name: 'Ravi Nair', due_at: '2026-12-19T06:00:00Z', task_id: 301 }],
    steps: [
      runStep({ id: 11, node_key: 's1', title: 'Collect documents', state: 'done', assignee_user_id: 6, assignee_name: 'Asha Rao', completed_at: '2026-12-15T06:00:00Z', completed_by_name: 'Asha Rao' }),
      runStep({ id: 12, node_key: 's2', title: 'Set up laptop', state: 'now', assignee_user_id: 7, assignee_name: 'Ravi Nair', due_at: '2026-12-19T06:00:00Z', task: { id: 301, status: 'PENDING' } }),
      runStep({ id: null, node_key: 's3', title: 'Approve the seat', step_type: 'approval', state: 'next' }),
      runStep({ id: null, node_key: 's4', title: 'Welcome call', state: 'upcoming' }),
    ],
    definition: graph,
    events: [],
    can: null,
    ...over,
  }
}
