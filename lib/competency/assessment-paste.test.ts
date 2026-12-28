import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parsePastedQuestions } from './assessment-paste'
import { blankPaperQuestion, fromPaperQuestions, paperStatus, questionProblem, toPaperPayload } from './assessment-author'

/**
 * "Paste questions" (Recruitment > Candidate assessments > a test's paper): the parser reads a pasted block IN THE BROWSER and previews it row by row. These tests are the contract of what it
 * understands: numbered text with lettered options and a marked answer, un-numbered questions after a blank line, the answer as a line or as the option's own words, marks, a table from a
 * spreadsheet (tabs or commas, with or without a header), and that a row it cannot make sense of is shown with its reason and never dropped silently.
 */

const TEXT = `1. What is the capital of France?
a) Berlin
b) Paris *
c) Rome

2. Which of these is a prime number?
A. 4
B. 6
C. 7
Answer: C
Marks: 3

3) Choose the odd one out (2 marks)
(a) Apple
(b) Banana
(c) Carrot ✓
(d) Mango
`

describe('parsePastedQuestions: text', () => {
  it('reads numbered questions, lettered options, a starred answer, an Answer line and marks', () => {
    const result = parsePastedQuestions(TEXT, 1)

    assert.equal(result.shape, 'text')
    assert.equal(result.rows.length, 3)
    assert.deepEqual(result.rows.map((row) => row.number), [1, 2, 3])

    assert.deepEqual(result.rows[0].question, { text: 'What is the capital of France?', options: ['Berlin', 'Paris', 'Rome'], correct: 1, marks: 1 })
    assert.deepEqual(result.rows[1].question, { text: 'Which of these is a prime number?', options: ['4', '6', '7'], correct: 2, marks: 3 })
    assert.deepEqual(result.rows[2].question, { text: 'Choose the odd one out', options: ['Apple', 'Banana', 'Carrot', 'Mango'], correct: 2, marks: 2 })
    assert.deepEqual(result.rows.map((row) => row.problem), [null, null, null], 'every row passes the editor\'s own rules')
    assert.deepEqual(result.ignored, [])
  })

  it('takes the default marks when the block says none, and the answer by the option\'s own words', () => {
    const result = parsePastedQuestions('What is 2 + 2?\na) 3\nb) 4\nc) 5\nCorrect answer: 4\n', 5)

    assert.equal(result.rows.length, 1, 'a question that was not numbered still starts a question')
    assert.deepEqual(result.rows[0].question, { text: 'What is 2 + 2?', options: ['3', '4', '5'], correct: 1, marks: 5 })
  })

  it('starts a new question after a blank line even without a number, and joins a question that runs onto a second line', () => {
    const block = 'Which colour is the sky\non a clear day?\na) Blue *\nb) Green\n\nWhat is 3 x 3?\na) 6\nb) 9 *\n'
    const result = parsePastedQuestions(block)

    assert.deepEqual(result.rows.map((row) => row.question.text), ['Which colour is the sky on a clear day?', 'What is 3 x 3?'])
    assert.deepEqual(result.rows.map((row) => row.question.correct), [0, 1])
  })

  it('shows a row it could not make sense of with the reason, and does not drop it', () => {
    const result = parsePastedQuestions('1. Two options but no answer\na) Yes\nb) No\n\n2. Only one option\na) Maybe *\n\n3. The answer is not an option\na) X\nb) Y\nAnswer: Z\n')

    assert.equal(result.rows.length, 3)
    assert.match(result.rows[0].problem ?? '', /correct answer/i)
    assert.match(result.rows[1].problem ?? '', /at least 2 answer options/i)
    assert.match(result.rows[2].problem ?? '', /correct answer/i)
    assert.equal(result.rows[2].question.correct, null, 'an answer that matches no option is not guessed')
  })

  it('keeps an "Answer:" line that comes before any question and says so', () => {
    const result = parsePastedQuestions('Answer: B\n1. A question\na) One *\nb) Two\n')

    assert.deepEqual(result.ignored, ['Answer: B'])
    assert.equal(result.rows.length, 1)
  })

  it('understands a (2 marks), [3] or - 4 marks tail on the question line', () => {
    const result = parsePastedQuestions('1. First (2 marks)\na) A *\nb) B\n\n2. Second [3]\na) A *\nb) B\n\n3. Third - 4 marks\na) A *\nb) B\n')

    assert.deepEqual(result.rows.map((row) => [row.question.text, row.question.marks]), [['First', 2], ['Second', 3], ['Third', 4]])
  })

  it('knows an empty paste', () => {
    assert.deepEqual(parsePastedQuestions('  \n\n \t\n'), { rows: [], ignored: [], shape: 'empty' })
  })

  it('reads six options (a to f) and shows a seventh line as a row of its own with a problem instead of dropping it', () => {
    const result = parsePastedQuestions('1. Many\na) 1 *\nb) 2\nc) 3\nd) 4\ne) 5\nf) 6\ng) 7\n')

    assert.equal(result.rows[0].question.options.length, 6)
    assert.equal(result.rows[0].problem, null)
    assert.equal(result.rows.length, 2, 'the stray line is shown')
    assert.equal(result.rows[1].question.text, 'g) 7')
    assert.match(result.rows[1].problem ?? '', /at least 2 answer options/i)
  })
})

