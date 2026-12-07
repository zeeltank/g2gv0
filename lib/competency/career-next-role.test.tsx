import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { CareerPathSummary, DevelopmentPlanPayload, ExplorerNextRole, NextRoleRequirement } from '../../services/competency/development-career'
import { READING_NOTE, type PlanPrefill } from './career-readiness'

/**
 * PL3 (7 Dec 2026), rendered: what an admin sees about a path's steps, and what a person sees about their next step. The server's own sentences (the label, the line under it) are copied
 * from tests/Feature/CareerPathNextRoleLabelTest.php / CareerPathNextRoleExplorerTest.php; the shapes are Asha's on a Developer -> Senior Developer path with five requirements.
 *
 * What must never go wrong: a label drawn without its sentence and its disclaimer, a time in any word, a "Plan this move" button for somebody the route refuses (or a dead button instead
 * of a sentence saying who can), a path whose steps lack requirements drawn as if it were fine - and a prefilled plan form that saves something other than what it shows.
 */

afterEach(disposeAll)

const gap = (id: number, name: string, measured: number | null, required: number, state = 'gap'): NextRoleRequirement => ({
  competency_id: id, competency_name: name, required_level: required, measured_level: measured, gap: measured === null ? null : Math.max(required - measured, 0), state, is_mandatory: true,
})

const next = (over: Partial<ExplorerNextRole> = {}): ExplorerNextRole => ({
  jobrole_id: 1002, jobrole: 'Senior Developer', job_level: 'L4', readiness: 'close', label: 'Close', reason: null,
  sentence: '2 of 5 requirements for Senior Developer are not met yet.', note: READING_NOTE,
  requirement_count: 5, measured_count: 5, met_count: 3, unmet_count: 2,
  not_met: [gap(3001, 'Competency 1', 2, 3), gap(3002, 'Competency 2', 1, 3)],
  source: 'career_path', career_path_id: 501, ...over,
})

const explorer = (over: Record<string, unknown> = {}) => ({
  employee_id: 11, name: 'Engineering path', current_role: 'Developer', career_path_id: 501, on_path: true, next_role: next(), ...over,
})

async function mountNext(props: Record<string, unknown>) {
  const k = await kit()
  const { CareerNextRole } = await import('../../components/domain/competency/career-next-role')
  const planned: PlanPrefill[] = []
  const opened: string[] = []
  await k.render(
    k.h(CareerNextRole, {
      explorer: explorer(),
      whose: 'you',
      canPlan: true,
      onPlanThisMove: (prefill: PlanPrefill) => planned.push(prefill),
      onOpen: (href: string) => opened.push(href),
      ...props,
    }),
  )
  await k.tick(5)
  const text = () => k.bodyText()
  return { k, planned, opened, text }
}

