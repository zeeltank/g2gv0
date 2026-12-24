/**
 * THE SUCCESSOR PICKER OF A CRITICAL ROLE (24 Dec 2026, closure track FE-2, T-B19 part b; contract C3 with the back end).
 *
 * A person who already holds a critical role cannot be named its successor: the server refuses it (422, "A person who already holds this role cannot be named as its successor.")
 * and the picker no longer offers them where the screen knows who holds what. Pinned here:
 *   - `successorChoices`, the pure rule: a person whose job role is the chosen one is left out; a person with no job role on record stays (the server's sentence decides);
 *   - the real Mobility centre, as HR, with the Nominate Successor dialog: the picker follows the chosen role, a successor already picked is dropped when the role changes to one
 *     they hold, and a 422 is shown IN the dialog, which stays open (it used to appear only in the banner behind the overlay).
 * The people list of `/mobility/filters` carries id, name and employee number today and no job role, so the mounted tests that need one hand it to the screen in the answer.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the centre comes in through `require`, see lib/talent/my-test-kit.ts */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { successorChoices } from './succession-choices'
import { cleanup, waitFor } from '../screen-access/harness'
import { buttonNamed, callsTo, created, mobilityList, mountScreen, ok, pageText, refused, textOf, type Answerer } from './my-test-kit'

afterEach(cleanup)

const PEOPLE = [
  { value: '1', label: 'Asha Rao (E-1)', jobrole_id: '41' },
  { value: '2', label: 'Dev Patel (E-2)', jobrole_id: '42' },
  { value: '3', label: 'Meera Shah (E-3)', jobrole_id: 41 },
  { value: '4', label: 'Ravi Iyer (E-4)', jobrole_id: null },
  { value: '5', label: 'Kiran Joshi (E-5)' },
]

describe('who may be named successor of a role', () => {
  it('leaves out the people who hold the chosen role, by id, whatever the type of the id', () => {
    assert.deepEqual(successorChoices(PEOPLE, '41').map((person) => person.value), ['2', '4', '5'])
    assert.deepEqual(successorChoices(PEOPLE, 41).map((person) => person.value), ['2', '4', '5'])
    assert.deepEqual(successorChoices(PEOPLE, '42').map((person) => person.value), ['1', '3', '4', '5'])
  })

  it('keeps everyone when no role is chosen yet', () => {
    assert.equal(successorChoices(PEOPLE, '').length, 5)
    assert.equal(successorChoices(PEOPLE, null).length, 5)
    assert.equal(successorChoices(PEOPLE, undefined).length, 5)
  })

  it('keeps a person the screen does not know a job role for: the server\'s sentence decides', () => {
    const choices = successorChoices(PEOPLE, '41')
    assert.ok(choices.some((person) => person.value === '4'), 'a person whose job role is null stays')
    assert.ok(choices.some((person) => person.value === '5'), 'a person with no job role key stays')
    assert.equal(successorChoices([{ value: '9', label: 'Someone' }], '41').length, 1, 'a list with no job roles at all is not narrowed')
  })

  it('keeps the people as they were, in their order, and does not change the list it was given', () => {
    const before = JSON.stringify(PEOPLE)
    const choices = successorChoices(PEOPLE, '42')
    assert.equal(JSON.stringify(PEOPLE), before)
    assert.deepEqual(choices.map((person) => person.label), ['Asha Rao (E-1)', 'Meera Shah (E-3)', 'Ravi Iyer (E-4)', 'Kiran Joshi (E-5)'])
  })
})

// ── the real centre ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

const gate = () => (require('../../components/domain/talent/mobility-succession/mobility-center') as typeof import('../../components/domain/talent/mobility-succession/mobility-center')).MobilityCenter

