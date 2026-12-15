import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  actionsFor, allActions, eventRunsWords, groupByModule, NO_SUBJECT_REASON, offeredScopes, scopeWords, triggerAllowedFor, triggerHasSubject, triggerOf, usableTemplates, waitMax,
  waitProblem, whyActionNotOffered, WAIT_ACTION,
} from './offers'
import { ASSESSED, CERT_EXPIRING, ENROL, GAP_FLAGGED, HIRED, NOTIFY, registryFixture, SYNTHETIC_CLOSE_LEADS as CLOSE_LEADS } from './test-fixtures'

/**
 * Hand-written expectations: the registry is narrowed to what the server would accept for the scope, so a person is not offered a dead end. The catalogue is the server's own
 * (test-fixtures.ts); the one step that changes shared records is the fixtures' SYNTHETIC one, because the server has none yet.
 */

describe('offeredScopes', () => {
  it('lists the scopes the registry offers, narrowest first', () => {
    assert.deepEqual(offeredScopes(registryFixture()), ['personal', 'team', 'department', 'role', 'tenant'])
  })

  it('narrows to what the host screen allows and keeps the order', () => {
    assert.deepEqual(offeredScopes(registryFixture(), ['tenant', 'personal']), ['personal', 'tenant'])
    assert.deepEqual(offeredScopes(registryFixture(), ['personal']), ['personal'])
  })

  it('never offers a scope the registry does not list, even when the host allows it', () => {
    const registry = registryFixture({ scopes: [{ key: 'personal', targets: ['owner'] }] })
    assert.deepEqual(offeredScopes(registry, ['personal', 'tenant']), ['personal'])
  })

  it('offers nothing when the host allows nothing the registry has', () => {
    assert.deepEqual(offeredScopes(registryFixture(), []), [])
  })
})

describe('usableTemplates', () => {
  it('offers every template when every scope may be chosen', () => {
    assert.equal(usableTemplates(registryFixture()).length, 6)
  })

  it('offers only the templates whose scope the host allows', () => {
    assert.deepEqual(usableTemplates(registryFixture(), ['personal']).map((t) => t.key), ['personal.reminder', 'personal.recurring_task'])
    assert.deepEqual(usableTemplates(registryFixture(), ['department']).map((t) => t.key), ['department.weekly_review'])
  })

  it('offers only the templates of the scope the host fixed', () => {
    assert.deepEqual(usableTemplates(registryFixture(), undefined, 'tenant').map((t) => t.key), ['hr.new_hire_welcome', 'capability.gap_review', 'lms.manager_course_due'])
  })

  it('offers nothing when the host allows no scope any template has', () => {
    assert.deepEqual(usableTemplates(registryFixture(), ['team']), [])
  })
})

describe('scopeWords', () => {
  it('gives the words a scope allows, straight from the registry', () => {
    assert.deepEqual(scopeWords(registryFixture(), 'personal'), ['owner', 'subject'])
    assert.deepEqual(scopeWords(registryFixture(), 'team'), ['owner', 'subject', 'team', 'user'])
  })

  it('gives nothing for a scope the registry does not list', () => {
    assert.deepEqual(scopeWords(registryFixture({ scopes: [] }), 'team'), [])
  })
})

