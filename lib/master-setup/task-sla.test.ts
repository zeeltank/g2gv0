import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  STANDARD_WORDS,
  TASK_SLA_LEVELS,
  TICKETS_KEY,
  WORD_MAX,
  acceptDefaults,
  anyLevelListed,
  anyWordListed,
  chosenWord,
  cleanDraft,
  clockOf,
  clockText,
  dayText,
  levelWord,
  listedSettings,
  readDraft,
  readExamples,
  readStamp,
  readTicketExample,
  sameDraft,
  withHours,
  withTickets,
  withWord,
  withWorkEnd,
  withWorkStart,
  wordLevels,
  wordPath,
  workDefault,
} from './task-sla'
import type { AreaSetting, PreviewResult } from '@/types/master-setup'

/**
 * "Task priorities and deadlines" as its form edits it, without a browser: what a rule is read as, what is sent, what counts as a change, and how the server's worked examples
 * are read. The settings are shaped as the contract lists them (`work_start`, `work_end` and `levels.<level>.sla_hours` for the four levels).
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'number', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [
  setting('work_start', { type: 'time', default: '09:00' }),
  setting('work_end', { type: 'time', default: '18:00' }),
  setting('levels.urgent.sla_hours', { unit: 'working hours', min: 1, max: 720 }),
  setting('levels.high.sla_hours', { unit: 'working hours', min: 1, max: 720 }),
  setting('levels.medium.sla_hours', { unit: 'working hours', min: 1, max: 720 }),
  setting('levels.low.sla_hours', { unit: 'working hours', min: 1, max: 720 }),
]

const SAVED = { work_start: '09:00', work_end: '18:00', levels: { urgent: { sla_hours: 4 }, high: { sla_hours: 8 }, medium: { sla_hours: 24 }, low: { sla_hours: null } } }

describe('the four levels', () => {
  it('are Urgent, High, Medium, Low, in that order', () => {
    assert.deepEqual([...TASK_SLA_LEVELS], ['urgent', 'high', 'medium', 'low'])
  })
})

describe('reading times of day', () => {
  it('takes HH:MM and HH:MM:SS, and nothing that is not a time', () => {
    assert.equal(clockOf('09:00'), '09:00')
    assert.equal(clockOf('18:30:00'), '18:30')
    assert.equal(clockOf(' 07:05 '), '07:05')
    assert.equal(clockOf('24:00'), null)
    assert.equal(clockOf('9:00'), null)
    assert.equal(clockOf('12:60'), null)
    assert.equal(clockOf(''), null)
    assert.equal(clockOf(900), null)
    assert.equal(clockOf(null), null)
  })

  it('says a time as people say it', () => {
    assert.equal(clockText('16:00'), '4:00 PM')
    assert.equal(clockText('11:00'), '11:00 AM')
    assert.equal(clockText('00:00'), '12:00 AM')
    assert.equal(clockText('12:00'), '12:00 PM')
    assert.equal(clockText('12:30'), '12:30 PM')
    assert.equal(clockText('09:05'), '9:05 AM')
    assert.equal(clockText('soon'), 'soon', 'an unreadable time comes back as it was given')
  })

  it('says a day with its weekday, and the year only when it is not this year', () => {
    assert.equal(dayText('2027-01-04', '2027-01-01'), 'Mon 4 Jan')
    assert.equal(dayText('2027-01-05', '2027-01-01'), 'Tue 5 Jan')
    assert.equal(dayText('2027-01-05', '2026-12-31'), 'Tue 5 Jan 2027')
    assert.equal(dayText('2026-12-26', '2026-12-21'), 'Sat 26 Dec')
    assert.equal(dayText('2027-01-05'), 'Tue 5 Jan 2027', 'no today: the year is always said')
    assert.equal(dayText('2027-02-31', '2027-01-01'), '2027-02-31', '31 Feb is not a day')
  })

  it('reads a day and a time from the server, with a space or a T', () => {
    assert.deepEqual(readStamp('2027-01-04 16:00'), { day: '2027-01-04', time: '16:00' })
    assert.deepEqual(readStamp('2027-01-04T16:00:00'), { day: '2027-01-04', time: '16:00' })
    assert.equal(readStamp('2027-01-04'), null)
    assert.equal(readStamp('2027-02-31 10:00'), null)
    assert.equal(readStamp('2027-01-04 25:00'), null)
    assert.equal(readStamp(null), null)
  })
})

describe('reading a rule', () => {
  it('starts a new rule from 09:00 to 18:00 and no hours at all, marked as not chosen yet', () => {
    assert.deepEqual(readDraft(null, SETTINGS), {
      work_start: '09:00',
      work_end: '18:00',
      levels: { urgent: null, high: null, medium: null, low: null },
      fromDefaults: true,
      listed: { start: true, end: true, levels: { urgent: true, high: true, medium: true, low: true } },
    })
  })

  it('starts from the server’s own working day when it gives one, and from 09:00 to 18:00 when it gives none or something that is not a time', () => {
    assert.equal(workDefault(SETTINGS, 'work_start'), '09:00')
    assert.equal(workDefault([setting('work_start', { default: '08:30' })], 'work_start'), '08:30')
    assert.equal(workDefault([setting('work_end', { default: '17:45:00' })], 'work_end'), '17:45')
    assert.equal(workDefault([setting('work_start', { default: 'morning' })], 'work_start'), '09:00')
    assert.equal(workDefault([setting('work_end', { default: null })], 'work_end'), '18:00')
    assert.equal(workDefault([], 'work_end'), '18:00')
    assert.equal(readDraft(null, [setting('work_start', { default: '08:00' })]).work_start, '08:00')
  })

  it('reads a saved rule as it is, and an empty level as no automatic due time', () => {
    const draft = readDraft(SAVED, SETTINGS)
    assert.deepEqual(draft.levels, { urgent: 4, high: 8, medium: 24, low: null })
    assert.equal(draft.work_start, '09:00')
    assert.equal(draft.work_end, '18:00')
    assert.equal(draft.fromDefaults, false)
  })

  it('reads numbers sent as text, times with seconds, and ignores what is not a number or a time', () => {
    const draft = readDraft({ work_start: '08:30:00', work_end: 'late', levels: { urgent: { sla_hours: '6' }, high: { sla_hours: 2.5 }, medium: 'x', low: { sla_hours: -3 } } }, SETTINGS)
    assert.equal(draft.work_start, '08:30')
    assert.equal(draft.work_end, '18:00', 'what is not a time is the starting time')
    assert.deepEqual(draft.levels, { urgent: 6, high: null, medium: null, low: null })
  })

  it('reads a rule that has no levels, or levels that are not an object', () => {
    assert.deepEqual(readDraft({ work_start: '09:00', work_end: '18:00' }, SETTINGS).levels, { urgent: null, high: null, medium: null, low: null })
    assert.deepEqual(readDraft({ levels: 'many' }, SETTINGS).levels, { urgent: null, high: null, medium: null, low: null })
    assert.deepEqual(readDraft({ levels: null }, SETTINGS).levels, { urgent: null, high: null, medium: null, low: null })
  })

  it('knows which boxes the server lists', () => {
    assert.deepEqual(listedSettings(SETTINGS), { start: true, end: true, levels: { urgent: true, high: true, medium: true, low: true } })
    assert.deepEqual(listedSettings([SETTINGS[0], SETTINGS[2], SETTINGS[5]]), { start: true, end: false, levels: { urgent: true, high: false, medium: false, low: true } })
    assert.deepEqual(listedSettings([]), { start: false, end: false, levels: { urgent: false, high: false, medium: false, low: false } })
    assert.equal(anyLevelListed(listedSettings(SETTINGS)), true)
    assert.equal(anyLevelListed(listedSettings([SETTINGS[0], SETTINGS[1]])), false)
  })
})

describe('what is sent', () => {
  it('is the working day and the hours of the four levels in their fixed order, and nothing else', () => {
    const sent = cleanDraft(readDraft(SAVED, SETTINGS))
    assert.deepEqual(sent, SAVED)
    assert.deepEqual(Object.keys((sent as { levels: object }).levels), ['urgent', 'high', 'medium', 'low'])
  })

  it('sends an empty level as null, so a person can take the hours away', () => {
    const draft = withHours(readDraft(SAVED, SETTINGS), 'urgent', null)
    assert.deepEqual((cleanDraft(draft) as { levels: Record<string, unknown> }).levels.urgent, { sla_hours: null })
  })

  it('sends the starting values as they are on screen', () => {
    assert.deepEqual(cleanDraft(readDraft(null, SETTINGS)), {
      work_start: '09:00',
      work_end: '18:00',
      levels: { urgent: { sla_hours: null }, high: { sla_hours: null }, medium: { sla_hours: null }, low: { sla_hours: null } },
    })
  })

  it('sends only what the server lists', () => {
    const onlyHours = readDraft(SAVED, [SETTINGS[2], SETTINGS[5]])
    assert.deepEqual(cleanDraft(onlyHours), { levels: { urgent: { sla_hours: 4 }, low: { sla_hours: null } } })
    assert.deepEqual(cleanDraft(readDraft(SAVED, [SETTINGS[0], SETTINGS[1]])), { work_start: '09:00', work_end: '18:00' })
    assert.deepEqual(cleanDraft(readDraft(SAVED, [SETTINGS[1]])), { work_end: '18:00' })
    assert.deepEqual(cleanDraft(readDraft(SAVED, [])), {})
  })

  it('does not decide what is allowed: hours the server will refuse are sent so it can say why', () => {
    const draft = withHours(withHours(readDraft(SAVED, SETTINGS), 'urgent', 0), 'high', 5000)
    const levels = (cleanDraft(draft) as { levels: Record<string, { sla_hours: number | null }> }).levels
    assert.equal(levels.urgent.sla_hours, 0)
    assert.equal(levels.high.sla_hours, 5000)
  })

  it('keeps a closing time that is before the opening time, so the server can refuse it in its words', () => {
    const draft = withWorkEnd(withWorkStart(readDraft(SAVED, SETTINGS), '18:00'), '09:00')
    assert.deepEqual({ start: (cleanDraft(draft) as { work_start: string }).work_start, end: (cleanDraft(draft) as { work_end: string }).work_end }, { start: '18:00', end: '09:00' })
  })
})

describe('what counts as a change', () => {
  const saved = readDraft(SAVED, SETTINGS)

  it('is a different value, and not the same value typed again', () => {
    assert.equal(sameDraft(saved, saved), true)
    assert.equal(sameDraft(saved, withHours(saved, 'urgent', 4)), true)
    assert.equal(sameDraft(saved, withHours(saved, 'urgent', 5)), false)
    assert.equal(sameDraft(saved, withHours(saved, 'low', 8)), false)
    assert.equal(sameDraft(saved, withHours(saved, 'urgent', null)), false)
    assert.equal(sameDraft(saved, withWorkStart(saved, '09:00')), true)
    assert.equal(sameDraft(saved, withWorkStart(saved, '08:00')), false)
    assert.equal(sameDraft(saved, withWorkEnd(saved, '17:00')), false)
  })

  it('is also the first save of the starting values, which nothing else would let a person save', () => {
    const start = readDraft(null, SETTINGS)
    assert.equal(sameDraft(start, start), true, 'untouched')
    assert.equal(sameDraft(start, acceptDefaults(start)), false, '"Use these values" is a change although no value moved')
    assert.equal(sameDraft(start, withHours(start, 'urgent', null)), false, 'so is typing the same thing')
    assert.equal(acceptDefaults(start).fromDefaults, false)
    assert.deepEqual(cleanDraft(acceptDefaults(start)), cleanDraft(start), 'and what is sent is what was on screen')
  })

  it('does not call a rule changed because it was read again with the same values', () => {
    assert.equal(sameDraft(readDraft(SAVED, SETTINGS), saved), true)
  })

  it('does not change the hours of one level when another is changed', () => {
    const changed = withHours(saved, 'high', 12)
    assert.deepEqual(changed.levels, { urgent: 4, high: 12, medium: 24, low: null })
    assert.deepEqual(saved.levels, { urgent: 4, high: 8, medium: 24, low: null }, 'the draft it came from is untouched')
  })
})

/** What the server sends, shaped as the contract writes it. The area is not about leave, so it sends no `leave_types`. */
function result(person: Record<string, unknown>): PreviewResult {
  return { payload: {}, sentences: [], person: { as_of: '2027-01-04', typical: true, person: null, ...person } } as unknown as PreviewResult
}

