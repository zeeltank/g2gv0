import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  applicable,
  chooseEncash,
  chooseRunsOut,
  chooseUnused,
  cleanPayload,
  cleanRules,
  cycleMonthDefault,
  daysPerYear,
  defaultRules,
  ENCASH_RULE_KEYS,
  isDaysTyping,
  leaveTypeOfPath,
  moreRulesSet,
  parseDays,
  readLeavePayload,
  readRules,
  rulesFromPreset,
  samePayload,
  withLeaveType,
  withRule,
} from './payload'
import { detailFixture, rulesFixture } from './fake-client'
import type { LeaveTypeRules } from '@/types/master-setup'

const rules = (over: Record<string, unknown> = {}) => readRules(rulesFixture(over))

describe('the leave rules as a form edits them', () => {
  it('reads a rule the server sent and fills in what is missing from the defaults, never from thin air', () => {
    const defaults = defaultRules(detailFixture().settings)
    assert.equal(defaults.arrives, 'yearly')
    assert.equal(defaults.carry_cap, 5, 'the server lists 5 as the default')
    assert.equal(defaults.half_day, true)

    const read = readRules({ amount: '24', unused: 'nonsense', paid: 0 }, defaults)
    assert.equal(read.amount, 24)
    assert.equal(read.unused, 'expire', 'an unknown choice falls back to the default')
    assert.equal(read.paid, false)
  })

  it('shows only the rows that apply', () => {
    assert.equal(applicable(rules({ arrives: 'monthly' })).proratedByMonth, false)
    assert.equal(applicable(rules({ arrives: 'yearly' })).proratedByMonth, true)

    assert.deepEqual(
      ['expire', 'carry_cap', 'keep_adding'].map((unused) => {
        const show = applicable(rules({ unused }))
        return [show.carryCap, show.maxBalance, show.carryExpiry]
      }),
      [[false, false, false], [true, false, true], [false, true, true]],
    )

    const paid = applicable(rules({ paid: true, runs_out: 'allow_negative' }))
    assert.equal(paid.runsOut, true)
    assert.equal(paid.negativeLimit, true)
    const unpaid = applicable(rules({ paid: false, runs_out: 'allow_negative' }))
    assert.equal(unpaid.runsOut, false, 'unpaid leave has no "runs out"')
    assert.equal(unpaid.negativeLimit, false)
    assert.equal(applicable(rules({ runs_out: 'block' })).negativeLimit, false)
  })

  it('switching to monthly takes pro rata by month with it', () => {
    const next = withRule(rules({ arrives: 'yearly', joiner_proration: 'by_month' }), 'arrives', 'monthly')
    assert.equal(next.arrives, 'monthly')
    assert.equal(next.joiner_proration, 'none')
    assert.equal(withRule(rules({ joiner_proration: 'by_day' }), 'arrives', 'monthly').joiner_proration, 'by_day', 'by day is valid for monthly days')
  })

  it('puts what does not apply back to neutral, so a change in a hidden box is not a change', () => {
    const typed = rules({ unused: 'expire', carry_cap: 5, max_balance: 24, carry_expiry_months: 3, paid: false, runs_out: 'allow_negative', negative_limit: 4 })
    const sent = cleanRules(typed)
    assert.equal(sent.carry_cap, 0)
    assert.equal(sent.max_balance, null)
    assert.equal(sent.carry_expiry_months, null)
    assert.equal(sent.runs_out, 'block')
    assert.equal(sent.negative_limit, 0)

    const a = { cycle_start_month: 4, leave_types: { '12': rules({ unused: 'expire', carry_cap: 5 }) } }
    const b = { cycle_start_month: 4, leave_types: { '12': rules({ unused: 'expire', carry_cap: 9 }) } }
    assert.equal(samePayload(a, b), true, 'only a hidden number differs')
    assert.equal(samePayload(a, { ...a, cycle_start_month: 5 }), false)
    assert.equal(samePayload(a, withLeaveType(a, '12', rules({ amount: 22 }))), false)
  })

  it('does not mind the order the server lists leave types in', () => {
    const a = { cycle_start_month: 4, leave_types: { '12': rules(), '13': rules({ amount: 12 }) } }
    const b = { cycle_start_month: 4, leave_types: { '13': rules({ amount: 12 }), '12': rules() } }
    assert.equal(samePayload(a, b), true)
  })

  it('starts a number the new mode needs from the server default, and rounds days to two decimals', () => {
    const defaults = defaultRules(detailFixture().settings)
    assert.equal(chooseUnused(rules({ unused: 'expire', carry_cap: 0 }), 'carry_cap', defaults).carry_cap, 5)
    assert.equal(chooseUnused(rules({ unused: 'expire', carry_cap: 8 }), 'carry_cap', defaults).carry_cap, 8, 'a number already there is kept')
    assert.equal(chooseUnused(rules({ unused: 'expire', max_balance: null }), 'keep_adding', defaults).max_balance, null, 'the server lists no default maximum, so the box starts empty')
    assert.equal(chooseRunsOut(rules({ runs_out: 'block', negative_limit: 0 }), 'allow_negative', defaults).negative_limit, 0)
    assert.equal(cleanRules(rules({ amount: 1.7499 })).amount, 1.75)
  })

  it('builds a new rule from an example over the defaults', () => {
    const detail = detailFixture()
    const yearly = rulesFromPreset(detail.presets[0], detail.settings)
    assert.equal(yearly.amount, 21)
    assert.equal(yearly.carry_cap, 5)
    assert.equal(yearly.unused, 'carry_cap')
    const monthly = rulesFromPreset(detail.presets[1], detail.settings)
    assert.equal(monthly.arrives, 'monthly')
    assert.equal(monthly.amount, 1.75)
    assert.equal(monthly.carry_cap, 0, 'a carry limit that does not apply is neutral')
  })

  it('counts the rare rules that are set, and only those', () => {
    const defaults = defaultRules(detailFixture().settings)
    assert.deepEqual(moreRulesSet(rules({ half_day: true }), defaults), [])
    assert.deepEqual(moreRulesSet(rules({ half_day: false, notice_days: 2 }), defaults).sort(), ['half_day', 'notice_days'])
  })

  it('works out the days one person gets in a year', () => {
    assert.equal(daysPerYear(rules({ arrives: 'yearly', amount: 21 })), 21)
    assert.equal(daysPerYear(rules({ arrives: 'monthly', amount: 1.75 })), 21)
  })

  it('reads a whole policy, drops a leave type that is not a rule, and defaults the month only when none was sent', () => {
    const payload = readLeavePayload({ cycle_start_month: 4, leave_types: { '12': rulesFixture(), '13': [], '14': null } }, undefined, 4)
    assert.deepEqual(Object.keys(payload.leave_types), ['12'])
    assert.equal(readLeavePayload(null, undefined, 4).cycle_start_month, 4)
    assert.deepEqual(cleanPayload(payload).leave_types['12'], cleanRules(payload.leave_types['12'] as LeaveTypeRules))
  })

  it('finds the month a new policy starts in from the server, and April only when it lists none', () => {
    assert.equal(cycleMonthDefault(detailFixture().settings), 4)
    assert.equal(cycleMonthDefault([{ key: 'cycle_start_month', label: '', type: '', unit: null, min: null, max: null, default: 7, options: [], help: null }]), 7)
  })

  it('reads typed days: at most two decimals, never anything else', () => {
    assert.equal(parseDays('21'), 21)
    assert.equal(parseDays('1.75'), 1.75)
    assert.equal(parseDays('.5'), 0.5)
    assert.equal(parseDays('1.755'), null)
    assert.equal(parseDays('-2'), null)
    assert.equal(parseDays('2.'), null)
    assert.equal(parseDays('abc'), null)
    assert.equal(isDaysTyping('2.'), true)
    assert.equal(isDaysTyping(''), true)
    assert.equal(isDaysTyping('2.555'), false)
    assert.equal(isDaysTyping('2a'), false)
  })

  it('finds the leave type a server path is about', () => {
    assert.equal(leaveTypeOfPath('leave_types.12.amount'), '12')
    assert.equal(leaveTypeOfPath('leave_types.12'), '12')
    assert.equal(leaveTypeOfPath('cycle_start_month'), null)
  })
})

