import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ExplorerNextRole, NextRoleRequirement } from '../../services/competency/development-career'
import {
  ASK_FOR_A_PLAN,
  READING_NOTE,
  canStartPlan,
  measuredLine,
  metLine,
  nextRoleView,
  planPrefill,
  prefillOriginPayload,
  readinessLabel,
  readinessVariant,
  requirementCountText,
  requirementRow,
  roleRequirementsDestination,
  roleRequirementsHref,
  summariseRequirementCounts,
  summarySentence,
  withPrefillCompetency,
} from './career-readiness'

/**
 * PL3 (7 Dec 2026): career-path steps carry requirements, an admin sees which steps lack them, and a person sees an honest readiness label for the next step - from the screen's side.
 *
 * The label is computed on the SERVER (tests/Feature/CareerPathNextRoleLabelTest.php pins every threshold); this module only chooses words and decides what is drawn. What must never
 * go wrong: a count drawn from a number the server did not send (an older back end), a reading drawn for nobody, a "No target / Unverified / Stale" row drawn as a pass or a shortfall,
 * a time estimate in a word, a "Plan this move" button for somebody the route refuses, or a "Not enough information" drawn in the colour of a failing.
 */

const row = (over: Partial<NextRoleRequirement> = {}): NextRoleRequirement => ({
  competency_id: 3001, competency_name: 'Secure Software Engineering', required_level: 3, measured_level: 2.27, gap: 0.73, state: 'gap', is_mandatory: true, ...over,
})

/** The reading of a Senior Developer for a person who meets 3 of 5 (Asha's shape in tests/Feature/CareerPathNextRoleExplorerTest.php). */
const next = (over: Partial<ExplorerNextRole> = {}): ExplorerNextRole => ({
  jobrole_id: 1002, jobrole: 'Senior Developer', job_level: 'L4', readiness: 'close', label: 'Close', reason: null,
  sentence: '2 of 5 requirements for Senior Developer are not met yet.', note: READING_NOTE,
  requirement_count: 5, measured_count: 5, met_count: 3, unmet_count: 2,
  not_met: [row({ competency_id: 3001, competency_name: 'Competency 1' }), row({ competency_id: 3002, competency_name: 'Competency 2', measured_level: 1, gap: 2 })],
  source: 'career_path', career_path_id: 501, ...over,
})

describe('how many requirements a step has', () => {
  it('says nothing without a number, and quietly says "No requirements yet" for none', () => {
    assert.equal(requirementCountText(undefined), null, 'an older back end sends no count: draw nothing')
    assert.equal(requirementCountText(null), null)
    assert.equal(requirementCountText(0), 'No requirements yet')
    assert.equal(requirementCountText(1), '1 requirement')
    assert.equal(requirementCountText(5), '5 requirements')
  })

  it('writes the path\'s one line in the server\'s own words, and only when every step is known', () => {
    // the same literals as tests/Feature/CareerPathNextRoleLabelTest.php::test_a_paths_summary_sentence
    assert.equal(summarySentence(4, 3), '3 of 4 steps have no requirements, so readiness cannot be measured for them.')
    assert.equal(summarySentence(4, 1), '1 of 4 steps has no requirements, so readiness cannot be measured for it.')
    assert.equal(summarySentence(3, 0), 'All 3 steps have requirements.')
    assert.equal(summarySentence(1, 1), 'The only step has no requirements, so readiness cannot be measured for it.')
    assert.equal(summarySentence(0, 0), 'This path has no steps yet.')

    assert.deepEqual(summariseRequirementCounts([0, 5, 0, 0]), { steps: 4, with_requirements: 1, without_requirements: 3, sentence: '3 of 4 steps have no requirements, so readiness cannot be measured for them.' })
    assert.equal(summariseRequirementCounts([2, undefined, 1]), null, 'one step whose count is unknown: no sentence rather than a wrong one')
    assert.equal(summariseRequirementCounts([null, 3]), null)
  })

  it('opens Role Requirements through the menu, and has no address when the profile cannot see that screen', () => {
    const destination = roleRequirementsDestination({ id: 4364, name: 'Senior Full Stack Developer' })
    assert.equal(destination.accessLink, '/module/capability-intelligence/competency-framework')
    assert.equal(destination.query, '?tab=requirements&role_id=4364&role=Senior+Full+Stack+Developer')
    assert.equal(destination.label, 'Open Role Requirements')
    assert.equal(roleRequirementsDestination({}).query, '?tab=requirements', 'no role named: the tab alone')

    const menu = (link: string) => (link === '/module/capability-intelligence/competency-framework' ? '/module/capability-intelligence/x/y' : '/dashboard')
    assert.equal(roleRequirementsHref({ id: 1, name: 'A' }, menu), '/module/capability-intelligence/x/y?tab=requirements&role_id=1&role=A')
    assert.equal(roleRequirementsHref({ id: 1, name: 'A' }, () => '/dashboard'), null, 'the sidebar answers /dashboard for a screen the profile cannot see: no button')
  })
})

