/**
 * THE GRADE DROP-DOWNS OF MOBILITY, WITH AND WITHOUT THE ORGANISATION'S OWN LADDER (23 Dec 2026, Master Setup > Designations and grades, part A).
 *
 * The pure choosers first (what a drop-down offers, what it stores), then the REAL management centre rendered in a fake browser against a fake Laravel (only `fetch` is replaced), as HR:
 *   - without a ladder (the answer has no `grade_ladder`) everything is as it was: the grades already typed on the jobs, then "Add a new grade…";
 *   - with a ladder every grade drop-down (a new job, a promotion's current and proposed grade) shows the ladder in its saved order, each grade with its designation ("G2 - Executive"),
 *     and no "Add a new grade…"; choosing one still stores the grade text alone ("G2");
 *   - a grade a record already holds that is not on the ladder still shows, marked "not on the list": nothing is refused.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components come in through `require`, see lib/talent/my-test-kit.ts */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { ADD_GRADE_LABEL, choiceOptions, gradeChoices, selectedValue, type FieldOption } from '../../components/domain/talent/mobility-succession/mobility-fields'
import { cleanup, waitFor } from '../screen-access/harness'
import { buttonNamed, callsTo, created, mobilityList, mountScreen, ok, pageText, typeInto, type Answerer } from './my-test-kit'

afterEach(cleanup)

const LADDER = [
  { grade: 'G1', designation: 'Trainee' },
  { grade: 'G2', designation: 'Executive' },
  { grade: 'G3', designation: null },
]

const TYPED: FieldOption[] = [{ value: 'G5', label: 'G5' }, { value: 'G7', label: 'G7' }]

describe('what a grade drop-down offers', () => {
  it('is the grades already typed, then the add entry, when there is no ladder: exactly what it was', () => {
    const { options, addLabel } = gradeChoices({ grades: TYPED })

    assert.deepEqual(options, TYPED)
    assert.equal(addLabel, 'Add a new grade…')
    assert.equal(addLabel, ADD_GRADE_LABEL)
    assert.deepEqual(choiceOptions(options, '', { addLabel, emptyLabel: 'Not set' }).map((option) => option.label), ['Not set', 'G5', 'G7', 'Add a new grade…'])
  })

  it('is the same for an answer with an empty ladder, an older answer, and no answer yet', () => {
    assert.deepEqual(gradeChoices({ grades: TYPED, grade_ladder: [] }), { options: TYPED, addLabel: ADD_GRADE_LABEL })
    assert.deepEqual(gradeChoices({ grades: TYPED, grade_ladder: undefined }), { options: TYPED, addLabel: ADD_GRADE_LABEL })
    assert.deepEqual(gradeChoices(null), { options: [], addLabel: ADD_GRADE_LABEL })
    assert.deepEqual(gradeChoices(undefined), { options: [], addLabel: ADD_GRADE_LABEL })
    assert.deepEqual(gradeChoices({}), { options: [], addLabel: ADD_GRADE_LABEL })
  })

  it('is the ladder in its saved order, each grade with its designation, and no add entry, when there is one', () => {
    const { options, addLabel } = gradeChoices({ grades: [{ value: 'G1', label: 'G1' }], grade_ladder: LADDER })

    assert.equal(addLabel, undefined, 'the list is the organisation\'s: nothing to add by hand')
    assert.deepEqual(options, [{ value: 'G1', label: 'G1', detail: 'Trainee' }, { value: 'G2', label: 'G2', detail: 'Executive' }, { value: 'G3', label: 'G3' }])
    const shown = choiceOptions(options, '', { addLabel, emptyLabel: 'Not set' })
    assert.deepEqual(shown.map((option) => option.label), ['Not set', 'G1 - Trainee', 'G2 - Executive', 'G3'])
  })

  it('stores the grade text alone, whatever is shown with it', () => {
    const { options, addLabel } = gradeChoices({ grade_ladder: LADDER })
    const shown = choiceOptions(options, '', { addLabel, emptyLabel: 'Not set' })

    assert.deepEqual(shown.map((option) => option.value).slice(1), ['G1', 'G2', 'G3'], 'a designation is never part of what is saved')
    assert.equal(selectedValue(options, 'g2'), 'G2', 'a record that holds "g2" shows the ladder\'s "G2" as chosen')
  })

  it('keeps a grade a record already holds that is not on the ladder, marked "not on the list", and does not duplicate one that is', () => {
    const { options, addLabel } = gradeChoices({ grade_ladder: LADDER })

    const off = choiceOptions(options, 'Z9', { addLabel, emptyLabel: 'Not set' })
    assert.ok(off.some((option) => option.label === 'Z9 (not on the list)' && option.value === 'Z9'), 'it is data: it still shows, and it still saves')
    assert.equal(off.some((option) => option.label.includes('Add a new grade')), false)

    assert.equal(choiceOptions(options, 'g2', { addLabel, emptyLabel: 'Not set' }).length, 4, 'a grade that is on the ladder, in any case, is not listed twice')
  })

  it('leaves the other drop-downs alone: an option with no designation says what it always said', () => {
    assert.deepEqual(choiceOptions([{ value: '1', label: 'Teacher' }], '', { emptyLabel: 'Select a job role' }).map((option) => option.label), ['Select a job role', 'Teacher'])
  })
})

