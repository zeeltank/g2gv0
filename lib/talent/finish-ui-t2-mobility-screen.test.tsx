/**
 * THE MOBILITY SCREEN AFTER THE UI REWORK (25 Dec 2026, track T2): the real management centre in a fake browser, as HR, against a fake Laravel (only `fetch` is replaced).
 *
 *   - the job panel is CLOSED when the screen opens and stays closed (no auto-selected first job, no "Select a job..." text), opens on a click of a row, a board card or a timeline card, closes
 *     with its X and with Escape (but not when Escape is meant for a drawer in front of it), gives focus back to what opened it, and selecting never reads the list again;
 *   - the pencil in a row edits THAT row's job with nothing selected, and with another job's panel open; "Edit Job" and "Apply Internally" in the panel act on the panel's own job;
 *   - the filter row (round 2, 25 Dec 2026): the Center filter lists the organisation's centers (the center's name is the value), then the typed locations that match none, marked; it is
 *     disabled with the reason when there is nothing at all, and the screen still works where no query client is mounted;
 *   - Grade is under "More filters" and writes "G2 - Executive", the "What is Grade?" answer is one click away; "Clear filters" clears the status too;
 *   - a row of the Transfers tab opens a drawer with the person, the move, the dates, who recorded it, the approval chain (only when the server sent it), the remarks and what happened;
 *     its footer acts through the table's own handlers and reads again; a 404 and a refusal are said in the drawer; focus returns to the row;
 *   - `?action=create-job` opens the create form once and comes out of the address; an unknown key does nothing.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components come in through `require`, see lib/talent/my-test-kit.ts */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { cleanup, harness, waitFor } from '../screen-access/harness'
import { routerHarness } from '../signals/router-harness'
import { buttonNamed, callsTo, mobilityList, ok, pageText, refused, textOf, type Answerer } from './my-test-kit'

afterEach(cleanup)

const PATH = '/module/talent-management/mobility-and-succession'

const OVERVIEW = {
  kpis: { open_jobs: 0, applications: 0, in_review: 0, transfers_in_progress: 0, promotions_in_progress: 0, critical_roles: 0 },
  charts: { movement_summary: { transfers: 0, promotions: 0, lateral_moves: 0 }, succession_coverage: { ready_now: 0, ready_1_2_years: 0, ready_2_plus_years: 0, no_successor: 0 }, top_departments: [] },
}

const job = (id: number, title: string, over: Record<string, unknown> = {}) => ({
  id, job_id: `INT-2027-00${id}`, title, department_id: 11, department: 'Development', location: 'Surat Campus', grade: 'G2', job_type: 'Permanent',
  posted_on: '2026-12-10', deadline: '2027-01-31', hiring_manager_id: 3, hiring_manager_name: 'Meera Test', current_incumbent: null, vacancies: 1,
  relocation_required: 'No', description: 'Builds things.', status: 'Open', applications_count: 0, ...over,
})

const JOB_A = job(101, 'Platform Engineer')
const JOB_B = job(102, 'Data Analyst')

const FILTERS = {
  departments: [{ value: '11', label: 'Development' }],
  employees: [{ value: '28', label: 'Priya Nair' }],
  jobroles: [],
  locations: [{ value: 'Surat Campus', label: 'Surat Campus' }, { value: 'Old Annex', label: 'Old Annex' }],
  grades: [{ value: 'G1', label: 'G1' }, { value: 'G2', label: 'G2' }],
  job_types: [],
  grade_ladder: [{ grade: 'G1', designation: 'Trainee' }, { grade: 'G2', designation: 'Executive' }],
}

const person = { id: 7, name: 'Asha Rao', employee_no: 'E-7', initials: 'AR', department: 'Finance', designation: 'Senior accountant', image: null, email: null }

const transfer = (id: number, over: Record<string, unknown> = {}) => ({
  id, user_id: 7, from_department_id: 12, from_department: 'Accounts', to_department_id: 13, to_department: 'Finance', from_jobrole: 'Accountant', to_jobrole: 'Senior accountant',
  effective_date: '2027-01-15T00:00:00.000000Z', status: 'Pending', remarks: 'Moving to the finance team', employee: person,
  approval: { pending: true, step_name: 'HR review', approver_role: 'hr_manager', step: 1, of: 2 }, ...over,
})