const EXAMPLE = { level: 'urgent', name: 'Urgent', sla_hours: 4, made: '2027-01-04 16:00', due: '2027-01-05 11:00' }

describe('reading the worked examples', () => {
  it('reads a typical person’s examples with the working day', () => {
    const read = readExamples(result({ work: { start: '09:00', end: '18:00' }, examples: [EXAMPLE, { ...EXAMPLE, level: 'high', name: 'High', sla_hours: 8, due: '2027-01-05 15:00' }] }))
    assert.equal(read.person, null)
    assert.deepEqual(read.work, { start: '09:00', end: '18:00' })
    assert.deepEqual(read.examples[0], { level: 'urgent', name: 'Urgent', hours: 4, made: { day: '2027-01-04', time: '16:00' }, due: { day: '2027-01-05', time: '11:00' } })
    assert.equal(read.examples.length, 2)
  })

  it('names the person who was searched for', () => {
    assert.equal(readExamples(result({ typical: false, person: { id: 41, name: 'Priya Shah', joined: '2024-06-03' }, examples: [EXAMPLE] })).person, 'Priya Shah')
  })

  it('leaves out a level with no hours: the server’s own sentence says so', () => {
    const read = readExamples(result({ examples: [EXAMPLE, { level: 'low', name: 'Low', sla_hours: null, made: '2027-01-04 16:00', due: null }] }))
    assert.deepEqual(read.examples.map((example) => example.level), ['urgent'])
  })

  it('leaves out an example sent in a shape it cannot read', () => {
    assert.deepEqual(readExamples(result({})).examples, [])
    assert.deepEqual(readExamples(result({ examples: 'soon' })).examples, [])
    assert.deepEqual(readExamples(result({ examples: [null, 'x', 4] })).examples, [])
    assert.deepEqual(readExamples(result({ examples: [{ ...EXAMPLE, made: 'yesterday' }] })).examples, [])
    assert.deepEqual(readExamples(result({ examples: [{ ...EXAMPLE, due: '2027-02-31 10:00' }] })).examples, [])
    assert.deepEqual(readExamples(result({ examples: [{ ...EXAMPLE, sla_hours: 'many' }] })).examples, [])
    assert.deepEqual(readExamples(result({ examples: [{ ...EXAMPLE, name: '' }] })).examples, [])
  })

  it('does not take a working day that is not two times', () => {
    assert.equal(readExamples(result({ work: { start: '09:00' } })).work, null)
    assert.equal(readExamples(result({ work: { start: 'early', end: 'late' } })).work, null)
    assert.equal(readExamples(result({})).work, null)
  })

  it('never works out a time itself: a due time is only ever what the server sent', () => {
    // Four hours from 16:00 would be 20:00 on a clock that ignores the working day; the server's answer is the one that is read.
    const read = readExamples(result({ examples: [EXAMPLE] }))
    assert.deepEqual(read.examples[0].due, { day: '2027-01-05', time: '11:00' })
  })
})

