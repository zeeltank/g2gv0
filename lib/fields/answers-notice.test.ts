import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { answersNotice } from './answers-notice'

describe('answersNotice', () => {
  it('is empty when the reply says nothing about custom fields, or says they were saved', () => {
    assert.equal(answersNotice({ message: 'Lead created.' }), '')
    assert.equal(answersNotice({ message: 'ok', custom_fields: { saved: 2, ignored: [], invalid: {} } }), '')
    assert.equal(answersNotice(null), '')
    assert.equal(answersNotice(undefined), '')
    assert.equal(answersNotice('a string'), '')
    assert.equal(answersNotice({ custom_fields: null }), '')
  })

  it('says the custom fields were not saved, in the server’s own words, when the record was made but its answers were not', () => {
    const sentence = 'The save worked, but the custom fields could not be saved. Send them again from the record’s page.'
    assert.equal(answersNotice({ message: 'Lead created.', custom_fields: { error: sentence } }), ` Its custom fields were NOT saved: ${sentence}`)
  })

  it('reads an empty or a non-text error as nothing to say', () => {
    assert.equal(answersNotice({ custom_fields: { error: '' } }), '')
    assert.equal(answersNotice({ custom_fields: { error: '   ' } }), '')
    assert.equal(answersNotice({ custom_fields: { error: 5 } }), '')
    assert.equal(answersNotice({ custom_fields: { error: { nested: true } } }), '')
  })

  it('reads well after a sentence', () => {
    const message = 'Lead created.' + answersNotice({ custom_fields: { error: 'Try again.' } })
    assert.equal(message, 'Lead created. Its custom fields were NOT saved: Try again.')
  })
})