const detailOf = (row: ReturnType<typeof transfer>, over: Record<string, unknown> = {}) => ({
  ...row,
  effective_date: '2027-01-15',
  created_by: 3, created_at: '2026-12-20T09:00:00+00:00', updated_at: '2026-12-20T09:00:00+00:00',
  from: { department_id: 12, department: 'Accounts', jobrole: 'Accountant' },
  to: { department_id: 13, department: 'Finance', jobrole: 'Senior accountant' },
  requested_by: { id: 3, name: 'Hema Test' },
  updated_by: null,
  events: [{ label: 'Transfer recorded', at: '2026-12-20T09:00:00+00:00', by: 'Hema Test' }],
  chain: [
    { step: 1, step_name: 'HR review', approver_role: 'hr_manager', approver_name: null, status: 'pending', decision: null, comment: null, decided_at: null },
    { step: 2, step_name: 'Final sign-off', approver_role: 'administrator', approver_name: null, status: 'waiting', decision: null, comment: 'Please confirm the budget first', decided_at: null },
  ],
  ...over,
})

interface World {
  jobs?: unknown[]
  transfers?: ReturnType<typeof transfer>[]
  centers?: unknown[]
  filters?: Record<string, unknown>
  /** The answer of GET /mobility/transfers/{id}; default: the detail of the row. */
  detail?: (call: Parameters<Answerer>[0], row: ReturnType<typeof transfer>) => ReturnType<Answerer>
  onDecide?: Answerer
  onUpdateTransfer?: Answerer
  /** The audit log: 'full' = the Audit right and the full tier (administrator, auditor), 'limited' = the right without the tier, absent = no right at all. */
  history?: 'full' | 'limited'
}

/** A Laravel stand-in for the management centre. */
function server(world: World = {}): Answerer {
  const jobs = world.jobs ?? [JOB_A, JOB_B]
  const transfers = world.transfers ?? []

  return (call) => {
    const key = `${call.method} ${call.path.replace(/^.*\/api/, '')}`
    if (key === 'GET /mobility/filters') return ok({ status: 1, message: 'Success', data: world.filters ?? FILTERS })
    if (key === 'GET /mobility/overview') return ok({ status: 1, message: 'Success', data: OVERVIEW })
    if (key === 'GET /mobility/jobs') return mobilityList(jobs)
    if (key === 'GET /mobility/transfers') return mobilityList(transfers)
    if (key === 'GET /org-locations') return ok({ status: 1, message: 'Success', data: world.centers ?? [] })
    if (world.history && call.method === 'GET' && call.path.endsWith('/ajax_platform_services_rights_g2g')) return ok({ status_code: 1, message: 'ok', data: { audit: true, modules: {} } })
    if (world.history && key === 'GET /audit/facets') return ok({ status: 1, message: 'Success', data: { can_export: world.history === 'full' } })
    if (world.history && key === 'GET /audit/history') return ok({ status: 1, message: 'Success', data: { entries: [] } })

    const putJob = call.method === 'PUT' ? /\/mobility\/jobs\/(\d+)$/.exec(call.path) : null
    if (putJob) {
      const found = (jobs as Array<{ id: number }>).find((candidate) => candidate.id === Number(putJob[1]))
      return ok({ status: 1, message: 'Job posting updated', data: { ...found, ...call.body, id: Number(putJob[1]), vacancies: 17 } })
    }
    if (key === 'POST /mobility/applications') return ok({ status: 1, message: 'Applied', data: { id: 1, ...call.body } })

    const decision = call.method === 'POST' ? /\/mobility\/transfers\/(\d+)\/completion-decision$/.exec(call.path) : null
    if (decision) return world.onDecide?.(call) ?? ok({ status: 1, message: 'Step 1 of 2 decided.', data: {} })
    const one = /\/mobility\/transfers\/(\d+)$/.exec(call.path)
    if (one && call.method === 'GET') {
      const row = transfers.find((candidate) => candidate.id === Number(one[1]))
      if (!row) return refused(404, 'Transfer record not found')
      return world.detail?.(call, row) ?? ok({ status: 1, message: 'Success', data: detailOf(row) })
    }
    if (one && call.method === 'PUT') return world.onUpdateTransfer?.(call) ?? ok({ status: 1, message: 'Transfer updated successfully', data: {} })
    if (call.method === 'GET' && call.path.includes('/mobility/')) return mobilityList([])

    return null
  }
}

interface MountOptions {
  role?: string
  /** The query part of the address the screen opens on. */
  search?: string
  /** False: no QueryClientProvider above the screen (the way the older tests of this screen mount it). */
  query?: boolean
}

async function mountCentre(answer: Answerer, options: MountOptions = {}) {
  const t = await harness({ pathname: PATH, session: { token: 'test-token', sub_institute_id: 6, user_id: 28, user_profile_id: 5 }, delegate: answer })
  const router = await routerHarness(options.search ?? '', PATH)
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { MobilityCenter } = require('../../components/domain/talent/mobility-succession/mobility-center') as typeof import('../../components/domain/talent/mobility-succession/mobility-center')
  const user = { id: '28', email: 'person@example.test', name: 'Test Person', role: options.role ?? 'hr_manager' }
  const screen = t.k.h(AuthContext.Provider, { value: { user } as never }, t.k.h(MobilityCenter, null))

  await t.k.render(router.wrap(options.query === false ? screen : t.k.h(QueryClientProvider, { client: t.client }, screen)))
  await waitFor(t.k, () => pageText(t).includes('Internal Mobility & Succession Center') && callsTo(t, 'GET', '/mobility/filters').length > 0, 'the management centre and its filters', 80)
  await waitFor(t.k, () => callsTo(t, 'GET', '/mobility/jobs').length > 0, 'the jobs list', 80)
  await t.k.tick(30)

  return Object.assign(t, { screenRouter: router })
}