// ── The switch for support tickets ────────────────────────────────────────────────────────────────────────────────────────────

const TICKETS_SETTING = setting('tickets_working_hours', { type: 'flag', default: false, label: 'Count support ticket response time in working hours only', help: 'Weekly offs and holidays are skipped, as for tasks. It covers the reply time and the finish time.' })
const WITH_TICKETS: AreaSetting[] = [...SETTINGS, TICKETS_SETTING]

describe('the switch for support tickets: what the server lists', () => {
  it('is known by its key', () => {
    assert.equal(TICKETS_KEY, 'tickets_working_hours')
  })

  it('is listed only when the server lists it, and an older server is exactly the one it always was', () => {
    assert.deepEqual(listedSettings(WITH_TICKETS), { start: true, end: true, levels: { urgent: true, high: true, medium: true, low: true }, tickets: true })
    assert.deepEqual(listedSettings(SETTINGS), { start: true, end: true, levels: { urgent: true, high: true, medium: true, low: true } }, 'no member at all, not a false one')
    assert.deepEqual(listedSettings([TICKETS_SETTING]), { start: false, end: false, levels: { urgent: false, high: false, medium: false, low: false }, tickets: true })
    assert.equal(anyLevelListed(listedSettings([TICKETS_SETTING])), false, 'the switch is not a level')
  })
})

