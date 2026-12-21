import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  CURRENT_NAME_EXPLANATION,
  CURRENT_NAME_MARK,
  EMPTY_COPY,
  EMPTY_FILTERS,
  OLD_LOG_MARK,
  activeFilterChips,
  canReadRecordHistory,
  actingForName,
  actorName,
  actorSecondary,
  changeKindLabel,
  clearFilters,
  count,
  dataQualityExplanation,
  dataQualityNote,
  dateToDayString,
  dayHeading,
  dayKey,
  describeAuditError,
  describeChange,
  describeHealth,
  filtersToParams,
  formatDay,
  formatExact,
  formatTime,
  formatWhen,
  groupByDay,
  hasActiveFilters,
  isAutomatic,
  isOldLog,
  outcomeLabel,
  setDateFilter,
  shiftDay,
} from './format'
import type { AuditActor, AuditEntry, AuditFilters, AuditHealth } from '../../services/audit/types'

/** 14 Dec 2026, 17:20:11 in India (11:50:11 UTC). */
const NOW = new Date('2026-12-14T12:30:00.000Z')

function entry(id: number, occurredAt: string, overrides: Partial<AuditEntry> = {}): AuditEntry {
  return {
    id,
    occurred_at: occurredAt,
    module: { key: 'rbac', name: 'Roles and Permissions' },
    sub_module: null,
    tier: 'security',
    outcome: 'success',
    data_quality: 'full',
    action: { type: 'role.assigned', label: 'Role assigned' },
    actor: { id: 145, name: 'Milan Baldaniya', kind: 'user', acting_for: null },
    subject: { type: 'employee', id: 77, name: 'Asha Patel' },
    summary: 'Milan Baldaniya changed the role of Asha Patel from Employee to Department Administrator',
    change_count: 1,
    ...overrides,
  }
}

function filters(overrides: Partial<AuditFilters> = {}): AuditFilters {
  return { ...EMPTY_FILTERS, ...overrides }
}

describe('days and times', () => {
  it('puts an instant on the day it falls on in India, not in UTC', () => {
    // 19:00 UTC on the 14th is 00:30 on the 15th in India.
    assert.equal(dayKey('2026-12-14T19:00:00.000Z'), '2026-12-15')
    assert.equal(dayKey('2026-12-14T11:50:11.123Z'), '2026-12-14')
    // 18:29 UTC is 23:59 in India, still the 14th.
    assert.equal(dayKey('2026-12-14T18:29:59.000Z'), '2026-12-14')
  })

  it('has no day for something that is not a time', () => {
    assert.equal(dayKey(null), null)
    assert.equal(dayKey(''), null)
    assert.equal(dayKey('not a date'), null)
  })

  it('moves a day by whole days across a month and a year', () => {
    assert.equal(shiftDay('2026-12-14', -1), '2026-12-13')
    assert.equal(shiftDay('2027-01-01', -1), '2026-12-31')
    assert.equal(shiftDay('2026-03-01', -1), '2026-02-28')
  })

  it('names the days: today, yesterday, then the date', () => {
    assert.equal(dayHeading('2026-12-14', NOW), 'Today')
    assert.equal(dayHeading('2026-12-13', NOW), 'Yesterday')
    assert.equal(dayHeading('2026-12-12', NOW), '12 Dec 2026')
    assert.equal(formatDay('2026-01-05'), '5 Jan 2026')
  })

  it('writes the time as 5:20 pm and the exact moment with seconds and the zone', () => {
    assert.equal(formatTime('2026-12-14T11:50:11.123Z'), '5:20 pm')
    assert.equal(formatTime('2026-12-14T18:30:00.000Z'), '12:00 am')
    assert.equal(formatTime('2026-12-14T06:35:00.000Z'), '12:05 pm')
    assert.equal(formatExact('2026-12-14T11:50:11.123Z'), '14 Dec 2026, 5:20:11 pm IST')
    assert.equal(formatWhen('2026-12-14T11:50:11.123Z'), '14 Dec 2026, 5:20 pm')
    assert.equal(formatTime(null), 'Not recorded')
    assert.equal(formatExact('nonsense'), 'Not recorded')
  })

  it('reads the zone it is asked for', () => {
    assert.equal(formatTime('2026-12-14T11:50:11.123Z', 'UTC'), '11:50 am')
    assert.equal(formatExact('2026-12-14T11:50:11.123Z', 'UTC'), '14 Dec 2026, 11:50:11 am UTC')
  })

  it('turns the day a person picked into the same day in the query, in any browser zone', () => {
    assert.equal(dateToDayString(new Date(2026, 11, 5)), '2026-12-05')
    assert.equal(dateToDayString(new Date(2026, 0, 31, 23, 59)), '2026-01-31')
  })
})