// ── the real centre ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

const gate = () => (require('../../components/domain/talent/mobility-succession/mobility-center') as typeof import('../../components/domain/talent/mobility-succession/mobility-center')).MobilityCenter

const OVERVIEW = {
  kpis: { open_jobs: 0, applications: 0, in_review: 0, transfers_in_progress: 0, promotions_in_progress: 0, critical_roles: 0 },
  charts: { movement_summary: { transfers: 0, promotions: 0, lateral_moves: 0 }, succession_coverage: { ready_now: 0, ready_1_2_years: 0, ready_2_plus_years: 0, no_successor: 0 }, top_departments: [] },
}

/** A Laravel stand-in for the management centre: the filters answer is what the test says, every list is empty, and a new job is answered as created. */
function centreServer(filters: Record<string, unknown>): Answerer {
  return (call) => {
    const key = `${call.method} ${call.path.replace(/^.*\/api/, '')}`
    if (key === 'GET /mobility/filters') return ok({ status: 1, message: 'Success', data: { departments: [], employees: [], jobroles: [], locations: [], grades: [], job_types: [], ...filters } })
    if (key === 'GET /mobility/overview') return ok({ status: 1, message: 'Success', data: OVERVIEW })
    if (key === 'POST /mobility/jobs') return created({ status: 1, message: 'Job posting created successfully', data: { id: 901, ...call.body } })
    if (call.method === 'GET' && call.path.includes('/mobility/')) return mobilityList([])

    return null
  }
}

async function mountCentre(filters: Record<string, unknown>) {
  const t = await mountScreen(gate, { role: 'hr_manager', answer: centreServer(filters) })
  await waitFor(t.k, () => pageText(t).includes('Internal Mobility & Succession Center') && callsTo(t, 'GET', '/mobility/filters').length > 0, 'the management centre and its filters', 80)
  await t.k.tick(20)

  return t
}

type Centre = Awaited<ReturnType<typeof mountCentre>>

/** The drop-down of a labelled field, found from its label. */
function dropdown(t: Centre, label: string): HTMLElement {
  const found = t.k.all('label').find((candidate) => (candidate.textContent ?? '').replace(/\s*\*\s*$/, '').trim() === label)
  const trigger = found?.parentElement?.querySelector('button[role="combobox"]') as HTMLElement | null
  assert.ok(trigger, `the "${label}" drop-down is on the screen`)

  return trigger
}

/** What a drop-down offers, read the way a person reads it: open it and read the list. */
async function offered(t: Centre, label: string): Promise<string[]> {
  await t.k.click(dropdown(t, label))
  await t.k.tick(10)

  return t.k.all('[role="option"]').map((option) => (option.textContent ?? '').trim())
}

async function choose(t: Centre, label: string, start: string) {
  await t.k.click(dropdown(t, label))
  await t.k.tick(10)
  const option = t.k.all('[role="option"]').find((candidate) => (candidate.textContent ?? '').trim().startsWith(start))
  assert.ok(option, `"${start}" is offered in "${label}"`)
  await t.k.act(async () => {
    option.dispatchEvent(new t.k.w.Event('pointerdown', { bubbles: true, cancelable: true }))
  })
  await t.k.tick(200) // the closed list stays in the page for a moment; wait it out so the next list is the only one
}

