/**
 * The rules for an assessment written by hand, checked in the browser before anything is sent.
 *
 * They mirror AiAssessmentController::author() on the server, which is the authority and refuses the same things: this module only lets the person
 * see the problem next to the question while they are typing, instead of one refusal after pressing Save. Keep the two in step.
 *
 * Multiple choice only: a written or coding answer is marked by the paid AI, which is exactly what a hand-written test avoids.
 */

/** An item that is tested must be tested by at least this many questions, or its result can never become a rating (AssessmentScoringService::MIN_QUESTIONS_TO_PROPOSE). */
export const MIN_QUESTIONS_PER_ITEM = 2
export const MIN_OPTIONS = 2
export const MAX_OPTIONS = 6
/** The learner's answer is stored as the option's full text and compared exactly, in a column of this length (RecruitmentAssessmentGenerator::MAX_OPTION_CHARS). */
export const MAX_OPTION_CHARS = 240
export const MAX_QUESTION_CHARS = 2000

/**
 * One question as it is being typed, without the competency item it is about: a HIRING paper (Recruitment > Candidate assessments > a test's paper) has no item, and `marks` is what the
 * question is worth there. `correct` is the position of the right option, or null while nobody has chosen.
 */
export interface DraftQuestionBase {
  text: string
  options: string[]
  correct: number | null
  /** What the question is worth, a whole number from MIN_MARKS to MAX_MARKS. Left out for a competency test, where every question is worth 1. */
  marks?: number
}

/** A question of a competency test: the base plus the item it tests. */
export interface DraftQuestion extends DraftQuestionBase {
  itemId: number
}

export interface AuthorPayloadQuestion {
  kasba_item_id: number
  format: 'mcq'
  question_text: string
  options: string[]
  correct_option: string
}

export interface ItemCount {
  itemId: number
  label: string
  count: number
  /** Has the minimum. An item with no question at all is simply not tested, which is allowed. */
  enough: boolean
}

export interface AuthoringStatus {
  ready: boolean
  /** Each in words, the questions first (numbered as the server numbers them), then the items with too few. */
  messages: string[]
  perItem: ItemCount[]
  /** Items in scope that this test will not ask about. Their ratings are left alone. */
  unaskedItems: string[]
}

export function blankQuestion(itemId: number): DraftQuestion {
  return { itemId, text: '', options: ['', ''], correct: null }
}

/** Length in characters, the way the server counts (mb_strlen), not in UTF-16 units: an emoji is one character here and two in `string.length`. */
function chars(value: string): number {
  return Array.from(value).length
}

/** What is wrong with one question, in words that finish "Question N: ...", or null when it is fine. */
export function questionProblem(question: DraftQuestionBase): string | null {
  const text = question.text.trim()
  if (text === '') return 'write the question text.'
  if (chars(text) > MAX_QUESTION_CHARS) return `the question text is longer than ${MAX_QUESTION_CHARS} characters.`

  if (question.options.length > MAX_OPTIONS) return `use at most ${MAX_OPTIONS} answer options.`
  const filled = question.options.map((o) => o.trim()).filter((o) => o !== '')
  if (filled.length < MIN_OPTIONS) return `give at least ${MIN_OPTIONS} answer options.`

  if (new Set(filled.map((o) => o.toLowerCase())).size !== filled.length) return 'two answer options are the same.'
  if (filled.some((o) => chars(o) > MAX_OPTION_CHARS)) return `an answer option is longer than ${MAX_OPTION_CHARS} characters, which could not be marked reliably. Shorten it.`

  const chosen = question.correct === null ? '' : (question.options[question.correct] ?? '').trim()
  if (chosen === '') return 'mark one answer option as the correct answer.'

  // marks per question (a hiring paper): a whole number, the server's own bounds
  if (question.marks !== undefined && (!Number.isInteger(question.marks) || question.marks < MIN_MARKS || question.marks > MAX_MARKS)) {
    return `give it a whole number of marks from ${MIN_MARKS} to ${MAX_MARKS}.`
  }

  return null
}

export function authoringStatus(items: Array<{ id: number; label: string }>, questions: DraftQuestion[]): AuthoringStatus {
  const messages: string[] = []

  questions.forEach((question, index) => {
    const problem = questionProblem(question)
    if (problem) messages.push(`Question ${index + 1}: ${problem}`)
  })

  const perItem: ItemCount[] = items.map((item) => {
    const count = questions.filter((question) => question.itemId === item.id).length
    return { itemId: item.id, label: item.label, count, enough: count >= MIN_QUESTIONS_PER_ITEM }
  })

  for (const entry of perItem) {
    if (entry.count > 0 && !entry.enough) {
      messages.push(`"${entry.label}" has only ${entry.count} question. Write at least ${MIN_QUESTIONS_PER_ITEM} for each item you test, or none.`)
    }
  }

  if (questions.length === 0) messages.unshift('Add at least one question.')

  return {
    ready: questions.length > 0 && messages.length === 0,
    messages,
    perItem,
    unaskedItems: perItem.filter((entry) => entry.count === 0).map((entry) => entry.label),
  }
}