describe('the next-step block shows each label with its sentence, its counts and its disclaimer', () => {
  const cases: Array<[string, Partial<ExplorerNextRole>, string]> = [
    ['Ready now', { readiness: 'ready', label: 'Ready now', sentence: 'Every requirement measured for Senior Developer is met, and 5 of 5 requirements have a reading.', met_count: 5, unmet_count: 0, not_met: [] }, 'Every requirement measured for Senior Developer is met'],
    ['Close', {}, '2 of 5 requirements for Senior Developer are not met yet.'],
    ['Still developing', { readiness: 'developing', label: 'Still developing', sentence: '3 of 5 requirements for Senior Developer are not met yet.', met_count: 2, unmet_count: 3 }, '3 of 5 requirements for Senior Developer are not met yet.'],
    ['Not enough information', { readiness: 'not_enough_information', label: 'Not enough information', reason: 'little_measured', sentence: 'Only 2 of 5 requirements for Senior Developer have a reading, which is not enough to say.', measured_count: 2, met_count: 2, unmet_count: 0, not_met: [gap(3003, 'Competency 3', null, 3, 'unmeasured')] }, 'not enough to say'],
  ]

  for (const [label, over, sentence] of cases) {
    it(`"${label}"`, async () => {
      const { k, text } = await mountNext({ explorer: explorer({ next_role: next(over) }) })

      assert.equal(k.one('[data-testid="next-role-label"]')?.textContent?.trim(), label)
      assert.ok(text().includes(sentence), `the sentence "${sentence}" is under the label`)
      assert.ok(text().includes('Senior Developer'))
      assert.ok(text().includes('This is a reading of the ratings on file. It is not a promotion decision.'), 'the disclaimer is always there')
      assert.doesNotMatch(text(), /year|month|within \d/i, 'no time anywhere on the block')
      assert.ok(k.one('[data-testid="next-role-counts"]'), 'the counts line is there when the role has requirements')
    })
  }

  it('lists what is not met in the engine\'s words - and nothing when everything is', async () => {
    const mixed = next({
      not_met: [
        gap(3001, 'Competency 1', 2, 3),
        { ...gap(3004, 'Competency 4', 3.6, 3, 'unverified'), gap: null },
        { ...gap(3005, 'Competency 5', 3, 3, 'stale'), gap: null },
        gap(3003, 'Competency 3', null, 3, 'unmeasured'),
      ],
    })
    const { k, text } = await mountNext({ explorer: explorer({ next_role: mixed }) })
    const list = k.one('[data-testid="next-role-not-met"]')
    assert.ok(list, 'the list is drawn')
    const body = list!.textContent ?? ''
    for (const word of ['Gap', 'Unverified', 'Stale: re-check first', 'Not assessed']) assert.ok(body.includes(word), `the word "${word}"`)
    assert.ok(body.includes('Level 2 against 3') && body.includes('Level 3.6 against 3'))
    const unverifiedRow = k.all('[data-testid="next-role-not-met"] li').find((li) => (li.textContent ?? '').includes('Competency 4'))
    assert.ok(unverifiedRow, 'the unverified requirement is listed')
    assert.ok((unverifiedRow!.textContent ?? '').includes('Unverified'))
    assert.doesNotMatch(unverifiedRow!.textContent ?? '', /\bMet\b|\bGap\b/, 'an unverified row is drawn as neither a pass nor a shortfall')
    assert.ok(text().length > 0)

    await disposeAll()
    const clean = await mountNext({ explorer: explorer({ next_role: next({ readiness: 'ready', label: 'Ready now', not_met: [] }) }) })
    assert.equal(clean.k.one('[data-testid="next-role-not-met"]'), null)
  })
})

describe('what the block says when there is no reading', () => {
  it('says why for a person who is not on the path and for the last step, in their own and in another person\'s voice', async () => {
    const off = await mountNext({ explorer: explorer({ on_path: false, next_role: null }) })
    assert.ok(off.text().includes('Your current role is not a step on this path, so there is no next step to read.'))
    assert.equal(off.k.one('[data-testid="next-role"]'), null)
    await disposeAll()

    const themOff = await mountNext({ explorer: explorer({ on_path: false, next_role: null }), whose: 'them' })
    assert.ok(themOff.text().includes('Their current role is not a step on this path'))
    await disposeAll()

    const last = await mountNext({ explorer: explorer({ next_role: null }) })
    assert.ok(last.text().includes('Your current role is the last step on this path.'))
  })

  it('draws nothing for an older back end and nothing for the generic explorer (nobody in scope)', async () => {
    const older = await mountNext({ explorer: { employee_id: 11, name: 'p', current_role: 'Developer', career_path_id: 501 } })
    assert.equal(older.text().trim(), '')
    await disposeAll()

    const nobody = await mountNext({ explorer: explorer({ employee_id: null, on_path: null, next_role: null }) })
    assert.equal(nobody.text().trim(), '')
  })

  it('for a role with no requirements says so, hides the counts, and offers the way to fix it only to those who can open that screen', async () => {
    const none = next({
      readiness: 'not_enough_information', label: 'Not enough information', reason: 'no_requirements',
      sentence: 'Senior Developer has no requirements yet, so there is nothing to measure against.', requirement_count: 0, measured_count: 0, met_count: 0, unmet_count: 0, not_met: [],
    })
    const fixer = await mountNext({ explorer: explorer({ next_role: none }), requirementsHref: '/module/x/y?tab=requirements', canPlan: true })
    assert.ok(fixer.text().includes('has no requirements yet, so there is nothing to measure against.'))
    assert.equal(fixer.k.one('[data-testid="next-role-counts"]'), null, 'no "0 of 0 met" line')
    const button = fixer.k.withText('Open Role Requirements')
    assert.ok(button, 'the way to fix it')
    await fixer.k.click(button!)
    assert.deepEqual(fixer.opened, ['/module/x/y?tab=requirements'])
    await disposeAll()

    const employee = await mountNext({ explorer: explorer({ next_role: none }), requirementsHref: null, canPlan: false })
    assert.equal(employee.k.withText('Open Role Requirements'), null, 'a profile that cannot open the screen gets no button')
  })
})

