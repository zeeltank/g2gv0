/**
 * CRITICAL ROLES IN MOBILITY (24 Dec 2026, finish run, track FE-3b, decision D5; the back end is BE-8a: `critical_jobroles` and `critical_roles_flagged` in GET /mobility/filters, and
 * PUT /mobility/jobroles/{id}/critical).
 *
 * The real Mobility centre, as HR, with a stand-in server (only the network is replaced):
 *   - "Add successor" reads `critical_jobroles` when the answer has it and falls back to `jobroles` when it has not; the line "Only roles marked critical are offered." appears only
 *     while `critical_roles_flagged` is true;
 *   - nothing else that offers job roles (Record Transfer, Record Promotion, the internal jobs) reads the new list: it is read in one place only;
 *   - the "Critical roles" action is on the Succession Plans tab for the people the server sent the keys to, and for nobody else;
 *   - its switches show what the server said, a flip sends the right body and then reads the filters again, and a refusal (404, 503, status 0) is shown in the dialog in the
 *     server's own words, with the switch left where it was;
 *   - a person who may read the slate but not write it (an executive) sees the list with the switches off their keys.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the centre comes in through `require`, see lib/talent/my-test-kit.ts */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { cleanup, waitFor } from '../screen-access/harness'
import { buttonNamed, callsTo, codeOf, mobilityList, mountScreen, ok, pageText, refused, textOf, type Answerer } from './my-test-kit'

afterEach(cleanup)

const gate = () => (require('../../components/domain/talent/mobility-succession/mobility-center') as typeof import('../../components/domain/talent/mobility-succession/mobility-center')).MobilityCenter

const OVERVIEW = {
  kpis: { open_jobs: 0, applications: 0, in_review: 0, transfers_in_progress: 0, promotions_in_progress: 0, critical_roles: 0 },
  charts: { movement_summary: { transfers: 0, promotions: 0, lateral_moves: 0 }, succession_coverage: { ready_now: 0, ready_1_2_years: 0, ready_2_plus_years: 0, no_successor: 0 }, top_departments: [] },
}

const JOBROLES = [
  { value: '41', label: 'Head of Mathematics' },
  { value: '42', label: 'Head of Science' },
  { value: '43', label: 'School Counsellor' },
]
const PEOPLE = [{ value: '1', label: 'Asha Rao (E-1)' }, { value: '2', label: 'Dev Patel (E-2)' }]

const CRITICAL_PATH = /\/mobility\/jobroles\/(\d+)\/critical$/

/** The server of the Mobility centre. `marked` is the set of role ids HR has marked; the filters answer follows it, the way BE-8a's does for the people who may read the slate. */
function server(options: { withKeys?: boolean; marked?: string[]; onCritical?: Answerer } = {}) {
  const withKeys = options.withKeys !== false
  const marked = new Set(options.marked ?? [])

  const filters = () => ({
    departments: [], employees: PEOPLE, jobroles: JOBROLES, locations: [], grades: [], job_types: [],
    ...(withKeys
      ? {
          critical_jobroles: marked.size > 0 ? JOBROLES.filter((role) => marked.has(role.value)) : JOBROLES,
          critical_roles_flagged: marked.size > 0,
        }
      : {}),
  })

  const answer: Answerer = (call) => {
    const key = `${call.method} ${call.path.replace(/^.*\/api/, '')}`
    if (key === 'GET /mobility/filters') return ok({ status: 1, message: 'Success', data: filters() })
    if (key === 'GET /mobility/overview') return ok({ status: 1, message: 'Success', data: OVERVIEW })
    if (key === 'GET /mobility/successions') return mobilityList([])

    const flip = call.method === 'PUT' ? CRITICAL_PATH.exec(call.path) : null
    if (flip) {
      if (options.onCritical) return options.onCritical(call)
      const id = flip[1]
      const wanted = (call.body as { is_critical?: boolean } | undefined)?.is_critical === true
      if (wanted) marked.add(id)
      else marked.delete(id)
      const role = JOBROLES.find((candidate) => candidate.value === id)
      return ok({ status: 1, message: 'Critical role saved.', data: { id: Number(id), jobrole: role?.label ?? '', is_critical: wanted, critical_roles_flagged: marked.size > 0 } })
    }

    if (call.method === 'GET' && call.path.includes('/mobility/')) return mobilityList([])
    return null
  }

  return { answer, marked }
}

