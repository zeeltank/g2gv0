import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  SCOPE_OF_TAB, barShare, doneWhenLine, foundLine, guideHref, journeysForTab, moduleOfStepKey, nextUnfinished, parseReturnKey, personNextText, pickJourney, pickNextStep, progressFraction, progressSentence,
  progressFromSteps, resolveStepHref, splitSteps, stateLine, statusText, stepsOfScope, tabOfScope, tabsFor, unopenedCount, withReturnMarker,
} from './guide'
import { journey, overview, progress, setupUserStep, step, summary, useOrgStep } from './fixtures'

describe('which tabs a person is offered', () => {
  it('a journey tab only when the person has a step of that scope, People only for a manager', () => {
    const both = summary({ setup: progress(0, 2), mine: progress(0, 1) })
    const setupOnly = summary({ module: 'organization', setup: progress(1, 4), mine: progress(0, 0) })
    const useOnly = summary({ module: 'task', setup: progress(0, 0), mine: progress(0, 2) })

    assert.deepEqual(tabsFor(overview([both])), ['setup', 'start'], 'Organisation setup first: it is where a person who may configure the organisation starts')
    assert.deepEqual(tabsFor(overview([useOnly])), ['start'], 'nothing to set up: no empty tab')
    assert.deepEqual(tabsFor(overview([setupOnly])), ['setup'], 'nothing to start: no empty tab')
    assert.deepEqual(tabsFor(overview([setupOnly, useOnly])), ['setup', 'start'], 'the two journeys together')
    assert.deepEqual(tabsFor(overview([both], { canManage: true })), ['setup', 'start', 'people'])
    assert.deepEqual(tabsFor(overview([useOnly], { canManage: true })), ['start', 'people'])
    assert.deepEqual(tabsFor(overview([], { canManage: true })), ['people'], 'a manager with no journey still has the people list')
    assert.deepEqual(tabsFor(overview([])), [])
  })

  it('counts a journey whose only setup step was skipped, because the skipped step is still theirs to see', () => {
    assert.deepEqual(tabsFor(overview([summary({ setup: progress(0, 0, 1), mine: progress(0, 0) })])), ['setup'])
  })

  it('offers nothing before the first answer and nothing to a person with no role', () => {
    assert.deepEqual(tabsFor(null), [])
    assert.deepEqual(tabsFor(overview([], { notice: 'no_role', canManage: true })), [])
  })
})

describe('which journeys a tab lists', () => {
  const hrms = summary({ module: 'hrms', setup: progress(8, 8), mine: progress(1, 3) })
  const crm = summary({ module: 'crm', title: 'Sales and marketing', setup: progress(2, 6), mine: progress(0, 0) })
  const task = summary({ module: 'task', title: 'Tasks', setup: progress(0, 0), mine: progress(0, 4) })
  const lms = summary({ module: 'lms', title: 'Learning', setup: progress(1, 5), mine: progress(2, 2) })

  it('keeps only the journeys that have a step on that tab, the ones with something left first, each group in the server\'s order', () => {
    assert.deepEqual(journeysForTab([hrms, crm, task, lms], 'setup').map((j) => j.module), ['crm', 'lms', 'hrms'])
    assert.deepEqual(journeysForTab([hrms, crm, task, lms], 'start').map((j) => j.module), ['hrms', 'task', 'lms'])
  })

  it('opens on the journey the address asks for when the person has it, otherwise the first one listed, otherwise none', () => {
    const listed = journeysForTab([hrms, crm, lms], 'setup')

    assert.equal(pickJourney(listed, 'hrms'), 'hrms')
    assert.equal(pickJourney(listed, 'task'), 'crm', 'a journey the person does not have is not opened')
    assert.equal(pickJourney(listed, null), 'crm')
    assert.equal(pickJourney([], 'hrms'), null)
  })

  it('names the next journey with something left, and counts the ones not opened yet', () => {
    const listed = journeysForTab([hrms, crm, lms], 'setup')

    assert.equal(nextUnfinished(listed, 'crm', 'setup')?.module, 'lms')
    assert.equal(nextUnfinished(listed, 'lms', 'setup')?.module, 'crm')
    assert.equal(nextUnfinished([hrms], 'hrms', 'setup'), null)
    assert.equal(unopenedCount([hrms, summary({ module: 'crm', isNew: true }), summary({ module: 'lms', isNew: true })]), 2)
  })
})

describe('progress words', () => {
  it('writes counts, never a percentage, and keeps skipped steps apart from done ones', () => {
    assert.equal(progressFraction(progress(3, 8)), '3 of 8')
    assert.equal(progressSentence(progress(3, 8)), '3 of 8 done')
    assert.equal(progressSentence(progress(3, 8, 2)), '3 of 8 done, 2 skipped')
    assert.equal(progressSentence(progress(0, 0, 1)), 'Nothing left, 1 skipped')
    assert.equal(progressSentence(progress(0, 0)), 'Nothing to do')
    assert.ok(!/%/.test(progressSentence(progress(4, 8))))
  })

  it('draws the bar from done over total, and not at all for a group with no steps', () => {
    assert.equal(barShare(progress(3, 8)), 0.375)
    assert.equal(barShare(progress(8, 8)), 1)
    assert.equal(barShare(progress(0, 0)), 0)
    assert.equal(barShare(progress(9, 8)), 1, 'never past the end')
  })
})

