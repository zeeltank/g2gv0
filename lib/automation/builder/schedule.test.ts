import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  blankRule, changeFrequency, changeMonthlyMode, docToRule, everyWords, fieldsFor, intervalUnit, ruleProblems, ruleToDoc, shortMonthNote, toggleMonthDay, toggleWeekday,
} from './schedule'

/** Hand-written expectations: every frequency has exactly the fields the server's ScheduleRule::fromArray accepts for it, and nothing else is ever sent. */

const DEFAULTS = { tz: 'Asia/Kolkata', today: '2026-12-14' }

describe('fieldsFor: which parts of the form a frequency has', () => {
  it('gives "once" nothing but the date, the time and the zone', () => {
    assert.deepEqual(fieldsFor('once'), { interval: false, weekdays: false, monthly: false, yearly: false, ending: false })
  })

  it('gives hourly and daily "every N" and an end', () => {
    for (const freq of ['hourly', 'daily'] as const) {
      assert.deepEqual(fieldsFor(freq), { interval: true, weekdays: false, monthly: false, yearly: false, ending: true })
    }
  })

  it('gives weekly the weekdays, monthly the days or the position, and yearly the month and the day', () => {
    assert.deepEqual(fieldsFor('weekly'), { interval: true, weekdays: true, monthly: false, yearly: false, ending: true })
    assert.deepEqual(fieldsFor('monthly'), { interval: true, weekdays: false, monthly: true, yearly: false, ending: true })
    assert.deepEqual(fieldsFor('yearly'), { interval: true, weekdays: false, monthly: false, yearly: true, ending: true })
  })

  it('treats a frequency not chosen yet like "once": it shows no repeat fields', () => {
    assert.deepEqual(fieldsFor(''), fieldsFor('once'))
  })
})

describe('blankRule: a rule that is already something the server accepts', () => {
  it('starts a weekly rule on Monday, a monthly rule on the 1st and a yearly rule on 1 January', () => {
    assert.deepEqual(blankRule('weekly', DEFAULTS).byweekday, ['MO'])
    assert.deepEqual(blankRule('monthly', DEFAULTS).monthDays, [1])
    const yearly = blankRule('yearly', DEFAULTS)
    assert.equal(yearly.yearMonth, '1')
    assert.equal(yearly.yearDay, '1')
  })

  it('takes the zone and today from the caller and starts at 09:00 with no end', () => {
    assert.deepEqual(blankRule('daily', DEFAULTS), {
      freq: 'daily', interval: '1', byweekday: [], monthDays: [], monthlyMode: 'days', position: '', monthlyWeekday: '', yearMonth: '', yearDay: '',
      time: '09:00', tz: 'Asia/Kolkata', start: '2026-12-14', endMode: 'never', until: '', count: '',
    })
  })

  it('seeds nothing for a frequency not chosen yet', () => {
    const rule = blankRule('', DEFAULTS)
    assert.equal(rule.freq, '')
    assert.deepEqual(rule.byweekday, [])
    assert.deepEqual(rule.monthDays, [])
  })
})