describe('"Plan this move"', () => {
  it('opens the create-plan dialog with the prefilled values for somebody who may create plans, and saves nothing itself', async () => {
    const { k, planned } = await mountNext({ canPlan: true })
    const button = k.withText('Plan this move')
    assert.ok(button)
    await k.click(button!)

    assert.equal(planned.length, 1)
    assert.deepEqual(planned[0], {
      title: 'Move to Senior Developer', employeeId: 11, careerPathId: 501, competencyId: 3001, competencyName: 'Competency 1', targetLevel: 3,
      objective: 'Prepare for the move from Developer to Senior Developer on the Engineering path. 2 of 5 requirements for Senior Developer are not met yet.', source: 'career_path',
    })
  })

  it('is not drawn for an employee, who is told who can start a plan - and a manager reading a report is not told that', async () => {
    const employee = await mountNext({ canPlan: false })
    assert.equal(employee.k.withText('Plan this move'), null)
    assert.ok(employee.text().includes('To start a development plan for this move, ask your manager or HR.'))
    await disposeAll()

    const readerOfOther = await mountNext({ canPlan: false, whose: 'them' })
    assert.equal(readerOfOther.k.withText('Plan this move'), null)
    assert.ok(!readerOfOther.text().includes('ask your manager or HR'), 'only the person reading their own is told to ask')
  })
})

describe('the steps of a path say how many requirements they have', () => {
  it('draws a count, the fix for none, and nothing at all for an older back end', async () => {
    const k = await kit()
    const { RequirementsBadge, RequirementsSummaryLine } = await import('../../components/domain/competency/career-path-requirements-badge')
    const opened: string[] = []
    const onOpen = (href: string) => opened.push(href)

    await k.render(
      k.h('div', null,
        k.h(RequirementsBadge, { count: 5, href: '/x', onOpen }),
        k.h(RequirementsBadge, { count: 0, href: '/module/x/y?tab=requirements', onOpen }),
        k.h(RequirementsBadge, { count: undefined, href: '/x', onOpen }),
        k.h(RequirementsSummaryLine, { summary: { steps: 4, with_requirements: 2, without_requirements: 2, sentence: '2 of 4 steps have no requirements, so readiness cannot be measured for them.' } }),
        k.h(RequirementsSummaryLine, { summary: undefined }),
      ),
    )
    await k.tick(5)

    const badges = k.all('[data-testid="step-requirements"]')
    assert.equal(badges.length, 2, 'the third badge has no count and draws nothing')
    assert.equal(badges[0].textContent, '5 requirements', 'a step with requirements has no button')
    assert.ok((badges[1].textContent ?? '').startsWith('No requirements yet'))
    assert.equal(k.all('button').length, 1, 'one fix button, only on the step with none')

    await k.click(k.withText('Open Role Requirements')!)
    assert.deepEqual(opened, ['/module/x/y?tab=requirements'])
    assert.equal(k.all('[data-testid="path-requirements-summary"]').length, 1)
    assert.equal(k.one('[data-testid="path-requirements-summary"]')?.textContent, '2 of 4 steps have no requirements, so readiness cannot be measured for them.')
  })

  it('draws no "No requirements yet" without a href: a profile that cannot open the screen sees the quiet text alone', async () => {
    const k = await kit()
    const { RequirementsBadge } = await import('../../components/domain/competency/career-path-requirements-badge')
    await k.render(k.h(RequirementsBadge, { count: 0, href: null, onOpen: () => {} }))
    assert.equal(k.bodyText().trim(), 'No requirements yet')
    assert.equal(k.all('button').length, 0)
  })
})

/* -------------------------------------------------------------------- *
 * The real plan form, opened prefilled
 * -------------------------------------------------------------------- */

const EMPLOYEES = [{ id: 11, name: 'Asha Test', initials: 'AT', employee_no: 'E11', jobrole: 'Developer', jobrole_id: 1001, department_id: null }]
const PATHS = [{ id: 501, name: 'Engineering path', status: 'active', step_count: 4, roles: [], linked_plans: 0 } as unknown as CareerPathSummary]