describe('what the next-step block draws', () => {
  it('draws nothing for an older back end or when nobody is in scope', () => {
    assert.deepEqual(nextRoleView(null), { kind: 'none' })
    assert.deepEqual(nextRoleView({ employee_id: 63 }), { kind: 'none' }, 'no on_path key: an older back end')
    assert.deepEqual(nextRoleView({ employee_id: null, on_path: null, next_role: null }), { kind: 'none' }, 'the generic explorer has no person')
    assert.deepEqual(nextRoleView({ employee_id: 63, on_path: null, next_role: null }), { kind: 'none' })
  })

  it('tells apart "not on this path", "the last step" and a reading', () => {
    assert.deepEqual(nextRoleView({ employee_id: 63, on_path: false, next_role: null }), { kind: 'off_path' })
    assert.deepEqual(nextRoleView({ employee_id: 63, on_path: true, next_role: null }), { kind: 'no_next' })
    assert.deepEqual(nextRoleView({ employee_id: 63, on_path: true, next_role: next() }), { kind: 'reading', next: next() })
  })

  it('wears one colour per label and never draws "not enough information" as a failing', () => {
    assert.deepEqual(['ready', 'close', 'developing', 'not_enough_information', 'something_new'].map(readinessVariant), ['active', 'processing', 'pending', 'inactive', 'inactive'])
    assert.equal(readinessLabel({ readiness: 'ready', label: 'Ready now' }), 'Ready now')
    assert.equal(readinessLabel({ readiness: 'developing', label: '' }), 'Still developing', 'a key without a label reads from the mirrored words')
    assert.equal(readinessLabel({ readiness: 'something_new', label: '' }), 'Not enough information', 'a key this build has not heard of is never blank and never a verdict')
    for (const word of ['Ready now', 'Close', 'Still developing', 'Not enough information']) assert.doesNotMatch(word, /year|month|week/i, 'no time in any label')
  })

  it('counts what is met and what has a reading, agreeing in number', () => {
    assert.equal(metLine(next()), '3 of 5 requirements met')
    assert.equal(metLine(next({ requirement_count: 1, met_count: 1 })), '1 of 1 requirement met')
    assert.equal(measuredLine(next()), '5 of 5 have a reading')
    assert.equal(measuredLine(next({ measured_count: 1 })), '1 of 5 has a reading')
  })

  it('words each requirement that is not met in the engine\'s words, and draws only a measured shortfall as one', () => {
    const gap = requirementRow(row())
    assert.deepEqual([gap.status, gap.tone, gap.detail], ['Gap', 'short', 'Level 2.27 against 3'])

    const unrated = requirementRow(row({ state: 'unmeasured', measured_level: null, gap: null }))
    assert.deepEqual([unrated.status, unrated.tone, unrated.detail], ['Not assessed', 'neutral', 'Not assessed; the role needs 3'])

    const own = requirementRow(row({ state: 'unverified', measured_level: 3.6, gap: null }))
    assert.deepEqual([own.status, own.tone, own.detail], ['Unverified', 'neutral', 'Level 3.6 against 3'])
    assert.equal(requirementRow(row({ state: 'stale' })).status, 'Stale: re-check first')

    const noLevel = requirementRow(row({ state: 'no_target', required_level: null, measured_level: 4 }))
    assert.deepEqual([noLevel.status, noLevel.tone, noLevel.detail], ['No target', 'neutral', 'Level 4; the role sets no level'])

    const mystery = requirementRow(row({ state: 'half_measured' }))
    assert.deepEqual([mystery.status, mystery.tone], ['Half measured', 'neutral'])
  })
})

