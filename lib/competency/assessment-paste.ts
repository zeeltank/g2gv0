/**
 * "Paste questions": turns a block of text a person pasted (typed in a document, or copied from a spreadsheet) into multiple-choice questions, in the browser, and says what it found row by row.
 *
 * Nothing is sent from here. The rows it makes are ordinary draft questions of the paper editor (lib/competency/assessment-author.ts), checked by the same rules while they are typed, and by the
 * server again when the paper is saved: this only saves typing. A row it could not make sense of is shown with the reason, never silently dropped, so the person can fix the pasted text or the row.
 *
 * TWO SHAPES ARE UNDERSTOOD
 *
 *   TEXT (lettered options, one question after another)
 *       1. What is the capital of France?
 *       a) Berlin
 *       b) Paris *            the correct one: a star, a tick, or "(correct)" at the end of the option,
 *       c) Rome
 *       Answer: B             or a line "Answer: B" / "Correct: Paris" (a letter, or the option's own words)
 *       Marks: 2              or "(2 marks)" / "[2]" at the end of the question line; the editor's default marks when nothing is said
 *     A question starts at its number ("1.", "1)", "Q1.", "Question 1:") or after a blank line; the options are lines that start with a letter A to F ("a)", "A.", "(a)").
 *
 *   TABLE (one question per row, tab-separated from a spreadsheet, or comma-separated)
 *       Question, A, B, C, D, Correct, Marks         a header row is optional; without one the columns are exactly these (Marks may be left out)
 *     "Correct" is a letter (A to F) or the option's own words.
 */
import { MAX_OPTIONS, questionProblem, type DraftQuestionBase } from './assessment-author'

/** What the preview shows for one pasted question. */
export interface PastedRow {
  /** 1, 2, 3 ... in the order found (not the number the person typed). */
  number: number
  question: DraftQuestionBase
  /** What is wrong with it in words that finish "Question N: ...", or null when it is fine. */
  problem: string | null
}

export interface PasteResult {
  rows: PastedRow[]
  /** Lines that belong to no question (an "Answer:" or "Marks:" line before the first question): shown so nothing is lost silently. */
  ignored: string[]
  /** How the block was read, for the preview's heading. */
  shape: 'text' | 'table' | 'empty'
}

const LETTERS = 'abcdef'

/** A question's number at the start of a line: "1.", "1)", "Q1.", "Question 1:" ... and what follows it. */
const QUESTION_START = /^\s*(?:q(?:uestion)?\s*)?(\d{1,3})\s*[.):-]\s*(\S.*)$/i

/** A lettered option: "a)", "A.", "(a)", "b:" and what follows it. */
const OPTION_LINE = /^\s*\(?([a-f])[.):]\s*(\S.*)$/i

const ANSWER_LINE = /^\s*(?:correct(?:\s+answer)?|answer|ans)\s*[:=-]\s*(\S.*)$/i

const MARKS_LINE = /^\s*(?:marks?|points?)\s*[:=]\s*(\d{1,3})\s*$/i

/** "(2 marks)", "[2]", "- 2 marks" at the end of a line. */
const MARKS_TAIL = /\s*[([]\s*(\d{1,3})\s*(?:marks?|points?)?\s*[)\]]\s*$|\s+-\s*(\d{1,3})\s*marks?\s*$/i

const CORRECT_TAIL = /\s*(?:\*|✓|✔|\(correct\)|\[x\]|\(right\))\s*$/i

interface Working {
  text: string
  options: string[]
  correct: number | null
  marks: number | null
  answerText: string | null
}

function begin(raw: string): Working {
  const match = MARKS_TAIL.exec(raw)
  const text = match ? raw.slice(0, match.index).trimEnd() : raw

  return { text, options: [], correct: null, marks: match ? Number(match[1] ?? match[2]) : null, answerText: null }
}

/** The index an answer ("B", "b)", "Paris") points at among the options, or null. */
function resolveCorrect(answer: string, options: string[]): number | null {
  const trimmed = answer.trim().replace(/[.)\s]+$/, '')

  if (trimmed.length === 1) {
    const at = LETTERS.indexOf(trimmed.toLowerCase())
    if (at >= 0 && at < options.length) return at
  }

  const byWords = options.findIndex((option) => option.trim().toLowerCase() === trimmed.toLowerCase())

  return byWords >= 0 ? byWords : null
}

function finish(work: Working, defaultMarks: number): DraftQuestionBase {
  const correct = work.correct ?? (work.answerText !== null ? resolveCorrect(work.answerText, work.options) : null)

  return { text: work.text.trim(), options: work.options, correct, marks: work.marks ?? defaultMarks }
}