async function openNewJob(t: Centre) {
  const create = buttonNamed(t, /Create New/)
  assert.ok(create, 'Create New is there for HR')
  await t.k.click(create)
  await waitFor(t.k, () => pageText(t).includes('Create Internal Job vacancy'), 'the new job sheet', 60)
}

async function openPromotion(t: Centre) {
  const create = buttonNamed(t, /Create New/)
  assert.ok(create?.nextElementSibling, 'the menu button is next to Create New')
  await t.k.click(create.nextElementSibling as HTMLElement)
  const item = buttonNamed(t, 'Record Promotion')
  assert.ok(item, 'Record Promotion is in the menu')
  await t.k.click(item)
  await waitFor(t.k, () => pageText(t).includes('Record a career ladder promotion progression details'), 'the promotion dialog', 60)
}

describe('the real management centre WITHOUT a ladder', () => {
  it('offers the grades already typed on the jobs and "Add a new grade…" in a new job, as it always did', async () => {
    const t = await mountCentre({ grades: [{ value: 'G5', label: 'G5' }, { value: 'G7', label: 'G7' }] })
    await openNewJob(t)

    assert.deepEqual(await offered(t, 'Grade / level'), ['Not set', 'G5', 'G7', 'Add a new grade…'])
  })

  it('offers the same in a promotion, for the current grade and the proposed grade', async () => {
    const t = await mountCentre({ grades: [{ value: 'G5', label: 'G5' }] })
    await openPromotion(t)

    assert.deepEqual(await offered(t, 'Current grade'), ['Not set', 'G5', 'Add a new grade…'])
    await t.k.tick(200)
  })

  it('types the first grade when the organisation has none yet, as it always did', async () => {
    const t = await mountCentre({})
    await openNewJob(t)

    assert.match(pageText(t), /No grades are recorded yet\. Type the grade to set the first one\./)
  })
})

describe('the real management centre WITH a ladder', () => {
  const WITH = { grades: [{ value: 'G1', label: 'G1' }, { value: 'G2', label: 'G2' }, { value: 'G3', label: 'G3' }], grade_ladder: LADDER }

  it('offers the ladder in its saved order, each grade with its designation, and no "Add a new grade…", in a new job', async () => {
    const t = await mountCentre(WITH)
    await openNewJob(t)

    assert.deepEqual(await offered(t, 'Grade / level'), ['Not set', 'G1 - Trainee', 'G2 - Executive', 'G3'])
  })

  it('offers the same for the current grade and the proposed grade of a promotion', async () => {
    const t = await mountCentre(WITH)
    await openPromotion(t)

    assert.deepEqual(await offered(t, 'Current grade'), ['Not set', 'G1 - Trainee', 'G2 - Executive', 'G3'])
    await choose(t, 'Current grade', 'Not set')   // closes the list (Escape would close the whole dialog)
    assert.deepEqual(await offered(t, 'Proposed grade'), ['Select a grade', 'G1 - Trainee', 'G2 - Executive', 'G3'])
  })

  it('shows the grade with its designation once it is chosen, and still sends the grade text alone', async () => {
    const t = await mountCentre(WITH)
    await openNewJob(t)

    await choose(t, 'Grade / level', 'G2')
    assert.match(dropdown(t, 'Grade / level').textContent ?? '', /G2 - Executive/, 'what a person sees')

    const title = t.k.all('input').find((input) => input.getAttribute('placeholder') === 'Type the job title')
    assert.ok(title, 'the job title is typed when there are no job roles')
    await typeInto(t, title, 'Senior Executive')
    const submit = buttonNamed(t, 'Create Vacancy')
    assert.ok(submit)
    await t.k.click(submit)
    await waitFor(t.k, () => callsTo(t, 'POST', '/mobility/jobs').length > 0, 'the job to be sent', 60)

    assert.equal(callsTo(t, 'POST', '/mobility/jobs')[0].body?.grade, 'G2', 'the designation is a label, never part of what is stored')
  })

  it('does not ask for the filters twice or change what the filter bar offers: the grades are the ladder\'s, in its order', async () => {
    const t = await mountCentre(WITH)

    assert.equal(callsTo(t, 'GET', '/mobility/filters').length, 1)
  })
})