type Centre = Awaited<ReturnType<typeof mountCentre>>

const rowOf = (t: Centre, text: string) => t.k.all('tbody tr').find((row) => textOf(row).includes(text)) as HTMLElement | undefined
const panel = (t: Centre) => t.k.one('[role="region"][aria-label$=" details"]')
const dialogText = (t: Centre) => textOf(t.k.one('[role="dialog"]'))
const jobsCalls = (t: Centre) => callsTo(t, 'GET', '/mobility/jobs')

async function openPanelOn(t: Centre, title: string) {
  const row = rowOf(t, title)
  assert.ok(row, `the row of ${title} is on the screen`)
  await t.k.click(row)
  await waitFor(t.k, () => panel(t) !== null, 'the panel', 40)

  return row
}

describe('the job panel', () => {
  it('is closed when the screen opens, whatever the list holds, and the list has the whole width', async () => {
    const t = await mountCentre(server())

    assert.ok(rowOf(t, 'Platform Engineer') && rowOf(t, 'Data Analyst'), 'both jobs are listed')
    assert.equal(panel(t), null, 'no panel')
    assert.ok(!pageText(t).includes('Select a job to view details'), 'no empty-state text either')
    assert.ok(!pageText(t).includes('Apply Internally') && !buttonNamed(t, 'Edit Job'), 'no quick actions of a job nobody chose')
    assert.ok(t.k.one('.xl\\:col-span-12'), 'the list takes all twelve columns')
    assert.equal(t.k.one('.xl\\:col-span-9'), null)
  })

  it('opens on a click of a row, and selecting a job never reads the list again', async () => {
    const t = await mountCentre(server())
    const readsBefore = jobsCalls(t).length

    await openPanelOn(t, 'Data Analyst')
    await t.k.tick(60)

    assert.match(panel(t)?.getAttribute('aria-label') ?? '', /^Data Analyst details$/)
    assert.ok(textOf(panel(t)).includes('INT-2027-00102'))
    assert.ok(t.k.one('.xl\\:col-span-9'), 'the list gives three columns to the panel')
    assert.equal(jobsCalls(t).length, readsBefore, 'the list was not read again')

    await t.k.click(rowOf(t, 'Platform Engineer')!)
    await t.k.tick(60)
    assert.match(panel(t)?.getAttribute('aria-label') ?? '', /^Platform Engineer details$/, 'a second click moves the panel to that job')
    assert.equal(jobsCalls(t).length, readsBefore)
  })

  it('closes with its X and stays closed: nothing opens it again by itself', async () => {
    const t = await mountCentre(server())
    await openPanelOn(t, 'Platform Engineer')

    await t.k.click(t.k.one('[aria-label="Close job details"]')!)
    await t.k.tick(120)
    assert.equal(panel(t), null)
    assert.ok(t.k.one('.xl\\:col-span-12'), 'the list has the whole width again')
    assert.equal(jobsCalls(t).length, 1, 'the list was read once, on open')
  })

  it('closes with Escape, and focus goes back to the row that opened it', async () => {
    const t = await mountCentre(server())
    const row = await openPanelOn(t, 'Data Analyst')

    await t.k.press('Escape')
    await t.k.tick(40)
    assert.equal(panel(t), null)
    assert.ok(t.k.w.document.activeElement === row, 'focus is back on the row')
  })

  it('opens on a board card and on a timeline card too, and Escape closes it there as well', async () => {
    const t = await mountCentre(server())

    await t.k.click(buttonNamed(t, 'Board')!)
    const card = t.k.all('button').find((button) => textOf(button).startsWith('Data Analyst'))
    assert.ok(card, 'the board has a card for the job')
    await t.k.click(card)
    await waitFor(t.k, () => panel(t) !== null, 'the panel', 40)
    await t.k.press('Escape')
    await t.k.tick(40)
    assert.equal(panel(t), null)
    assert.ok(t.k.w.document.activeElement === card, 'focus is back on the card')

    await t.k.click(buttonNamed(t, 'Timeline')!)
    const entry = t.k.all('button').find((button) => textOf(button).startsWith('Platform Engineer'))
    assert.ok(entry, 'the timeline has an entry for the job')
    await t.k.click(entry)
    await waitFor(t.k, () => panel(t) !== null, 'the panel', 40)
    assert.match(panel(t)?.getAttribute('aria-label') ?? '', /^Platform Engineer details$/)
  })

  it('leaves Escape to the drawer in front of it: the drawer closes, the panel stays', async () => {
    const t = await mountCentre(server())
    await openPanelOn(t, 'Platform Engineer')

    await t.k.click(buttonNamed(t, 'Edit Job')!)
    await waitFor(t.k, () => pageText(t).includes('Edit Job Posting'), 'the edit drawer', 60)
    await t.k.press('Escape')
    await waitFor(t.k, () => !pageText(t).includes('Edit Job Posting'), 'the drawer to close', 60)

    assert.ok(panel(t), 'the panel is still open')
  })
})

