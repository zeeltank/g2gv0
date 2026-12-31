import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { PlatformApiError } from '@/lib/platform/client'
import { allSentences, failureOf, pathsOf } from './failure'
import { basePayload, capital, endable, hasAnyRule, inForcePayload, levelFor, organisationLevel, headerDay, organisationScope, savedStart, scopeKey, takenIds } from './levels'
import { groupAreas, hubsFor, moduleLabel, modulesWithAreas } from './modules'
import { balanceChange, leaveTypeOf, stripFromPoints, stripModel } from './preview-model'
import { changedSentences, firstSentences } from './sentences'
import { chipKind, chipKindOfDetail } from './status'
import { areaFixture, areasFixture, detailFixture, previewFor, rulesFixture, sentencesFixture } from './fake-client'
import { ORGANISATION_SCOPE } from './payload'

describe('which chip an area shows', () => {
  it('says Not set up before a rule exists, even for an area that has an on / off', () => {
    assert.deepEqual(chipKind({ status: 'not_set_up', live: { live: false, from: null }, scheduled_from: null }), { id: 'not_set_up', from: null })
    assert.deepEqual(chipKind({ status: 'not_set_up', live: null, scheduled_from: null }), { id: 'not_set_up', from: null })
  })

  it('says Not turned on for a rule that is saved and not in use, and On from a day once it is', () => {
    assert.equal(chipKind({ status: 'customised', live: { live: false, from: null }, scheduled_from: null }).id, 'not_live')
    assert.deepEqual(chipKind({ status: 'customised', live: { live: true, from: '2027-04-01' }, scheduled_from: null }), { id: 'live', from: '2027-04-01' })
  })

  it('says Scheduled and Customised for an area with no on / off', () => {
    assert.deepEqual(chipKind({ status: 'scheduled', live: null, scheduled_from: '2027-06-01' }), { id: 'scheduled', from: '2027-06-01' })
    assert.equal(chipKind({ status: 'customised', live: null, scheduled_from: null }).id, 'customised')
  })

  it('works the same out of an open area: nothing saved, a change that is only coming, a rule in force', () => {
    assert.equal(chipKindOfDetail({ levels: [], live: null }).id, 'not_set_up')
    const detail = detailFixture({ live: null })
    assert.equal(chipKindOfDetail(detail).id, 'customised')
    const coming = detailFixture({ live: null, levels: [{ ...detail.levels[0], in_force: null, scheduled: { ...detail.levels[0].in_force!, effective_from: '2027-06-01' }, status: 'scheduled' }] })
    assert.deepEqual(chipKindOfDetail(coming), { id: 'scheduled', from: '2027-06-01' })
  })
})

describe('the groups a rule applies to', () => {
  const detail = detailFixture({
    levels: [
      ...detailFixture().levels,
      { scope_type: 'department', scope_id: 5, applies_to: 'the Sales department', status: 'in_force', in_force: { ...detailFixture().levels[0].in_force!, scope_type: 'department', scope_id: 5 }, scheduled: null },
      { scope_type: 'category', scope_id: 'contract', applies_to: 'Contract staff', status: 'ended', in_force: null, scheduled: null },
    ],
  })

  it('finds the level for everyone, and falls back to the organisation scope when nothing is saved', () => {
    assert.equal(organisationLevel(detail.levels)?.applies_to, 'everyone')
    assert.deepEqual(organisationScope([]), ORGANISATION_SCOPE)
    assert.equal(scopeKey({ scope_type: 'department', scope_id: 5 }), 'department:5')
    assert.equal(levelFor(detail.levels, { scope_type: 'department', scope_id: 5 })?.applies_to, 'the Sales department')
  })

  it('starts the form from the change that is scheduled, else the one in force', () => {
    const org = detail.levels[0]
    assert.deepEqual(basePayload(org), org.in_force!.payload)
    const scheduled = { ...org, scheduled: { ...org.in_force!, payload: { cycle_start_month: 4, leave_types: { '12': rulesFixture({ amount: 24 }) } } } }
    assert.equal((basePayload(scheduled)!.leave_types as Record<string, { amount: number }>)['12'].amount, 24)
    assert.deepEqual(inForcePayload(scheduled), org.in_force!.payload, 'the rule in force today is not the scheduled one')
    assert.equal(basePayload(null), null)
  })

  it('names the day the saved rule starts: the scheduled one first, else the one in force, else none', () => {
    const org = detail.levels[0]
    assert.equal(savedStart(org), org.in_force!.effective_from)
    const scheduled = { ...org, scheduled: { ...org.in_force!, effective_from: '2027-04-01', payload: { cycle_start_month: 4, leave_types: { '12': rulesFixture({ amount: 24 }) } } } }
    assert.equal(savedStart(scheduled), '2027-04-01')
    assert.equal(savedStart({ ...org, in_force: null }), null, 'nothing saved, no day')
    assert.equal(savedStart(null), null)
  })

  it('names for the phone header the saved rule\u2019s day, or the draft\u2019s day as a change', () => {
    const org = detail.levels[0]
    assert.deepEqual(headerDay(savedStart(org), false), { saved: org.in_force!.effective_from, change: false }, 'no draft: when the rule started, not the date of a change nobody is making')
    assert.deepEqual(headerDay(savedStart(org), true), { saved: null, change: true }, 'a draft: the draft’s own day, as a change')
    assert.deepEqual(headerDay(savedStart({ ...org, in_force: null }), true), { saved: null, change: false }, 'a first rule is not a change')
    assert.deepEqual(headerDay(savedStart(null), false), { saved: null, change: false })
  })

  it('lets only an exception that is in force or coming be ended, and offers a department only once', () => {
    assert.equal(endable(detail.levels[0]), false)
    assert.equal(endable(detail.levels[1]), true)
    assert.equal(endable(detail.levels[2]), false, 'an ended exception is history')
    assert.deepEqual([...takenIds(detail.levels, 'department')], ['5'])
    assert.deepEqual([...takenIds(detail.levels, 'category')], [], 'an ended one can be added again')
    assert.equal(hasAnyRule(detail), true)
    assert.equal(hasAnyRule({ levels: [] }), false)
    assert.equal(capital('the Sales department'), 'The Sales department')
  })
})

