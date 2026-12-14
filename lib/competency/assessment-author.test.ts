import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  authoringStatus,
  blankQuestion,
  MAX_OPTION_CHARS,
  questionProblem,
  toAuthorPayload,
  writtenBy,
  type DraftQuestion,
} from './assessment-author'

const ITEMS = [
  { id: 704, label: 'Server-side architecture patterns and API design' },
  { id: 705, label: 'Building scalable server-side systems and APIs' },
]

function q(itemId: number, text: string, options: string[], correct: number | null): DraftQuestion {
  return { itemId, text, options, correct }
}

describe('questionProblem (the same rules the server applies, said before saving)', () => {
  it('accepts a question with text, two different options and one marked correct', () => {
    assert.equal(questionProblem(q(704, 'Which verb is idempotent?', ['PUT', 'POST'], 0)), null)
  })

  it('asks for the question text, two options, and a correct answer', () => {
    assert.match(questionProblem(q(704, '  ', ['A', 'B'], 0)) ?? '', /question text/i)
    assert.match(questionProblem(q(704, 'Text', ['A', ''], 0)) ?? '', /at least 2 answer options/i)
    assert.match(questionProblem(q(704, 'Text', ['A', 'B'], null)) ?? '', /correct answer/i)
  })

  it('refuses a correct answer that points at an empty option', () => {
    assert.match(questionProblem(q(704, 'Text', ['A', 'B', ''], 2)) ?? '', /correct answer/i)
  })

  it('refuses two options that are the same once case and spaces are ignored', () => {
    assert.match(questionProblem(q(704, 'Text', ['PUT', ' put '], 0)) ?? '', /same/i)
  })

  it('counts characters, not UTF-16 units, the way the server does (121 emoji is 121 characters, not 242)', () => {
    assert.equal(questionProblem(q(704, 'Text', [String.fromCodePoint(0x1F600).repeat(121), 'B'], 0)), null)
    assert.match(questionProblem(q(704, 'Text', [String.fromCodePoint(0x1F600).repeat(MAX_OPTION_CHARS + 1), 'B'], 0)) ?? '', /longer than/i)
  })

  it('refuses an option too long to be marked reliably, and more than 6 options', () => {
    assert.match(questionProblem(q(704, 'Text', ['x'.repeat(MAX_OPTION_CHARS + 1), 'B'], 0)) ?? '', new RegExp(String(MAX_OPTION_CHARS)))
    assert.match(questionProblem(q(704, 'Text', ['1', '2', '3', '4', '5', '6', '7'], 0)) ?? '', /at most 6/i)
  })
})

describe('authoringStatus', () => {
  it('is not ready with no questions, and says so', () => {
    const s = authoringStatus(ITEMS, [])
    assert.equal(s.ready, false)
    assert.match(s.messages[0], /add at least one question/i)
  })

  it('wants at least two questions for every item that has any, and names the item', () => {
    const s = authoringStatus(ITEMS, [
      q(704, 'One?', ['A', 'B'], 0),
      q(705, 'Two?', ['A', 'B'], 0),
      q(705, 'Three?', ['A', 'B'], 1),
    ])
    assert.equal(s.ready, false)
    assert.ok(s.messages.some((m) => m.includes('Server-side architecture patterns and API design') && /2/.test(m)))
    assert.deepEqual(s.perItem.map((p) => [p.itemId, p.count, p.enough]), [[704, 1, false], [705, 2, true]])
  })

  it('is ready when every tested item has two valid questions, and lists the items it does not ask about', () => {
    const s = authoringStatus(ITEMS, [q(704, 'One?', ['A', 'B'], 0), q(704, 'Two?', ['C', 'D'], 1)])
    assert.equal(s.ready, true, s.messages.join(' | '))
    assert.deepEqual(s.messages, [])
    assert.deepEqual(s.unaskedItems, ['Building scalable server-side systems and APIs'])
  })

  it('numbers a bad question the way the server will (Question N, counted across the whole list)', () => {
    const s = authoringStatus(ITEMS, [
      q(704, 'One?', ['A', 'B'], 0),
      q(704, '', ['A', 'B'], 0),
    ])
    assert.equal(s.ready, false)
    assert.ok(s.messages.some((m) => m.startsWith('Question 2')))
  })
})

describe('toAuthorPayload', () => {
  it('sends trimmed multiple-choice questions in the order written, with the correct answer as its text', () => {
    const payload = toAuthorPayload([
      q(704, '  Which verb?  ', [' PUT ', 'POST', ''], 0),
      q(705, 'Second?', ['A', 'B'], 1),
    ])
    assert.deepEqual(payload, [
      { kasba_item_id: 704, format: 'mcq', question_text: 'Which verb?', options: ['PUT', 'POST'], correct_option: 'PUT' },
      { kasba_item_id: 705, format: 'mcq', question_text: 'Second?', options: ['A', 'B'], correct_option: 'B' },
    ])
  })

  it('keeps the right answer right when an empty option is dropped before it', () => {
    const payload = toAuthorPayload([q(704, 'Text', ['', 'Right', 'Wrong'], 1)])
    assert.equal(payload[0].correct_option, 'Right')
    assert.deepEqual(payload[0].options, ['Right', 'Wrong'])
  })
})

describe('blankQuestion', () => {
  it('starts with two empty options and nothing marked correct', () => {
    assert.deepEqual(blankQuestion(704), { itemId: 704, text: '', options: ['', ''], correct: null })
  })
})

describe('writtenBy', () => {
  it('says a person for a hand-written test, the model name for a generated one, and admits when it does not know', () => {
    assert.equal(writtenBy('human-authored'), 'a person')
    assert.equal(writtenBy('deepseek-flash'), 'deepseek-flash')
    assert.equal(writtenBy(null), 'an unknown model')
    assert.equal(writtenBy(''), 'an unknown model')
  })
})