describe('groupByDay', () => {
  it('groups by the viewer day, keeps the newest-first order, and joins pages that meet on one day', () => {
    const groups = groupByDay(
      [
        entry(5, '2026-12-14T11:50:11.123Z'),
        entry(4, '2026-12-14T03:00:00.000Z'),
        entry(3, '2026-12-13T18:31:00.000Z'), // 00:01 on the 14th in India
        entry(2, '2026-12-13T05:00:00.000Z'),
        entry(1, '2026-12-12T05:00:00.000Z'),
      ],
      NOW,
    )

    assert.deepEqual(
      groups.map((group) => [group.key, group.heading, group.entries.map((e) => e.id)]),
      [
        ['2026-12-14', 'Today', [5, 4, 3]],
        ['2026-12-13', 'Yesterday', [2]],
        ['2026-12-12', '12 Dec 2026', [1]],
      ],
    )
  })

  it('keeps an entry with no usable time rather than dropping it', () => {
    const groups = groupByDay([entry(1, 'broken')], NOW)

    assert.equal(groups.length, 1)
    assert.equal(groups[0].heading, 'Date not recorded')
  })

  it('is empty for an empty list', () => {
    assert.deepEqual(groupByDay([], NOW), [])
  })
})

describe('who did it', () => {
  const person: AuditActor = { id: 1, name: 'Asha Patel', kind: 'user', acting_for: null }

  it('names a person, and says so plainly when the account is gone', () => {
    assert.equal(actorName(person), 'Asha Patel')
    assert.equal(actorName({ name: null, kind: 'user' }), 'A person whose account no longer exists')
    assert.equal(actorName({ name: '  ', kind: 'delegate' }), 'A delegate whose account no longer exists')
  })

  it('names the actors that are not people', () => {
    assert.equal(actorName({ name: null, kind: 'workflow' }), 'A workflow')
    assert.equal(actorName({ name: 'System', kind: 'system' }), 'System')
    assert.equal(isAutomatic({ kind: 'schedule' }), true)
    assert.equal(isAutomatic({ kind: 'user' }), false)
    assert.equal(isAutomatic({ kind: 'delegate' }), false)
    assert.equal(isAutomatic({ kind: 'import' }), false)
    assert.equal(isAutomatic({ kind: 'anonymous' }), false)
    assert.equal(actorName({ name: null, kind: 'anonymous' }), 'Someone who was not signed in')
  })

  it('says whom a delegate acted for, and when no person acted', () => {
    const delegate: AuditActor = { id: 2, name: 'Ravi Shah', kind: 'delegate', acting_for: { id: 3, name: 'Meera Joshi' } }

    assert.equal(actingForName(delegate), 'Meera Joshi')
    assert.equal(actorSecondary(delegate), 'Acting for Meera Joshi')
    assert.equal(actingForName({ acting_for: { id: 3, name: null } }), 'a person whose account no longer exists')
    assert.equal(actorSecondary(person), null)
    assert.equal(actorSecondary({ id: null, name: 'System', kind: 'system', acting_for: null }), null)
    assert.equal(actorSecondary({ id: null, name: 'Nightly attendance', kind: 'schedule', acting_for: null }), 'Automatic')
  })
})