describe('events', () => {
  it('finds an event by its type, and says so when there is none', () => {
    assert.equal(triggerOf(registryFixture(), 'employee.hired'), HIRED)
    assert.equal(triggerOf(registryFixture(), 'nothing.here'), null)
  })

  it('offers an event about a person to every scope and one that is not about a person only to a role or the whole organisation', () => {
    for (const scope of ['personal', 'team', 'department', 'role', 'tenant'] as const) assert.equal(triggerAllowedFor(HIRED, scope), true, scope)
    assert.equal(triggerAllowedFor(GAP_FLAGGED, 'personal'), false)
    assert.equal(triggerAllowedFor(GAP_FLAGGED, 'team'), false)
    assert.equal(triggerAllowedFor(GAP_FLAGGED, 'department'), false)
    assert.equal(triggerAllowedFor(GAP_FLAGGED, 'role'), true)
    assert.equal(triggerAllowedFor(GAP_FLAGGED, 'tenant'), true)
  })

  it('says a personal workflow is always about a person, whatever starts it', () => {
    assert.equal(triggerHasSubject('manual', null, 'personal'), true)
    assert.equal(triggerHasSubject('schedule', null, 'personal'), true)
  })

  it('says an event workflow is about a person only when the event names one', () => {
    assert.equal(triggerHasSubject('event', CERT_EXPIRING, 'tenant'), true)
    assert.equal(triggerHasSubject('event', GAP_FLAGGED, 'tenant'), false)
    assert.equal(triggerHasSubject('event', null, 'tenant'), false)
  })

  it('says a schedule or a press of Run for a department, a role or the organisation is about nobody in particular', () => {
    assert.equal(triggerHasSubject('schedule', null, 'department'), false)
    assert.equal(triggerHasSubject('manual', null, 'tenant'), false)
    assert.equal(triggerHasSubject('', null, 'team'), false)
  })
})

describe('R3-11: what an event workflow does when the event happens', () => {
  // The engine (EventIntake::scopeMatches) reaches a workflow only for the people inside its scope: the owner, the manager's reports, the department, the people holding the role.
  it('says "once for each person it happens to" only for a whole-organisation workflow, which really reaches everyone', () => {
    assert.equal(eventRunsWords(HIRED, 'tenant'), 'It runs once for each person it happens to.')
  })

  it('says a personal workflow runs only when it happens to its owner', () => {
    assert.equal(eventRunsWords(HIRED, 'personal'), 'It runs only when it happens to you.')
  })

  it('says a team workflow runs only for the people who report to its manager, a department workflow only for the department and a role workflow only for the people with that role', () => {
    assert.equal(eventRunsWords(HIRED, 'team'), 'It runs only for people who report to you, once for each one it happens to.')
    assert.equal(eventRunsWords(HIRED, 'department'), 'It runs only for people in the department, once for each one it happens to.')
    assert.equal(eventRunsWords(HIRED, 'role'), 'It runs only for people with the role, once for each one it happens to.')
  })

  it('says an event that is not about one person runs once each time it happens, for the scopes that may use it', () => {
    assert.equal(eventRunsWords(GAP_FLAGGED, 'role'), 'It is not about one person: it runs once each time it happens.')
    assert.equal(eventRunsWords(GAP_FLAGGED, 'tenant'), 'It is not about one person: it runs once each time it happens.')
  })

  it('says why, and not that it runs, for an event that is not about a person on a scope that is about one', () => {
    for (const scope of ['personal', 'team', 'department'] as const) assert.equal(eventRunsWords(GAP_FLAGGED, scope), NO_SUBJECT_REASON, scope)
  })

  it('never uses a word the screen must not show', () => {
    for (const scope of ['personal', 'team', 'department', 'role', 'tenant'] as const) {
      for (const event of [HIRED, GAP_FLAGGED]) assert.doesNotMatch(eventRunsWords(event, scope), /scope|trigger|subject|payload/i, `${event.type} ${scope}`)
    }
  })
})