describe('"Plan this move"', () => {
  it('opens the plan form with the title, the person, the path, the first unmet competency and an objective that names the move', () => {
    const prefill = planPrefill(next(), { employeeId: 11, currentRole: 'Developer', pathName: 'Engineering path' })
    assert.deepEqual(prefill, {
      title: 'Move to Senior Developer',
      employeeId: 11,
      careerPathId: 501,
      competencyId: 3001,
      competencyName: 'Competency 1',
      targetLevel: 3,
      objective: 'Prepare for the move from Developer to Senior Developer on the Engineering path. 2 of 5 requirements for Senior Developer are not met yet.',
      source: 'career_path',
    })
  })

  it('has no competency when everything is met, and no source when the step came from a derived chain rather than a named path', () => {
    const everything = planPrefill(next({ not_met: [] }), { employeeId: 11, currentRole: 'Developer', pathName: 'Engineering path' })
    assert.equal(everything.competencyId, null)
    assert.equal(everything.competencyName, null)
    assert.equal(everything.targetLevel, null)
    assert.deepEqual(prefillOriginPayload(everything), { source: 'career_path' }, 'no competency, so no target level')

    const derived = planPrefill(next({ career_path_id: null, source: 'related' }), { employeeId: 11 })
    assert.equal(derived.careerPathId, null)
    assert.equal(derived.source, null)
    assert.equal(derived.objective, 'Prepare for the move to Senior Developer. 2 of 5 requirements for Senior Developer are not met yet.')
    assert.deepEqual(prefillOriginPayload(derived), { target_level: 3 }, 'a derived chain has no source to add, but the competency\'s target still goes')
    assert.deepEqual(prefillOriginPayload(planPrefill(next(), { employeeId: 11 })), { source: 'career_path', target_level: 3 })
    assert.deepEqual(prefillOriginPayload(null), {})

    // the next role states no level for the first unmet competency (no_target), or a level off the 1-5 scale: no target is sent
    const noLevel = next({ not_met: [row({ required_level: null, measured_level: 4, state: 'no_target', gap: null })] })
    assert.equal(planPrefill(noLevel, { employeeId: 11 }).targetLevel, null)
    assert.deepEqual(prefillOriginPayload(planPrefill(noLevel, { employeeId: 11 })), { source: 'career_path' })
    assert.equal(planPrefill(next({ not_met: [row({ required_level: 9 })] }), { employeeId: 11 }).targetLevel, null)
  })

  it('keeps the title within the plan name\'s limit', () => {
    assert.ok(planPrefill(next({ jobrole: 'x'.repeat(400) }), { employeeId: 1 }).title.length <= 160)
  })

  it('lets the competency picker show the prefilled competency even when its list does not hold it', () => {
    const offered = [{ id: 701, name: 'Negotiation' }]
    assert.deepEqual(withPrefillCompetency(offered, { competencyId: 701, competencyName: 'Negotiation' }), offered, 'already offered: unchanged')
    assert.deepEqual(withPrefillCompetency(offered, { competencyId: 3001, competencyName: 'Competency 1' }), [{ id: 3001, name: 'Competency 1' }, ...offered])
    assert.deepEqual(withPrefillCompetency(offered, { competencyId: null, competencyName: null }), offered)
    assert.deepEqual(withPrefillCompetency(offered, null), offered)
  })

  it('is offered only to the roles the plan route lets create one', () => {
    // POST /competency/development-plans is `subject:people_managers`: administrator, HR manager, HR executive, reporting manager, department head
    assert.deepEqual(
      (['administrator', 'hr_manager', 'hr_executive', 'reporting_manager', 'department_head', 'executive', 'auditor', 'employee', null] as const).map((role) => canStartPlan(role)),
      [true, true, true, true, true, false, false, false, false],
    )
    assert.equal(ASK_FOR_A_PLAN, 'To start a development plan for this move, ask your manager or HR.')
  })
})