const OVERVIEW = {
  kpis: { open_jobs: 0, applications: 0, in_review: 0, transfers_in_progress: 0, promotions_in_progress: 0, critical_roles: 0 },
  charts: { movement_summary: { transfers: 0, promotions: 0, lateral_moves: 0 }, succession_coverage: { ready_now: 0, ready_1_2_years: 0, ready_2_plus_years: 0, no_successor: 0 }, top_departments: [] },
}

const REFUSAL = 'A person who already holds this role cannot be named as its successor.'

function centreServer(filters: Record<string, unknown>, onNominate?: Answerer, plans: unknown[] = []): Answerer {
  return (call) => {
    const key = `${call.method} ${call.path.replace(/^.*\/api/, '')}`
    if (key === 'GET /mobility/filters') return ok({ status: 1, message: 'Success', data: { departments: [], employees: [], jobroles: [], locations: [], grades: [], job_types: [], ...filters } })
    if (key === 'GET /mobility/overview') return ok({ status: 1, message: 'Success', data: OVERVIEW })
    if (key === 'GET /mobility/successions') return mobilityList(plans)
    if (key === 'POST /mobility/successions') return onNominate ? onNominate(call) : created({ status: 1, message: 'Successor nominated', data: { id: 77 } })
    if (call.method === 'GET' && call.path.includes('/mobility/')) return mobilityList([])

    return null
  }
}

const JOBROLES = [{ value: '41', label: 'Head of Mathematics' }, { value: '42', label: 'Head of Science' }]

async function mountCentre(employees: unknown[], onNominate?: Answerer, plans: unknown[] = []) {
  const t = await mountScreen(gate, { role: 'hr_manager', answer: centreServer({ employees, jobroles: JOBROLES }, onNominate, plans) })
  await waitFor(t.k, () => pageText(t).includes('Internal Mobility & Succession Center') && callsTo(t, 'GET', '/mobility/filters').length > 0, 'the management centre and its filters', 80)
  await t.k.tick(20)
  return t
}

async function openNomination(employees: unknown[], onNominate?: Answerer) {
  const t = await mountScreen(gate, { role: 'hr_manager', answer: centreServer({ employees, jobroles: JOBROLES }, onNominate) })
  await waitFor(t.k, () => pageText(t).includes('Internal Mobility & Succession Center') && callsTo(t, 'GET', '/mobility/filters').length > 0, 'the management centre and its filters', 80)
  await t.k.tick(20)
  const create = buttonNamed(t, /Create New/)
  assert.ok(create?.nextElementSibling, 'the menu button is next to Create New')
  await t.k.click(create.nextElementSibling as HTMLElement)
  const item = buttonNamed(t, 'Nominate Successor')
  assert.ok(item, 'Nominate Successor is in the menu')
  await t.k.click(item)
  await waitFor(t.k, () => pageText(t).includes('Add a high-potential employee to the succession pipeline'), 'the nomination dialog', 60)
  return t
}

type Nomination = Awaited<ReturnType<typeof openNomination>>

/** The drop-down of a labelled field of the nomination dialog. */
function dropdown(t: Nomination, label: string): HTMLElement {
  const found = t.k.all('[role="dialog"] label').find((candidate) => textOf(candidate) === label)
  const trigger = found?.parentElement?.querySelector('button[role="combobox"]') as HTMLElement | null
  assert.ok(trigger, `the "${label}" drop-down is in the dialog`)
  return trigger
}

async function offered(t: Nomination, label: string): Promise<string[]> {
  await t.k.click(dropdown(t, label))
  await t.k.tick(10)
  const labels = t.k.all('[role="option"]').map((option) => textOf(option))
  await t.k.click(dropdown(t, label))   // the trigger closes its own list
  await t.k.tick(200)
  return labels
}