function parseText(lines: string[]): { questions: Working[]; ignored: string[] } {
  const questions: Working[] = []
  const ignored: string[] = []
  let current: Working | null = null
  let afterBlank = false

  for (const line of lines) {
    if (line.trim() === '') {
      // a blank line ends a question that already has its options; the next line begins another
      afterBlank = current !== null && current.options.length > 0
      continue
    }

    const answer = ANSWER_LINE.exec(line)
    if (answer) {
      if (current) current.answerText = answer[1].trim()
      else ignored.push(line.trim())
      afterBlank = false
      continue
    }

    const marks = MARKS_LINE.exec(line)
    if (marks) {
      if (current) current.marks = Number(marks[1])
      else ignored.push(line.trim())
      afterBlank = false
      continue
    }

    const option = OPTION_LINE.exec(line)
    if (option && current && !afterBlank) {
      const star = CORRECT_TAIL.test(option[2])
      const value = option[2].replace(CORRECT_TAIL, '').trim()
      if (value !== '') {
        current.options.push(value)
        if (star) current.correct = current.options.length - 1
      }
      continue
    }

    const start = QUESTION_START.exec(line)
    if (start) {
      current = begin(start[2].trim())
      questions.push(current)
      afterBlank = false
      continue
    }

    if (current === null || afterBlank || current.options.length > 0) {
      // a plain line that begins a question the person did not number
      current = begin(line.trim())
      questions.push(current)
      afterBlank = false
      continue
    }

    // the question's own text went on to a second line
    current.text += ' ' + line.trim()
  }

  return { questions, ignored }
}

/** A small CSV / TSV reader: quotes may hold the delimiter, and a doubled quote is a quote. */
function splitRow(line: string, delimiter: string): string[] {
  const cells: string[] = []
  let cell = ''
  let quoted = false

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]

    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        cell += '"'
        i += 1
      } else if (char === '"') {
        quoted = false
      } else {
        cell += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === delimiter) {
      cells.push(cell)
      cell = ''
    } else {
      cell += char
    }
  }
  cells.push(cell)

  return cells.map((value) => value.trim())
}

function detectDelimiter(lines: string[]): string | null {
  const filled = lines.filter((line) => line.trim() !== '')

  if (filled.length === 0) return null
  if (filled.every((line) => line.includes('\t'))) return '\t'
  if (!filled.some((line) => OPTION_LINE.test(line)) && filled.every((line) => splitRow(line, ',').length >= 4)) return ','

  return null
}

function parseTable(lines: string[], delimiter: string): Working[] {
  const rows = lines.filter((line) => line.trim() !== '').map((line) => splitRow(line, delimiter))
  const header = /^question/i.test(rows[0]?.[0] ?? '') ? (rows.shift() ?? null) : null

  // with a header the columns are found by name; without one they are: question, the options, Correct, then Marks
  const optionColumns: number[] = []
  let correctColumn = -1
  let marksColumn = -1

  if (header) {
    header.forEach((name, index) => {
      const lower = name.trim().toLowerCase()

      if (/^(?:option\s*)?[a-f]$/.test(lower) || /^option\s*\d$/.test(lower)) optionColumns.push(index)
      else if (/^(correct|answer)/.test(lower)) correctColumn = index
      else if (/^(marks?|points?)/.test(lower)) marksColumn = index
    })
  } else {
    const width = Math.max(0, ...rows.map((row) => row.length))
    const lastIsMarks = width >= 7
    marksColumn = lastIsMarks ? width - 1 : -1
    correctColumn = lastIsMarks ? width - 2 : width - 1
    for (let column = 1; column < correctColumn; column += 1) optionColumns.push(column)
  }

  return rows.map((row): Working => {
    const marks = marksColumn >= 0 ? Number(row[marksColumn]) : Number.NaN

    return {
      text: row[0] ?? '',
      options: optionColumns.map((column) => row[column] ?? '').filter((value) => value !== '').slice(0, MAX_OPTIONS),
      correct: null,
      marks: Number.isFinite(marks) && marks > 0 ? Math.trunc(marks) : null,
      answerText: correctColumn >= 0 ? ((row[correctColumn] ?? '') || null) : null,
    }
  })
}

/**
 * Read a pasted block.
 *
 * @param defaultMarks what a question is worth when the block does not say (the editor's own default)
 */
export function parsePastedQuestions(input: string, defaultMarks = 1): PasteResult {
  const lines = input.replace(/\r\n?/g, '\n').split('\n')

  if (lines.every((line) => line.trim() === '')) return { rows: [], ignored: [], shape: 'empty' }

  const delimiter = detectDelimiter(lines)
  const parsed = delimiter ? { questions: parseTable(lines, delimiter), ignored: [] as string[] } : parseText(lines)

  const rows = parsed.questions.map((work, index): PastedRow => {
    const question = finish(work, defaultMarks)

    return { number: index + 1, question, problem: questionProblem(question) }
  })

  return { rows, ignored: parsed.ignored, shape: delimiter ? 'table' : 'text' }
}