describe('ruleToDoc: only the fields of the chosen frequency are sent', () => {
  it('sends a weekly rule with its weekdays and nothing from the monthly or yearly parts, however many the person set earlier', () => {
    const rule = { ...blankRule('weekly', DEFAULTS), byweekday: ['MO' as const, 'WE' as const], monthDays: [1, 15], position: '1', monthlyWeekday: 'FR' as const, yearMonth: '2', yearDay: '14' }
    assert.deepEqual(ruleToDoc(rule), {
      freq: 'weekly', interval: 1, byweekday: ['MO', 'WE'], bymonthday: [], bysetpos: null, month: null, time: '09:00', tz: 'Asia/Kolkata', start: '2026-12-14', until: null, count: null,
    })
  })

  it('sends a daily rule with no weekdays even when weekdays are still ticked in the form', () => {
    const rule = { ...blankRule('daily', DEFAULTS), byweekday: ['MO' as const, 'TU' as const], interval: '3' }
    const doc = ruleToDoc(rule)
    assert.deepEqual(doc.byweekday, [])
    assert.equal(doc.interval, 3)
  })

  it('sends "once" with every repeat field empty and an interval of 1, even after "every 5 days" was typed', () => {
    const rule = { ...blankRule('once', DEFAULTS), interval: '5', byweekday: ['MO' as const], endMode: 'count' as const, count: '4' }
    assert.deepEqual(ruleToDoc(rule), {
      freq: 'once', interval: 1, byweekday: [], bymonthday: [], bysetpos: null, month: null, time: '09:00', tz: 'Asia/Kolkata', start: '2026-12-14', until: null, count: null,
    })
  })

  it('sends monthly "on days" with the days and the last day at the end', () => {
    const rule = { ...blankRule('monthly', DEFAULTS), monthDays: [1, 15, -1] }
    const doc = ruleToDoc(rule)
    assert.deepEqual(doc.bymonthday, [1, 15, -1])
    assert.equal(doc.bysetpos, null)
    assert.deepEqual(doc.byweekday, [])
  })

  it('sends monthly "the first Monday" as a position and exactly one weekday, with no days of the month', () => {
    const rule = { ...changeMonthlyMode({ ...blankRule('monthly', DEFAULTS), monthDays: [5] }, 'position'), position: '-1', monthlyWeekday: 'FR' as const }
    const doc = ruleToDoc(rule)
    assert.equal(doc.bysetpos, -1)
    assert.deepEqual(doc.byweekday, ['FR'])
    assert.deepEqual(doc.bymonthday, [])
  })

  it('sends yearly as one month and one day of the month', () => {
    const rule = { ...blankRule('yearly', DEFAULTS), yearMonth: '2', yearDay: '14' }
    const doc = ruleToDoc(rule)
    assert.equal(doc.month, 2)
    assert.deepEqual(doc.bymonthday, [14])
  })

  it('reads "every" left empty as 1, the way the server does', () => {
    assert.equal(ruleToDoc({ ...blankRule('daily', DEFAULTS), interval: '' }).interval, 1)
  })

  it('sends a number that is not whole as typed, so the server explains it', () => {
    assert.equal(ruleToDoc({ ...blankRule('daily', DEFAULTS), interval: '1.5' }).interval, 1.5)
  })

  it('sends an end date or an end count only when that end was chosen', () => {
    const base = { ...blankRule('daily', DEFAULTS), until: '2027-06-30', count: '10' }
    assert.deepEqual([ruleToDoc({ ...base, endMode: 'never' }).until, ruleToDoc({ ...base, endMode: 'never' }).count], [null, null])
    assert.deepEqual([ruleToDoc({ ...base, endMode: 'date' }).until, ruleToDoc({ ...base, endMode: 'date' }).count], ['2027-06-30', null])
    assert.deepEqual([ruleToDoc({ ...base, endMode: 'count' }).until, ruleToDoc({ ...base, endMode: 'count' }).count], [null, 10])
  })

  it('sends an empty frequency as an empty word, so the server says to choose one', () => {
    assert.equal(ruleToDoc(blankRule('', DEFAULTS)).freq, '')
  })
})

describe('changing the frequency keeps every choice and fills in what the new one needs', () => {
  it('keeps weekly weekdays through a switch to monthly and back', () => {
    const weekly = { ...blankRule('weekly', DEFAULTS), byweekday: ['TU' as const, 'TH' as const] }
    const monthly = changeFrequency(weekly, 'monthly')
    assert.deepEqual(monthly.monthDays, [1], 'monthly gets its own starting day')
    assert.deepEqual(monthly.byweekday, ['TU', 'TH'], 'the weekdays are still there')
    assert.deepEqual(ruleToDoc(monthly).byweekday, [], 'but they are not sent')
    assert.deepEqual(changeFrequency(monthly, 'weekly').byweekday, ['TU', 'TH'])
  })

  it('keeps the time, the zone, the first date and the end', () => {
    const daily = { ...blankRule('daily', DEFAULTS), time: '16:30', tz: 'Europe/London', start: '2027-01-04', endMode: 'date' as const, until: '2027-03-01' }
    const weekly = changeFrequency(daily, 'weekly')
    assert.deepEqual([weekly.time, weekly.tz, weekly.start, weekly.endMode, weekly.until], ['16:30', 'Europe/London', '2027-01-04', 'date', '2027-03-01'])
  })

  it('does not replace a choice the person already made', () => {
    const monthly = { ...blankRule('monthly', DEFAULTS), monthDays: [10, 20] }
    assert.deepEqual(changeFrequency(changeFrequency(monthly, 'daily'), 'monthly').monthDays, [10, 20])
  })

  it('fills in a starting position and weekday when "the first Monday" is chosen', () => {
    const rule = changeMonthlyMode(blankRule('monthly', DEFAULTS), 'position')
    assert.equal(rule.position, '1')
    assert.equal(rule.monthlyWeekday, 'MO')
  })
})