describe('the list', () => {
  const areas = [
    areaFixture(),
    areaFixture({ key: 'talent.probation', module: 'talent', title: 'Probation' }),
    areaFixture({ key: 'hrms.holidays', module: 'hrms', title: 'Holidays' }),
  ]

  it('names a module as the product does, and a module it has not heard of from its key', () => {
    assert.equal(moduleLabel('hrms'), 'HRMS')
    assert.equal(moduleLabel('crm'), 'Sales & Marketing')
    assert.equal(moduleLabel('platform_services'), 'Platform services')
  })

  it('groups the areas under their module in the order the server listed them, and narrows to one module', () => {
    assert.deepEqual(modulesWithAreas(areas), ['hrms', 'talent'])
    assert.deepEqual(groupAreas(areas, null).map((group) => [group.label, group.areas.length]), [['HRMS', 2], ['Talent', 1]])
    assert.deepEqual(groupAreas(areas, 'talent').map((group) => group.label), ['Talent'])
    const hubs = areasFixture().hubs
    assert.equal(hubsFor(hubs, 'talent').length, 0)
    assert.equal(hubsFor(hubs, 'hrms').length, 1)
    assert.equal(hubsFor(hubs, null).length, 1)
  })
})

describe('the server’s sentences, side by side', () => {
  it('says which sentences changed and what they were', () => {
    const before = sentencesFixture(21)
    const after = [...sentencesFixture(24).slice(0, 2), { key: 'new.12', label: 'Casual leave', sentence: 'New.', short: 'half days' }]
    assert.deepEqual(changedSentences(before, after), [
      { key: 'arrives.12', label: 'Casual leave', before: '21 days a year', after: '24 days a year' },
      { key: 'new.12', label: 'Casual leave', before: null, after: 'half days' },
      { key: 'runs_out.12', label: 'Casual leave', before: 'extra days unpaid', after: null },
    ])
    assert.deepEqual(changedSentences(before, before), [])
    assert.equal(changedSentences(null, before).length, 3)
  })

  it('cuts a long list and says how many are left', () => {
    assert.deepEqual(firstSentences([1, 2, 3, 4], 3), { shown: [1, 2, 3], rest: 1 })
    assert.deepEqual(firstSentences([1], 3), { shown: [1], rest: 0 })
  })
})

