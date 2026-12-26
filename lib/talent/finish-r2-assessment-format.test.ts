/**
 * Recruitment > Candidate assessments, the words and small decisions about the organisation's job roles and the competency result (Talent round 2, 25 Dec 2026, track B).
 *
 * Pure, so each rule is read and proved without mounting a screen. The rule that runs through all of it: nothing is claimed that the server did not say. An older server sends none of
 * `competency_count`, `strategy`, `fit_percent`, and every answer below is then "not known" (null), never "none" or "0".
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  GUIDE_CATALOGUE_NO_SKILLS, GUIDE_CATALOGUE_UNMAPPED, GUIDE_COMPETENCY, GUIDE_NOTHING, NO_DEPARTMENT, ROLE_PICKER_LIMIT,
  competenciesMappedWords, competencyReading, fitText, groupRoles, pagerText, postingsLine, roleGuidance, templateStrategyLine,
} from '../../components/domain/talent/recruitment/assessment-format'
import { DEFAULT_LEVEL_NAMES } from '../competency/proficiency-scale'
import type { AssessmentJobRoleApi } from '../../types/recruitment'

const role = (over: Partial<AssessmentJobRoleApi> & Pick<AssessmentJobRoleApi, 'id' | 'jobrole'>): AssessmentJobRoleApi => ({ department: 'Finance', ...over })

describe('what is said beside a role', () => {
  it('counts the competencies mapped, and says nothing when the server did not say', () => {
    assert.equal(competenciesMappedWords(5), '5 competencies mapped')
    assert.equal(competenciesMappedWords(1), '1 competency mapped')
    assert.equal(competenciesMappedWords(0), 'No competencies mapped')
    assert.equal(competenciesMappedWords(undefined), null, 'an older server: not known is not "none"')
    assert.equal(competenciesMappedWords(null), null)
  })

  it('tells what the exam for the chosen role stands on, and never presents the catalogue as blocked', () => {
    assert.deepEqual(roleGuidance(role({ id: 1, jobrole: 'A', competency_count: 4, strategy: 'competency' })), { tone: 'info', text: GUIDE_COMPETENCY })
    assert.deepEqual(roleGuidance(role({ id: 2, jobrole: 'B', competency_count: 0, strategy: 'catalogue', catalogue_linked: true })), { tone: 'info', text: GUIDE_CATALOGUE_UNMAPPED })
    assert.match(GUIDE_CATALOGUE_UNMAPPED, /no competencies mapped yet, so the exam is written from the skills catalogue\. Map them in Role Requirements/)
    assert.deepEqual(roleGuidance(role({ id: 3, jobrole: 'C', competency_count: 2, strategy: 'catalogue' })), { tone: 'info', text: GUIDE_CATALOGUE_NO_SKILLS }, 'mapped, but the competencies have no skills defined')
    assert.deepEqual(roleGuidance(role({ id: 4, jobrole: 'D', competency_count: 0, strategy: 'none', catalogue_linked: false })), { tone: 'warning', text: GUIDE_NOTHING }, 'only where no exam can be written at all')
    assert.match(GUIDE_NOTHING, /neither competencies nor a skills-catalogue link, so no exam can be written for it\. Link it in the Capability Library or map its competencies in Role Requirements\./)
  })

  it('reads the verdict from the counts when a server sends them without one', () => {
    assert.equal(roleGuidance(role({ id: 1, jobrole: 'A', competency_count: 3 }))?.text, GUIDE_COMPETENCY)
    assert.equal(roleGuidance(role({ id: 2, jobrole: 'B', competency_count: 0, catalogue_linked: true }))?.text, GUIDE_CATALOGUE_UNMAPPED)
    assert.equal(roleGuidance(role({ id: 3, jobrole: 'C', competency_count: 0, catalogue_linked: false }))?.tone, 'warning')
    assert.equal(roleGuidance(role({ id: 4, jobrole: 'D', competency_count: 0 })), null, 'no link information either: nothing is claimed')
  })

  it('says nothing for an older server\'s role (the global catalogue: id, name, sector, track) or for no role', () => {
    const old = { id: 7, jobrole: 'Data analyst', sector: 'IT', track: 'Analytics' } as unknown as AssessmentJobRoleApi
    assert.equal(roleGuidance(old), null)
    assert.equal(roleGuidance(null), null)
    assert.equal(roleGuidance(undefined), null)
  })
})

describe('the role list', () => {
  const roles = [
    role({ id: 1, jobrole: 'Clerk', department: 'Finance' }),
    role({ id: 2, jobrole: 'Accountant', department: 'Finance' }),
    role({ id: 3, jobrole: 'Welder', department: 'Operations' }),
    role({ id: 4, jobrole: 'Nurse', department: null }),
    role({ id: 5, jobrole: 'Cleaner', department: '   ' }),
    role({ id: 6, jobrole: 'Auditor', department: 'Audit' }),
  ]

  it('groups by department: departments by name, "No department" last, roles by name inside', () => {
    const { groups, matched, shown } = groupRoles(roles, '')
    assert.deepEqual(groups.map((group) => group.department), ['Audit', 'Finance', 'Operations', NO_DEPARTMENT])
    assert.deepEqual(groups[1].roles.map((r) => r.jobrole), ['Accountant', 'Clerk'])
    assert.deepEqual(groups[3].roles.map((r) => r.jobrole), ['Cleaner', 'Nurse'], 'a blank department is no department')
    assert.equal(matched, 6)
    assert.equal(shown, 6)
  })

  it('searches the role name and the department, in any case', () => {
    assert.deepEqual(groupRoles(roles, 'FINA').groups.flatMap((g) => g.roles.map((r) => r.id)), [2, 1], 'by department')
    assert.deepEqual(groupRoles(roles, 'weld').groups.flatMap((g) => g.roles.map((r) => r.id)), [3], 'by name')
    assert.equal(groupRoles(roles, 'zzz').matched, 0)
    assert.deepEqual(groupRoles(roles, 'zzz').groups, [])
  })

  it('never cuts the list silently: it says how many match and how many are drawn', () => {
    const many = Array.from({ length: ROLE_PICKER_LIMIT + 40 }, (_, i) => role({ id: i + 1, jobrole: `Role ${String(i).padStart(3, '0')}`, department: 'Bulk' }))
    const drawn = groupRoles(many, '')
    assert.equal(drawn.matched, ROLE_PICKER_LIMIT + 40)
    assert.equal(drawn.shown, ROLE_PICKER_LIMIT)
    assert.equal(groupRoles(many, 'Role 23').shown, groupRoles(many, 'Role 23').matched, 'a narrower search shows everything it matches')
  })
})

describe('the template card and the result', () => {
  it('says what a template stands on today and how many postings can use it', () => {
    assert.equal(templateStrategyLine('competency', 5), "Built from the role's 5 competencies")
    assert.equal(templateStrategyLine('competency', 1), "Built from the role's 1 competency")
    assert.equal(templateStrategyLine('competency', 0), "Built from the role's competencies")
    assert.equal(templateStrategyLine('catalogue', 0), 'Built from the skills catalogue')
    assert.match(templateStrategyLine('none') ?? '', /^No exam can be written for this role yet/)
    assert.equal(templateStrategyLine(undefined), null, 'an older server')

    assert.equal(postingsLine(3), '3 postings use this role')
    assert.equal(postingsLine(1), '1 posting uses this role')
    assert.match(postingsLine(0) ?? '', /^No posting uses this role/, 'a template that can never be matched says so')
    assert.equal(postingsLine(undefined), null)
  })

  it('writes the fit as a whole percent, or a dash when there is none', () => {
    assert.equal(fitText(78.4), '78%')
    assert.equal(fitText(100), '100%')
    assert.equal(fitText(0), '0%', 'a real zero is a zero')
    assert.equal(fitText(null), '—')
    assert.equal(fitText(undefined), '—')
  })

  it('writes where a page is in the list', () => {
    assert.equal(pagerText(1, 50, 120, 50), 'Showing 1-50 of 120')
    assert.equal(pagerText(3, 50, 120, 20), 'Showing 101-120 of 120')
    assert.equal(pagerText(1, 50, 0, 0), null)
  })

  it('reads one competency in words and on the one-to-five scale, never by the bar alone', () => {
    const base = { competency_id: 1, name: 'General Ledger', score_percent: 70, measured_items: 2, is_mandatory: true }

    const meets = competencyReading({ ...base, required_level: 4, level: 4 }, DEFAULT_LEVEL_NAMES)
    assert.equal(meets.levelText, 'Level 4, Advanced Practice')
    assert.equal(meets.requiredText, 'The role needs level 4, Advanced Practice')
    assert.equal(meets.verdict, 'Meets the requirement')
    assert.equal(meets.levelWidth, 80)
    assert.equal(meets.requiredMarker, 80)

    const below = competencyReading({ ...base, required_level: 5, level: 3 }, DEFAULT_LEVEL_NAMES)
    assert.equal(below.verdict, 'Below the requirement')
    assert.equal(below.levelWidth, 60)

    const above = competencyReading({ ...base, required_level: 2, level: 5 }, DEFAULT_LEVEL_NAMES)
    assert.equal(above.verdict, 'Meets the requirement')

    const unmeasured = competencyReading({ ...base, required_level: 4, level: null, score_percent: null, measured_items: 0 }, DEFAULT_LEVEL_NAMES)
    assert.equal(unmeasured.levelText, 'Not measured yet')
    assert.equal(unmeasured.verdict, 'Not measured yet')
    assert.equal(unmeasured.levelWidth, null, 'not measured is no bar, not a short one')
    assert.equal(unmeasured.requiredMarker, 80, 'the bar the role sets is still drawn')

    const noBar = competencyReading({ ...base, required_level: null, level: 3 }, DEFAULT_LEVEL_NAMES)
    assert.equal(noBar.requiredText, 'The role sets no required level')
    assert.equal(noBar.verdict, 'No required level')
    assert.equal(noBar.requiredMarker, null)
  })

  it('uses the organisation\'s own words for a level when it has reworded one', () => {
    const own = { ...DEFAULT_LEVEL_NAMES, 4: 'Senior practitioner' }
    const reading = competencyReading({ competency_id: 1, name: 'X', required_level: 4, level: 4, score_percent: 80, measured_items: 1, is_mandatory: false }, own)
    assert.equal(reading.levelText, 'Level 4, Senior practitioner')
    assert.equal(reading.requiredText, 'The role needs level 4, Senior practitioner')
  })
})