describe('what a change shows', () => {
  it('shows a full value as it came', () => {
    assert.deepEqual(describeChange({ classification: 'full', before: 'Employee', after: 'Department Administrator' }), {
      hidden: false,
      before: 'Employee',
      after: 'Department Administrator',
    })
  })

  it('hides a value the rules hide, even if one slipped through', () => {
    for (const classification of ['changed_only', 'never_store'] as const) {
      assert.deepEqual(describeChange({ classification, before: '90000', after: '95000' }), { hidden: true, before: null, after: null })
    }
  })

  it('keeps an empty side empty instead of inventing a value', () => {
    assert.deepEqual(describeChange({ classification: 'full', before: null, after: 'Mumbai' }), { hidden: false, before: null, after: 'Mumbai' })
    assert.deepEqual(describeChange({ classification: 'full', before: 'Mumbai', after: '' }), { hidden: false, before: 'Mumbai', after: null })
  })

  it('shows a masked value as the server masked it', () => {
    assert.deepEqual(describeChange({ classification: 'masked', before: '****1234', after: '****9876' }), {
      hidden: false,
      before: '****1234',
      after: '****9876',
    })
  })

  it('labels every kind of change', () => {
    assert.equal(changeKindLabel('added'), 'Added')
    assert.equal(changeKindLabel('assignment'), 'Assignment')
    assert.equal(changeKindLabel('something new'), 'Changed')
  })

  it('says "details not recorded" for partial and legacy entries, and nothing for a full one', () => {
    assert.equal(dataQualityNote('partial'), 'Details not recorded')
    assert.equal(dataQualityNote('legacy'), 'Details not recorded')
    assert.equal(dataQualityNote('full'), null)
    assert.equal(dataQualityNote(null), null)
    assert.equal(dataQualityExplanation('legacy'), 'The old log did not keep before and after values, so none are shown.')
    assert.equal(isOldLog({ data_quality: 'legacy' }), true)
    assert.equal(isOldLog({ data_quality: 'partial' }), false)
    assert.equal(OLD_LOG_MARK, 'Old log')
    assert.equal(dataQualityExplanation('partial'), 'Details of what changed were not recorded for this kind of event.')
    assert.equal(dataQualityExplanation('full'), null)
  })

  it('shows a role-history control only to the full tier that holds the Audit right', () => {
    assert.equal(canReadRecordHistory(true, true), true)
    assert.equal(canReadRecordHistory(true, false), false) // the Audit right without the full tier: the server would answer "not found"
    assert.equal(canReadRecordHistory(false, true), false)
    assert.equal(canReadRecordHistory(true, undefined), false) // not known yet
    assert.equal(canReadRecordHistory(true, null), false)
  })

  it('words a name that was looked up today, and the empty states', () => {
    assert.equal(CURRENT_NAME_MARK, '(current name)')
    assert.equal(CURRENT_NAME_EXPLANATION, 'Looked up now: this old event did not store the name.')
    assert.equal(EMPTY_COPY.central.title, 'Nothing to show here yet')
    assert.equal(EMPTY_COPY.central.description, 'You see what you did, what was done about you, and what your role may read.')
    assert.notEqual(EMPTY_COPY.history.title, EMPTY_COPY.central.title)
  })

  it('words the outcome', () => {
    assert.equal(outcomeLabel('success'), 'Succeeded')
    assert.equal(outcomeLabel('failure'), 'Failed')
    assert.equal(outcomeLabel('denied'), 'Denied')
    assert.equal(outcomeLabel(null), 'Succeeded')
  })
})

describe('errors', () => {
  it('says what happened in a sentence a person can act on', () => {
    assert.match(describeAuditError({ status: 401 }), /Sign in again/)
    assert.match(describeAuditError({ status: 403 }), /Audit right/)
    assert.match(describeAuditError({ status: 404 }), /not available to you/)
  })

  it('lets the history of a record say its own sentence for "not found"', () => {
    assert.equal(describeAuditError({ status: 404 }, undefined, 'You may not read the history of this record.'), 'You may not read the history of this record.')
    assert.match(describeAuditError({ status: 500 }, undefined, 'x'), /could not be read/)
  })

  it('keeps the server words for a refusal and the plain fallback for a crash or a dropped connection', () => {
    const refused = Object.assign(new Error('Choose a date range of at most a year.'), { status: 422 })
    const crashed = Object.assign(new Error('Server Error'), { status: 500 })

    assert.equal(describeAuditError(refused), 'Choose a date range of at most a year.')
    assert.match(describeAuditError(crashed), /could not be read/)
    assert.match(describeAuditError(new TypeError('Failed to fetch')), /could not be read/)
    assert.equal(describeAuditError(null, 'Custom.'), 'Custom.')
  })
})

