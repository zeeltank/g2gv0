import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { newQuestionDraft } from './question-draft'

describe('course builder question reset', () => {
  it('starts every new question with only its first blank option marked correct', () => {
    const next = newQuestionDraft()
    assert.deepEqual(next.options.map((option) => option.correct), [true, false])
    next.options[0].correct = false
    next.options[1].correct = true

    const fresh = newQuestionDraft()
    assert.deepEqual(fresh.options.map((option) => option.correct), [true, false])
  })
})
