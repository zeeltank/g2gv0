/**
 * Fixtures for the Support Projects screen tests: the answers of the Support Projects routes, written in the shapes the producer sends (`SupportProjectPresenter`, `ProjectController::supportOptions`,
 * `SupportProjectTickets`, `ProjectController::implementations`), typed against `types/support-projects.ts` so a change to a wire type that a fixture no longer satisfies is a compile error and not
 * a green test. The people and organisations are the ones of the approved mock-up (the Future Varsity set-up as a Support Project for "Organisation A").
 *
 * Imported by tests only.
 */

import type {
  ImplementationsData,
  SupportProjectDetail,
  SupportProjectListItem,
  SupportProjectOptions,
  SupportProjectTicket,
  SupportProjectTicketOption,
} from '../../types/support-projects'

/** The signed-in person: Priya Shah, the support lead of the mock-up. */
export const ME = '28'

export const PEOPLE: SupportProjectOptions['users'] = [
  { id: '28', name: 'Priya Shah', department_id: '7' },
  { id: '31', name: 'Amit Rao', department_id: '7' },
  { id: '33', name: 'Neha Joshi', department_id: '7' },
  { id: '35', name: 'Sana Iyer', department_id: '7' },
  { id: '40', name: 'Karan Mehta', department_id: '8' },
  { id: '44', name: 'Meera Nair', department_id: null },
]

export function options(over: Partial<SupportProjectOptions> = {}): SupportProjectOptions {
  return {
    customers: [{ id: '14', name: 'Organisation A' }, { id: '15', name: 'Organisation B' }, { id: '16', name: 'Organisation C' }],
    customers_capped: false,
    main_projects: [
      { id: '7', code: 'PRJ-00007', name: 'G2G', status: 'IN PROGRESS', start: '2026-06-01', due: '2026-09-05' },
      { id: '9', code: 'PRJ-00009', name: 'K-12', status: 'IN PROGRESS', start: '2026-10-01', due: '2027-06-30' },
    ],
    departments: [{ id: '7', name: 'Customer Support', parent_id: null }, { id: '8', name: 'Customer Success', parent_id: null }],
    users: [...PEOPLE],
    statuses: ['PLANNING', 'IN PROGRESS', 'AT RISK', 'COMPLETED'],
    priorities: ['High', 'Medium', 'Low'],
    ...over,
  }
}

/** One line of the list. */
export function item(over: Partial<SupportProjectListItem> = {}): SupportProjectListItem {
  const id = String(over.id ?? '21')
  return {
    id,
    code: `SUP-${id.padStart(5, '0')}`,
    name: 'G2G – HRMS and Task Management Implementation',
    status: 'IN PROGRESS',
    project_kind: 'SUPPORT',
    customer: { id: '14', name: 'Organisation A' },
    crm_organization_id: '14',
    parent_project_id: '7',
    parent: { id: '7', name: 'G2G', code: 'PRJ-00007', start: '2026-06-01', due: '2026-09-05' },
    outside_parent_window: true,
    manager: { id: '28', name: 'Priya Shah' },
    sponsor: null,
    departments: [{ id: '7', name: 'Customer Support', primary: true }],
    start: '2026-12-01',
    due: '2027-03-31',
    start_date: '2026-12-01',
    due_date: '2027-03-31',
    progress: { percent: 18, done: 2, total: 11 },
    counts: { tasks: 11, overdue: 1, tickets_open: 2 },
    members_count: 4,
    archived_at: null,
    can: { edit: true },
    ...over,
  }
}

/** The five lines of the mock-up's list. */
export function mockList(): SupportProjectListItem[] {
  return [
    item({ id: '21' }),
    item({ id: '22', name: 'G2G – Task Management rollout', customer: { id: '15', name: 'Organisation B' }, progress: { percent: 93, done: 14, total: 15 }, counts: { tasks: 15, overdue: 0, tickets_open: 1 }, due: '2026-12-20', due_date: '2026-12-20' }),
    item({ id: '23', name: 'G2G – HRMS data migration', customer: { id: '16', name: 'Organisation C' }, manager: { id: '40', name: 'Karan Mehta' }, progress: { percent: 11, done: 2, total: 18 }, counts: { tasks: 18, overdue: 1, tickets_open: 0 }, due: '2027-02-28', due_date: '2027-02-28' }),
    item({ id: '24', name: 'K-12 – Campus onboarding', customer: { id: '17', name: 'Organisation D' }, parent: { id: '9', name: 'K-12', code: 'PRJ-00009', start: '2026-10-01', due: '2027-06-30' }, manager: { id: '35', name: 'Sana Iyer' }, progress: { percent: 42, done: 5, total: 12 }, counts: { tasks: 12, overdue: 0, tickets_open: 3 }, due: '2027-01-15', due_date: '2027-01-15' }),
    item({ id: '25', name: 'Payroll set-up', customer: { id: '18', name: 'Organisation E' }, parent: null, parent_project_id: null, manager: { id: '31', name: 'Amit Rao' }, progress: { percent: 0, done: 0, total: 6 }, counts: { tasks: 6, overdue: 0, tickets_open: 0 }, due: '2027-02-12', due_date: '2027-02-12' }),
  ]
}

/** `GET /support-projects/{id}`: the list line plus the team. */
export function detail(over: Partial<SupportProjectDetail> = {}): SupportProjectDetail {
  return {
    ...item(over),
    members: [{ id: '28', name: 'Priya Shah', role: 'MANAGER' }, { id: '31', name: 'Amit Rao', role: 'MEMBER' }, { id: '33', name: 'Neha Joshi', role: 'MEMBER' }],
    ...over,
  } as SupportProjectDetail
}

export function ticket(over: Partial<SupportProjectTicket> = {}): SupportProjectTicket {
  return {
    id: '41', ticket_no: 'TKT-0041', title: 'Branch switch says the delegate record is inconsistent', status: 'Open', priority: 'High',
    organization: { id: '14', name: 'Organisation A' }, owner: { id: '31', name: 'Amit Rao' }, has_task: true, task_id: '501', redacted: false, linked_at: '2026-12-11 10:00:00', ...over,
  }
}

export function ticketOption(over: Partial<SupportProjectTicketOption> = {}): SupportProjectTicketOption {
  return {
    id: '43', ticket_no: 'TKT-0043', title: 'Reporting lines do not show after import', status: 'Open', priority: 'Medium',
    organization: { id: '14', name: 'Organisation A' }, same_customer: true, linked_project: null, ...over,
  }
}

export function implementations(over: Partial<ImplementationsData> = {}): ImplementationsData {
  const list = [item({ id: '21' }), item({ id: '22', name: 'G2G – Task Management rollout', customer: { id: '15', name: 'Organisation B' }, progress: { percent: 93, done: 14, total: 15 }, counts: { tasks: 15, overdue: 0, tickets_open: 1 } })]
  return { project: { id: '7', code: 'PRJ-00007', name: 'G2G' }, summary: { total: 2, active: 2, late: 1 }, implementations: list, ...over }
}