describe('filters', () => {
  it('sends only what is set, trimmed, with the person as an id', () => {
    assert.deepEqual(filtersToParams(EMPTY_FILTERS), {})
    assert.deepEqual(
      filtersToParams(
        filters({
          from: '2026-12-01',
          to: '2026-12-14',
          module: 'rbac',
          action: 'role.assigned',
          person: { id: 77, name: 'Asha Patel' },
          mode: 'manual',
          outcome: 'failure',
          q: '  asha  ',
        }),
      ),
      {
        from: '2026-12-01',
        to: '2026-12-14',
        module: 'rbac',
        action: 'role.assigned',
        person_id: '77',
        mode: 'manual',
        outcome: 'failure',
        q: 'asha',
      },
    )
    assert.deepEqual(filtersToParams(filters({ q: '   ' })), {})
  })

  it('sends a module view as scope, and its section as module: the server ANDs the two', () => {
    assert.deepEqual(filtersToParams(filters({ scope: 'talent' })), { scope: 'talent' })
    assert.deepEqual(filtersToParams(filters({ scope: 'talent', section: 'recruitment' })), { scope: 'talent', module: 'recruitment' })
    assert.deepEqual(
      filtersToParams(filters({ scope: 'hrms', section: 'leave', action: 'leave.decided', outcome: 'failure', from: '2026-12-01' })),
      { scope: 'hrms', module: 'leave', action: 'leave.decided', outcome: 'failure', from: '2026-12-01' },
    )
  })

  it('sends no scope when none is set, and a section alone means nothing: the central module filter is untouched', () => {
    assert.deepEqual(filtersToParams(filters({ module: 'rbac' })), { module: 'rbac' })
    assert.deepEqual(filtersToParams(filters({ section: 'recruitment' })), {})
    assert.deepEqual(filtersToParams(filters({ module: 'rbac', section: 'recruitment' })), { module: 'rbac' })
  })

  it('inside a module view the central module is not sent beside the section, so the two never both narrow one request', () => {
    assert.deepEqual(filtersToParams(filters({ scope: 'talent', module: 'rbac' })), { scope: 'talent' })
    assert.deepEqual(filtersToParams(filters({ scope: 'talent', section: 'mobility', module: 'rbac' })), { scope: 'talent', module: 'mobility' })
  })

  it('names the section chip by the server\'s own name, falls back to its key, and leaves the module itself to the chip beside the bar', () => {
    const sections = [{ key: 'recruitment', name: 'Recruitment' }]

    assert.deepEqual(activeFilterChips(filters({ scope: 'talent' }), { sections }), [])
    assert.equal(hasActiveFilters(filters({ scope: 'talent' })), false)
    assert.deepEqual(
      activeFilterChips(filters({ scope: 'talent', section: 'recruitment', action: 'job.posted' }), { sections, actions: [{ type: 'job.posted', label: 'Job posted' }] }).map((chip) => chip.label),
      ['Section: Recruitment', 'Action: Job posted'],
    )
    assert.equal(activeFilterChips(filters({ scope: 'talent', section: 'mobility' }))[0].label, 'Section: mobility')

    const chip = activeFilterChips(filters({ scope: 'talent', section: 'recruitment', action: 'job.posted' }), { sections })[0]
    assert.deepEqual(clearFilters(filters({ scope: 'talent', section: 'recruitment', action: 'job.posted' }), chip.clears), filters({ scope: 'talent' }))
  })

  it('makes one chip per filter, with the names the person sees', () => {
    const chips = activeFilterChips(
      filters({ from: '2026-12-01', to: '2026-12-14', module: 'rbac', action: 'role.assigned', person: { id: 77, name: 'Asha Patel' }, mode: 'automatic', outcome: 'denied', q: 'asha' }),
      { modules: [{ key: 'rbac', name: 'Roles and Permissions' }], actions: [{ type: 'role.assigned', label: 'Role assigned' }] },
    )

    assert.deepEqual(
      chips.map((chip) => chip.label),
      [
        '1 Dec 2026 to 14 Dec 2026',
        'Module: Roles and Permissions',
        'Action: Role assigned',
        'Person: Asha Patel',
        'Done automatically',
        'Outcome: Denied',
        'Search: "asha"',
      ],
    )
  })

  it('words a one-sided range, and falls back to the key when the names are not loaded', () => {
    assert.equal(activeFilterChips(filters({ from: '2026-12-01' }))[0].label, 'From 1 Dec 2026')
    assert.equal(activeFilterChips(filters({ to: '2026-12-14' }))[0].label, 'Until 14 Dec 2026')
    assert.equal(activeFilterChips(filters({ module: 'rbac' }))[0].label, 'Module: rbac')
    assert.equal(activeFilterChips(filters({ mode: 'manual' }))[0].label, 'Done by a person')
  })

  it('has no chips, and no active filter, when nothing is set', () => {
    assert.deepEqual(activeFilterChips(EMPTY_FILTERS), [])
    assert.equal(hasActiveFilters(EMPTY_FILTERS), false)
    assert.equal(hasActiveFilters(filters({ q: ' ' })), false)
    assert.equal(hasActiveFilters(filters({ outcome: 'failure' })), true)
  })

  it('removing a chip clears exactly what it stands for; removing a module also drops its action', () => {
    const set = filters({ from: '2026-12-01', to: '2026-12-14', module: 'rbac', action: 'role.assigned', q: 'x' })
    const chips = activeFilterChips(set)
    const dates = chips.find((chip) => chip.id === 'dates')!
    const moduleChip = chips.find((chip) => chip.id === 'module')!

    assert.deepEqual(clearFilters(set, dates.clears), { ...set, from: '', to: '' })
    assert.deepEqual(clearFilters(set, moduleChip.clears), { ...set, module: '', action: '' })
    assert.deepEqual(clearFilters(set, ['q']), { ...set, q: '' })
  })

  it('never leaves the range upside down: the other end follows', () => {
    const range = filters({ from: '2026-12-05', to: '2026-12-10' })

    assert.deepEqual(setDateFilter(range, 'from', '2026-12-12'), { ...range, from: '2026-12-12', to: '2026-12-12' })
    assert.deepEqual(setDateFilter(range, 'to', '2026-12-01'), { ...range, from: '2026-12-01', to: '2026-12-01' })
    assert.deepEqual(setDateFilter(range, 'from', '2026-12-07'), { ...range, from: '2026-12-07' })
    assert.deepEqual(setDateFilter(range, 'to', ''), { ...range, to: '' })
  })
})