describe('the words on a step', () => {
  it('writes every status as text, and names what a waiting step waits for', () => {
    assert.equal(statusText(step({ status: 'done' })), 'Done')
    assert.equal(statusText(step({ status: 'todo' })), 'To do')
    assert.equal(statusText(step({ status: 'skipped' })), 'Skipped')
    assert.equal(statusText(step({ status: 'waiting', waitingOn: { key: 'hrms.departments', title: 'Add departments' } })), 'Waiting on Add departments')
    assert.equal(statusText(step({ status: 'waiting', waitingOn: null })), 'Waiting')
  })

  it('says what the system found, from `detail` as written, else how far a counting step is, else nothing', () => {
    assert.equal(foundLine(step({ detail: '4 leave types' })), 'Found 4 leave types')
    assert.equal(foundLine(step({ detail: null, progress: { have: 1, need: 2 } })), 'Found 1 of 2')
    assert.equal(foundLine(step({ detail: '  ', progress: null })), null)
    assert.equal(foundLine(step({ detail: null, progress: null })), null)
    assert.equal(foundLine(step({ detail: '3 departments', progress: { have: 3, need: 1 } })), 'Found 3 departments', 'the server\'s own words win over the counts')
  })

  it('puts "Found" only before a count; a whole sentence is shown as it is, and a count of zero says nothing', () => {
    assert.equal(foundLine(step({ detail: 'Still blank: registered address, industry', progress: null })), 'Still blank: registered address, industry', 'not "Found Still blank"')
    assert.equal(foundLine(step({ detail: 'Not started yet', progress: null })), 'Not started yet')
    assert.equal(foundLine(step({ detail: 'Filled in', progress: null })), 'Filled in')
    assert.equal(foundLine(step({ detail: '3 of 9 standard roles', progress: { have: 3, need: 9 } })), 'Found 3 of 9 standard roles')
    assert.equal(foundLine(step({ detail: null, progress: { have: 0, need: 1 } })), null, '"Found 0 of 1" means nothing to a person: the Done when line carries it')
    assert.equal(foundLine(step({ detail: null, progress: { have: 0, need: 2 } })), null)
    assert.equal(foundLine(step({ detail: null, progress: { have: 1, need: 2 } })), 'Found 1 of 2', 'a partial count still helps')
  })

  it('says what makes the step done, lowering the first word unless it is an acronym', () => {
    assert.equal(doneWhenLine('At least one leave type exists'), 'Done when at least one leave type exists')
    assert.equal(doneWhenLine('HR policies are published.'), 'Done when HR policies are published')
    assert.equal(doneWhenLine('Two people have a manager'), 'Done when two people have a manager')
    assert.equal(doneWhenLine('   '), null)
  })

  it('names who set a step aside and when, in a short date', () => {
    assert.equal(stateLine(step({ state: null })), null)
    assert.equal(stateLine(step({ state: { status: 'skipped', by: 'Asha Patel', at: '2026-12-21T10:00:00Z', note: 'No night shift' } })), 'Skipped by Asha Patel on 21 Dec 2026')
    assert.equal(stateLine(step({ state: { status: 'acknowledged', by: null, at: null, note: null } })), 'Marked as done')
    assert.equal(stateLine(step({ state: { status: 'acknowledged', by: 'Ravi', at: 'not a date', note: null } })), 'Marked as done by Ravi')
  })
})

describe('the next step and the split of a journey', () => {
  const steps = [
    step({ key: 'a.one', status: 'done' }),
    step({ key: 'a.two', status: 'skipped' }),
    step({ key: 'a.three', status: 'waiting', waitingOn: { key: 'a.four', title: 'Four' } }),
    step({ key: 'a.four', status: 'todo' }),
    step({ key: 'a.five', status: 'todo' }),
    step({ key: 'a.six', status: 'done' }),
  ]

  it('is the first step still to do: not a done one, a skipped one or one that waits', () => {
    assert.equal(pickNextStep(steps)?.key, 'a.four')
    assert.equal(pickNextStep(steps.filter((s) => s.status !== 'todo')), null)
    assert.equal(pickNextStep([]), null)
  })

  it('puts done steps under "completed" and everything else in the server\'s order', () => {
    const split = splitSteps(steps)

    assert.equal(split.next?.key, 'a.four')
    assert.deepEqual(split.open.map((s) => s.key), ['a.two', 'a.three', 'a.four', 'a.five'])
    assert.deepEqual(split.completed.map((s) => s.key), ['a.one', 'a.six'])
  })

  it('counts progress from the steps on screen, with skipped steps outside the total', () => {
    assert.deepEqual(progressFromSteps(steps), { done: 2, total: 5, skipped: 1 })
    assert.deepEqual(progressFromSteps([]), { done: 0, total: 0, skipped: 0 })
  })

  it('keeps the steps of one SCOPE for a tab: a use step shared by the organisation is on Organisation setup, a personal setup step is on My start', () => {
    const mixed = journey([step({ key: 'x.a' }), setupUserStep({ key: 'x.b' }), useOrgStep({ key: 'x.c' }), step({ key: 'x.d', kind: 'use', scope: 'user' })])

    assert.deepEqual(stepsOfScope(mixed, SCOPE_OF_TAB.setup).map((s) => s.key), ['x.a', 'x.c'])
    assert.deepEqual(stepsOfScope(mixed, SCOPE_OF_TAB.start).map((s) => s.key), ['x.b', 'x.d'])
    assert.deepEqual(stepsOfScope(null, 'user'), [])
    assert.equal(tabOfScope('org'), 'setup')
    assert.equal(tabOfScope('user'), 'start')
  })
})

