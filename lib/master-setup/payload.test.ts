import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  applicable,
  chooseRunsOut,
  chooseUnused,
  cleanPayload,
  cleanRules,
  cycleMonthDefault,
  daysPerYear,
  defaultRules,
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