describe('the status strip', () => {
  const healthy: AuditHealth = {
    facts_installed: true,
    last_event_at: '2026-12-14T11:50:11.123Z',
    events_24h: 1204,
    unsealed: 12,
    last_seal_at: '2026-12-14T05:00:00.000Z',
    last_verify: { at: '2026-12-14T05:05:00.000Z', ok: true },
    spool_depth: 0,
    write_failures_24h: 0,
  }

  it('reads recording normally when nothing needs a person', () => {
    const summary = describeHealth(healthy)

    assert.equal(summary.tone, 'ok')
    assert.equal(summary.headline, 'Recording normally')
    assert.deepEqual(summary.facts, [
      'Last event 14 Dec 2026, 5:20 pm',
      '1,204 events in the last 24 hours',
      '12 events not yet sealed',
      'Integrity check passed 14 Dec 2026, 10:35 am',
    ])
  })

  it('leads with what needs attention, in words, before the numbers', () => {
    const summary = describeHealth({ ...healthy, write_failures_24h: 1, spool_depth: 3, last_verify: { at: null, ok: false } })

    assert.equal(summary.tone, 'attention')
    assert.equal(summary.headline, 'Needs attention')
    assert.deepEqual(summary.facts.slice(0, 3), [
      '1 audit write failed in the last 24 hours',
      '3 events waiting to be written',
      'The last integrity check failed',
    ])
  })

  it('says when the readable details are not installed, and does not invent seal numbers', () => {
    const summary = describeHealth({ ...healthy, facts_installed: false, last_event_at: null, events_24h: 0, unsealed: null, last_verify: null })

    assert.equal(summary.tone, 'attention')
    assert.match(summary.facts[0], /Readable details are not switched on/)
    assert.ok(summary.facts.includes('No events recorded yet'))
    assert.ok(!summary.facts.some((fact) => /sealed|Integrity/.test(fact)))
  })

  it('counts with one number format', () => {
    assert.equal(count(1, 'event'), '1 event')
    assert.equal(count(0, 'event'), '0 events')
    assert.equal(count(123456, 'event'), '1,23,456 events')
  })
})