describe('cash in days, as the form keeps it and as it is sent', () => {
  const sentKeys = (over: Record<string, unknown>) => ENCASH_RULE_KEYS.filter((key) => key in cleanRules(rules(over)))

  it('reads the three rules the server sends, and holds all three (off, 0, no limit) when it sends none', () => {
    const read = rules({ encash: true, encash_keep_days: '5', encash_max_days: 10 })
    assert.deepEqual({ on: read.encash, keep: read.encash_keep_days, most: read.encash_max_days }, { on: true, keep: 5, most: 10 })

    const none = rules()
    assert.deepEqual({ on: none.encash, keep: none.encash_keep_days, most: none.encash_max_days }, { on: false, keep: 0, most: null })
    assert.equal(rules({ encash: true, encash_max_days: null }).encash_max_days, null, 'no limit stays no limit')
    assert.equal(rules({ encash: 1 }).encash, true)
  })

  it('takes the server’s defaults for the three when it lists them', () => {
    const settings = [
      { key: 'encash', label: '', type: 'flag', unit: null, min: null, max: null, default: false, options: [], help: null },
      { key: 'encash_keep_days', label: '', type: 'days', unit: 'days', min: 0, max: 366, default: 3, options: [], help: null },
      { key: 'encash_max_days', label: '', type: 'days', unit: 'days', min: 0, max: 366, default: 8, options: [], help: null },
    ]
    const defaults = defaultRules(settings)
    assert.deepEqual({ on: defaults.encash, keep: defaults.encash_keep_days, most: defaults.encash_max_days }, { on: false, keep: 3, most: 8 })
    assert.deepEqual({ keep: defaultRules(detailFixture().settings).encash_keep_days, most: defaultRules(detailFixture().settings).encash_max_days }, { keep: 0, most: null }, 'neutral when the server lists none')
  })

  it('sends none of the three while it is off, and all three once it is on, with no limit as null', () => {
    assert.deepEqual(sentKeys({}), [])
    assert.deepEqual(sentKeys({ encash: false, encash_keep_days: 5, encash_max_days: 10 }), [], 'numbers in hidden boxes are not sent')
    assert.deepEqual(sentKeys({ encash: true }), [...ENCASH_RULE_KEYS])

    const on = cleanRules(rules({ encash: true, encash_keep_days: 5.499, encash_max_days: null }))
    assert.deepEqual({ on: on.encash, keep: on.encash_keep_days, most: on.encash_max_days }, { on: true, keep: 5.5, most: null })
  })

  it('sends none of the three for leave that is not paid, whatever the switch says', () => {
    assert.deepEqual(sentKeys({ paid: false, encash: true, encash_keep_days: 5, encash_max_days: 10 }), [])
    assert.equal(applicable(rules({ paid: false })).encashChoice, false)
    assert.equal(applicable(rules({ paid: true })).encashChoice, true)
    assert.equal(applicable(rules({ paid: true, encash: false })).encashDays, false)
    assert.equal(applicable(rules({ paid: true, encash: true })).encashDays, true)
    assert.equal(applicable(rules({ paid: false, encash: true })).encashDays, false)
  })

  it('counts the switch and the two numbers as changes, and a number in a box that is hidden as nothing', () => {
    const off = { cycle_start_month: 4, leave_types: { '12': rules() } }
    const on = { cycle_start_month: 4, leave_types: { '12': rules({ encash: true }) } }
    assert.equal(samePayload(off, on), false, 'the switch')
    assert.equal(samePayload(on, { ...on, leave_types: { '12': rules({ encash: true, encash_keep_days: 2 }) } }), false, 'days to keep')
    assert.equal(samePayload(on, { ...on, leave_types: { '12': rules({ encash: true, encash_max_days: 7 }) } }), false, 'the most at a time')
    assert.equal(samePayload(off, { ...off, leave_types: { '12': rules({ encash: false, encash_keep_days: 9, encash_max_days: 9 }) } }), true, 'hidden numbers')
    assert.equal(samePayload(on, { ...on, leave_types: { '12': rules({ encash: true, paid: false }) } }), false)
    assert.equal(samePayload({ cycle_start_month: 4, leave_types: { '12': rules({ paid: false }) } }, { cycle_start_month: 4, leave_types: { '12': rules({ paid: false, encash: true }) } }), true, 'unpaid: the switch is not sent')
  })

  it('does not count the three among the rare rules, so "More rules" counts as before', () => {
    const defaults = defaultRules(detailFixture().settings)
    assert.deepEqual(moreRulesSet(rules({ encash: true, encash_keep_days: 3, encash_max_days: 4 }), defaults), [])
  })

  it('switches it on from the server’s defaults when the rule does not hold the numbers, and keeps numbers already typed', () => {
    const defaults = { ...defaultRules(detailFixture().settings), encash_keep_days: 3, encash_max_days: 8 }
    const fromExample = cleanRules(rules({ encash: false }))
    assert.equal('encash_keep_days' in fromExample, false, 'a rule started from an example holds none')

    const on = chooseEncash(fromExample, true, defaults)
    assert.deepEqual({ on: on.encash, keep: on.encash_keep_days, most: on.encash_max_days }, { on: true, keep: 3, most: 8 })

    const typed = chooseEncash(rules({ encash: false, encash_keep_days: 5, encash_max_days: null }), true, defaults)
    assert.deepEqual({ keep: typed.encash_keep_days, most: typed.encash_max_days }, { keep: 5, most: null }, 'what was typed stands, and no limit is an answer')

    assert.equal(chooseEncash(on, false, defaults).encash, false)
    assert.equal(chooseEncash(on, false, defaults).encash_keep_days, 3, 'the numbers wait in the form')
  })

  it('reads a whole policy with the three, and an example never starts with them', () => {
    const payload = readLeavePayload({ cycle_start_month: 4, leave_types: { '12': rulesFixture({ encash: true, encash_keep_days: 5, encash_max_days: 10 }) } }, undefined, 4)
    assert.deepEqual(cleanPayload(payload).leave_types['12'].encash_max_days, 10)

    const detail = detailFixture()
    for (const preset of detail.presets) assert.deepEqual(ENCASH_RULE_KEYS.filter((key) => key in rulesFromPreset(preset, detail.settings)), [])
  })
})