describe('steps', () => {
  const withRecords = registryFixture({ actions: [NOTIFY, ENROL, CLOSE_LEADS] })

  it('offers a personal workflow only the everyday steps', () => {
    assert.deepEqual(actionsFor(withRecords, 'personal').map((a) => a.key), ['notify', 'wait'])
  })

  it('keeps a step that changes shared records for a role or the whole organisation', () => {
    assert.deepEqual(actionsFor(withRecords, 'team').map((a) => a.key), ['notify', 'lms.enrol', 'wait'])
    assert.deepEqual(actionsFor(withRecords, 'department').map((a) => a.key), ['notify', 'lms.enrol', 'wait'])
    assert.deepEqual(actionsFor(withRecords, 'role').map((a) => a.key), ['notify', 'lms.enrol', 'crm.close_stale_leads', 'wait'])
    assert.deepEqual(actionsFor(withRecords, 'tenant').map((a) => a.key), ['notify', 'lms.enrol', 'crm.close_stale_leads', 'wait'])
  })

  it('adds the built-in Wait when the registry leaves it out, and does not add it twice when it is there', () => {
    assert.deepEqual(allActions(registryFixture({ actions: [NOTIFY] })).map((a) => a.key), ['notify', 'wait'])
    assert.equal(allActions(registryFixture()).filter((a) => a.key === 'wait').length, 1)
    assert.equal(allActions(registryFixture({ actions: [NOTIFY] }))[1], WAIT_ACTION)
  })

  it('explains why a step that is on the form no longer fits', () => {
    assert.equal(whyActionNotOffered(ENROL, 'personal'), 'A personal workflow can only remind you or give you tasks.')
    assert.equal(whyActionNotOffered(CLOSE_LEADS, 'team'), 'This step changes shared records, so it needs a workflow for a role or the whole organisation.')
    assert.equal(whyActionNotOffered(NOTIFY, 'personal'), null)
    assert.equal(whyActionNotOffered(CLOSE_LEADS, 'tenant'), null)
  })
})

describe('groupByModule', () => {
  it('puts the everyday steps first and the other modules by their name on screen, keeping the registry order inside a group', () => {
    const groups = groupByModule(registryFixture({ actions: [ENROL, NOTIFY, CLOSE_LEADS] }).actions)
    assert.deepEqual(groups.map((g) => [g.module, g.label, g.items.map((a) => a.key)]), [
      ['platform', 'Everyday steps', ['notify']],
      ['lms', 'Learning', ['lms.enrol']],
      ['crm', 'Sales and marketing', ['crm.close_stale_leads']],
    ])
  })

  it('groups events the same way', () => {
    const groups = groupByModule([HIRED, GAP_FLAGGED, CERT_EXPIRING, ASSESSED])
    assert.deepEqual(groups.map((g) => g.label), ['Capability', 'Learning', 'People and HR'])
    assert.deepEqual(groups[0].items.map((t) => t.type), ['capability.course_gap_flagged', 'certification.expiring'])
  })

  it('names a module nobody has named after its key, so a new module shows up on its own', () => {
    assert.equal(groupByModule([{ module: 'finance_ops' }])[0].label, 'Finance ops')
  })

  it('gives nothing for nothing', () => {
    assert.deepEqual(groupByModule([]), [])
  })
})

describe('wait limits: 30 days, counted in the unit that was chosen', () => {
  it('allows 43,200 minutes, 720 hours or 30 days', () => {
    assert.equal(waitMax('minutes'), 43200)
    assert.equal(waitMax('hours'), 720)
    assert.equal(waitMax('days'), 30)
  })

  it('accepts a wait that fits and says nothing', () => {
    assert.equal(waitProblem('2', 'days'), null)
    assert.equal(waitProblem('30', 'days'), null)
    assert.equal(waitProblem('720', 'hours'), null)
    assert.equal(waitProblem('1', 'minutes'), null)
  })

  it('says what the server says for a wait that is too long, however the unit is counted', () => {
    assert.equal(waitProblem('31', 'days'), 'A workflow can wait at most 30 days.')
    assert.equal(waitProblem('721', 'hours'), 'A workflow can wait at most 30 days.')
    assert.equal(waitProblem('43201', 'minutes'), 'A workflow can wait at most 30 days.')
  })

  it('says what the server says for a wait that is empty, zero, fractional or not a number', () => {
    const said = 'Enter how long to wait, as a whole number of 1 or more.'
    assert.equal(waitProblem('', 'days'), said)
    assert.equal(waitProblem('0', 'days'), said)
    assert.equal(waitProblem('1.5', 'days'), said)
    assert.equal(waitProblem('soon', 'days'), said)
  })
})