async function choose(t: Nomination, label: string, option: string) {
  await t.k.click(dropdown(t, label))
  await t.k.tick(10)
  const found = t.k.all('[role="option"]').find((candidate) => textOf(candidate).startsWith(option))
  assert.ok(found, `"${option}" is offered in "${label}"`)
  await t.k.act(async () => { found.dispatchEvent(new t.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
  await t.k.tick(200)
}

const dialogText = (t: Nomination) => textOf(t.k.one('[role="dialog"]'))

describe('the real Nominate Successor dialog', () => {
  it('offers everyone until a role is chosen, then leaves out the people who hold it', async () => {
    const t = await openNomination(PEOPLE)

    assert.deepEqual(await offered(t, 'Select Successor Employee'), PEOPLE.map((person) => person.label), 'no role chosen: everyone')
    await choose(t, 'Select Critical Job Role', 'Head of Mathematics')
    assert.deepEqual(await offered(t, 'Select Successor Employee'), ['Dev Patel (E-2)', 'Ravi Iyer (E-4)', 'Kiran Joshi (E-5)'], 'the holders of role 41 are not offered')
    await choose(t, 'Select Critical Job Role', 'Head of Science')
    assert.deepEqual(await offered(t, 'Select Successor Employee'), ['Asha Rao (E-1)', 'Meera Shah (E-3)', 'Ravi Iyer (E-4)', 'Kiran Joshi (E-5)'], 'and for the other role, its own holders')
  })

  it('says why somebody is missing from the list', async () => {
    const t = await openNomination(PEOPLE)
    assert.ok(!dialogText(t).includes('already hold this role'), 'nothing is said before a role is chosen')
    await choose(t, 'Select Critical Job Role', 'Head of Mathematics')
    assert.match(dialogText(t), /2 people who already hold this role are not listed\./)
    await choose(t, 'Select Critical Job Role', 'Head of Science')
    assert.match(dialogText(t), /1 person who already holds this role is not listed\./)
  })

  it('says nothing, and offers everyone, when the answer names no job role for anybody (what the server sends today)', async () => {
    const t = await openNomination([{ value: '1', label: 'Asha Rao (E-1)' }, { value: '2', label: 'Dev Patel (E-2)' }])
    await choose(t, 'Select Critical Job Role', 'Head of Mathematics')
    assert.ok(!dialogText(t).includes('already hold'), 'nobody is left out, so nothing is said')
    assert.deepEqual(await offered(t, 'Select Successor Employee'), ['Asha Rao (E-1)', 'Dev Patel (E-2)'])
  })

  it('drops a successor who was picked when the role changes to one they hold', async () => {
    const t = await openNomination(PEOPLE)
    await choose(t, 'Select Critical Job Role', 'Head of Science')
    await choose(t, 'Select Successor Employee', 'Asha Rao')
    assert.match(textOf(dropdown(t, 'Select Successor Employee')), /Asha Rao/)

    await choose(t, 'Select Critical Job Role', 'Head of Mathematics')   // Asha Rao holds role 41
    assert.doesNotMatch(textOf(dropdown(t, 'Select Successor Employee')), /Asha Rao/, 'the picked person is not carried over to a role they hold')
    assert.match(textOf(dropdown(t, 'Select Successor Employee')), /Select Successor/, 'the picker is empty again')

    // And it is empty in the form too, not only on the screen: nothing is sent for a person nobody can see picked.
    await t.k.click(buttonNamed(t, 'Nominate')!)
    await t.k.tick(40)
    assert.equal(callsTo(t, 'POST', '/mobility/successions').length, 0, 'nothing was sent')
    assert.equal(textOf(t.k.one('[role="dialog"] [role="alert"]')), 'Choose both a critical role and the person succeeding into it.')
  })

  it('shows the server\'s own sentence IN the dialog when it refuses, and keeps the dialog open', async () => {
    const t = await openNomination(PEOPLE, () => refused(422, REFUSAL))
    await choose(t, 'Select Critical Job Role', 'Head of Science')
    await choose(t, 'Select Successor Employee', 'Ravi Iyer')
    await t.k.click(buttonNamed(t, 'Nominate')!)
    await waitFor(t.k, () => callsTo(t, 'POST', '/mobility/successions').length > 0, 'the nomination to be sent', 60)
    await t.k.tick(40)

    assert.equal(callsTo(t, 'POST', '/mobility/successions').length, 1)
    assert.ok(t.k.one('[role="dialog"]'), 'the dialog is still open')
    const alert = t.k.one('[role="dialog"] [role="alert"]')
    assert.ok(alert, 'the sentence is in the dialog, in an alert')
    assert.equal(textOf(alert), REFUSAL)
  })

  it('shows an answer of status 0 the same way, in the dialog', async () => {
    const t = await openNomination(PEOPLE, () => ok({ status: 0, message: 'That role has no critical flag.' }))
    await choose(t, 'Select Critical Job Role', 'Head of Science')
    await choose(t, 'Select Successor Employee', 'Ravi Iyer')
    await t.k.click(buttonNamed(t, 'Nominate')!)
    await waitFor(t.k, () => callsTo(t, 'POST', '/mobility/successions').length > 0, 'the nomination to be sent', 60)
    await t.k.tick(40)

    assert.ok(t.k.one('[role="dialog"]'), 'the dialog is still open')
    assert.equal(textOf(t.k.one('[role="dialog"] [role="alert"]')), 'That role has no critical flag.')
  })

  it('asks for both choices inside the dialog too, not in the banner behind it', async () => {
    const t = await openNomination(PEOPLE)
    await t.k.click(buttonNamed(t, 'Nominate')!)
    await t.k.tick(40)

    assert.equal(callsTo(t, 'POST', '/mobility/successions').length, 0, 'nothing was sent')
    assert.equal(textOf(t.k.one('[role="dialog"] [role="alert"]')), 'Choose both a critical role and the person succeeding into it.')
  })

  it('keeps the person of a nomination that is being edited on the screen, even when they hold the role', async () => {
    const plan = {
      id: 31, critical_jobrole_id: 41, critical_jobrole_name: 'Head of Mathematics', successor_user_id: 1, readiness: 'Ready Now', emergency_successor: false, status: 'Active',
      successor: { id: 1, name: 'Asha Rao', employee_no: 'E-1', initials: 'AR', department: null, designation: null, image: null },
    }
    const t = await mountCentre(PEOPLE, undefined, [plan])
    const tab = buttonNamed(t, /^Succession Plans/)
    assert.ok(tab, 'the Succession Plans tab is there')
    await t.k.click(tab)
    await waitFor(t.k, () => Boolean(t.k.one('button[title="Edit this nomination"]')), 'the nomination row', 80)
    await t.k.click(t.k.one('button[title="Edit this nomination"]')!)
    await waitFor(t.k, () => pageText(t).includes('Edit Nomination'), 'the edit dialog', 60)

    assert.match(textOf(dropdown(t, 'Select Successor Employee')), /Asha Rao \(E-1\)/, 'the locked picker still shows who the nomination is for')
    assert.ok(!dialogText(t).includes('already hold this role'), 'and says nothing about people left out')
  })

  it('closes and says so when the nomination worked', async () => {
    const t = await openNomination(PEOPLE)
    await choose(t, 'Select Critical Job Role', 'Head of Science')
    await choose(t, 'Select Successor Employee', 'Ravi Iyer')
    await t.k.click(buttonNamed(t, 'Nominate')!)
    await waitFor(t.k, () => !t.k.one('[role="dialog"]'), 'the dialog to close', 60)

    assert.match(pageText(t), /Successor nominated\./)
    assert.deepEqual(callsTo(t, 'POST', '/mobility/successions')[0].body && { role: (callsTo(t, 'POST', '/mobility/successions')[0].body as Record<string, unknown>).critical_jobrole_id, person: (callsTo(t, 'POST', '/mobility/successions')[0].body as Record<string, unknown>).successor_user_id }, { role: 42, person: 4 })
  })
})