describe('the switch for support tickets: reading a rule', () => {
  it('starts off in a new rule, marked as not chosen yet', () => {
    const draft = readDraft(null, WITH_TICKETS)
    assert.equal(draft.tickets, false)
    assert.equal(draft.fromDefaults, true)
    assert.equal(draft.listed.tickets, true)
  })

  it('reads a saved yes as yes, and a rule saved before the switch existed (or with a no) as off', () => {
    assert.equal(readDraft({ ...SAVED, tickets_working_hours: true }, WITH_TICKETS).tickets, true)
    assert.equal(readDraft(SAVED, WITH_TICKETS).tickets, false, 'the server does not store a no: the key is not there')
    assert.equal(readDraft({ ...SAVED, tickets_working_hours: false }, WITH_TICKETS).tickets, false)
  })

  it('takes only a real yes: text, numbers and lists that look like one are off', () => {
    for (const odd of ['true', 'yes', 1, '1', [true], {}, null]) assert.equal(readDraft({ ...SAVED, tickets_working_hours: odd }, WITH_TICKETS).tickets, false, JSON.stringify(odd))
  })

  it('has no member for it when the server does not list it, even if a saved rule holds one', () => {
    assert.equal('tickets' in readDraft({ ...SAVED, tickets_working_hours: true }, SETTINGS), false)
    assert.equal('tickets' in readDraft(null, SETTINGS), false)
  })

  it('leaves the rest of the rule as it is read without the switch', () => {
    const { tickets, listed: withListed, ...restWith } = readDraft({ ...SAVED, tickets_working_hours: true }, WITH_TICKETS)
    const { listed: withoutListed, ...restWithout } = readDraft(SAVED, SETTINGS)
    assert.equal(tickets, true)
    assert.deepEqual(restWith, restWithout)
    assert.deepEqual({ ...withListed, tickets: undefined }, { ...withoutListed, tickets: undefined })
  })
})