async function mountCentre(role: string, answer: Answerer) {
  const t = await mountScreen(gate, { role, answer })
  await waitFor(t.k, () => pageText(t).includes('Internal Mobility & Succession Center') && callsTo(t, 'GET', '/mobility/filters').length > 0, 'the management centre and its filters', 80)
  await t.k.tick(20)
  return t
}

type Centre = Awaited<ReturnType<typeof mountCentre>>

async function openSuccessionTab(t: Centre) {
  const tab = buttonNamed(t, /^Succession Plans/)
  assert.ok(tab, 'the Succession Plans tab is there')
  await t.k.click(tab)
  await waitFor(t.k, () => callsTo(t, 'GET', '/mobility/successions').length > 0, 'the succession list', 80)
  await t.k.tick(20)
}

async function openNomination(t: Centre) {
  const create = buttonNamed(t, /Create New/)
  assert.ok(create?.nextElementSibling, 'the menu button is next to Create New')
  await t.k.click(create.nextElementSibling as HTMLElement)
  const item = buttonNamed(t, 'Nominate Successor')
  assert.ok(item, 'Nominate Successor is in the menu')
  await t.k.click(item)
  await waitFor(t.k, () => pageText(t).includes('Add a high-potential employee to the succession pipeline'), 'the nomination dialog', 60)
}

function roleDropdown(t: Centre): HTMLElement {
  const label = t.k.all('[role="dialog"] label').find((candidate) => textOf(candidate) === 'Select Critical Job Role')
  const trigger = label?.parentElement?.querySelector('button[role="combobox"]') as HTMLElement | null
  assert.ok(trigger, 'the role drop-down is in the dialog')
  return trigger
}

/** The roles the "Add successor" list offers. */
async function offeredRoles(t: Centre): Promise<string[]> {
  await t.k.click(roleDropdown(t))
  await t.k.tick(10)
  const labels = t.k.all('[role="option"]').map((option) => textOf(option))
  await t.k.click(roleDropdown(t))
  await t.k.tick(200)
  return labels
}

const NOTE = 'Only roles marked critical are offered.'
const dialogText = (t: Centre) => textOf(t.k.one('[role="dialog"]'))

describe('"Add successor" and the roles it offers', () => {
  it('offers only the critical roles when the server sends them, and says so', async () => {
    const s = server({ marked: ['41'] })
    const t = await mountCentre('hr_manager', s.answer)
    await openNomination(t)

    assert.deepEqual(await offeredRoles(t), ['Head of Mathematics'])
    assert.ok(dialogText(t).includes(NOTE), 'one plain line says why the list is short')
  })

  it('offers every role, and says nothing, while no role is marked (the server sends the whole list and flagged false)', async () => {
    const s = server({ marked: [] })
    const t = await mountCentre('hr_manager', s.answer)
    await openNomination(t)

    assert.deepEqual(await offeredRoles(t), JOBROLES.map((role) => role.label))
    assert.ok(!dialogText(t).includes(NOTE), 'nothing is narrowed, so nothing is said')
  })

  it('falls back to `jobroles` when the answer has no critical_jobroles (a person the server told nothing, or an older server)', async () => {
    const s = server({ withKeys: false })
    const t = await mountCentre('hr_manager', s.answer)
    await openNomination(t)

    assert.deepEqual(await offeredRoles(t), JOBROLES.map((role) => role.label))
    assert.ok(!dialogText(t).includes(NOTE))
  })

  it('reads the critical list in one place only: Record Transfer, Record Promotion and the internal jobs keep every role', () => {
    const source = codeOf('components/domain/talent/mobility-succession/mobility-center.tsx')
    assert.equal((source.match(/critical_jobroles/g) ?? []).length, 1, 'the screen names critical_jobroles once, for the Add successor list')
    assert.match(source, /options=\{roleOptions\}/, 'the other lists still read the whole list')
    assert.ok(!/critical_jobroles/.test(codeOf('components/domain/talent/mobility-succession/my-internal-jobs.tsx')), 'the employee screen never reads it')
  })
})

