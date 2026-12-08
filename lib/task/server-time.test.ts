import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { relativeTime } from '../../components/domain/task/task-detail/date-utils'
import { formatDateTime } from '../../components/domain/task/extensions/extension-format'
import { formatServerDate, formatServerDateTime, formatServerTimestamp, parseTaskTime, relativeAgo, serverLocalDay } from './server-time'

/**
 * Task times read right in every browser zone (Track A6, 8 Dec 2026).
 *
 * The server stores every task time as UTC wall clock and sent most of them with the zone left off ("2026-12-08 07:54:49.393"). The client read that as BROWSER-LOCAL, so a task
 * created five minutes ago read "6 h ago" in Asia/Kolkata and "just now" in America/Los_Angeles. A time with no zone is UTC; a time with an offset is read as written.
 *
 * Run three times, once per zone the acceptance line names:
 *   TZ=Asia/Kolkata  TZ=UTC  TZ=America/Los_Angeles   node --import tsx --test lib/task/server-time.test.ts
 * In PowerShell set $env:TZ first; Git Bash rewrites some TZ values and runs the wrong zone, which the first test below catches rather than passing quietly.
 */

/** The offsets (minutes west of UTC, as getTimezoneOffset reports them) of the zones the acceptance line names, in December. */
const OFFSET_OF: Record<string, number> = { 'Asia/Kolkata': -330, UTC: 0, 'America/Los_Angeles': 480 }

/** 5 minutes after the zone-less example in the findings. */
const NOW = new Date('2026-12-08T07:59:49.000Z')

describe('the zone this run is in', () => {
  it('is the one TZ asked for, so a zone-dependent assertion below cannot pass in the wrong zone', () => {
    const asked = process.env.TZ
    if (!asked) return
    assert.ok(asked in OFFSET_OF, `TZ=${asked} is not one of the zones this test knows`)
    assert.equal(new Date(2026, 11, 8).getTimezoneOffset(), OFFSET_OF[asked], `TZ=${asked} did not take effect: the process runs in another zone`)
  })
})

describe('parseTaskTime', () => {
  it('reads a time with no zone as UTC, whatever zone the browser is in', () => {
    assert.equal(parseTaskTime('2026-12-08 07:54:49.393')?.toISOString(), '2026-12-08T07:54:49.393Z')
    assert.equal(parseTaskTime('2026-12-08 07:54:49')?.toISOString(), '2026-12-08T07:54:49.000Z')
    assert.equal(parseTaskTime('2026-12-08T07:54:49')?.toISOString(), '2026-12-08T07:54:49.000Z')
    assert.equal(parseTaskTime('2026-12-08 07:54')?.toISOString(), '2026-12-08T07:54:00.000Z')
    assert.equal(parseTaskTime('2026-12-08 07:54:49.393000')?.toISOString(), '2026-12-08T07:54:49.393Z', 'microseconds, as a datetime(6) column prints them')
  })

  it('reads an offset as written: +00:00, Z and +05:30 name the same moment when they should', () => {
    assert.equal(parseTaskTime('2026-12-08T07:54:49+00:00')?.toISOString(), '2026-12-08T07:54:49.000Z')
    assert.equal(parseTaskTime('2026-12-08T07:54:49Z')?.toISOString(), '2026-12-08T07:54:49.000Z')
    assert.equal(parseTaskTime('2026-12-08T13:24:49+05:30')?.toISOString(), '2026-12-08T07:54:49.000Z')
    assert.equal(parseTaskTime('2026-12-08T07:54:49.393000Z')?.toISOString(), '2026-12-08T07:54:49.393Z')
  })

  it('gives null for nothing and for text that is not a time', () => {
    assert.equal(parseTaskTime(null), null)
    assert.equal(parseTaskTime(undefined), null)
    assert.equal(parseTaskTime(''), null)
    assert.equal(parseTaskTime('not a time'), null)
    assert.equal(parseTaskTime('Zebra'), null)
  })

  it('keeps a bare date as the UTC midnight it always was', () => {
    assert.equal(parseTaskTime('2026-12-08')?.toISOString(), '2026-12-08T00:00:00.000Z')
  })
})

describe('relativeAgo', () => {
  it('says 5 min ago for a zone-less server time read 5 minutes later, in every zone', () => {
    assert.equal(relativeAgo('2026-12-08 07:54:49.393', NOW), '5 min ago')
    assert.equal(relativeAgo('2026-12-08 07:54:49', NOW), '5 min ago')
  })

  it('says the same for the same moment written with +00:00, Z or +05:30', () => {
    assert.equal(relativeAgo('2026-12-08T07:54:49+00:00', NOW), '5 min ago')
    assert.equal(relativeAgo('2026-12-08T07:54:49Z', NOW), '5 min ago')
    assert.equal(relativeAgo('2026-12-08T13:24:49+05:30', NOW), '5 min ago')
  })

  it('reads a task created within the last minute as just now, in every zone', () => {
    assert.equal(relativeAgo('2026-12-08 07:59:20', NOW), 'just now')
    assert.equal(relativeAgo('2026-12-08T07:59:20+00:00', NOW), 'just now')
  })

  it('reads a time up to a minute ahead of this clock as just now (a skewed clock is not news)', () => {
    assert.equal(relativeAgo('2026-12-08 08:00:19', NOW), 'just now', '30 s ahead')
    assert.equal(relativeAgo('2026-12-08T08:00:49+00:00', NOW), 'just now', '60 s ahead')
  })

  it('steps through minutes, hours, days', () => {
    assert.equal(relativeAgo('2026-12-08 06:59:49', NOW), '1 h ago')
    assert.equal(relativeAgo('2026-12-08 02:59:49', NOW), '5 h ago')
    assert.equal(relativeAgo('2026-12-07 07:59:49', NOW), 'yesterday')
    assert.equal(relativeAgo('2026-12-05 07:59:49', NOW), '3 days ago')
  })

  it('gives nothing for nothing and the text itself for text that is not a time', () => {
    assert.equal(relativeAgo(null, NOW), '')
    assert.equal(relativeAgo(undefined, NOW), '')
    assert.equal(relativeAgo('', NOW), '')
    assert.equal(relativeAgo('sometime', NOW), 'sometime')
  })
})