/** What is sent. Empty options are dropped, and the correct answer is sent as its text (that is how the server stores and marks it). */
export function toAuthorPayload(questions: DraftQuestion[]): AuthorPayloadQuestion[] {
  return questions.map((question) => ({
    kasba_item_id: question.itemId,
    format: 'mcq',
    question_text: question.text.trim(),
    options: question.options.map((o) => o.trim()).filter((o) => o !== ''),
    correct_option: question.correct === null ? '' : (question.options[question.correct] ?? '').trim(),
  }))
}

// ── a hiring paper (a test of a job role's plan): the same question rules, plus marks per question that must add up to the test's total ─────────────────────────────────────────

/** What a question of a hiring paper can be worth, and how many questions a paper has (RoundPapers on the server). */
export const MIN_MARKS = 1
export const MAX_MARKS = 100
export const MAX_PAPER_QUESTIONS = 50

/** One question of a hiring paper as the server takes it. */
export interface PaperPayloadQuestion {
  question_text: string
  options: string[]
  correct_option: string
  max_score: number
}

export interface PaperStatus {
  /** Every question is fine and there is at least one: the draft can be saved. */
  canSave: boolean
  /** ... and the marks add up to the test's total: it can be published. */
  canPublish: boolean
  /** Each in words, numbered as the server numbers them, then the one about the total. */
  messages: string[]
  total: number
  marksMatch: boolean
}

export function blankPaperQuestion(marks = 1): DraftQuestionBase {
  return { text: '', options: ['', ''], correct: null, marks }
}

/** The marks of a question as the server will read them: a whole number, or 1 when none was given. */
function marksOf(question: DraftQuestionBase): number {
  return question.marks === undefined ? 1 : question.marks
}

export function paperStatus(questions: DraftQuestionBase[], testTotal: number): PaperStatus {
  const messages: string[] = []

  questions.forEach((question, index) => {
    const problem = questionProblem(question)
    if (problem) messages.push(`Question ${index + 1}: ${problem}`)
  })

  if (questions.length === 0) messages.unshift('Add at least one question.')
  if (questions.length > MAX_PAPER_QUESTIONS) messages.push(`A test can have at most ${MAX_PAPER_QUESTIONS} questions.`)

  const total = questions.reduce((sum, question) => sum + (Number.isFinite(marksOf(question)) ? marksOf(question) : 0), 0)
  const marksMatch = total === testTotal
  const canSave = messages.length === 0

  if (canSave && !marksMatch) {
    messages.push(`The questions add up to ${total} marks but this test is out of ${testTotal}. Change the marks of the questions, or the total marks of the test, before publishing.`)
  }

  return { canSave, canPublish: canSave && marksMatch, messages, total, marksMatch }
}

/** What is sent to save the paper. Empty options are dropped, and the correct answer is sent as its text. */
export function toPaperPayload(questions: DraftQuestionBase[]): PaperPayloadQuestion[] {
  return questions.map((question) => ({
    question_text: question.text.trim(),
    options: question.options.map((o) => o.trim()).filter((o) => o !== ''),
    correct_option: question.correct === null ? '' : (question.options[question.correct] ?? '').trim(),
    max_score: marksOf(question),
  }))
}

/** A saved paper's questions back into the editor: the correct answer's text becomes the position of that option. */
export function fromPaperQuestions(saved: Array<{ question_text: string; options: string[]; correct_option: string | null; max_score: number }>): DraftQuestionBase[] {
  return saved.map((question) => {
    const at = question.options.findIndex((option) => option === question.correct_option)

    return { text: question.question_text, options: [...question.options], correct: at >= 0 ? at : null, marks: question.max_score }
  })
}

/** What the server stores in `model` for a test a person wrote (AiAssessmentController::HUMAN_MODEL). */
export const HUMAN_MODEL = 'human-authored'

/** Who wrote a test, for "written by ..." beside it: a person, or the model's name. */
export function writtenBy(model: string | null | undefined): string {
  if (model === HUMAN_MODEL) return 'a person'
  return model ? model : 'an unknown model'
}
