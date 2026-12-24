/**
 * The letter text toolbar, as pure functions: a selection goes in, the new text and the new selection come out.
 *
 * Nothing here touches the page. The editor reads the text box's text and selection, calls one of these, puts the result back and
 * restores the selection, so every rule below is testable without a browser (lib/talent/offer-templates-format.test.ts).
 *
 * The marks are the ones the server turns into the letter (hp_erp Docs/talent-management/OFFER-TEMPLATES-CONTRACT.md, "The template format"):
 *   # Heading / ## Smaller heading       - item or * item       1. item       **bold**       _italic_       a line with only ---       {candidate_name}
 * Anything else is literal text, so none of these can produce markup the server would refuse.
 *
 * Offsets are UTF-16 offsets into `text`, exactly what a text box's selectionStart and selectionEnd report. `start` is never after `end`.
 */

export interface TextSelection {
  text: string
  start: number
  end: number
}

const BOLD = '**'
const ITALIC = '_'

/** A line that starts a heading, a bullet or a numbered line (what a block mark may replace). */
const HEADING = /^(#{1,2})\s+/
const BULLET = /^[-*]\s+/
const NUMBERED = /^\d+\.\s+/
const ANY_BLOCK_MARK = /^(?:#{1,2}\s+|[-*]\s+|\d+\.\s+)/

function clamp(selection: TextSelection): TextSelection {
  const length = selection.text.length
  const a = Math.min(Math.max(0, Math.floor(selection.start)), length)
  const b = Math.min(Math.max(0, Math.floor(selection.end)), length)
  return { text: selection.text, start: Math.min(a, b), end: Math.max(a, b) }
}

const isBlank = (line: string) => line.trim() === ''

/** The first and last offsets of the whole lines a selection touches. A selection that ends at the very start of a line does not touch that line. */
function touchedLines(text: string, start: number, end: number) {
  const from = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end
  const found = text.indexOf('\n', last)
  return { from, to: found === -1 ? text.length : found }
}

/**
 * Rewrites the lines the selection touches. `rewrite` gets those lines and returns the same number of lines.
 * A cursor stays on its line (moved by however much the line grew or shrank); a range ends up covering all the rewritten lines.
 */
function rewriteLines(input: TextSelection, rewrite: (lines: string[]) => string[]): TextSelection {
  const { text, start, end } = clamp(input)
  const { from, to } = touchedLines(text, start, end)
  const before = text.slice(from, to).split('\n')
  const after = rewrite(before)
  const block = after.join('\n')
  const next = text.slice(0, from) + block + text.slice(to)

  if (start === end) {
    const grew = after[0].length - before[0].length
    const cursor = Math.min(from + after[0].length, Math.max(from, start + grew))
    return { text: next, start: cursor, end: cursor }
  }
  return { text: next, start: from, end: from + block.length }
}

/** Which lines a block mark applies to: the ones with words in them; or, when the selection is one empty line, that line (so the mark can be typed after). */
function targetsOf(lines: string[]): Set<number> {
  const withWords = lines.map((line, index) => (isBlank(line) ? -1 : index)).filter((index) => index >= 0)
  if (withWords.length > 0) return new Set(withWords)
  return lines.length === 1 ? new Set([0]) : new Set()
}

const withoutMark = (line: string) => line.replace(ANY_BLOCK_MARK, '')

/* ------------------------------------------------------------------ *
 * Bold and italic
 * ------------------------------------------------------------------ */

function isWrapped(inner: string, mark: string) {
  return inner.length > mark.length * 2 && inner.startsWith(mark) && inner.endsWith(mark)
}

/** Wraps (or unwraps) one stretch of a single line. The spaces at either end stay outside the marks, which a mark with a space against it would not be. */
function wrapSegment(segment: string, mark: string): string {
  const lead = segment.length - segment.trimStart().length
  const trail = segment.length - segment.trimEnd().length
  const inner = segment.slice(lead, segment.length - trail)
  if (inner === '') return segment
  const core = isWrapped(inner, mark) ? inner.slice(mark.length, inner.length - mark.length) : `${mark}${inner}${mark}`
  return segment.slice(0, lead) + core + segment.slice(segment.length - trail)
}

function toggleInline(input: TextSelection, mark: string, placeholder: string): TextSelection {
  const { text, start, end } = clamp(input)

  // Nothing selected: put the marks down around a word to type over, so the button always does something visible.
  if (start === end) {
    const next = text.slice(0, start) + mark + placeholder + mark + text.slice(end)
    return { text: next, start: start + mark.length, end: start + mark.length + placeholder.length }
  }

  const picked = text.slice(start, end)

  // One line: the marks may already sit just outside the selection (the person selected the word, not the stars).
  if (!picked.includes('\n')) {
    const lead = picked.length - picked.trimStart().length
    const trail = picked.length - picked.trimEnd().length
    const innerStart = start + lead
    const innerEnd = end - trail
    if (innerStart < innerEnd) {
      const outsideLeft = text.slice(0, innerStart).endsWith(mark)
      const outsideRight = text.slice(innerEnd).startsWith(mark)
      const inside = text.slice(innerStart, innerEnd)
      if (outsideLeft && outsideRight && !isWrapped(inside, mark)) {
        const next = text.slice(0, innerStart - mark.length) + inside + text.slice(innerEnd + mark.length)
        return { text: next, start: innerStart - mark.length, end: innerEnd - mark.length }
      }
    }
    const words = picked.trim()
    if (words === '') return { text, start, end } // only spaces selected: there is nothing to make bold
    const wasWrapped = isWrapped(words, mark)
    const next = text.slice(0, start) + wrapSegment(picked, mark) + text.slice(end)
    // The words stay selected (not the marks), so pressing the button again takes the marks off.
    const from = start + lead + (wasWrapped ? 0 : mark.length)
    return { text: next, start: from, end: from + (wasWrapped ? words.length - mark.length * 2 : words.length) }
  }

  // Several lines: marks never run across a line break, so each line with words in it is wrapped on its own. Pressing it again on text that is all wrapped unwraps it.
  const segments = picked.split('\n')
  const words = segments.filter((segment) => !isBlank(segment))
  const allWrapped = words.length > 0 && words.every((segment) => isWrapped(segment.trim(), mark))
  const rewritten = segments.map((segment) => {
    if (isBlank(segment)) return segment
    const alreadyWrapped = isWrapped(segment.trim(), mark)
    if (allWrapped) return wrapSegment(segment, mark)
    return alreadyWrapped ? segment : wrapSegment(segment, mark)
  })
  const block = rewritten.join('\n')
  return { text: text.slice(0, start) + block + text.slice(end), start, end: start + block.length }
}

/** **bold** around the selection; on text that is already bold, takes the marks off. */
export function toggleBold(selection: TextSelection): TextSelection {
  return toggleInline(selection, BOLD, 'bold text')
}

/** _italic_ around the selection; on text that is already italic, takes the marks off. */
export function toggleItalic(selection: TextSelection): TextSelection {
  return toggleInline(selection, ITALIC, 'italic text')
}

/* ------------------------------------------------------------------ *
 * Blocks: heading, lists, divider
 * ------------------------------------------------------------------ */

/**
 * Puts a heading mark on every line the selection touches. Pressed again it makes the heading smaller (# then ##), and once more it takes the mark off.
 * The first line with words decides which step the whole selection takes, so a selection of three lines stays three lines of the same size.
 */
export function cycleHeading(selection: TextSelection): TextSelection {
  return rewriteLines(selection, (lines) => {
    const targets = targetsOf(lines)
    const first = lines.find((line, index) => targets.has(index)) ?? ''
    const level = HEADING.exec(first)?.[1].length ?? 0
    const next = level === 0 ? 1 : level === 1 ? 2 : 0
    return lines.map((line, index) => (targets.has(index) ? `${'#'.repeat(next)}${next > 0 ? ' ' : ''}${withoutMark(line)}` : line))
  })
}

/** "- " in front of every line the selection touches; when every line already has one, takes them off. */
export function toggleBulletList(selection: TextSelection): TextSelection {
  return rewriteLines(selection, (lines) => {
    const targets = targetsOf(lines)
    const chosen = lines.filter((_, index) => targets.has(index))
    const allBullets = chosen.length > 0 && chosen.every((line) => BULLET.test(line))
    return lines.map((line, index) => {
      if (!targets.has(index)) return line
      return allBullets ? line.replace(BULLET, '') : `- ${withoutMark(line)}`
    })
  })
}

/** "1. ", "2. " ... in front of every line the selection touches (counting again after a blank line, as the letter does); when every line already has one, takes them off. */
export function toggleNumberedList(selection: TextSelection): TextSelection {
  return rewriteLines(selection, (lines) => {
    const targets = targetsOf(lines)
    const chosen = lines.filter((_, index) => targets.has(index))
    const allNumbered = chosen.length > 0 && chosen.every((line) => NUMBERED.test(line))
    let count = 0
    return lines.map((line, index) => {
      if (isBlank(line)) count = 0
      if (!targets.has(index)) return line
      if (allNumbered) return line.replace(NUMBERED, '')
      count += 1
      return `${count}. ${withoutMark(line)}`
    })
  })
}

/**
 * A line with only --- on its own, with a blank line either side, after the line the cursor is on (in place of it when that line is empty).
 * The cursor ends up on the line after the divider, ready to carry on writing.
 */
export function insertDivider(selection: TextSelection): TextSelection {
  const { text, end } = clamp(selection)
  const lines = text.split('\n')
  const row = (text.slice(0, end).match(/\n/g) ?? []).length
  const replacing = isBlank(lines[row])

  const head = lines.slice(0, replacing ? row : row + 1)
  const rest = lines.slice(row + 1)
  if (head.length > 0 && !isBlank(head[head.length - 1])) head.push('')

  // A blank line between the divider and whatever follows; when nothing follows, one more to type on.
  const hasMore = rest.some((line) => !isBlank(line))
  const tail = !hasMore ? ['', ''] : isBlank(rest[0]) ? rest : ['', ...rest]
  const out = [...head, '---', ...tail]

  const cursorRow = head.length + 2
  let cursor = 0
  for (let i = 0; i < cursorRow; i += 1) cursor += out[i].length + 1
  return { text: out.join('\n'), start: cursor, end: cursor }
}

/* ------------------------------------------------------------------ *
 * Inserting a detail
 * ------------------------------------------------------------------ */

/** Puts `token` ({candidate_name}) at the cursor, in place of whatever is selected, and leaves the cursor just after it. */
export function insertAtCursor(selection: TextSelection, token: string): TextSelection {
  const { text, start, end } = clamp(selection)
  const cursor = start + token.length
  return { text: text.slice(0, start) + token + text.slice(end), start: cursor, end: cursor }
}