describe('the switch for support tickets: what is sent', () => {
  it('is the switch as yes or no, last, when the server lists it', () => {
    const on = cleanDraft(readDraft({ ...SAVED, tickets_working_hours: true }, WITH_TICKETS))
    assert.deepEqual(on, { ...SAVED, tickets_working_hours: true })
    assert.deepEqual(Object.keys(on), ['work_start', 'work_end', 'levels', 'tickets_working_hours'])

    const off = cleanDraft(readDraft(SAVED, WITH_TICKETS))
    assert.deepEqual(off, { ...SAVED, tickets_working_hours: false }, 'a no is sent as false: the server decides that it stores nothing for it')
  })

  it('is nothing about tickets when the server does not list the switch', () => {
    assert.deepEqual(cleanDraft(readDraft({ ...SAVED, tickets_working_hours: true }, SETTINGS)), SAVED)
    assert.equal(TICKETS_KEY in cleanDraft(readDraft(null, SETTINGS)), false)
  })

  it('sends only the switch when it is the only thing the server lists', () => {
    assert.deepEqual(cleanDraft(withTickets(readDraft(SAVED, [TICKETS_SETTING]), true)), { tickets_working_hours: true })
  })
})

describe('the switch for support tickets: what counts as a change', () => {
  const saved = readDraft({ ...SAVED, tickets_working_hours: true }, WITH_TICKETS)

  it('is the other answer, and not the same answer given again', () => {
    assert.equal(sameDraft(saved, saved), true)
    assert.equal(sameDraft(saved, withTickets(saved, true)), true)
    assert.equal(sameDraft(saved, withTickets(saved, false)), false)
    assert.equal(sameDraft(withTickets(saved, false), withTickets(saved, true)), false)
  })

  it('does not touch the hours, and the hours do not touch the switch', () => {
    const off = withTickets(saved, false)
    assert.deepEqual(off.levels, saved.levels)
    assert.equal(off.work_start, saved.work_start)
    assert.equal(withHours(saved, 'urgent', 2).tickets, true)
    assert.equal(withWorkStart(saved, '08:00').tickets, true)
    assert.equal(saved.tickets, true, 'the draft it came from is untouched')
  })

  it('is a choice, so a first rule is no longer the starting form once it is made', () => {
    const start = readDraft(null, WITH_TICKETS)
    assert.equal(withTickets(start, false).fromDefaults, false, 'saying no is a choice too')
    assert.equal(sameDraft(start, withTickets(start, false)), false)
  })
})

