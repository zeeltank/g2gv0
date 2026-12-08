import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { CapabilityHealth } from '../../services/competency/command-center'
import { nextActions, readiness, selfRatingsAreMajority, trustChip } from './dashboard-actions'

/**
 * THE RULES BEHIND THE ADMIN DASHBOARD'S THREE QUESTIONS (DA2, mock-up A), with no screen in the way.
 *
 * The shape below is dev organisation 6 as the server answers it today (11 people, 5 who can be assessed, 0 meeting everything, 56 ratings of which 30 are self-ratings, 5 of 8 job roles
 * in use with no requirement levels, two gaps and neither has a course). Each next action has ONE condition; a test per condition, in both directions, is what stops "an action shown when
 * its condition is false" from coming back.
 */

const DEV_TENANT_6: CapabilityHealth = {
  people: { in_scope: 11, with_role: 11, assessable: 5, measured: 2, with_gap: 2, meeting_all: 0 },
  requirements: { total: 12, met: 3, gap: 2, unmeasured: 7, no_target: 0 },
  roles: { in_use: 8, with_requirements: 3 },
  by_center: [],
  top_gaps: [
    { competency_id: 445, name: 'Secure Software Engineering', required: 3, mandatory: true, people_below: 1, people_unmeasured: 1, worst_gap: 0.73, has_course: false },
    { competency_id: 435, name: 'Pipeline and Record Discipline', required: 3, mandatory: true, people_below: 1, people_unmeasured: 0, worst_gap: 0.6, has_course: false },
  ],
  evidence: { ratings: 56, self_reported: 30, assessor_rated: 26, last_rated_at: '2026-10-12 06:42:06.000' },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 5, requirements_without_level: 0 },
}

/** Everything is in order: every role states levels, most ratings are verified, every gap has a course. */
const HEALTHY: CapabilityHealth = {
  ...DEV_TENANT_6,
  people: { in_scope: 11, with_role: 11, assessable: 11, measured: 11, with_gap: 1, meeting_all: 10 },
  roles: { in_use: 8, with_requirements: 8 },
  top_gaps: [{ competency_id: 442, name: 'Back-End Design and Development', required: 3, mandatory: true, people_below: 1, people_unmeasured: 0, worst_gap: 1, has_course: true }],
  evidence: { ratings: 56, self_reported: 10, assessor_rated: 46, last_rated_at: '2026-10-12 06:42:06.000' },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 0, requirements_without_level: 0 },
}

const keys = (h: CapabilityHealth) => nextActions(h).map((a) => a.key)

describe('the three questions - readiness', () => {
  it('dev tenant 6: "0 of 5", with the plain sentence and the roles that have no levels', () => {
    const r = readiness(DEV_TENANT_6)

    assert.equal(r.figure, '0 of 5')
    assert.equal(r.label, 'assessed people meet every requirement')
    assert.equal(r.percent, 0)
    assert.deepEqual(r.lines, ['5 of 11 people can be assessed today.', '5 of 8 job roles in use have no requirement levels yet.'])
  })

  it('a share of the assessable people fills the bar, and singular nouns agree', () => {
    const r = readiness({ ...HEALTHY, people: { ...HEALTHY.people, in_scope: 12, assessable: 4, meeting_all: 1 }, diagnostics: { ...HEALTHY.diagnostics, people_without_role: 1, roles_in_use_without_requirements: 1 }, roles: { in_use: 2, with_requirements: 1 } })

    assert.equal(r.figure, '1 of 4')
    assert.equal(r.percent, 25)
    assert.deepEqual(r.lines, ['4 of 12 people can be assessed today.', '1 of 2 job roles in use has no requirement levels yet.', '1 person has no job role, so they cannot be assessed.'])
  })

  it('nobody assessable: says so instead of "0 of 0"', () => {
    const r = readiness({ ...DEV_TENANT_6, people: { ...DEV_TENANT_6.people, assessable: 0, measured: 0, with_gap: 0 } })

    assert.equal(r.figure, '0')
    assert.equal(r.label, 'people can be assessed yet')
    assert.equal(r.percent, 0)
  })
})

describe('the three questions - can I trust it', () => {
  it('self-ratings are the majority only when they are MORE than half', () => {
    assert.equal(selfRatingsAreMajority({ ratings: 56, self_reported: 30, assessor_rated: 26, last_rated_at: null }), true)
    assert.equal(selfRatingsAreMajority({ ratings: 56, self_reported: 28, assessor_rated: 28, last_rated_at: null }), false, 'exactly half is not a majority')
    assert.equal(selfRatingsAreMajority({ ratings: 56, self_reported: 10, assessor_rated: 46, last_rated_at: null }), false)
    assert.equal(selfRatingsAreMajority({ ratings: 0, self_reported: 0, assessor_rated: 0, last_rated_at: null }), false)
  })

  it('the chip: needs checking / mostly verified / evenly split / no ratings yet', () => {
    const chip = (self: number, other: number) => trustChip({ ratings: self + other, self_reported: self, assessor_rated: other, last_rated_at: null })

    assert.deepEqual(chip(30, 26), { tone: 'needs-checking', label: 'Needs checking' })
    assert.deepEqual(chip(10, 46), { tone: 'mostly-verified', label: 'Mostly verified' })
    assert.deepEqual(chip(28, 28), { tone: 'split', label: 'Evenly split' })
    assert.deepEqual(chip(0, 0), { tone: 'none', label: 'No ratings yet' })
  })
})

