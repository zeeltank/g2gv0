import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { CourselessCompetency, CourselessTop } from '../../services/competency/command-center'
import { ALL_ROLES } from '../../types/role'
import {
  ADD_COURSE_CONSEQUENCE, addCourseError, canAddCourse, courseAddedMessage, courselessEmpty, courselessLoadError, courselessRefreshError, courselessSentence, COURSELESS_SCOPE_NOTE, courselessSummary,
} from './courseless-top'

/**
 * The words of "Competencies without a course", with no screen: the formula of a row, what the list says about itself, the empty list, the confirmation and every error with its next step.
 */

const row = (over: Partial<CourselessCompetency> = {}): CourselessCompetency => ({
  competency_id: 1, name: 'Secure Software Engineering', required: 3, mandatory: true, people_below: 12, people_unmeasured: 0, worst_gap: 2, roles_needing: 3, ...over,
})
const top = (over: Partial<CourselessTop> = {}): CourselessTop => ({ rows: [row()], total_without_course: 10, without_course_with_gap: 1, ...over })

describe('the formula of one row', () => {
  it('says the owner\'s sentence: how many people are below the level their role needs, and how many roles need it', () => {
    assert.equal(courselessSentence({ people_below: 12, roles_needing: 3 }), '12 people are below the level their role needs; 3 roles need it')
  })

  it('agrees in the singular', () => {
    assert.equal(courselessSentence({ people_below: 1, roles_needing: 1 }), '1 person is below the level their role needs; 1 role needs it')
    assert.equal(courselessSentence({ people_below: 1, roles_needing: 2 }), '1 person is below the level their role needs; 2 roles need it')
  })

  it('does not say "0 roles need it" when no live role lists the competency', () => {
    assert.equal(courselessSentence({ people_below: 4, roles_needing: 0 }), '4 people are below the level their role needs')
  })

  it('writes a thousand with its separator, like every other figure on the Dashboard', () => {
    assert.equal(courselessSentence({ people_below: 1234, roles_needing: 2 }), `${(1234).toLocaleString()} people are below the level their role needs; 2 roles need it`)
  })
})

describe('what the list says about itself', () => {
  it('names how many competencies with a gap have no course, and that the list shows the top of them', () => {
    const rows = Array.from({ length: 20 }, (_, i) => row({ competency_id: i + 1 }))

    assert.equal(courselessSummary(top({ rows, without_course_with_gap: 37 })), '37 competencies with a gap have no course yet. These 20 have the most people below the level.')
  })

  it('says nothing about "the top" when the whole list is on screen, and agrees in the singular', () => {
    assert.equal(courselessSummary(top({ rows: [row(), row({ competency_id: 2 })], without_course_with_gap: 2 })), '2 competencies with a gap have no course yet.')
    assert.equal(courselessSummary(top()), '1 competency with a gap has no course yet.')
  })
})

describe('the empty list', () => {
  it('is the owner\'s sentence, and nothing more when every competency has a course', () => {
    assert.equal(courselessEmpty(top({ rows: [], without_course_with_gap: 0, total_without_course: 0 })), 'Every competency that people have a gap on already has a course.')
  })

  it('says what is behind it when other competencies still have no course: nobody is below their level', () => {
    assert.equal(
      courselessEmpty(top({ rows: [], without_course_with_gap: 0, total_without_course: 10 })),
      'Every competency that people have a gap on already has a course. 10 other competencies have no course yet, but nobody who has been measured is below the level they need.',
    )
    assert.match(courselessEmpty(top({ rows: [], without_course_with_gap: 0, total_without_course: 1 })), /1 other competency has no course yet, .* the level it needs\.$/)
  })
})

describe('the confirmation', () => {
  it('says "Course added" with the competency and the course', () => {
    assert.equal(courseAddedMessage({ competency: 'Negotiation', course: 'Negotiation basics', alreadyLinked: false }), 'Course added. Negotiation now has “Negotiation basics”.')
  })

  it('says nothing changed when the course was already there (a second click, or somebody was first)', () => {
    assert.equal(courseAddedMessage({ competency: 'Negotiation', course: 'Negotiation basics', alreadyLinked: true }), '“Negotiation basics” was already added to Negotiation. Nothing changed.')
  })
})

describe('every error is a sentence a person can act on', () => {
  it('a refusal for lack of rights says who to ask', () => {
    assert.match(addCourseError(403, 'You do not have permission to perform this action.'), /Ask an administrator or HR/)
  })

  it('a missing course and a missing competency are told apart and each says what to do', () => {
    assert.equal(addCourseError(404, 'Course not found.'), 'That course no longer exists. Pick another one.')
    assert.equal(addCourseError(404, 'Competency not found.'), 'This competency no longer exists. Reload the page to see the current list.')
  })

  it('the server\'s own sentence is shown for a refusal that is already written for a person (the approval gate, another organisation\'s record)', () => {
    const gate = 'Approval is switched on for this organisation, so only approved competencies can be added to a course. Not approved: Gamma (waiting for approval). Approve them first, or take them out of the list.'
    assert.equal(addCourseError(422, gate), gate)
    assert.match(addCourseError(409, 'This course and competency are already linked in a record that belongs to another organisation. Ask support to clean it up.'), /Ask support/)
    assert.match(addCourseError(422, null), /Check the choice and try again/)
  })

  it('a failure on the way (no status) says to check the connection', () => {
    assert.equal(addCourseError(null, null), 'The course could not be added. Check your connection and try again.')
    assert.equal(addCourseError(500, 'Server error'), 'The course could not be added. Check your connection and try again.')
  })

  it('the list that cannot be loaded says why, and what to do', () => {
    assert.match(courselessLoadError(403), /Ask an administrator to give you access under Role & Permissions/)
    assert.equal(courselessLoadError(404), 'This list is not available on this server yet.')
    assert.match(courselessLoadError(503), /Check your connection and try again/)
    assert.match(courselessLoadError(null), /try again/)
  })

  it('the list that is on screen but could not be refreshed says it may be out of date, and what to do', () => {
    assert.equal(courselessRefreshError(), 'The list could not be refreshed, so it may be out of date. Check your connection and try again.')
  })
})

describe('who may add a course', () => {
  it('is the server\'s own rule (`profile:admin,hr`): an administrator, an HR manager and an HR executive, and nobody else of the nine roles', () => {
    const allowed = ALL_ROLES.filter((role) => canAddCourse(role))

    assert.equal(ALL_ROLES.length, 9)
    assert.deepEqual([...allowed].sort(), ['administrator', 'hr_executive', 'hr_manager'])
    for (const role of ALL_ROLES) assert.equal(canAddCourse(role), ['administrator', 'hr_manager', 'hr_executive'].includes(role), role)
  })

  it('is no for nobody signed in', () => {
    assert.equal(canAddCourse(null), false)
    assert.equal(canAddCourse(undefined), false)
  })
})

describe('the two sentences that tell the person what the list and the button do', () => {
  it('says the list is the whole organisation\'s and that the choices at the top of the page do not change it', () => {
    assert.equal(COURSELESS_SCOPE_NOTE, 'This list covers the whole organisation; the choices at the top of the page do not change it.')
  })

  it('says what a click does besides the link: the people who asked HR for a course are given this one', () => {
    assert.equal(ADD_COURSE_CONSEQUENCE, 'People who asked HR for a course for this competency are given this course as soon as you add it.')
  })
})