describe('the "Critical roles" action', () => {
  it('is on the Succession Plans tab for a person the server sent the keys to, and not on the other tabs', async () => {
    const t = await mountCentre('hr_manager', server({ marked: ['41'] }).answer)
    assert.equal(buttonNamed(t, 'Critical roles'), null, 'not on the Overview tab')
    await openSuccessionTab(t)
    assert.ok(buttonNamed(t, 'Critical roles'), 'on the Succession Plans tab')
  })

  it('is absent for a person without the filters keys', async () => {
    const t = await mountCentre('hr_manager', server({ withKeys: false }).answer)
    await openSuccessionTab(t)
    assert.equal(buttonNamed(t, 'Critical roles'), null)
  })

  it('lists every role with a switch each: on for a marked role, off for the others', async () => {
    const t = await mountCentre('hr_manager', server({ marked: ['41'] }).answer)
    await openSuccessionTab(t)
    await t.k.click(buttonNamed(t, 'Critical roles')!)
    await waitFor(t.k, () => Boolean(t.k.one('[role="dialog"] [role="switch"]')), 'the switches', 60)

    const switches = t.k.all('[role="dialog"] [role="switch"]') as HTMLInputElement[]
    assert.equal(switches.length, 3, 'every role of the organisation, not only the marked one')
    const state = Object.fromEntries(switches.map((input) => [input.getAttribute('aria-label'), input.checked]))
    assert.deepEqual(state, { 'Head of Mathematics is critical': true, 'Head of Science is critical': false, 'School Counsellor is critical': false })
    assert.ok(!switches.some((input) => input.disabled), 'HR may flip them')
  })

  it('shows every switch off while no role is marked, although the list the server sends is the whole list', async () => {
    const t = await mountCentre('hr_manager', server({ marked: [] }).answer)
    await openSuccessionTab(t)
    await t.k.click(buttonNamed(t, 'Critical roles')!)
    await waitFor(t.k, () => Boolean(t.k.one('[role="dialog"] [role="switch"]')), 'the switches', 60)

    const switches = t.k.all('[role="dialog"] [role="switch"]') as HTMLInputElement[]
    assert.equal(switches.length, 3)
    assert.ok(switches.every((input) => input.checked === false), 'nothing is marked')
    assert.match(dialogText(t), /No role is marked critical yet, so every role is offered/)
  })

  it('flipping a switch sends the right body to the right role, then reads the filters again and shows the saved state', async () => {
    const s = server({ marked: ['41'] })
    const t = await mountCentre('hr_manager', s.answer)
    await openSuccessionTab(t)
    await t.k.click(buttonNamed(t, 'Critical roles')!)
    await waitFor(t.k, () => Boolean(t.k.one('[role="dialog"] [role="switch"]')), 'the switches', 60)
    const readsBefore = callsTo(t, 'GET', '/mobility/filters').length

    const counsellor = () => t.k.one('[role="dialog"] [aria-label="School Counsellor is critical"]') as HTMLInputElement
    await t.k.click(counsellor())
    await waitFor(t.k, () => callsTo(t, 'PUT', '/mobility/jobroles/43/critical').length > 0, 'the flip to be sent', 60)
    await t.k.tick(60)

    const sent = callsTo(t, 'PUT', '/mobility/jobroles/43/critical')
    assert.equal(sent.length, 1)
    assert.equal((sent[0].body as { is_critical?: unknown }).is_critical, true, 'the body says the role is critical now')
    assert.ok(callsTo(t, 'GET', '/mobility/filters').length > readsBefore, 'the filters were read again')
    assert.equal(counsellor().checked, true, 'the switch shows what was saved')
    assert.deepEqual([...s.marked].sort(), ['41', '43'])
    assert.equal(t.k.all('[role="dialog"] [role="alert"]').length, 0, 'nothing went wrong')

    // And back off: the same endpoint, the other body.
    await t.k.click(counsellor())
    await waitFor(t.k, () => callsTo(t, 'PUT', '/mobility/jobroles/43/critical').length > 1, 'the second flip to be sent', 60)
    await t.k.tick(60)
    assert.equal((callsTo(t, 'PUT', '/mobility/jobroles/43/critical')[1].body as { is_critical?: unknown }).is_critical, false)
    assert.equal(counsellor().checked, false)
  })

  it('then offers the newly marked set in Add successor (the screen read the filters again)', async () => {
    const s = server({ marked: [] })
    const t = await mountCentre('hr_manager', s.answer)
    await openSuccessionTab(t)
    await t.k.click(buttonNamed(t, 'Critical roles')!)
    await waitFor(t.k, () => Boolean(t.k.one('[role="dialog"] [role="switch"]')), 'the switches', 60)
    await t.k.click(t.k.one('[role="dialog"] [aria-label="Head of Science is critical"]')!)
    await waitFor(t.k, () => callsTo(t, 'PUT', '/mobility/jobroles/42/critical').length > 0, 'the flip to be sent', 60)
    await t.k.tick(60)
    await t.k.click(buttonNamed(t, 'Close')!)
    await waitFor(t.k, () => !t.k.one('[role="dialog"]'), 'the dialog to close', 60)

    await openNomination(t)
    assert.deepEqual(await offeredRoles(t), ['Head of Science'])
    assert.ok(dialogText(t).includes(NOTE))
  })

  for (const [status, message] of [[503, 'Critical roles are not available on this host yet.'], [404, 'Job role not found'], [422, 'The is_critical field must be true or false.']] as const) {
    it(`shows the server's own sentence for a ${status} in the dialog, and leaves the switch where it was`, async () => {
      const s = server({ marked: ['41'], onCritical: () => refused(status, message) })
      const t = await mountCentre('hr_manager', s.answer)
      await openSuccessionTab(t)
      await t.k.click(buttonNamed(t, 'Critical roles')!)
      await waitFor(t.k, () => Boolean(t.k.one('[role="dialog"] [role="switch"]')), 'the switches', 60)

      await t.k.click(t.k.one('[role="dialog"] [aria-label="Head of Science is critical"]')!)
      await waitFor(t.k, () => Boolean(t.k.one('[role="dialog"] [role="alert"]')), 'the sentence', 80)

      assert.equal(textOf(t.k.one('[role="dialog"] [role="alert"]')), message)
      assert.equal((t.k.one('[role="dialog"] [aria-label="Head of Science is critical"]') as HTMLInputElement).checked, false, 'nothing was saved, so the switch is off')
      assert.equal((t.k.one('[role="dialog"] [aria-label="Head of Mathematics is critical"]') as HTMLInputElement).checked, true, 'and the marked role stays marked')
    })
  }

  it('shows the message of an answer that says status 0, in the dialog too', async () => {
    const s = server({ marked: [], onCritical: () => ok({ status: 0, message: 'That role cannot be marked.' }) })
    const t = await mountCentre('hr_manager', s.answer)
    await openSuccessionTab(t)
    await t.k.click(buttonNamed(t, 'Critical roles')!)
    await waitFor(t.k, () => Boolean(t.k.one('[role="dialog"] [role="switch"]')), 'the switches', 60)
    await t.k.click(t.k.one('[role="dialog"] [aria-label="Head of Science is critical"]')!)
    await waitFor(t.k, () => Boolean(t.k.one('[role="dialog"] [role="alert"]')), 'the sentence', 80)

    assert.equal(textOf(t.k.one('[role="dialog"] [role="alert"]')), 'That role cannot be marked.')
  })

  it('lets an executive (who reads the slate, the server sent the keys) read the list, with the switches off their keys', async () => {
    const t = await mountCentre('executive', server({ marked: ['41'] }).answer)
    await openSuccessionTab(t)
    await t.k.click(buttonNamed(t, 'Critical roles')!)
    await waitFor(t.k, () => Boolean(t.k.one('[role="dialog"] [role="switch"]')), 'the switches', 60)

    const switches = t.k.all('[role="dialog"] [role="switch"]') as HTMLInputElement[]
    assert.equal(switches.length, 3)
    assert.ok(switches.every((input) => input.disabled), 'no switch works for a person who may not write')
    assert.equal(switches.filter((input) => input.checked).length, 1, 'but the marked role is shown')
    assert.match(dialogText(t), /Only HR can change which roles are critical\./)
    await t.k.click(switches[1])
    await t.k.tick(40)
    assert.equal(callsTo(t, 'PUT', '/mobility/jobroles/42/critical').length, 0, 'nothing was sent')
  })

  it('gives focus back to the button that opened it when it closes', async () => {
    const t = await mountCentre('hr_manager', server({ marked: ['41'] }).answer)
    await openSuccessionTab(t)
    const opener = buttonNamed(t, 'Critical roles')!
    opener.focus()
    await t.k.click(opener)
    await waitFor(t.k, () => Boolean(t.k.one('[role="dialog"] [role="switch"]')), 'the switches', 60)
    await t.k.click(buttonNamed(t, 'Close')!)
    await waitFor(t.k, () => !t.k.one('[role="dialog"]'), 'the dialog to close', 60)
    await t.k.tick(60)

    assert.ok(t.k.w.document.activeElement === opener, 'focus is on "Critical roles" again')
  })
})
