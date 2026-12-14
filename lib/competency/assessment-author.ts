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

/** One question as it is being typed. `correct` is the position of the right option, or null while nobody has chosen. */
export interface DraftQuestion {
  itemId: number
  text: string
  options: string[]
  correct: number | null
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
export function questionProblem(question: DraftQuestion): string | null {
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

/** What the server stores in `model` for a test a person wrote (AiAssessmentController::HUMAN_MODEL). */
export const HUMAN_MODEL = 'human-authored'

/** Who wrote a test, for "written by ..." beside it: a person, or the model's name. */
export function writtenBy(model: string | null | undefined): string {
  if (model === HUMAN_MODEL) return 'a person'
  return model ? model : 'an unknown model'
}