describe('the task detail panel and the extension queue use the same reading', () => {
  it('relativeTime (activity feed, comments, created and updated lines) reads a zone-less time as UTC', () => {
    assert.equal(relativeTime('2026-12-08 07:54:49.393', NOW), '5 min ago')
    assert.equal(relativeTime('2026-12-08T07:54:49+00:00', NOW), '5 min ago')
    assert.equal(relativeTime(null, NOW), '')
  })

  it('formatDateTime (extension request times) prints a zone-less time as UTC moved into this browser zone', () => {
    const shown = formatDateTime('2026-12-08 07:54:49')
    const expected = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: process.env.TZ || undefined }).format(new Date('2026-12-08T07:54:49Z'))
    assert.equal(shown, expected)
    assert.equal(formatDateTime('2026-12-08T07:54:49+00:00'), shown, 'the ISO form of the same moment prints the same')
  })

  it('formatDateTime keeps its dashes and its date-only form', () => {
    assert.equal(formatDateTime(null), '-')
    assert.equal(formatDateTime(''), '-')
    assert.equal(formatDateTime('garbage in here'), 'garbage in here')
    assert.match(formatDateTime('2026-12-08'), /2026/)
  })
})

describe('formatServerDateTime', () => {
  it('prints the same moment as the wall clock of the zone it is asked for', () => {
    assert.equal(formatServerDateTime('2026-12-08 07:54:49', 'en-GB', 'UTC'), '8 Dec 2026, 07:54')
    assert.equal(formatServerDateTime('2026-12-08 07:54:49', 'en-GB', 'Asia/Kolkata'), '8 Dec 2026, 13:24')
    assert.equal(formatServerDateTime('2026-12-08 07:54:49', 'en-GB', 'America/Los_Angeles'), '7 Dec 2026, 23:54')
    assert.equal(formatServerDateTime('2026-12-08T07:54:49+00:00', 'en-GB', 'Asia/Kolkata'), '8 Dec 2026, 13:24', 'the ISO form agrees')
  })

  it('gives the fallback for nothing, and the text for text that is not a time', () => {
    assert.equal(formatServerDateTime(null), '')
    assert.equal(formatServerDateTime('', 'en-GB', 'UTC', '-'), '-')
    assert.equal(formatServerDateTime('sometime'), 'sometime')
  })
})

describe('formatServerTimestamp (the audit log)', () => {
  it('prints the browser-style full date and time of the right moment', () => {
    assert.equal(formatServerTimestamp('2026-12-08 07:54:49', 'en-GB', 'UTC'), '08/12/2026, 07:54:49')
    assert.equal(formatServerTimestamp('2026-12-08 07:54:49', 'en-GB', 'Asia/Kolkata'), '08/12/2026, 13:24:49')
    assert.equal(formatServerTimestamp('2026-12-08T07:54:49+00:00', 'en-GB', 'America/Los_Angeles'), '07/12/2026, 23:54:49')
    assert.equal(formatServerTimestamp(null), '')
    assert.equal(formatServerTimestamp('sometime'), 'sometime')
  })
})

describe('formatServerDate and serverLocalDay (the audit log, the backlog, the Submitted date)', () => {
  it('names the calendar day in the browser zone, not the day the UTC text starts with', () => {
    // 20:00 UTC on 8 Dec is already 9 Dec 01:30 in Kolkata; 03:00 UTC on 8 Dec is still 7 Dec 19:00 in Los Angeles.
    const late = '2026-12-08T20:00:00+00:00'
    const early = '2026-12-08T03:00:00+00:00'
    const zone = new Date(2026, 11, 8).getTimezoneOffset()
    if (zone === -330) {
      assert.equal(serverLocalDay(late), '2026-12-09')
      assert.equal(serverLocalDay(early), '2026-12-08')
    } else if (zone === 0) {
      assert.equal(serverLocalDay(late), '2026-12-08')
      assert.equal(serverLocalDay(early), '2026-12-08')
    } else if (zone === 480) {
      assert.equal(serverLocalDay(late), '2026-12-08')
      assert.equal(serverLocalDay(early), '2026-12-07')
    }
    assert.equal(serverLocalDay(null), null)
    assert.equal(serverLocalDay('sometime'), null)
  })

  it('reads a zone-less time as UTC before it takes the day', () => {
    const zone = new Date(2026, 11, 8).getTimezoneOffset()
    const expected = zone === -330 ? '2026-12-09' : '2026-12-08'
    assert.equal(serverLocalDay('2026-12-08 20:00:00'), expected)
  })

  it('formats the date part only, with a dash for nothing', () => {
    assert.equal(formatServerDate('2026-12-08 20:00:00', 'en-GB', 'Asia/Kolkata'), '09/12/2026')
    assert.equal(formatServerDate('2026-12-08 20:00:00', 'en-GB', 'America/Los_Angeles'), '08/12/2026')
    assert.equal(formatServerDate(null, 'en-GB', 'UTC'), '—')
  })
})