describe('the three questions - what should I do next', () => {
  it('dev tenant 6 gets the three actions of the mock-up, in order, each opening its own screen', () => {
    const actions = nextActions(DEV_TENANT_6)

    assert.deepEqual(actions.map((a) => [a.key, a.to, a.label]), [
      ['levels', 'requirements', 'Open Role Requirements'],
      ['verify', 'assessments', 'Open Assessments'],
      ['course', 'gapInbox', 'Open Gap Inbox'],
    ])
    assert.equal(actions[0].title, 'Set requirement levels for 5 job roles')
    assert.equal(actions[0].why, '6 people hold these roles and cannot be assessed until they have target levels.')
    assert.equal(actions[1].title, 'Verify 30 self-ratings')
    assert.equal(actions[1].why, 'More than half of the ratings were given by the person themselves.')
    assert.equal(actions[2].title, 'Link a course to Secure Software Engineering')
    assert.equal(actions[2].why, '1 person is below the level and no course teaches it. 1 more of the biggest gaps has no course either.')
  })

  it('"nothing needs your attention" is what an organisation in order gets: no action at all', () => {
    assert.deepEqual(nextActions(HEALTHY), [])
  })

  it('each action appears only when ITS condition is true', () => {
    // levels: a role in use with no levels, OR a requirement with no level
    assert.deepEqual(keys({ ...HEALTHY, diagnostics: { ...HEALTHY.diagnostics, roles_in_use_without_requirements: 1 } }), ['levels'])
    assert.deepEqual(keys({ ...HEALTHY, diagnostics: { ...HEALTHY.diagnostics, requirements_without_level: 3 } }), ['levels'])
    assert.deepEqual(keys(HEALTHY), [])

    // verify: only when MORE than half of the ratings are the person's own
    assert.deepEqual(keys({ ...HEALTHY, evidence: { ratings: 56, self_reported: 29, assessor_rated: 27, last_rated_at: null } }), ['verify'])
    assert.deepEqual(keys({ ...HEALTHY, evidence: { ratings: 56, self_reported: 28, assessor_rated: 28, last_rated_at: null } }), [])

    // course: only for a gap that really has no course
    assert.deepEqual(keys({ ...HEALTHY, top_gaps: [{ ...HEALTHY.top_gaps[0], has_course: false }] }), ['course'])
    assert.deepEqual(keys({ ...HEALTHY, top_gaps: [] }), [])

    // nobody rated yet: the way forward is to start rating, never "verify"
    const unrated = { ...HEALTHY, evidence: { ratings: 0, self_reported: 0, assessor_rated: 0, last_rated_at: null } }
    assert.deepEqual(keys(unrated), ['measure'])
    assert.deepEqual(keys({ ...unrated, people: { ...unrated.people, assessable: 0 } }), [], 'nobody can be assessed, so rating is not the next step')
  })

  it('a requirement with no level is named in the levels action, in the old words', () => {
    const actions = nextActions({ ...HEALTHY, diagnostics: { ...HEALTHY.diagnostics, requirements_without_level: 61 } })

    assert.equal(actions[0].title, 'Set levels on 61 role requirements')
    assert.match(actions[0].why, /61 role requirements have no required level\. They are not counted as met\./)
  })

  it('a switch that is on adds how many requirements rest on a self-rating alone, and only then', () => {
    const base = { ...DEV_TENANT_6, evidence: { ...DEV_TENANT_6.evidence } }
    const on = { ...base, requirements: { ...base.requirements, unverified: 3, stale: 0 }, engine: { no_target_is_not_met: false, self_rating_is_unverified: true, stale_after_days: 0 } }

    assert.doesNotMatch(nextActions(base).find((a) => a.key === 'verify')!.why, /rest on a self-rating/)
    assert.match(nextActions(on).find((a) => a.key === 'verify')!.why, /3 requirements rest on a self-rating alone\./)
  })

  it('never more than three actions', () => {
    assert.ok(nextActions({ ...DEV_TENANT_6, diagnostics: { ...DEV_TENANT_6.diagnostics, requirements_without_level: 4 } }).length <= 3)
  })
})