const TICKET = { working_hours: true, response_hours: 4, made: '2027-01-04 16:00', due: '2027-01-05 11:00' }

describe('the switch for support tickets: reading the worked example', () => {
  it('reads the example as the server worked it out', () => {
    assert.deepEqual(readTicketExample(result({ ticket: TICKET })), { workingHours: true, hours: 4, made: { day: '2027-01-04', time: '16:00' }, due: { day: '2027-01-05', time: '11:00' } })
    assert.deepEqual(readTicketExample(result({ ticket: { ...TICKET, working_hours: false, due: '2027-01-04 20:00' } })), {
      workingHours: false,
      hours: 4,
      made: { day: '2027-01-04', time: '16:00' },
      due: { day: '2027-01-04', time: '20:00' },
    })
  })

  it('reads a response time that is a part of an hour or sent as text', () => {
    assert.equal(readTicketExample(result({ ticket: { ...TICKET, response_hours: 2.5 } }))?.hours, 2.5)
    assert.equal(readTicketExample(result({ ticket: { ...TICKET, response_hours: '0.5' } }))?.hours, 0.5)
  })

  it('has no example when the server sent none (an older server, or a calendar with no working day)', () => {
    assert.equal(readTicketExample(result({})), null)
    assert.equal(readTicketExample(result({ ticket: null })), null)
  })

  it('leaves out an example sent in a shape it cannot read', () => {
    const odd: unknown[] = [
      'soon',
      4,
      [],
      { ...TICKET, made: 'yesterday' },
      { ...TICKET, due: '2027-02-31 10:00' },
      { ...TICKET, response_hours: 0 },
      { ...TICKET, response_hours: -4 },
      { ...TICKET, response_hours: 'many' },
      { ...TICKET, response_hours: null },
      { made: TICKET.made, due: TICKET.due },
    ]
    for (const ticket of odd) assert.equal(readTicketExample(result({ ticket })), null, JSON.stringify(ticket))
  })

  it('takes only a real yes as working hours', () => {
    assert.equal(readTicketExample(result({ ticket: { ...TICKET, working_hours: 'true' } }))?.workingHours, false)
    assert.equal(readTicketExample(result({ ticket: { ...TICKET, working_hours: 1 } }))?.workingHours, false)
  })

  it('never works out a time itself: the due time is only ever what the server sent', () => {
    // Four hours from 16:00 would be 20:00 on a plain clock; the server's answer is the one that is read.
    assert.deepEqual(readTicketExample(result({ ticket: TICKET }))?.due, { day: '2027-01-05', time: '11:00' })
  })
})

// ── The words of the four levels ───────────────────────────────────────────────────────

const WORD_SETTINGS: AreaSetting[] = (['urgent', 'high', 'medium', 'low'] as const).map((level) =>
  setting(`levels.${level}.label`, { type: 'text', unit: 'characters', min: 1, max: 30, default: level.charAt(0).toUpperCase() + level.slice(1) }),
)
const WITH_WORDS: AreaSetting[] = [...SETTINGS, ...WORD_SETTINGS]