describe('toggling', () => {
  it('ticks a weekday on and off and keeps the order of the week', () => {
    assert.deepEqual(toggleWeekday(['WE'], 'MO'), ['MO', 'WE'])
    assert.deepEqual(toggleWeekday(['MO', 'WE', 'SU'], 'WE'), ['MO', 'SU'])
    assert.deepEqual(toggleWeekday([], 'SA'), ['SA'])
  })

  it('ticks a day of the month on and off, ascending, with the last day at the end', () => {
    assert.deepEqual(toggleMonthDay([15], 1), [1, 15])
    assert.deepEqual(toggleMonthDay([1, 15], -1), [1, 15, -1])
    assert.deepEqual(toggleMonthDay([1, 15, -1], 1), [15, -1])
    assert.deepEqual(toggleMonthDay([-1], 28), [28, -1])
    assert.deepEqual(toggleMonthDay([1, -1], -1), [1])
  })
})

describe('docToRule: a stored rule read back, whatever shape it is in', () => {
  it('reads the weekly rule a template carries, which has no month-day, position, month, end or count fields', () => {
    const rule = docToRule({ freq: 'weekly', interval: 1, byweekday: ['FR'], time: '16:00', tz: 'Asia/Kolkata', start: '2026-12-14' }, DEFAULTS)
    assert.deepEqual(rule, {
      freq: 'weekly', interval: '1', byweekday: ['FR'], monthDays: [], monthlyMode: 'days', position: '', monthlyWeekday: '', yearMonth: '', yearDay: '',
      time: '16:00', tz: 'Asia/Kolkata', start: '2026-12-14', endMode: 'never', until: '', count: '',
    })
  })

  it('reads "the last Friday of the month" as the position way, with its one weekday', () => {
    const rule = docToRule({ freq: 'monthly', interval: 1, byweekday: ['FR'], bymonthday: [], bysetpos: -1, time: '09:00', tz: 'Asia/Kolkata', start: '2026-12-14' }, DEFAULTS)
    assert.equal(rule.monthlyMode, 'position')
    assert.equal(rule.position, '-1')
    assert.equal(rule.monthlyWeekday, 'FR')
    assert.deepEqual(rule.monthDays, [])
  })

  it('reads monthly days with the last day at the end', () => {
    const rule = docToRule({ freq: 'monthly', bymonthday: [-1, 15, 1], time: '09:00', start: '2026-12-14' }, DEFAULTS)
    assert.equal(rule.monthlyMode, 'days')
    assert.deepEqual(rule.monthDays, [1, 15, -1])
  })

  it('reads a yearly rule as a month and a day', () => {
    const rule = docToRule({ freq: 'yearly', month: 3, bymonthday: [31], time: '10:00', start: '2026-12-14' }, DEFAULTS)
    assert.deepEqual([rule.yearMonth, rule.yearDay], ['3', '31'])
  })

  it('reads an end date as "on a date" and an end count as "after a number of runs"', () => {
    assert.equal(docToRule({ freq: 'daily', until: '2027-06-30', time: '09:00', start: '2026-12-14' }, DEFAULTS).endMode, 'date')
    assert.equal(docToRule({ freq: 'daily', count: 12, time: '09:00', start: '2026-12-14' }, DEFAULTS).endMode, 'count')
  })

  it('turns a time or a date that cannot be shown into an empty choice and falls back to the organisation\'s zone', () => {
    const rule = docToRule({ freq: 'daily', time: '9:00', start: '14/12/2026', tz: '' }, DEFAULTS)
    assert.equal(rule.time, '')
    assert.equal(rule.start, '')
    assert.equal(rule.tz, 'Asia/Kolkata')
  })

  it('reads nothing at all as a rule with no frequency', () => {
    assert.equal(docToRule(undefined, DEFAULTS).freq, '')
    assert.equal(docToRule({}, DEFAULTS).tz, 'Asia/Kolkata')
  })

  it('reads lower-case weekdays and drops the ones that are not weekdays', () => {
    assert.deepEqual(docToRule({ freq: 'weekly', byweekday: ['tu', 'xx', 'MO'] as never, time: '09:00', start: '2026-12-14' }, DEFAULTS).byweekday, ['MO', 'TU'])
  })

  it('round-trips a normalised rule of every frequency unchanged', () => {
    const docs = [
      { freq: 'once', interval: 1, byweekday: [], bymonthday: [], bysetpos: null, month: null, time: '08:30', tz: 'Asia/Kolkata', start: '2026-12-21', until: null, count: null },
      { freq: 'hourly', interval: 6, byweekday: [], bymonthday: [], bysetpos: null, month: null, time: '08:00', tz: 'Europe/London', start: '2026-12-21', until: null, count: 20 },
      { freq: 'daily', interval: 2, byweekday: [], bymonthday: [], bysetpos: null, month: null, time: '23:59', tz: 'Asia/Kolkata', start: '2026-12-21', until: '2027-01-31', count: null },
      { freq: 'weekly', interval: 1, byweekday: ['MO', 'WE', 'FR'], bymonthday: [], bysetpos: null, month: null, time: '10:00', tz: 'Asia/Kolkata', start: '2026-12-21', until: null, count: null },
      { freq: 'monthly', interval: 1, byweekday: [], bymonthday: [1, 15, -1], bysetpos: null, month: null, time: '09:00', tz: 'Asia/Kolkata', start: '2026-12-21', until: null, count: null },
      { freq: 'monthly', interval: 3, byweekday: ['TH'], bymonthday: [], bysetpos: 2, month: null, time: '09:00', tz: 'Asia/Kolkata', start: '2026-12-21', until: null, count: null },
      { freq: 'yearly', interval: 1, byweekday: [], bymonthday: [14], bysetpos: null, month: 2, time: '09:00', tz: 'Asia/Kolkata', start: '2026-12-21', until: null, count: null },
    ]
    for (const doc of docs) assert.deepEqual(ruleToDoc(docToRule(doc as never, DEFAULTS)), doc)
  })
})