describe('what the strip draws', () => {
  const result = previewFor({ payload: { cycle_start_month: 4, leave_types: { '12': rulesFixture({ amount: 21 }) } } })

  it('picks the leave type being looked at and lays the months out on one scale', () => {
    const type = leaveTypeOf(result, '12')!
    const model = stripModel(type, result.person.as_of)
    assert.equal(model.bars.length, 12)
    assert.equal(model.bars.filter((bar) => bar.today).length, 1)
    assert.equal(model.bars.find((bar) => bar.today)?.month, '2026-12')
    assert.equal(model.bars.some((bar) => bar.grant), false, 'the grant day is after the twelve months, so no month is marked')
    assert.equal(model.grantAfter, true, 'it is marked at the start of the next year instead')
    assert.equal(model.max >= 21, true)
    assert.equal(model.carry, 5)
    assert.equal(model.used, 4)
    assert.equal(leaveTypeOf(result, '99'), null)
    assert.equal(leaveTypeOf(null, '12'), null)
  })

  it('sets the balance now next to the balance after, and says whether it moved', () => {
    const now = previewFor({ payload: { cycle_start_month: 4, leave_types: { '12': rulesFixture({ amount: 18 }) } } })
    assert.deepEqual(balanceChange(now, result, '12'), { now: 14, next: 17, changed: true })
    assert.deepEqual(balanceChange(null, result, '12'), { now: null, next: 17, changed: false })
    assert.deepEqual(balanceChange(result, result, '12'), { now: 17, next: 17, changed: false })
    assert.equal(balanceChange(now, result, '99'), null)
  })

  it('draws a list row’s strip from the months alone', () => {
    const model = stripFromPoints([{ month: '2026-04', balance: 0 }, { month: '2026-05', balance: 2 }])
    assert.equal(model.bars.length, 2)
    assert.equal(model.max, 2)
    assert.equal(model.carry, 0)
  })
})

describe('what went wrong, as a sentence kind', () => {
  it('turns an answer into a kind and keeps the server’s sentences only for a refusal', () => {
    assert.equal(failureOf(new PlatformApiError('Sign in', 401)).kind, 'signed_out')
    assert.equal(failureOf(new PlatformApiError('No', 403)).kind, 'forbidden')
    assert.equal(failureOf(new PlatformApiError('No', 404)).kind, 'not_found')
    assert.equal(failureOf(new PlatformApiError('Slow down', 429)).kind, 'busy')
    assert.equal(failureOf(new PlatformApiError('Network', 0)).kind, 'network')
    assert.equal(failureOf(new PlatformApiError('Boom', 500)).kind, 'other')
    assert.equal(failureOf(new Error('x')).kind, 'other')

    const refused = failureOf(new PlatformApiError('Refused', 422, { 'leave_types.12.amount': ['Enter days from 0 to 366.', 'second'], effective_from: ['Pick today or later.'] }))
    assert.equal(refused.kind, 'invalid')
    assert.deepEqual(refused.fields, { 'leave_types.12.amount': 'Enter days from 0 to 366.', effective_from: 'Pick today or later.' })
    assert.deepEqual(pathsOf(refused), ['leave_types.12.amount', 'effective_from'])
    assert.deepEqual(allSentences(refused), ['Enter days from 0 to 366.', 'Pick today or later.'])

    const bare = failureOf(new PlatformApiError('That change cannot start in the past.', 409))
    assert.deepEqual(bare.sentences, ['That change cannot start in the past.'])
  })

  it('reads the sentence the server really sends for a box: one plain text, not a list', () => {
    // The Master Setup back end answers `errors: { path: 'Sentence.' }`. The client types it as a list, so it has to take both; read as a list, a plain sentence came out as its first letter.
    const plain = failureOf(new PlatformApiError('Some of these settings need attention.', 422, { payroll_ready_day: 'Enter a day of the month, a whole number from 1 to 28.', access_grace_days: '' } as unknown as Record<string, string[]>))
    assert.deepEqual(plain.fields, { payroll_ready_day: 'Enter a day of the month, a whole number from 1 to 28.' })
    assert.deepEqual(allSentences(plain), ['Enter a day of the month, a whole number from 1 to 28.'])
  })
})

describe('the address of the page', () => {
  it('keeps the module the page is pinned to and names the area that is open', async () => {
    const { masterSetupHref } = await import('./address')
    assert.equal(masterSetupHref('/platform-services/master-setup', { module: null, area: null }), '/platform-services/master-setup')
    assert.equal(masterSetupHref('/platform-services/master-setup', { module: 'hrms', area: null }), '/platform-services/master-setup?module=hrms')
    assert.equal(masterSetupHref('/platform-services/master-setup', { module: 'hrms', area: 'leave.policy' }), '/platform-services/master-setup?module=hrms&area=leave.policy')
    assert.equal(masterSetupHref('/platform-services/master-setup', { module: null, area: 'leave.policy' }), '/platform-services/master-setup?area=leave.policy')
  })
})