describe('where a step\'s button goes', () => {
  const menu = (map: Record<string, string>) => (link: string) => map[link] ?? '/dashboard'

  it('is the path from the person\'s own menu when the link is a menu link', () => {
    const resolve = menu({ '/module/hrit-solutions/leave-management/leave-configuration': '/module/12/34/56' })

    assert.equal(resolveStepHref('/module/hrit-solutions/leave-management/leave-configuration', resolve), '/module/12/34/56')
  })

  it('is nothing when the person\'s menu has no such screen: never the dashboard, which is not what the button says', () => {
    assert.equal(resolveStepHref('/module/hrit-solutions/payroll/run', menu({})), null)
    assert.equal(resolveStepHref('', menu({})), null)
    assert.equal(resolveStepHref('hrit-solutions/payroll', menu({})), null)
  })

  it('is the address itself for a route that is not a menu link', () => {
    assert.equal(resolveStepHref('/platform-services/communication', menu({})), '/platform-services/communication')
    assert.equal(resolveStepHref('/organization/setup', menu({})), '/organization/setup')
    assert.equal(resolveStepHref('/module/12/34/56', menu({})), '/module/12/34/56', 'an address that already has its ids')
  })

  it('marks the address so the screen it leads to can show the way back, keeping a query and a fragment', () => {
    assert.equal(withReturnMarker('/module/12/34/56', 'hrms.leave_types'), '/module/12/34/56?ob=hrms.leave_types')
    assert.equal(withReturnMarker('/platform-services/communication?tab=rules', 'platform.communication'), '/platform-services/communication?tab=rules&ob=platform.communication')
    assert.equal(withReturnMarker('/x#top', 'hrms.a'), '/x?ob=hrms.a#top')
  })
})

describe('the return bar\'s reading of the address', () => {
  it('accepts a step key the catalogue could have written and nothing else', () => {
    assert.equal(parseReturnKey('hrms.leave_types'), 'hrms.leave_types')
    assert.equal(parseReturnKey('platform.field-settings'), 'platform.field-settings')
    for (const bad of [null, undefined, '', 'hrms', 'hrms.', '.leave', 'unknown.step', 'HRMS.leave', 'hrms.leave types', 'hrms.<script>', `hrms.${'a'.repeat(100)}`, '../hrms.a']) {
      assert.equal(parseReturnKey(bad), null, String(bad))
    }
  })

  it('names the journey a key belongs to', () => {
    assert.equal(moduleOfStepKey('crm.first_lead'), 'crm')
    assert.equal(moduleOfStepKey('organization.departments'), 'organization')
  })

  it('builds the way back: pinned in a module\'s strip, a chosen journey on the central page, the first tab (Organisation setup) left out', () => {
    assert.equal(guideHref({ module: 'hrms', pinned: true }), '/platform-services/onboarding?module=hrms')
    assert.equal(guideHref({ module: 'hrms', pinned: true, tab: 'setup' }), '/platform-services/onboarding?module=hrms', 'the default tab is not written')
    assert.equal(guideHref({ module: 'hrms', pinned: true, tab: 'start' }), '/platform-services/onboarding?module=hrms&tab=start')
    assert.equal(guideHref({ module: 'crm' }), '/platform-services/onboarding?journey=crm')
    assert.equal(guideHref({ module: 'crm', tab: 'setup' }), '/platform-services/onboarding?journey=crm')
    assert.equal(guideHref({ module: 'crm', tab: 'start' }), '/platform-services/onboarding?tab=start&journey=crm')
  })
})

describe('the next step column of the People table', () => {
  it('is the title of the step, or a plain reason when there is none', () => {
    assert.equal(personNextText({ done: 1, total: 3, next: 'Apply for your first leave' }), 'Apply for your first leave')
    assert.equal(personNextText({ done: 3, total: 3, next: null }), 'Everything is done')
    assert.equal(personNextText({ done: 0, total: 0, next: null }), 'No steps for this role')
    assert.equal(personNextText({ done: 1, total: 3, next: null }), 'Nothing to do right now')
  })
})