describe('ruleProblems: mistakes the server would read as "nothing given"', () => {
  it('flags "ends on a date" with no date, and "ends after a number of runs" with no number', () => {
    const date = ruleProblems({ ...blankRule('daily', DEFAULTS), endMode: 'date' })
    assert.deepEqual(Object.keys(date), ['trigger.rule.until'])
    assert.equal(date['trigger.rule.until'], 'Enter the last date as year-month-day, for example 2027-06-30, and use a real date.')
    const count = ruleProblems({ ...blankRule('daily', DEFAULTS), endMode: 'count' })
    assert.equal(count['trigger.rule.count'], 'The number of runs must be a whole number from 1 to 10,000.')
  })

  it('does not flag an end that is not chosen, or an end on a frequency that has none', () => {
    assert.deepEqual(ruleProblems(blankRule('daily', DEFAULTS)), {})
    assert.deepEqual(ruleProblems({ ...blankRule('once', DEFAULTS), endMode: 'count' }), {})
  })

  it('says a yearly day the month never has would never run', () => {
    assert.equal(ruleProblems({ ...blankRule('yearly', DEFAULTS), yearMonth: '2', yearDay: '30' })['trigger.rule.bymonthday'], 'February never has a day 30, so this would never run.')
    assert.equal(ruleProblems({ ...blankRule('yearly', DEFAULTS), yearMonth: '4', yearDay: '31' })['trigger.rule.bymonthday'], 'April never has a day 31, so this would never run.')
  })

  it('accepts 29 February, the last day of any month, and every ordinary date', () => {
    assert.deepEqual(ruleProblems({ ...blankRule('yearly', DEFAULTS), yearMonth: '2', yearDay: '29' }), {})
    assert.deepEqual(ruleProblems({ ...blankRule('yearly', DEFAULTS), yearMonth: '2', yearDay: '-1' }), {})
    assert.deepEqual(ruleProblems({ ...blankRule('yearly', DEFAULTS), yearMonth: '12', yearDay: '31' }), {})
  })
})

describe('small words', () => {
  it('says what a short month does to a late day', () => {
    assert.equal(shortMonthNote([1, 15]), null)
    assert.equal(shortMonthNote([31]), 'In a month that has no day 31, that day is skipped.')
    assert.equal(shortMonthNote([1, 29, 30, 31]), 'In a month that has no day 29, 30 or 31, that day is skipped.')
    assert.equal(shortMonthNote([-1]), null)
  })

  it('says what "every" counts', () => {
    assert.equal(intervalUnit('daily', 1), 'day')
    assert.equal(intervalUnit('weekly', 2), 'weeks')
    assert.equal(intervalUnit('once', 1), '')
    assert.equal(everyWords('hourly', '6'), 'Every 6 hours')
    assert.equal(everyWords('monthly', '1'), 'Every month')
    assert.equal(everyWords('once', '1'), '')
    assert.equal(everyWords('daily', 'abc'), '')
  })
})