const PREFILL: PlanPrefill = {
  title: 'Move to Senior Developer', employeeId: 11, careerPathId: 501, competencyId: 3001, competencyName: 'Competency 1', targetLevel: 3,
  objective: 'Prepare for the move from Developer to Senior Developer on the Engineering path. 2 of 5 requirements for Senior Developer are not met yet.', source: 'career_path',
}

async function mountForm(prefill: PlanPrefill | null, initial: unknown = null) {
  const k = await kit()
  const { PlanForm } = await import('../../components/domain/competency/cm-development-career')
  const { Dialog, DialogContent } = await import('../../components/ui/dialog')
  const { withPrefillCompetency } = await import('./career-readiness')
  const sent: DevelopmentPlanPayload[] = []
  await k.render(
    k.h(Dialog, { open: true },
      k.h(DialogContent, null,
        k.h(PlanForm, {
          initial,
          prefill,
          employees: EMPLOYEES,
          owners: [],
          departments: [],
          careerPaths: PATHS,
          // the list does not hold competency 3001 (it may be archived): the picker must still show it
          competencies: withPrefillCompetency([{ id: 701, name: 'Negotiation' }], prefill),
          saving: false,
          onSubmit: async (payload: DevelopmentPlanPayload) => { sent.push(payload); return { ok: true, message: 'saved' } },
          onCancel: () => {},
          onSaved: () => {},
        }),
      ),
    ),
  )
  await k.tick(10)
  const value = (selector: string) => (k.one(selector) as HTMLInputElement | HTMLTextAreaElement | null)?.value
  const press = async (text: string) => {
    const button = k.withText(text)
    assert.ok(button, `the "${text}" button exists`)
    await k.click(button!)
    await k.tick(10)
  }
  const comboText = (label: string) => (k.one(`button[role="combobox"][aria-label="${label}"]`)?.textContent ?? '').trim()

  return { k, sent, value, press, comboText }
}

describe('the create-plan dialog opened by "Plan this move"', () => {
  it('shows exactly what it will save, and a Create saves that - the title, the person, the path, the competency, the objective and where it came from', async () => {
    const { k, sent, value, press, comboText } = await mountForm(PREFILL)

    assert.equal(value('input[placeholder^="e.g. Systems Leadership"]'), 'Move to Senior Developer')
    assert.equal(value('textarea'), PREFILL.objective)
    assert.equal(comboText('Competency'), 'Competency 1', 'the picker shows the prefilled competency although the list did not hold it')
    assert.ok(k.bodyText().includes('Asha Test'), 'the person is already chosen')
    assert.ok(k.bodyText().includes('Engineering path'), 'the path is already linked')
    assert.ok(k.withText('Create Plan'), 'it is a NEW plan: the Create button, not Save Changes')

    await press('Create Plan')

    assert.equal(sent.length, 1)
    // the same literal tests/Feature/CareerPathNextRolePlanTest.php posts through the real create endpoint and reads back
    assert.deepEqual(sent[0], {
      title: 'Move to Senior Developer',
      user_id_target: '11',
      status: 'active',
      jobrole: 'Developer',
      career_path_id: '501',
      objective: PREFILL.objective,
      competency_id: 3001,
      source: 'career_path',
      target_level: 3,
    })
  })

  it('without a prefill the form is exactly what it was (a plan typed by hand says `manual`), and an edit ignores a prefill', async () => {
    const plain = await mountForm(null)
    assert.equal(plain.value('input[placeholder^="e.g. Systems Leadership"]'), '')
    assert.equal(plain.comboText('Competency'), 'No competency')
    await disposeAll()

    const editing = await mountForm(PREFILL, {
      id: 9, title: 'Existing plan', user_id: 11, employee_name: 'Asha Test', jobrole: 'Developer', status: 'active', approver_id: null, career_path_id: null, competency_id: null,
    })
    assert.equal(editing.value('input[placeholder^="e.g. Systems Leadership"]'), 'Existing plan', 'an edit shows the plan, never the prefill')
    await editing.press('Save Changes')
    assert.equal(editing.sent.length, 1)
    assert.equal('source' in editing.sent[0], false, 'an edit never says where a plan came from')
    assert.equal('competency_id' in editing.sent[0], false)
    assert.equal('target_level' in editing.sent[0], false)
  })
})
