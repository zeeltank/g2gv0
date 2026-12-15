import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  countOf, humanize, joinWithAnd, minutesInWords, moduleLabel, operatorLabel, operatorsFor, paramHint, peopleCount, rangeHint, roleLabel, SCOPE_LABEL, SCOPE_ORDER, SCOPE_REACH,
  takesList, takesNoValue, todayIn, zoneLabel,
} from './labels'
import { CREATE_TASK, SYNTHETIC_FLAG, WAIT } from './test-fixtures'

/** Hand-written expectations: every key the server sends has a phrase a person reads at once, and no phrase has a key or a banned word in it. */

const BANNED = /\b(cron|utc|tick|dedupe|idempotent|lease|claim|payload|webhook|endpoint|json|slug|enum|scope|trigger|N\/A)\b/i

describe('the words for scopes', () => {
  it('names every scope and says what each can reach, with none of the words the screen must not use', () => {
    for (const scope of SCOPE_ORDER) {
      assert.ok(SCOPE_LABEL[scope].length > 3, scope)
      assert.ok(SCOPE_REACH[scope].endsWith('.'), scope)
      assert.ok(!BANNED.test(SCOPE_LABEL[scope]), SCOPE_LABEL[scope])
      assert.ok(!BANNED.test(SCOPE_REACH[scope]), SCOPE_REACH[scope])
    }
  })

  it('goes from the narrowest scope to the widest', () => {
    assert.deepEqual(SCOPE_ORDER, ['personal', 'team', 'department', 'role', 'tenant'])
  })

  it('says only a personal workflow reaches only the owner, and only a role or the whole organisation may change shared records', () => {
    assert.match(SCOPE_REACH.personal, /only you/)
    assert.doesNotMatch(SCOPE_REACH.team, /shared records/)
    assert.doesNotMatch(SCOPE_REACH.department, /shared records/)
    assert.match(SCOPE_REACH.role, /shared records/)
    assert.match(SCOPE_REACH.tenant, /shared records/)
  })
})

describe('counting words', () => {
  it('counts people and things, singular and plural, with thousands separated', () => {
    assert.equal(peopleCount(1), '1 person')
    assert.equal(peopleCount(12), '12 people')
    assert.equal(peopleCount(1204), '1,204 people')
    assert.equal(peopleCount(0), '0 people')
    assert.equal(countOf(1, 'day'), '1 day')
    assert.equal(countOf(2, 'day'), '2 days')
  })

  it('joins a list the way a person says it', () => {
    assert.equal(joinWithAnd([]), '')
    assert.equal(joinWithAnd(['a']), 'a')
    assert.equal(joinWithAnd(['a', 'b']), 'a and b')
    assert.equal(joinWithAnd(['a', 'b', 'c']), 'a, b and c')
  })
})

describe('humanize, modules and roles', () => {
  it('turns a key into words', () => {
    assert.equal(humanize('in_progress'), 'In progress')
    assert.equal(humanize('employee.hired'), 'Employee hired')
    assert.equal(humanize(''), '')
  })

  it('names the modules the registry lists, and a module nobody has named by its key', () => {
    assert.equal(moduleLabel('platform'), 'Everyday steps')
    assert.equal(moduleLabel('lms'), 'Learning')
    assert.equal(moduleLabel('competency'), 'Capability')
    assert.equal(moduleLabel('hrms'), 'People and HR')
    assert.equal(moduleLabel('brand_new'), 'Brand new')
  })

  it('names every role key the server can send, as a person says it', () => {
    const keys = ['employee', 'reporting_manager', 'department_head', 'hr_executive', 'hr_manager', 'administrator', 'executive', 'auditor', 'recruiter']
    assert.deepEqual(keys.map(roleLabel), ['Employee', 'Reporting manager', 'Department head', 'HR executive', 'HR manager', 'Administrator', 'Executive', 'Auditor', 'Recruiter'])
    assert.equal(roleLabel('new_role'), 'New role')
  })
})

