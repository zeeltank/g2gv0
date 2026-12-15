import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { formatAnswer, formatDay, HIDDEN_WORD, NOT_SET_WORD } from './display'
import { FIELD_TYPES, hasChoices, isOfferedType, LEGACY_FIELD_TYPES, PRESETS } from './types'

describe('the types a person can add', () => {
  it('are the nine of the plan, in the order the tiles show them', () => {
    assert.deepEqual([...FIELD_TYPES], ['text', 'textarea', 'number', 'date', 'yesno', 'dropdown', 'pickmany', 'phone', 'email'])
  })

  it('never offer a file or an old single-value checkbox: neither can be added any more', () => {
    for (const old of LEGACY_FIELD_TYPES) {
      assert.equal(isOfferedType(old), false, old)
      assert.ok(!(FIELD_TYPES as readonly string[]).includes(old), old)
    }
    assert.deepEqual([...LEGACY_FIELD_TYPES], ['checkbox', 'file'])
  })

  it('say which ones hold a list of choices', () => {
    assert.deepEqual(['dropdown', 'pickmany', 'checkbox'].filter(hasChoices), ['dropdown', 'pickmany', 'checkbox'])
    assert.deepEqual(['text', 'textarea', 'number', 'date', 'yesno', 'phone', 'email', 'file'].filter(hasChoices), [])
  })

  it('know the ready-made formats of short text', () => {
    assert.deepEqual([...PRESETS], ['phone', 'email', 'pincode', 'pan'])
  })
})

describe('how an answer reads', () => {
  const options = [
    { value: 'a', label: 'Apple' },
    { value: 'b', label: 'Banana' },
  ]

  it('shows a choice as its label and a choice that no longer exists as what was saved', () => {
    assert.equal(formatAnswer({ type: 'dropdown', options }, 'a'), 'Apple')
    assert.equal(formatAnswer({ type: 'dropdown', options }, 'gone'), 'gone')
    assert.equal(formatAnswer({ type: 'checkbox', options }, 'b'), 'Banana')
  })

  it('shows several choices in the order saved, separated by commas', () => {
    assert.equal(formatAnswer({ type: 'pickmany', options }, '|b|a|'), 'Banana, Apple')
    assert.equal(formatAnswer({ type: 'pickmany', options }, '||'), null)
  })

  it('shows yes and no, and a day the way it is said', () => {
    assert.equal(formatAnswer({ type: 'yesno', options: [] }, 'yes'), 'Yes')
    assert.equal(formatAnswer({ type: 'yesno', options: [] }, 'no'), 'No')
    assert.equal(formatAnswer({ type: 'date', options: [] }, '2026-04-01'), '1 Apr 2026')
    assert.equal(formatDay('2026-12-15'), '15 Dec 2026')
    assert.equal(formatDay('soon'), 'soon')
  })

  it('shows nothing for nothing and text as it is', () => {
    for (const none of [null, undefined, '', '  ']) assert.equal(formatAnswer({ type: 'text', options: [] }, none), null)
    assert.equal(formatAnswer({ type: 'text', options: [] }, 'hello'), 'hello')
    assert.equal(formatAnswer({ type: 'phone', options: [] }, '+91 98765 43210'), '+91 98765 43210')
  })

  it('has one word for an answer hidden from a person and one for no answer', () => {
    assert.equal(HIDDEN_WORD, 'Hidden')
    assert.equal(NOT_SET_WORD, 'Not set')
  })
})
