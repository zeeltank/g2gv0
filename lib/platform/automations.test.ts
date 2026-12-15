import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fieldErrorsOf } from './automations'
import { AiApiError } from '../intelligence/client'

/**
 * The one piece of the Workflows client that is logic and not transport: reading the sentences a 422 carries. The server sends a STRING per field
 * (`{ "steps.0.params.to": "Choose who this reaches." }`), the older platform endpoints send a list, and `PlatformApiError` is typed for the list, so a
 * screen that read `errors[key][0]` would show the first LETTER of the sentence.
 */
describe('fieldErrorsOf', () => {
  it('reads a sentence per field as the Workflows API sends it', () => {
    const cause = new AiApiError('Some things need fixing before this can be saved.', 422, {
      'steps.0.params.to': 'Choose who this reaches.',
      'trigger.rule.time': 'Enter the time of day as hours and minutes on a 24-hour clock, for example 09:30.',
    } as unknown as Record<string, string[]>)

    assert.deepEqual(fieldErrorsOf(cause), {
      'steps.0.params.to': 'Choose who this reaches.',
      'trigger.rule.time': 'Enter the time of day as hours and minutes on a 24-hour clock, for example 09:30.',
    })
  })

  it('reads the list the older endpoints send, taking the first sentence', () => {
    const cause = new AiApiError('Invalid.', 422, { name: ['Name is needed.', 'Name is too short.'] })

    assert.deepEqual(fieldErrorsOf(cause), { name: 'Name is needed.' })
  })

  it('drops blank sentences and non-text values rather than showing an empty message', () => {
    const cause = new AiApiError('Invalid.', 422, { a: '', b: '   ', c: [], d: 42, e: 'Real.' } as unknown as Record<string, string[]>)

    assert.deepEqual(fieldErrorsOf(cause), { e: 'Real.' })
  })

  it('is empty for a failure with no fields, and for something that is not an API error at all', () => {
    assert.deepEqual(fieldErrorsOf(new AiApiError('There is no such workflow.', 404)), {})
    assert.deepEqual(fieldErrorsOf(new Error('network down')), {})
    assert.deepEqual(fieldErrorsOf(null), {})
    assert.deepEqual(fieldErrorsOf(undefined), {})
    assert.deepEqual(fieldErrorsOf('text'), {})
  })
})