describe('editing and applying act on the job that was asked for', () => {
  it('the pencil on row B saves B with nothing selected, and does not open the panel', async () => {
    const t = await mountCentre(server())
    assert.equal(panel(t), null)

    await t.k.click(t.k.one('[aria-label="Edit Data Analyst"]')!)
    await waitFor(t.k, () => pageText(t).includes('Edit Job Posting'), 'the edit drawer', 60)
    await t.k.click(buttonNamed(t, 'Save Changes')!)
    await waitFor(t.k, () => callsTo(t, 'PUT', '/mobility/jobs/102').length > 0, 'the save', 60)
    await t.k.tick(60)

    assert.equal(callsTo(t, 'PUT', '/mobility/jobs/102').length, 1, 'row B was saved')
    assert.equal(callsTo(t, 'PUT', '/mobility/jobs/101').length, 0, 'row A was left alone')
    assert.equal((callsTo(t, 'PUT', '/mobility/jobs/102')[0].body as { title?: string }).title, 'Data Analyst')
    assert.equal(panel(t), null, 'saving does not open the panel')
  })

  it('the pencil on row B with job A\'s panel open saves B and leaves the panel on A', async () => {
    const t = await mountCentre(server())
    await openPanelOn(t, 'Platform Engineer')

    await t.k.click(t.k.one('[aria-label="Edit Data Analyst"]')!)
    await waitFor(t.k, () => pageText(t).includes('Edit Job Posting'), 'the edit drawer', 60)
    await t.k.click(buttonNamed(t, 'Save Changes')!)
    await waitFor(t.k, () => callsTo(t, 'PUT', '/mobility/jobs/102').length > 0, 'the save', 60)
    await t.k.tick(60)

    assert.equal(callsTo(t, 'PUT', '/mobility/jobs/101').length, 0, 'the job in the panel was not overwritten')
    assert.match(panel(t)?.getAttribute('aria-label') ?? '', /^Platform Engineer details$/)
    assert.ok(!textOf(panel(t)).includes('17'), 'and its vacancies did not take B\'s answer')
  })

  it('"Edit Job" in the panel saves the panel\'s job and the panel shows what was saved', async () => {
    const t = await mountCentre(server())
    await openPanelOn(t, 'Platform Engineer')

    await t.k.click(buttonNamed(t, 'Edit Job')!)
    await waitFor(t.k, () => pageText(t).includes('Edit Job Posting'), 'the edit drawer', 60)
    await t.k.click(buttonNamed(t, 'Save Changes')!)
    await waitFor(t.k, () => callsTo(t, 'PUT', '/mobility/jobs/101').length > 0, 'the save', 60)
    await t.k.tick(80)

    assert.equal(callsTo(t, 'PUT', '/mobility/jobs/102').length, 0)
    assert.ok(textOf(panel(t)).includes('17'), 'the panel follows the edit of its own job (the stand-in answers 17 vacancies)')
  })

  it('"Apply Internally" applies for the job whose panel it was pressed in', async () => {
    const t = await mountCentre(server(), { role: 'executive' })
    await openPanelOn(t, 'Data Analyst')

    await t.k.click(buttonNamed(t, 'Apply Internally')!)
    await waitFor(t.k, () => dialogText(t).includes('Data Analyst'), 'the apply dialog', 60)
    await t.k.click(buttonNamed(t, 'Submit Application')!)
    await waitFor(t.k, () => callsTo(t, 'POST', '/mobility/applications').length > 0, 'the application', 60)

    assert.equal((callsTo(t, 'POST', '/mobility/applications')[0].body as { job_posting_id?: number }).job_posting_id, 102)
  })
})