describe('operators in words', () => {
  it('offers the ways to compare that make sense for each kind of fact', () => {
    assert.deepEqual(operatorsFor('bool'), ['=', '!='])
    assert.deepEqual(operatorsFor('string'), ['=', '!=', 'contains', 'in', 'not_in', 'is_empty', 'is_not_empty'])
    assert.ok(operatorsFor('number').includes('>='))
    assert.ok(!operatorsFor('number').includes('contains'))
    assert.ok(!operatorsFor('enum').includes('contains'))
  })

  it('says each one the way a person does', () => {
    assert.deepEqual((['=', '!=', '>', '>=', '<', '<=', 'in', 'not_in', 'contains', 'is_empty', 'is_not_empty'] as const).map((op) => operatorLabel(op)), [
      'is', 'is not', 'is more than', 'is at least', 'is less than', 'is at most', 'is one of', 'is none of', 'contains', 'is empty', 'is not empty',
    ])
  })

  it('says "after" and "before" for a date', () => {
    assert.equal(operatorLabel('>', 'date'), 'is after')
    assert.equal(operatorLabel('<=', 'date'), 'is on or before')
    assert.equal(operatorLabel('=', 'date'), 'is')
  })

  it('knows which ones take no value and which take a list', () => {
    assert.equal(takesNoValue('is_empty'), true)
    assert.equal(takesNoValue('='), false)
    assert.equal(takesList('in'), true)
    assert.equal(takesList('contains'), false)
  })
})

describe('time in words', () => {
  it('says minutes as days, hours and minutes', () => {
    assert.equal(minutesInWords(0), 'no time')
    assert.equal(minutesInWords(1), '1 minute')
    assert.equal(minutesInWords(45), '45 minutes')
    assert.equal(minutesInWords(60), '1 hour')
    assert.equal(minutesInWords(125), '2 hours 5 minutes')
    assert.equal(minutesInWords(1440), '1 day')
    assert.equal(minutesInWords(1500), '1 day 1 hour')
  })

  it('shows a zone with its own name beside it, and never the word UTC', () => {
    assert.equal(zoneLabel('Asia/Kolkata'), 'India (Asia/Kolkata)')
    assert.equal(zoneLabel('America/New_York'), 'US Eastern (America/New_York)')
    assert.equal(zoneLabel('Africa/Nairobi'), 'Africa/Nairobi')
    assert.equal(zoneLabel('UTC'), 'Universal time, no daylight saving')
    assert.doesNotMatch(zoneLabel('UTC'), /utc/i)
  })

  it('works out today\'s date in a zone, so the first date of a schedule starts from the day the person is living', () => {
    const instant = new Date('2026-12-14T20:00:00Z')
    assert.equal(todayIn('Asia/Kolkata', instant), '2026-12-15', 'already tomorrow in India')
    assert.equal(todayIn('America/Los_Angeles', instant), '2026-12-14')
    assert.equal(todayIn('Not/AZone', instant), '2026-12-14', 'an unknown zone falls back to the date as it is')
  })
})

describe('R3-14: the hint under a number', () => {
  const due = CREATE_TASK.params.find((p) => p.key === 'due_in_days')!
  const amount = WAIT.params.find((p) => p.key === 'amount')!
  const helped = SYNTHETIC_FLAG.params.find((p) => p.key === 'days')!

  it('says the range the server gave: both ends, or one', () => {
    assert.equal(rangeHint(due), 'From 0 to 365.')
    assert.equal(rangeHint(amount), 'From 1 to 43200.')
    assert.equal(rangeHint({ ...due, max: null }), 'At least 0.')
    assert.equal(rangeHint({ ...due, min: null }), 'At most 365.')
    assert.equal(rangeHint({ ...due, min: null, max: null }), undefined)
  })

  it('gives the range alone when the server sent no help text (the real steps send none)', () => {
    assert.equal(due.help, '', 'the real "Due in (days)" has no help text')
    assert.equal(paramHint(due), 'From 0 to 365.')
  })

  it('gives the help text and then the range when there is both, so the range is never hidden by the help', () => {
    assert.equal(helped.help, 'How long it may wait before someone looks.')
    assert.equal(paramHint(helped), 'How long it may wait before someone looks. From 1 to 30.')
  })

  it('gives the help text alone for a detail with no range, and nothing when there is neither', () => {
    assert.equal(paramHint({ ...helped, min: null, max: null }), 'How long it may wait before someone looks.')
    assert.equal(paramHint({ ...due, min: null, max: null }), undefined)
  })
})