describe('parsePastedQuestions: a table', () => {
  it('reads tab-separated rows from a spreadsheet without a header (question, four options, correct, marks)', () => {
    const table = ['What is 2 + 2?\t3\t4\t5\t6\tB\t2', 'Capital of Italy?\tMilan\tRome\tTurin\tNaples\tRome\t1'].join('\n')
    const result = parsePastedQuestions(table, 1)

    assert.equal(result.shape, 'table')
    assert.deepEqual(result.rows[0].question, { text: 'What is 2 + 2?', options: ['3', '4', '5', '6'], correct: 1, marks: 2 })
    assert.deepEqual(result.rows[1].question, { text: 'Capital of Italy?', options: ['Milan', 'Rome', 'Turin', 'Naples'], correct: 1, marks: 1 })
    assert.deepEqual(result.rows.map((row) => row.problem), [null, null])
  })

  it('reads comma-separated rows with a header, quotes holding commas, and the columns in the header\'s order', () => {
    const csv = ['Question,A,B,C,Answer,Marks', '"Which is bigger, 9 or 10?",9,10,equal,B,2', 'Pick a vowel,b,e,k,e,'].join('\n')
    const result = parsePastedQuestions(csv, 3)

    assert.equal(result.shape, 'table')
    assert.deepEqual(result.rows[0].question, { text: 'Which is bigger, 9 or 10?', options: ['9', '10', 'equal'], correct: 1, marks: 2 })
    assert.deepEqual(result.rows[1].question, { text: 'Pick a vowel', options: ['b', 'e', 'k'], correct: 1, marks: 3 }, 'no marks in the row: the default')
  })

  it('reads six columns (no marks) and a blank option cell is left out', () => {
    const result = parsePastedQuestions('Pick one\tfirst\tsecond\t\t\tA\n', 4)

    assert.deepEqual(result.rows[0].question, { text: 'Pick one', options: ['first', 'second'], correct: 0, marks: 4 })
  })
})

describe('the hiring paper helpers of assessment-author', () => {
  it('checks the marks of each question as the server does (a whole number from 1 to 100)', () => {
    const ok = { text: 'Q', options: ['A', 'B'], correct: 0 }

    assert.equal(questionProblem({ ...ok, marks: 5 }), null)
    assert.equal(questionProblem(ok), null, 'a competency question has no marks of its own')
    for (const marks of [0, 101, 1.5, -2, Number.NaN]) assert.match(questionProblem({ ...ok, marks }) ?? '', /whole number of marks from 1 to 100/, String(marks))
  })

  it('says when the questions do not add up to the test total, and only then refuses to publish', () => {
    const question = (marks: number) => ({ text: 'Q', options: ['A', 'B'], correct: 0, marks })

    const short = paperStatus([question(5), question(5), question(5)], 20)
    assert.equal(short.canSave, true)
    assert.equal(short.canPublish, false)
    assert.equal(short.total, 15)
    assert.deepEqual(short.messages, ['The questions add up to 15 marks but this test is out of 20. Change the marks of the questions, or the total marks of the test, before publishing.'])

    const right = paperStatus([question(5), question(5), question(5), question(5)], 20)
    assert.deepEqual([right.canSave, right.canPublish, right.marksMatch, right.messages], [true, true, true, []])

    const wrong = paperStatus([{ text: '', options: ['A', 'B'], correct: 0, marks: 5 }], 5)
    assert.equal(wrong.canSave, false)
    assert.deepEqual(wrong.messages, ['Question 1: write the question text.'])
    assert.deepEqual(paperStatus([], 20).messages, ['Add at least one question.'])
  })

  it('sends the options trimmed and without blanks, the correct answer as its text, and the marks', () => {
    const payload = toPaperPayload([{ text: ' What? ', options: [' A ', '', 'B'], correct: 2, marks: 3 }, { text: 'Next', options: ['X', 'Y'], correct: 0 }])

    assert.deepEqual(payload, [
      { question_text: 'What?', options: ['A', 'B'], correct_option: 'B', max_score: 3 },
      { question_text: 'Next', options: ['X', 'Y'], correct_option: 'X', max_score: 1 },
    ])
  })

  it('reads a saved paper back into the editor and a blank question starts with two empty options', () => {
    assert.deepEqual(fromPaperQuestions([{ question_text: 'Q', options: ['A', 'B'], correct_option: 'B', max_score: 2 }]), [{ text: 'Q', options: ['A', 'B'], correct: 1, marks: 2 }])
    assert.deepEqual(fromPaperQuestions([{ question_text: 'Q', options: ['A', 'B'], correct_option: null, max_score: 2 }])[0].correct, null)
    assert.deepEqual(blankPaperQuestion(5), { text: '', options: ['', ''], correct: null, marks: 5 })
  })
})