describe('the filters', () => {
  const triggerOf = (t: Centre, label: string) => t.k.one(`button[role="combobox"][aria-label="${label}"]`) as HTMLButtonElement | null
  const optionsOf = async (t: Centre, label: string) => {
    const trigger = triggerOf(t, label)
    assert.ok(trigger, `the ${label} filter is there`)
    await t.k.click(trigger)
    await t.k.tick(10)
    const options = t.k.all('[role="option"]').map((option) => textOf(option))
    await t.k.click(trigger)
    await t.k.tick(200)

    return options
  }
  /** Picks an option of one of the row's dropdowns the way the other tests of this screen do (the list answers a pointer-down). */
  const choose = async (t: Centre, label: string, text: string) => {
    await t.k.click(triggerOf(t, label)!)
    await t.k.tick(10)
    const option = t.k.all('[role="option"]').find((candidate) => textOf(candidate) === text)
    assert.ok(option, `${text} is offered by ${label}`)
    await t.k.act(async () => { option.dispatchEvent(new t.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
  }
  /** Opens "More filters" and returns its dialog. */
  const openMore = async (t: Centre) => {
    await t.k.click(t.k.one('button[aria-label^="More filters"]')!)
    await t.k.tick(20)
    const dialog = t.k.one('[role="dialog"][aria-label="More filters"]')
    assert.ok(dialog, 'the More filters popover is open')

    return dialog
  }

  it('Center lists the organisation\'s centers, then the typed locations that match none, marked', async () => {
    const t = await mountCentre(server({ centers: [{ id: 4, name: 'Surat Campus', status: 1 }, { id: 5, name: 'Bopal Campus', status: 1 }] }))
    await waitFor(t.k, () => callsTo(t, 'GET', '/org-locations').length > 0, 'the centers', 60)
    await t.k.tick(60)

    assert.deepEqual(await optionsOf(t, 'Center'), ['All', 'Surat Campus', 'Bopal Campus', 'Old Annex (not a configured center)'])
    assert.equal(callsTo(t, 'GET', '/org-locations')[0].query.get('status'), '1', 'only the active centers are asked for')
  })

  it('choosing a center asks the jobs list for that center\'s NAME', async () => {
    const t = await mountCentre(server({ centers: [{ id: 5, name: 'Bopal Campus', status: 1 }] }))
    await waitFor(t.k, () => callsTo(t, 'GET', '/org-locations').length > 0, 'the centers', 60)
    await t.k.tick(60)

    await choose(t, 'Center', 'Bopal Campus')
    await waitFor(t.k, () => jobsCalls(t).some((call) => call.query.get('location') === 'Bopal Campus'), 'the list to be read for the center', 80)
  })

  it('is disabled, with the reason as its title, when there are no centers and nothing typed', async () => {
    const t = await mountCentre(server({ centers: [], filters: { ...FILTERS, locations: [] } }))
    await waitFor(t.k, () => callsTo(t, 'GET', '/org-locations').length > 0, 'the centers', 60)
    await t.k.tick(80)

    const trigger = triggerOf(t, 'Center')
    assert.ok(trigger)
    assert.equal(trigger.disabled, true)
    assert.match(trigger.closest('[title]')?.getAttribute('title') ?? '', /No centers are set up for this organisation yet/)
    assert.equal(textOf(trigger), 'None set up', 'and it says there is nothing to choose')
  })

  it('without a query client above it the screen still works and offers the typed locations only (no request for centers)', async () => {
    const t = await mountCentre(server(), { query: false })

    assert.deepEqual(await optionsOf(t, 'Center'), ['All', 'Surat Campus', 'Old Annex'])
    assert.equal(callsTo(t, 'GET', '/org-locations').length, 0)
  })

  it('Grade is under "More filters", writes each grade as the forms do, and the answer to "what is Grade?" is one click away', async () => {
    const t = await mountCentre(server())
    assert.equal(triggerOf(t, 'Grade'), null, 'Grade is not one of the dropdowns of the row')

    const dialog = await openMore(t)
    const select = dialog.querySelector('select') as HTMLSelectElement
    assert.ok(select, 'a Grade choice')
    assert.deepEqual(Array.from(select.options).map((option) => option.textContent), ['All', 'G1 - Trainee', 'G2 - Executive'])
    assert.match(select.closest('[title]')?.getAttribute('title') ?? '', /level of the job/, 'the explanation is on the field')

    const help = t.k.all('button[aria-label="What is Grade?"]')
    assert.equal(help.length, 1, 'the answer stays one click away in the column header')
    await t.k.click(help[0])
    await waitFor(t.k, () => pageText(t).includes('It is not the employee\'s pay.'), 'the answer', 60)
    assert.match(pageText(t), /level of the job/)
  })

  it('"Clear filters" is drawn only while something is filtered, and clears the status filter too', async () => {
    const t = await mountCentre(server())
    assert.equal(buttonNamed(t, 'Clear filters'), null, 'a quiet row has nothing to clear')
    assert.equal(triggerOf(t, 'Status')!.textContent?.trim(), 'All')

    await choose(t, 'Status', 'Open')
    await waitFor(t.k, () => Boolean(buttonNamed(t, 'Clear filters')), 'the clear button', 60)
    await waitFor(t.k, () => jobsCalls(t).some((call) => call.query.get('status') === 'Open'), 'the list to be read for Open', 60)

    await t.k.click(buttonNamed(t, 'Clear filters')!)
    await waitFor(t.k, () => !buttonNamed(t, 'Clear filters'), 'every filter to be cleared', 60)
    await waitFor(t.k, () => jobsCalls(t)[jobsCalls(t).length - 1].query.get('status') === 'All', 'the list to be read for every status', 60)
    assert.equal(triggerOf(t, 'Status')!.textContent?.trim(), 'All', 'the status filter reads "All" again')
  })

  it('has no "Apply Filters" button: the list is read on every change', async () => {
    const t = await mountCentre(server())

    assert.equal(buttonNamed(t, 'Apply Filters'), null)
  })

  it('has no Print button and no settings gear', async () => {
    const t = await mountCentre(server())

    assert.equal(buttonNamed(t, 'Print'), null)
    assert.equal(t.k.one('[title="Reset view and sort"]'), null)
  })
})

describe('the Transfers tab and its drawer', () => {
  const ROW = transfer(41)
  const SECOND = transfer(42, { user_id: 8, employee: { ...person, id: 8, name: 'Ravi Shah', initials: 'RS', employee_no: 'E-8' }, approval: null })

  async function openTransfers(t: Centre) {
    await t.k.click(buttonNamed(t, 'Transfers')!)
    await waitFor(t.k, () => Boolean(rowOf(t, 'Asha Rao')), 'the transfers', 80)
  }

  async function openDrawer(t: Centre, name = 'Asha Rao') {
    const row = rowOf(t, name)
    assert.ok(row, `the row of ${name}`)
    await t.k.click(row)
    await waitFor(t.k, () => Boolean(t.k.one('[role="dialog"]')), 'the drawer', 60)

    return row
  }

  it('shows the person, the move in one sentence, from and to, the dates, who recorded it, the chain, the remarks and what happened', async () => {
    const t = await mountCentre(server({ transfers: [ROW, SECOND] }))
    await openTransfers(t)
    await openDrawer(t)
    await waitFor(t.k, () => dialogText(t).includes('Takes effect'), 'the detail', 80)

    const text = dialogText(t)
    assert.ok(text.includes('Asha Rao') && text.includes('E-7') && text.includes('Senior accountant'), 'who')
    assert.ok(text.includes('Asha Rao moves from Accounts (Accountant) to Finance (Senior accountant) on 15 Jan 2027.'), 'the sentence')
    assert.ok(text.includes('Waiting for HR manager, step 1 of 2'), 'what it waits for')
    for (const part of ['From', 'To', 'Accounts', 'Accountant', 'Finance', 'Takes effect', '15 Jan 2027', 'Recorded', '20 Dec 2026 by Hema Test']) assert.ok(text.includes(part), part)
    assert.ok(text.includes('Approval chain') && text.includes('Step 1: HR review') && text.includes('Step 2: Final sign-off') && text.includes('Please confirm the budget first'), 'the chain')
    assert.ok(text.includes('Moving to the finance team'), 'the remarks')
    assert.ok(text.includes('Transfer recorded by Hema Test'), 'what happened')
    assert.deepEqual(callsTo(t, 'GET', '/mobility/transfers/41').length, 1, 'one read of the detail')
  })

  it('says there is no chain when HR is told so, and shows no chain at all when the server did not send one', async () => {
    const noChain = await mountCentre(server({ transfers: [transfer(41, { approval: null })], detail: (_call, row) => ok({ status: 1, message: 'Success', data: detailOf(row, { chain: [] }) }) }))
    await openTransfers(noChain)
    await openDrawer(noChain)
    await waitFor(noChain.k, () => dialogText(noChain).includes('Takes effect'), 'the detail', 80)
    assert.ok(dialogText(noChain).includes('No approval chain is set; HR completes transfers directly.'))
    await cleanup()

    const hidden = await mountCentre(server({
      transfers: [ROW],
      detail: (_call, row) => { const { chain, ...rest } = detailOf(row); void chain; return ok({ status: 1, message: 'Success', data: rest }) },
    }), { role: 'reporting_manager' })
    await openTransfers(hidden)
    await openDrawer(hidden)
    await waitFor(hidden.k, () => dialogText(hidden).includes('Takes effect'), 'the detail', 80)
    assert.ok(!dialogText(hidden).includes('Approval chain'), 'no chain section for a person the server did not send it to')
    assert.ok(!dialogText(hidden).includes('No approval chain is set'), 'and no claim that there is none')
    assert.ok(dialogText(hidden).includes('Waiting for HR manager, step 1 of 2'), 'the open step is still said')
  })

  it('the buttons of a row act without opening the drawer', async () => {
    const t = await mountCentre(server({ transfers: [ROW, SECOND] }))
    await openTransfers(t)

    await t.k.click(rowOf(t, 'Asha Rao')!.querySelector('button')!)   // Approve
    await waitFor(t.k, () => callsTo(t, 'POST', '/mobility/transfers/41/completion-decision').length > 0, 'the decision', 60)
    await t.k.tick(60)

    assert.equal(t.k.one('[role="dialog"]'), null, 'no drawer')
    assert.equal(callsTo(t, 'GET', '/mobility/transfers/41').length, 0, 'the detail was not read')
  })

  it('Approve in the drawer uses the same handler, then reads the list and the detail again', async () => {
    let decided = false
    const t = await mountCentre(server({
      transfers: [ROW],
      onDecide: () => { decided = true; return ok({ status: 1, message: 'Transfer completed.', data: {} }) },
      detail: (_call, row) => ok({ status: 1, message: 'Success', data: detailOf(row, decided ? { status: 'Completed', approval: null, events: [{ label: 'Transfer recorded', at: '2026-12-20T09:00:00+00:00', by: 'Hema Test' }, { label: 'Transfer completed', at: '2026-12-22T15:30:00+00:00', by: 'Hema Test' }] } : {}) }),
    }))
    await openTransfers(t)
    await openDrawer(t)
    await waitFor(t.k, () => dialogText(t).includes('Takes effect'), 'the detail', 80)
    const listReads = callsTo(t, 'GET', '/mobility/transfers').length

    const approve = buttonNamed(t, 'Approve')
    assert.ok(t.k.all('[role="dialog"] button').includes(approve as HTMLElement) || t.k.all('[role="dialog"] button').some((button) => textOf(button) === 'Approve'), 'Approve is in the drawer')
    await t.k.click(t.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Approve')!)
    await waitFor(t.k, () => callsTo(t, 'POST', '/mobility/transfers/41/completion-decision').length > 0, 'the decision', 60)
    await waitFor(t.k, () => callsTo(t, 'GET', '/mobility/transfers/41').length > 1, 'the detail to be read again', 80)
    await waitFor(t.k, () => dialogText(t).includes('Transfer completed by Hema Test'), 'the new state', 80)

    assert.equal((callsTo(t, 'POST', '/mobility/transfers/41/completion-decision')[0].body as { decision?: string }).decision, 'approve')
    assert.ok(callsTo(t, 'GET', '/mobility/transfers').length > listReads, 'the list was read again')
    assert.ok(!t.k.all('[role="dialog"] button').some((button) => textOf(button) === 'Approve'), 'nothing is waiting for a decision any more')
  })

  it('Complete and Cancel transfer in the drawer use the status handler (a transfer with no open step)', async () => {
    const t = await mountCentre(server({ transfers: [SECOND], detail: (_call, row) => ok({ status: 1, message: 'Success', data: detailOf(row, { approval: null, chain: [] }) }) }))
    await t.k.click(buttonNamed(t, 'Transfers')!)
    await waitFor(t.k, () => Boolean(rowOf(t, 'Ravi Shah')), 'the transfers', 80)
    await openDrawer(t, 'Ravi Shah')
    await waitFor(t.k, () => dialogText(t).includes('Takes effect'), 'the detail', 80)

    await t.k.click(t.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Complete')!)
    await waitFor(t.k, () => callsTo(t, 'PUT', '/mobility/transfers/42').length > 0, 'the status change', 60)

    assert.equal((callsTo(t, 'PUT', '/mobility/transfers/42')[0].body as { status?: string }).status, 'Completed')
  })

  it('a refusal is said in the drawer, in the server\'s words, and nothing is read again', async () => {
    const t = await mountCentre(server({ transfers: [ROW], onDecide: () => refused(403, 'You are not the approver for this step.') }))
    await openTransfers(t)
    await openDrawer(t)
    await waitFor(t.k, () => dialogText(t).includes('Takes effect'), 'the detail', 80)

    await t.k.click(t.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Approve')!)
    await waitFor(t.k, () => Boolean(t.k.one('[role="dialog"] [role="alert"]')), 'the sentence', 80)

    assert.equal(textOf(t.k.one('[role="dialog"] [role="alert"]')), 'You are not the approver for this step.')
    assert.equal(callsTo(t, 'GET', '/mobility/transfers/41').length, 1, 'no second read after a refusal')
  })

  it('says so, with no buttons to press, when the transfer is gone (404)', async () => {
    const t = await mountCentre(server({ transfers: [ROW], detail: () => refused(404, 'Transfer record not found') }))
    await openTransfers(t)
    await openDrawer(t)
    await waitFor(t.k, () => dialogText(t).includes('not available any more'), 'the sentence', 80)

    assert.ok(dialogText(t).includes('Asha Rao'), 'what the list knew is still there')
    assert.ok(!t.k.all('[role="dialog"] button').some((button) => ['Approve', 'Reject', 'Complete'].includes(textOf(button))), 'nothing to press on a transfer that is gone')
  })

  it('offers "Try again" on a server fault and reads the detail again', async () => {
    let attempts = 0
    const t = await mountCentre(server({
      transfers: [ROW],
      detail: (_call, row) => { attempts += 1; return attempts === 1 ? refused(500, 'Server Error') : ok({ status: 1, message: 'Success', data: detailOf(row) }) },
    }))
    await openTransfers(t)
    await openDrawer(t)
    await waitFor(t.k, () => Boolean(buttonNamed(t, 'Try again')), 'the retry', 80)

    await t.k.click(buttonNamed(t, 'Try again')!)
    await waitFor(t.k, () => dialogText(t).includes('Takes effect'), 'the detail', 80)
    assert.equal(callsTo(t, 'GET', '/mobility/transfers/41').length, 2)
  })

  it('shows the history of the transfer to the full tier with the Audit right (administrator, auditor), and to nobody else', async () => {
    const full = await mountCentre(server({ transfers: [ROW], history: 'full' }), { role: 'administrator' })
    await openTransfers(full)
    await openDrawer(full)
    await waitFor(full.k, () => dialogText(full).includes('Takes effect'), 'the detail', 80)
    await waitFor(full.k, () => callsTo(full, 'GET', '/audit/history').length > 0, 'the history to be asked for', 100)
    const asked = callsTo(full, 'GET', '/audit/history')[0].query
    assert.equal(asked.get('subject_type'), 'mobility_transfer')
    assert.equal(asked.get('subject_id'), '41')
    assert.ok(dialogText(full).includes('History'))
    await cleanup()

    const limited = await mountCentre(server({ transfers: [ROW], history: 'limited' }), { role: 'hr_manager' })
    await openTransfers(limited)
    await openDrawer(limited)
    await waitFor(limited.k, () => dialogText(limited).includes('Takes effect'), 'the detail', 80)
    await limited.k.tick(120)
    assert.equal(callsTo(limited, 'GET', '/audit/history').length, 0, 'an HR manager is not asked for a history the server would refuse')
    assert.ok(!limited.k.all('[role="dialog"] h3').some((heading) => textOf(heading) === 'History'))
    await cleanup()

    const none = await mountCentre(server({ transfers: [ROW] }), { role: 'hr_manager' })
    await openTransfers(none)
    await openDrawer(none)
    await waitFor(none.k, () => dialogText(none).includes('Takes effect'), 'the detail', 80)
    await none.k.tick(120)
    assert.equal(callsTo(none, 'GET', '/audit/history').length, 0)
  })

  it('closes with Escape and gives focus back to the row', async () => {
    const t = await mountCentre(server({ transfers: [ROW] }))
    await openTransfers(t)
    const row = await openDrawer(t)
    await waitFor(t.k, () => dialogText(t).includes('Takes effect'), 'the detail', 80)

    await t.k.press('Escape')
    await waitFor(t.k, () => !t.k.one('[role="dialog"]'), 'the drawer to close', 80)
    await t.k.tick(80)

    assert.ok(t.k.w.document.activeElement === row, 'focus is back on the row')
  })
})

describe('?action=create-job', () => {
  it('opens the create form once and takes the key out of the address', async () => {
    const t = await mountCentre(server(), { search: 'action=create-job&keep=1' })
    await waitFor(t.k, () => pageText(t).includes('Create Internal Job vacancy'), 'the create form', 60)

    assert.deepEqual(t.screenRouter.written, [`${PATH}?keep=1`], 'the key is gone and the rest of the address stays')
    assert.equal(panel(t), null, 'and nothing else opened')

    await t.k.click(buttonNamed(t, 'Cancel')!)
    await waitFor(t.k, () => !pageText(t).includes('Create Internal Job vacancy'), 'the form to close', 60)
    await t.k.tick(80)
    assert.ok(!pageText(t).includes('Create Internal Job vacancy'), 'it does not open again by itself')
    assert.equal(t.screenRouter.written.length, 1, 'the address was cleaned once')
  })

  it('ignores a key it does not know, and does nothing without one', async () => {
    const unknown = await mountCentre(server(), { search: 'action=create-cycle' })
    await unknown.k.tick(80)
    assert.ok(!pageText(unknown).includes('Create Internal Job vacancy'))
    assert.deepEqual(unknown.screenRouter.written, [], 'an address it does not understand is left alone')
    await cleanup()

    const plain = await mountCentre(server())
    await plain.k.tick(80)
    assert.ok(!pageText(plain).includes('Create Internal Job vacancy'))
    assert.deepEqual(plain.screenRouter.written, [])
  })
})