describe('the words of the four levels: what the server lists', () => {
  it('are listed only when the server lists them, and an older server is exactly the one it always was', () => {
    assert.deepEqual(listedSettings(WITH_WORDS), { start: true, end: true, levels: { urgent: true, high: true, medium: true, low: true }, labels: { urgent: true, high: true, medium: true, low: true } })
    assert.deepEqual(listedSettings(SETTINGS), { start: true, end: true, levels: { urgent: true, high: true, medium: true, low: true } }, 'no member at all, not a false one')
    assert.equal(anyWordListed(listedSettings(WITH_WORDS)), true)
    assert.equal(anyWordListed(listedSettings(SETTINGS)), false)
  })

  it('can be listed one by one, and a word box is not an hours box', () => {
    const only = listedSettings([WORD_SETTINGS[0], WORD_SETTINGS[3]])
    assert.deepEqual(only.labels, { urgent: true, high: false, medium: false, low: true })
    assert.deepEqual(wordLevels(only), ['urgent', 'low'])
    assert.equal(anyLevelListed(only), false, 'a word is not a level’s hours')
    assert.equal(anyWordListed(only), true)
  })

  it('have a path each, the one the server’s sentences come back under', () => {
    assert.deepEqual(TASK_SLA_LEVELS.map(wordPath), ['levels.urgent.label', 'levels.high.label', 'levels.medium.label', 'levels.low.label'])
    assert.deepEqual({ ...STANDARD_WORDS }, { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' })
  })
})

describe('the words of the four levels: reading a rule', () => {
  it('start empty in a new rule, with the standard word and the longest length from the server', () => {
    const draft = readDraft(null, WITH_WORDS)
    assert.deepEqual(draft.words, { typed: { urgent: '', high: '', medium: '', low: '' }, standard: { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' }, max: 30 })
    assert.equal(draft.fromDefaults, true)
  })

  it('read the words a saved rule holds, and nothing for a level without one', () => {
    const draft = readDraft({ ...SAVED, levels: { ...SAVED.levels, urgent: { sla_hours: 4, label: 'P1' }, low: { sla_hours: null, label: ' Whenever ' } } }, WITH_WORDS)
    assert.deepEqual(draft.words?.typed, { urgent: 'P1', high: '', medium: '', low: 'Whenever' })
    assert.deepEqual(draft.levels, { urgent: 4, high: 8, medium: 24, low: null }, 'the hours are read as before')
  })

  it('read hand-edited nonsense as no word', () => {
    for (const odd of [4, true, null, ['P1'], {}, '', '   ']) {
      const draft = readDraft({ ...SAVED, levels: { ...SAVED.levels, urgent: { sla_hours: 4, label: odd } } }, WITH_WORDS)
      assert.equal(draft.words?.typed.urgent, '', JSON.stringify(odd))
    }
    assert.equal(readDraft({ levels: 'many' }, WITH_WORDS).words?.typed.urgent, '')
    assert.equal(readDraft({ levels: { urgent: 'x' } }, WITH_WORDS).words?.typed.urgent, '')
  })

  it('take the standard word and the length from the server when it gives them', () => {
    const settings = [...SETTINGS, setting('levels.urgent.label', { type: 'text', max: 12, default: 'Critical' }), setting('levels.high.label', { type: 'text', max: 20 })]
    const draft = readDraft(null, settings)
    assert.equal(draft.words?.standard.urgent, 'Critical')
    assert.equal(draft.words?.standard.high, 'High', 'no default from the server: the owner’s standard word')
    assert.equal(draft.words?.max, 12, 'the smallest length the server gives for the boxes it lists')
    assert.equal(WORD_MAX, 30)
  })

  it('are not there at all for a server that lists no word box', () => {
    assert.equal('words' in readDraft(SAVED, SETTINGS), false)
    assert.equal('words' in readDraft(null, SETTINGS), false)
    assert.equal('labels' in readDraft(SAVED, SETTINGS).listed, false)
  })
})

describe('the words of the four levels: what is sent', () => {
  it('sends a word beside the hours of its level, trimmed, and nothing for an empty box', () => {
    const draft = withWord(withWord(readDraft(SAVED, WITH_WORDS), 'urgent', '  P1 '), 'low', '')
    assert.deepEqual(cleanDraft(draft), { ...SAVED, levels: { urgent: { sla_hours: 4, label: 'P1' }, high: { sla_hours: 8 }, medium: { sla_hours: 24 }, low: { sla_hours: null } } })
    assert.deepEqual(Object.keys((cleanDraft(draft) as { levels: Record<string, object> }).levels), ['urgent', 'high', 'medium', 'low'])
  })

  it('does not send the level’s own standard word: it is no word at all', () => {
    const draft = withWord(readDraft(SAVED, WITH_WORDS), 'urgent', 'Urgent')
    assert.deepEqual(cleanDraft(draft), SAVED)
    assert.equal(chosenWord(draft, 'urgent'), null)
    assert.equal(chosenWord(withWord(draft, 'urgent', 'urgent'), 'urgent'), 'urgent', 'another capital is another word, as the server reads it')
  })

  it('sends what a rule with no words always sent, so an organisation that never names a level is never touched', () => {
    assert.deepEqual(cleanDraft(readDraft(SAVED, WITH_WORDS)), SAVED)
    assert.deepEqual(cleanDraft(readDraft(null, WITH_WORDS)), cleanDraft(readDraft(null, SETTINGS)))
  })

  it('sends a word of a level whose hours the server does not list, and only the word', () => {
    const settings = [WORD_SETTINGS[0]]
    assert.deepEqual(cleanDraft(withWord(readDraft(SAVED, settings), 'urgent', 'P1')), { levels: { urgent: { label: 'P1' } } })
    assert.deepEqual(cleanDraft(readDraft(SAVED, settings)), {})
  })

  it('sends no word for a box the server does not list', () => {
    const draft = withWord(readDraft(SAVED, [...SETTINGS, WORD_SETTINGS[0]]), 'high', 'P2')
    assert.equal(chosenWord(draft, 'high'), null)
    assert.deepEqual(cleanDraft(draft), SAVED)
  })

  it('changes nothing for a server that lists no word box', () => {
    const draft = readDraft(SAVED, SETTINGS)
    assert.ok(withWord(draft, 'urgent', 'P1') === draft)
  })

  it('is a change when a word is typed, and not when it is the one that was saved', () => {
    const saved = readDraft({ ...SAVED, levels: { ...SAVED.levels, urgent: { sla_hours: 4, label: 'P1' } } }, WITH_WORDS)
    assert.equal(sameDraft(saved, withWord(saved, 'urgent', 'P1')), true)
    assert.equal(sameDraft(saved, withWord(saved, 'urgent', ' P1 ')), true, 'spaces round a word are not a change')
    assert.equal(sameDraft(saved, withWord(saved, 'urgent', 'P0')), false)
    assert.equal(sameDraft(saved, withWord(saved, 'urgent', '')), false, 'taking a word back is a change')
    assert.equal(sameDraft(saved, withWord(saved, 'high', 'High')), true, 'typing the standard word is no change')
  })

  it('leaves the draft it came from untouched, and ends the starting form', () => {
    const start = readDraft(null, WITH_WORDS)
    const changed = withWord(start, 'urgent', 'P1')
    assert.equal(start.words?.typed.urgent, '')
    assert.equal(changed.fromDefaults, false)
  })
})

describe('the word on screen for a level', () => {
  it('is the word that is chosen, else the standard word', () => {
    const draft = withWord(readDraft(SAVED, WITH_WORDS), 'urgent', ' P1 ')
    assert.equal(levelWord(draft, 'urgent'), 'P1')
    assert.equal(levelWord(draft, 'high'), 'High')
    assert.equal(levelWord(withWord(draft, 'urgent', ''), 'urgent'), 'Urgent')
  })

  it('is the standard word for a server that lists no word box', () => {
    for (const level of TASK_SLA_LEVELS) assert.equal(levelWord(readDraft(SAVED, SETTINGS), level), STANDARD_WORDS[level])
  })
})
