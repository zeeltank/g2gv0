import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { RegistryTrigger } from '@/lib/platform/automations'
import { availableFacts, factChips, factKeysIn, factType, insertFact } from './facts'
import { CERT_EXPIRING, DUE_SOON, GAP_FLAGGED, SYNTHETIC_CHECKED } from './test-fixtures'

/**
 * Hand-written expectations: a fact is offered only when the server will really have it at run time. The events are the server's own (test-fixtures.ts): "A certification is
 * about to expire" carries `certification_name`, `expiry_date` and `days_remaining`. The one fact of a type this screen does not know is added by the test that is about it.
 */

const CERT: RegistryTrigger = CERT_EXPIRING
const WITH_ODD_FACT: RegistryTrigger = { ...CERT_EXPIRING, fields: [...CERT_EXPIRING.fields, { key: 'weird', label: 'Something odd', type: 'geometry', options: [] }] }

describe('factChips: the buttons under a text box', () => {
  it('offers the person, the event fields, the owner and today for an event about a person', () => {
    assert.deepEqual(factChips({ kind: 'event', trigger: CERT, hasSubject: true }).map((c) => c.key), [
      'subject_name', 'certification_name', 'expiry_date', 'days_remaining', 'owner_name', 'today',
    ])
  })

  it('leaves out the person for an event that is not about one, and says nothing about a due time', () => {
    const keys = factChips({ kind: 'event', trigger: GAP_FLAGGED, hasSubject: false }).map((c) => c.key)
    assert.deepEqual(keys, ['competency_name', 'required_proficiency', 'affected_count', 'owner_name', 'today'])
    assert.ok(!keys.includes('subject_name'))
    assert.ok(!keys.includes('scheduled_for'))
  })

  it('offers the due time only for a scheduled start', () => {
    assert.deepEqual(factChips({ kind: 'schedule', trigger: null, hasSubject: false }).map((c) => c.key), ['owner_name', 'today', 'scheduled_for'])
    assert.deepEqual(factChips({ kind: 'manual', trigger: null, hasSubject: false }).map((c) => c.key), ['owner_name', 'today'])
  })

  it('offers the person for a personal schedule, where the owner is the person it is about', () => {
    assert.deepEqual(factChips({ kind: 'schedule', trigger: null, hasSubject: true }).map((c) => c.key), ['subject_name', 'owner_name', 'today', 'scheduled_for'])
  })

  it('labels every chip in words and never with the key', () => {
    for (const chip of [...factChips({ kind: 'schedule', trigger: null, hasSubject: true }), ...factChips({ kind: 'event', trigger: DUE_SOON, hasSubject: true })]) {
      assert.ok(!chip.label.includes('_'), chip.label)
      assert.ok(!chip.label.includes('{'), chip.label)
    }
  })

  it('names what the event carries in the words the server sent', () => {
    assert.deepEqual(factChips({ kind: 'event', trigger: DUE_SOON, hasSubject: true }).map((c) => c.label), [
      'The person’s name', 'The course', 'Due on', 'Days left', 'The owner’s name', 'Today’s date',
    ])
  })

  it('offers only the general facts when the event has not been chosen yet', () => {
    assert.deepEqual(factChips({ kind: 'event', trigger: null, hasSubject: false }).map((c) => c.key), ['owner_name', 'today'])
  })
})

describe('availableFacts: what a condition can test', () => {
  it('puts what the event carries first, typed, then the general facts', () => {
    const facts = availableFacts({ kind: 'event', trigger: CERT, hasSubject: true })
    assert.deepEqual(facts.map((f) => f.key), ['certification_name', 'expiry_date', 'days_remaining', 'today', 'now'])
    assert.deepEqual(facts.find((f) => f.key === 'days_remaining'), { key: 'days_remaining', label: 'Days left', type: 'number', options: [] })
    assert.deepEqual(facts.find((f) => f.key === 'expiry_date'), { key: 'expiry_date', label: 'Expires on', type: 'string', options: [] }, 'the server sends a date as text, so it is drawn as text')
  })

  it('carries the fixed set of values of a fact that has one, and the yes/no kind', () => {
    const facts = availableFacts({ kind: 'event', trigger: SYNTHETIC_CHECKED, hasSubject: true })
    assert.deepEqual(facts.find((f) => f.key === 'result')?.options, ['clear', 'review'])
    assert.equal(facts.find((f) => f.key === 'passed')?.type, 'bool')
  })

  it('draws a type this screen does not know as text', () => {
    assert.equal(availableFacts({ kind: 'event', trigger: WITH_ODD_FACT, hasSubject: true }).find((f) => f.key === 'weird')?.type, 'string')
    assert.equal(factType(undefined), 'string')
    assert.equal(factType('date'), 'date')
  })

  it('offers the due time for a schedule and only today and now for a manual start', () => {
    assert.deepEqual(availableFacts({ kind: 'schedule', trigger: null, hasSubject: false }).map((f) => f.key), ['today', 'now', 'scheduled_for'])
    assert.deepEqual(availableFacts({ kind: 'manual', trigger: null, hasSubject: false }).map((f) => f.key), ['today', 'now'])
  })
})

describe('insertFact: putting a fact into a text', () => {
  it('puts it at the caret and moves the caret to just after it', () => {
    assert.deepEqual(insertFact('Hello , welcome', 'subject_name', 6), { text: 'Hello {{subject_name}}, welcome', caret: 22 })
  })

  it('replaces a selection', () => {
    assert.deepEqual(insertFact('Hello NAME!', 'subject_name', 6, 10), { text: 'Hello {{subject_name}}!', caret: 22 })
  })

  it('puts it at the end when there is no caret, or one outside the text', () => {
    assert.deepEqual(insertFact('Hi ', 'today'), { text: 'Hi {{today}}', caret: 12 })
    assert.deepEqual(insertFact('Hi ', 'today', 99, 99), { text: 'Hi {{today}}', caret: 12 })
    assert.deepEqual(insertFact('Hi ', 'today', null, null), { text: 'Hi {{today}}', caret: 12 })
  })

  it('works in an empty text, and at the very start', () => {
    assert.deepEqual(insertFact('', 'today', 0, 0), { text: '{{today}}', caret: 9 })
    assert.deepEqual(insertFact('abc', 'today', 0), { text: '{{today}}abc', caret: 9 })
  })

  it('ignores a selection that ends before it starts', () => {
    assert.deepEqual(insertFact('abcdef', 'x', 4, 1), { text: 'abcd{{x}}ef', caret: 9 })
  })
})

describe('factKeysIn', () => {
  it('lists the brace words a text uses, once each, in lower case', () => {
    assert.deepEqual(factKeysIn('Hi {{ Subject_Name }}, today is {{today}} and {{today}} again'), ['subject_name', 'today'])
    assert.deepEqual(factKeysIn('no braces'), [])
  })
})
