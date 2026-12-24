import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  KEEPING_TIME_OVER,
  NONE_OVER_TEXT,
  NONE_OVER_TITLE,
  RETENTION_FILTER_OVER,
  carriesKeepingTime,
  isKeepingTimeOver,
  keepUntilDay,
  keepUntilText,
  offersKeepingTimeFilter,
  type RetentionFields,
} from './retention'

/**
 * What a document's keeping time says on screen, without a browser. The server puts `retention_due_on` (the last day the document is not marked, a plain day or null) and
 * `retention_over` (true once that day is behind us) on every row of the library when the organisation has a keeping time, and neither when it has none. This file only reads them.
 */

describe('the words', () => {
  it('are the ones the plan gives', () => {
    assert.equal(KEEPING_TIME_OVER, 'Keeping time over')
    assert.equal(RETENTION_FILTER_OVER, 'over')
    assert.equal(NONE_OVER_TITLE, 'No document is past its keeping time')
    assert.equal(NONE_OVER_TEXT, 'Turn off “Keeping time over” to see every document again.')
  })

  it('hold none of the maker’s vocabulary, no shouting and no full stop on the short label', () => {
    for (const word of [KEEPING_TIME_OVER, NONE_OVER_TITLE, NONE_OVER_TEXT]) {
      assert.doesNotMatch(word, /\b(payload|endpoint|column|api|json|null|tenant|scope|version|ledger|engine|resolver)\b/i, word)
      assert.ok(!word.includes('!'), word)
    }
    assert.ok(!KEEPING_TIME_OVER.endsWith('.'))
  })
})

describe('a mark', () => {
  it('is only a plain true from the server', () => {
    assert.equal(isKeepingTimeOver({ retention_over: true }), true)
    assert.equal(isKeepingTimeOver({ retention_over: false }), false)
    assert.equal(isKeepingTimeOver({ retention_due_on: '2020-01-01' }), false, 'a day alone is not a mark: the server says whether it is over')
    assert.equal(isKeepingTimeOver({}), false)
    assert.equal(isKeepingTimeOver(null), false)
    assert.equal(isKeepingTimeOver(undefined), false)
  })

  it('is not a word, a number or anything else that happens to be truthy', () => {
    for (const odd of ['true', 'yes', 1, [], {}]) {
      assert.equal(isKeepingTimeOver({ retention_over: odd } as unknown as RetentionFields), false, JSON.stringify(odd))
    }
  })
})

describe('the day it is kept until', () => {
  it('is the day the server sent, when it is a real day', () => {
    assert.equal(keepUntilDay({ retention_due_on: '2028-01-01' }), '2028-01-01')
    assert.equal(keepUntilDay({ retention_due_on: '2028-02-29' }), '2028-02-29', 'a leap day is a day')
  })

  it('is nothing when the server sent none, or something that is not a day', () => {
    for (const odd of [undefined, null, '', '1 Jan 2028', '2027-02-29', '2028-13-01', '2028-1-1', '2028-01-01T00:00:00Z', 20280101, {}] as unknown[]) {
      assert.equal(keepUntilDay({ retention_due_on: odd } as unknown as RetentionFields), null, JSON.stringify(odd))
    }
    assert.equal(keepUntilDay({}), null)
    assert.equal(keepUntilDay(null), null)
    assert.equal(keepUntilDay(undefined), null)
  })

  it('is written as "Keep until 1 Jan 2028"', () => {
    assert.equal(keepUntilText({ retention_due_on: '2028-01-01' }), 'Keep until 1 Jan 2028')
    assert.equal(keepUntilText({ retention_due_on: '2027-12-31' }), 'Keep until 31 Dec 2027', 'the last day of a year stays in that year')
    assert.equal(keepUntilText({ retention_due_on: '2028-03-05' }), 'Keep until 5 Mar 2028')
  })

  it('is the organisation’s own day whatever the browser’s time zone: a person in Honolulu and a person in Kiritimati read the same day', () => {
    const before = process.env.TZ

    try {
      for (const zone of ['Pacific/Honolulu', 'America/Los_Angeles', 'Asia/Dubai', 'Pacific/Kiritimati']) {
        process.env.TZ = zone
        assert.equal(Intl.DateTimeFormat().resolvedOptions().timeZone, zone, 'the zone of the test really changed')
        assert.equal(keepUntilText({ retention_due_on: '2028-01-01' }), 'Keep until 1 Jan 2028', zone)
        assert.equal(keepUntilText({ retention_due_on: '2027-12-31' }), 'Keep until 31 Dec 2027', zone)
      }

      // The test can fail: the browser's own way of writing the same text reads the day before in Honolulu.
      process.env.TZ = 'Pacific/Honolulu'
      assert.equal(new Date('2028-01-01').toLocaleDateString('en-GB'), '31/12/2027')
    } finally {
      if (before === undefined) delete process.env.TZ
      else process.env.TZ = before
    }
  })

  it('has no line for a document that is never marked, or when the server sent nothing', () => {
    assert.equal(keepUntilText({ retention_due_on: null, retention_over: false }), null)
    assert.equal(keepUntilText({}), null)
    assert.equal(keepUntilText(undefined), null)
    assert.equal(keepUntilText({ retention_due_on: 'soon' }), null)
  })
})

describe('whether the keeping time is on the row at all', () => {
  it('is when the server says over or not over, true or false', () => {
    assert.equal(carriesKeepingTime({ retention_over: true }), true)
    assert.equal(carriesKeepingTime({ retention_over: false, retention_due_on: null }), true, 'a document that is never marked still shows the organisation has a keeping time')
  })

  it('is not when the server sent nothing, and a day alone is not enough', () => {
    assert.equal(carriesKeepingTime({}), false)
    assert.equal(carriesKeepingTime({ retention_due_on: '2028-01-01' }), false)
    assert.equal(carriesKeepingTime(null), false)
    assert.equal(carriesKeepingTime(undefined), false)
    assert.equal(carriesKeepingTime({ retention_over: 'yes' } as unknown as RetentionFields), false)
  })
})

describe('the filter', () => {
  const plain = { id: 1 } as RetentionFields
  const marked = { retention_over: true, retention_due_on: '2027-01-01' }
  const fresh = { retention_over: false, retention_due_on: '2029-01-01' }

  it('is offered when some row carries the keeping time, over or not', () => {
    assert.equal(offersKeepingTimeFilter([fresh], false), true)
    assert.equal(offersKeepingTimeFilter([plain, marked], false), true)
    assert.equal(offersKeepingTimeFilter([{ retention_over: false, retention_due_on: null }], false), true)
  })

  it('is not offered with an older server, or an organisation with no keeping time: nothing new on screen', () => {
    assert.equal(offersKeepingTimeFilter([plain, plain], false), false)
    assert.equal(offersKeepingTimeFilter([], false), false)
  })

  it('stays while it is on, even when no row is over, so that it can always be turned off', () => {
    assert.equal(offersKeepingTimeFilter([], true), true)
    assert.equal(offersKeepingTimeFilter([plain], true), true)
  })
})
