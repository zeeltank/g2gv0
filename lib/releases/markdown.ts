/**
 * The markdown of a version's docs, read into a small tree that can only draw safe things.
 *
 * ── WHY IT IS ITS OWN PARSER AND NOT A LIBRARY ───────────────────────────────
 *
 * A doc is written by a platform owner and read by everybody who signs in. The product has no markdown library, adding a dependency is not allowed on this effort, and a general
 * library's safe mode is something to configure and then trust. This one is built the other way round: it understands only the subset the editor promises, and everything else is
 * shown as the text it is. The tree it returns has no node for raw HTML, for an image, or for a link whose address has not passed `safeLink`, so a renderer that draws every node of the
 * tree cannot draw anything unsafe. `components/domain/releases/safe-markdown.tsx` is that renderer and emits React elements only.
 *
 * ── THE SUBSET ───────────────────────────────────────────────────────────────
 *
 * Blocks: `#` to `####` (read as levels 2 to 5 and drawn as h2 to h5 as they are; the renderer can be given a `headingOffset`, which the docs reader and the editor's preview use, because
 * on that page the doc's own title is an h3 and its headings must nest under it), paragraphs, `-` `*` and `1.` lists (nested up to three levels), `>` quotes, fenced code, `---`,
 * GFM pipe tables. Inline: `**bold**`, `*italic*`, `` `code` ``, `[text](url)`. A link is a link only when its address is `http:`, `https:`, `mailto:`, a path that starts
 * with one `/`, or an `#anchor`. Anything else, including `javascript:`, `data:`, `vbscript:`, images and raw HTML, is kept as the text the author typed.
 *
 * ── IT NEVER THROWS AND NEVER RUNS LONG ─────────────────────────────────────
 *
 * Every forward search spends from one budget, so a text built to make a parser quadratic (a hundred thousand brackets, stars with no partner) finishes in time and the rest is plain
 * text. Nesting is capped, the number of blocks is capped, and the whole thing sits in a try so that a failure shows the source as one paragraph rather than a blank screen.
 */

export type LinkKind = 'external' | 'mail' | 'path' | 'anchor'

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'link'; href: string; kind: LinkKind; children: Inline[] }

export type Align = 'left' | 'center' | 'right' | null

export interface ListItem {
  children: Inline[]
  sub: ListBlock | null
}

export interface ListBlock {
  type: 'list'
  ordered: boolean
  start: number
  items: ListItem[]
}

export type HeadingLevel = 2 | 3 | 4 | 5

export type Block =
  | { type: 'heading'; level: HeadingLevel; id: string; children: Inline[] }
  | { type: 'paragraph'; children: Inline[] }
  | ListBlock
  | { type: 'quote'; children: Block[] }
  | { type: 'code'; lang: string | null; text: string }
  | { type: 'rule' }
  | { type: 'table'; align: Align[]; head: Inline[][]; rows: Inline[][][] }

const MAX_BLOCK_DEPTH = 3
const MAX_INLINE_DEPTH = 6
const MAX_BLOCKS = 5000
/** Steps one document may spend on forward searches (a closing backtick, a closing star, the end of a link). Ordinary docs use a tiny share of it. */
const SEARCH_BUDGET = 600_000

// ── Links ───────────────────────────────────────────────────────────────────────────────────

/**
 * What an address may not contain: control characters (a browser ignores a tab or a newline inside "java script:", which is the classic way round a scheme check), spaces, the
 * zero-width and direction characters, and a backslash (a browser reads "/\host" as "//host").
 */
const UNSAFE_URL_CHARACTERS = /[\u0000-\u0020\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\\]/

/**
 * Whether an address may become a link, and what kind. A positive list: the address must START with one of the allowed forms, so no scheme has to be known to be refused.
 * "//host" is refused (it would leave the site by the current scheme), and so is a bare "#".
 */
export function safeLink(raw: string): { href: string; kind: LinkKind } | null {
  if (raw.length === 0 || raw.length > 2048 || UNSAFE_URL_CHARACTERS.test(raw)) return null

  if (raw[0] === '#') return raw.length > 1 ? { href: raw, kind: 'anchor' } : null
  if (raw[0] === '/') return raw[1] === '/' ? null : { href: raw, kind: 'path' }
  if (/^https?:\/\/[^/?#]+/i.test(raw)) return { href: raw, kind: 'external' }
  if (/^mailto:[^?]+/i.test(raw)) return { href: raw, kind: 'mail' }

  return null
}

// ── Inline ──────────────────────────────────────────────────────────────────────────────────

interface Budget {
  left: number
}

const ESCAPABLE = '\\`*_[]()#+-.!|<>{}~"\''
const isSpace = (c: string | undefined): boolean => c === undefined || c === ' ' || c === '\n' || c === '\t'
const isWordCharacter = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{N}]/u.test(c)

/** The start of the next run of exactly `run` backticks at or after `from`, or -1. Longer or shorter runs are skipped whole. */
function closingTicks(src: string, from: number, run: number, budget: Budget): number {
  let k = from

  while (k < src.length && budget.left > 0) {
    const at = src.indexOf('`', k)

    if (at < 0) return -1

    let length = 0
    while (src[at + length] === '`') length += 1

    budget.left -= at - k + length

    if (length === run) return at

    k = at + length
  }

  return -1
}

/** The start of the run of `len` copies of `mark` that closes an emphasis opened before `from`, or -1. A closer follows something that is not a space. */
function closingMark(src: string, from: number, mark: string, len: number, budget: Budget): number {
  let k = from

  while (k < src.length) {
    budget.left -= 1
    if (budget.left <= 0) return -1

    const c = src[k]

    if (c === '\\') {
      k += 2
    } else if (c === '`') {
      let run = 1
      while (src[k + run] === '`') run += 1
      const close = closingTicks(src, k + run, run, budget)
      k = close >= 0 ? close + run : k + run
    } else if (c === mark) {
      let run = 1
      while (src[k + run] === mark) run += 1

      if (run === len && k > from && !isSpace(src[k - 1]) && (mark !== '_' || !isWordCharacter(src[k + run]))) return k

      k += run
    } else {
      k += 1
    }
  }

  return -1
}

interface LinkAt {
  end: number
  text: string
  destination: string
}

/** `[text](address)` starting at `open` (which holds the bracket), or null when the text there is not that shape. An optional "title" after the address is allowed and dropped. */
function linkAt(src: string, open: number, budget: Budget): LinkAt | null {
  let depth = 0
  let k = open

  for (; k < src.length; k += 1) {
    budget.left -= 1
    if (budget.left <= 0) return null

    const c = src[k]

    if (c === '\\') {
      k += 1
    } else if (c === '`') {
      let run = 1
      while (src[k + run] === '`') run += 1
      const close = closingTicks(src, k + run, run, budget)
      k = (close >= 0 ? close + run : k + run) - 1
    } else if (c === '[') {
      depth += 1
    } else if (c === ']') {
      depth -= 1
      if (depth === 0) break
    }
  }

  if (k >= src.length || src[k + 1] !== '(') return null

  const textEnd = k
  let p = k + 2

  while (src[p] === ' ') p += 1

  const destinationStart = p
  let parens = 0

  while (p < src.length) {
    budget.left -= 1
    if (budget.left <= 0) return null

    const c = src[p]

    if (c === '\\') {
      p += 2
      continue
    }
    if (c === '(') parens += 1
    else if (c === ')') {
      if (parens === 0) break
      parens -= 1
    } else if (c === ' ' || c === '\n' || c === '\t') break

    p += 1
  }

  const destination = src.slice(destinationStart, p)

  while (src[p] === ' ') p += 1

  if (src[p] === '"' || src[p] === "'") {
    const close = src.indexOf(src[p], p + 1)

    if (close < 0) return null

    p = close + 1
    while (src[p] === ' ') p += 1
  }

  if (src[p] !== ')' || destination.length === 0) return null

  return { end: p + 1, text: src.slice(open + 1, textEnd), destination }
}

function inline(src: string, budget: Budget, depth = 0, insideLink = false): Inline[] {
  const out: Inline[] = []
  let text = ''
  let i = 0

  const flush = () => {
    if (text) out.push({ type: 'text', text })
    text = ''
  }

  while (i < src.length) {
    const c = src[i]

    if (c === '\\' && i + 1 < src.length && ESCAPABLE.includes(src[i + 1])) {
      text += src[i + 1]
      i += 2
      continue
    }

    if (budget.left <= 0 || depth > MAX_INLINE_DEPTH) {
      // Out of budget (or nested too deep): the rest is text, exactly as typed.
      text += src.slice(i)
      break
    }

    if (c === '`') {
      let run = 1
      while (src[i + run] === '`') run += 1

      const close = closingTicks(src, i + run, run, budget)

      if (close >= 0) {
        const inner = src.slice(i + run, close)
        flush()
        out.push({ type: 'code', text: inner.length > 2 && inner.startsWith(' ') && inner.endsWith(' ') ? inner.slice(1, -1) : inner })
        i = close + run
      } else {
        text += src.slice(i, i + run)
        i += run
      }
      continue
    }

    // An image is not drawn: the whole of "![alt](address)" stays as the text it is, so a "[alt](address)" inside it cannot become a link.
    if (c === '!' && src[i + 1] === '[') {
      const image = linkAt(src, i + 1, budget)

      if (image) {
        text += src.slice(i, image.end)
        i = image.end
      } else {
        text += '!'
        i += 1
      }
      continue
    }

    if (c === '[' && !insideLink) {
      const link = linkAt(src, i, budget)

      if (link) {
        const safe = safeLink(link.destination)

        if (safe) {
          flush()
          out.push({ type: 'link', href: safe.href, kind: safe.kind, children: inline(link.text, budget, depth + 1, true) })
        } else {
          // An address that may not be followed: the author's own characters, as plain text.
          text += src.slice(i, link.end)
        }
        i = link.end
        continue
      }
    }

    if (c === '*' || c === '_') {
      let run = 1
      while (src[i + run] === c) run += 1

      const opens = run <= 3 && !isSpace(src[i + run]) && (c === '*' || !isWordCharacter(src[i - 1]))
      const close = opens ? closingMark(src, i + run, c, run, budget) : -1

      if (close >= 0) {
        const children = inline(src.slice(i + run, close), budget, depth + 1, insideLink)
        flush()
        out.push(run === 1 ? { type: 'em', children } : run === 2 ? { type: 'strong', children } : { type: 'strong', children: [{ type: 'em', children }] })
        i = close + run
      } else {
        text += src.slice(i, i + run)
        i += run
      }
      continue
    }

    text += c
    i += 1
  }

  flush()

  return out
}

/** The words of some inline content with the marks taken off: what a heading is called, for its id and for "On this page". */
export function inlineText(children: readonly Inline[]): string {
  return children.map((node) => (node.type === 'text' || node.type === 'code' ? node.text : inlineText(node.children))).join('')
}

// ── Blocks ──────────────────────────────────────────────────────────────────────────────────

interface Context {
  budget: Budget
  slugs: Map<string, number>
  blocks: number
}

const indentOf = (line: string): number => {
  let n = 0
  while (line[n] === ' ') n += 1

  return n
}

const isBlank = (line: string): boolean => line.trim() === ''

function fenceOf(line: string): { mark: string; length: number } | null {
  const indent = indentOf(line)
  const mark = line[indent]

  if (indent > 3 || (mark !== '`' && mark !== '~')) return null

  let length = 0
  while (line[indent + length] === mark) length += 1

  // The info string after a backtick fence may not hold a backtick (that is inline code that happens to start a line).
  return length >= 3 && !(mark === '`' && line.slice(indent + length).includes('`')) ? { mark, length } : null
}

function headingOf(line: string): { level: 1 | 2 | 3 | 4; text: string } | null {
  const indent = indentOf(line)

  if (indent > 3) return null

  let level = 0
  while (line[indent + level] === '#') level += 1

  if (level < 1 || level > 4 || line[indent + level] !== ' ') return null

  let text = line.slice(indent + level).trim()
  let end = text.length

  // "## Title ##": the closing hashes are decoration, but only when a space comes before them.
  while (end > 0 && text[end - 1] === '#') end -= 1
  if (end < text.length && end > 0 && text[end - 1] === ' ') text = text.slice(0, end).trimEnd()

  return text ? { level: level as 1 | 2 | 3 | 4, text } : null
}

function isRule(line: string): boolean {
  const indent = indentOf(line)

  if (indent > 3) return false

  const mark = line[indent]

  if (mark !== '-' && mark !== '*' && mark !== '_') return false

  let marks = 0

  for (let k = indent; k < line.length; k += 1) {
    if (line[k] === mark) marks += 1
    else if (line[k] !== ' ') return false
  }

  return marks >= 3
}

const isQuote = (line: string): boolean => {
  const indent = indentOf(line)

  return indent <= 3 && line[indent] === '>'
}

interface Marker {
  indent: number
  ordered: boolean
  number: number
  text: string
}

function markerOf(line: string): Marker | null {
  const indent = indentOf(line)
  const c = line[indent]

  if (c === '-' || c === '*' || c === '+') {
    return line[indent + 1] === ' ' ? { indent, ordered: false, number: 1, text: line.slice(indent + 2).trim() } : null
  }

  if (c >= '0' && c <= '9') {
    let digits = 0
    while (line[indent + digits] >= '0' && line[indent + digits] <= '9' && digits < 9) digits += 1

    const after = line[indent + digits]

    if ((after === '.' || after === ')') && line[indent + digits + 1] === ' ') {
      return { indent, ordered: true, number: Number(line.slice(indent, indent + digits)), text: line.slice(indent + digits + 2).trim() }
    }
  }

  return null
}

/** The cells of one table row: without the outer pipes, split on pipes that are not escaped, each trimmed. */
function splitRow(line: string): string[] {
  let row = line.trim()

  if (row.startsWith('|')) row = row.slice(1)
  if (row.endsWith('|') && !row.endsWith('\\|')) row = row.slice(0, -1)

  const cells: string[] = []
  let cell = ''

  for (let k = 0; k < row.length; k += 1) {
    if (row[k] === '\\' && row[k + 1] === '|') {
      cell += '|'
      k += 1
    } else if (row[k] === '|') {
      cells.push(cell.trim())
      cell = ''
    } else {
      cell += row[k]
    }
  }

  cells.push(cell.trim())

  return cells
}

function alignOf(cell: string): Align {
  const left = cell.startsWith(':')
  const right = cell.endsWith(':')

  return left && right ? 'center' : right ? 'right' : left ? 'left' : null
}

interface TableAt {
  align: Align[]
  head: string[]
  rows: string[][]
  next: number
}

/** A pipe table starting at line `at`: a header row, then a separator row of dashes with the same number of cells, then rows until a blank line or something that is not a row. */
function tableAt(lines: readonly string[], at: number): TableAt | null {
  const header = lines[at]
  const separator = lines[at + 1]

  if (separator === undefined || !header.includes('|') || !separator.includes('-')) return null

  const dashes = splitRow(separator)

  if (!dashes.every((cell) => /^:?-+:?$/.test(cell))) return null

  const head = splitRow(header)

  if (head.length !== dashes.length) return null

  const rows: string[][] = []
  let next = at + 2

  while (next < lines.length && !isBlank(lines[next]) && lines[next].includes('|') && !startsBlock(lines[next]) && rows.length < 1000) {
    const cells = splitRow(lines[next])
    rows.push(head.map((_, column) => cells[column] ?? ''))
    next += 1
  }

  return { align: dashes.map(alignOf), head, rows, next }
}

/** Whether a line begins a block, so that a paragraph (or a table) above it ends there. A list marker interrupts a paragraph unless it is a number other than 1. */
function startsBlock(line: string): boolean {
  const marker = markerOf(line)

  return headingOf(line) !== null || fenceOf(line) !== null || isRule(line) || isQuote(line) || (marker !== null && (!marker.ordered || marker.number === 1))
}

function slugOf(text: string, ctx: Context): string {
  const base = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'section'
  const seen = ctx.slugs.get(base) ?? 0

  ctx.slugs.set(base, seen + 1)

  return seen === 0 ? base : `${base}-${seen + 1}`
}

function listAt(lines: readonly string[], start: number, ctx: Context, depth: number): { block: ListBlock; next: number } {
  const first = markerOf(lines[start]) as Marker
  const base = first.indent
  const block: ListBlock = { type: 'list', ordered: first.ordered, start: first.number, items: [] }
  let item: { text: string[]; sub: string[] } | null = null
  let i = start

  const finish = () => {
    if (!item) return

    const nested = item.sub.findIndex((line) => markerOf(line) !== null)
    const own = nested < 0 ? item.sub : item.sub.slice(0, nested)
    const rest = nested < 0 ? [] : item.sub.slice(nested)
    const words = [...item.text, ...own.map((line) => line.trim())]
    // A list nested deeper than allowed is not dropped: its lines are read as part of the item's own text.
    const sub = rest.length > 0 && depth < MAX_BLOCK_DEPTH ? listAt(rest, 0, ctx, depth + 1).block : null

    if (rest.length > 0 && !sub) words.push(...rest.map((line) => line.trim()))

    block.items.push({ children: inline(words.join(' '), ctx.budget), sub })
    item = null
  }

  while (i < lines.length) {
    const line = lines[i]

    if (isBlank(line)) {
      let j = i + 1
      while (j < lines.length && isBlank(lines[j])) j += 1

      if (j >= lines.length) break

      const marker = markerOf(lines[j])

      // A blank line does not end the list when the next line belongs to it: an item of the same kind, or an indented continuation.
      if (indentOf(lines[j]) >= base + 2 || (marker && marker.indent >= base && marker.indent < base + 2 && marker.ordered === first.ordered)) {
        i = j
        continue
      }
      break
    }

    const marker = markerOf(line)
    const indent = indentOf(line)

    if (marker && marker.indent >= base && marker.indent < base + 2) {
      if (marker.ordered !== first.ordered) break

      finish()
      item = { text: [marker.text], sub: [] }
    } else if (item && indent >= base + 2) {
      item.sub.push(line.slice(base + 2))
    } else if (item && indent >= base && !startsBlock(line) && item.sub.length === 0) {
      // A line that carries on the item's sentence without being indented.
      item.text.push(line.trim())
    } else {
      break
    }

    i += 1
  }

  finish()

  return { block, next: i }
}

function parseBlocks(lines: readonly string[], ctx: Context, depth: number): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  let i = 0

  const add = (block: Block) => {
    ctx.blocks += 1
    blocks.push(block)
  }

  const flush = () => {
    if (paragraph.length > 0) add({ type: 'paragraph', children: inline(paragraph.join(' '), ctx.budget) })
    paragraph = []
  }

  while (i < lines.length && ctx.blocks < MAX_BLOCKS) {
    const line = lines[i]

    if (isBlank(line)) {
      flush()
      i += 1
      continue
    }

    const fence = fenceOf(line)

    if (fence) {
      flush()
      const info = line.trim().slice(fence.length).trim()
      const code: string[] = []
      i += 1

      // An unclosed fence runs to the end of the text: everything after it is code, which is also what the author sees in the preview.
      while (i < lines.length) {
        const closing = fenceOf(lines[i])

        // A closing fence is only fence characters: a line that goes on after them is code.
        if (closing && closing.mark === fence.mark && closing.length >= fence.length && lines[i].trim() === closing.mark.repeat(closing.length)) break

        code.push(lines[i])
        i += 1
      }

      add({ type: 'code', lang: /^[\w+#.-]{1,24}$/.test(info) ? info : null, text: code.join('\n') })
      i += 1
      continue
    }

    const heading = headingOf(line)

    if (heading) {
      flush()
      const children = inline(heading.text, ctx.budget)
      add({ type: 'heading', level: (heading.level + 1) as HeadingLevel, id: slugOf(inlineText(children), ctx), children })
      i += 1
      continue
    }

    if (isRule(line)) {
      flush()
      add({ type: 'rule' })
      i += 1
      continue
    }

    if (isQuote(line)) {
      flush()
      const inner: string[] = []

      while (i < lines.length && isQuote(lines[i])) {
        const at = indentOf(lines[i])
        inner.push(lines[i].slice(at + 1).replace(/^ /, ''))
        i += 1
      }

      add({ type: 'quote', children: depth >= MAX_BLOCK_DEPTH ? [{ type: 'paragraph', children: [{ type: 'text', text: inner.join(' ') }] }] : parseBlocks(inner, ctx, depth + 1) })
      continue
    }

    const table = paragraph.length === 0 ? tableAt(lines, i) : null

    if (table) {
      add({
        type: 'table',
        align: table.align,
        head: table.head.map((cell) => inline(cell, ctx.budget)),
        rows: table.rows.map((row) => row.map((cell) => inline(cell, ctx.budget))),
      })
      i = table.next
      continue
    }

    const marker = markerOf(line)

    if (marker && (paragraph.length === 0 || !marker.ordered || marker.number === 1)) {
      flush()
      const list = listAt(lines, i, ctx, 1)
      add(list.block)
      i = list.next
      continue
    }

    paragraph.push(line.trim())
    i += 1
  }

  flush()

  return blocks
}

/** Reads markdown into blocks. Never throws: if anything goes wrong the whole text comes back as one paragraph of plain text. */
export function parseMarkdown(source: string): Block[] {
  try {
    const lines = source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n')

    return parseBlocks(lines, { budget: { left: SEARCH_BUDGET }, slugs: new Map(), blocks: 0 }, 0)
  } catch {
    return [{ type: 'paragraph', children: [{ type: 'text', text: source }] }]
  }
}

export interface Heading {
  id: string
  text: string
  level: HeadingLevel
}

/** The headings of a document for "On this page": the top-level ones from the first two levels (`#` and `##`, drawn as h2 and h3). */
export function headingsOf(blocks: readonly Block[], deepest: HeadingLevel = 3): Heading[] {
  return blocks.flatMap((block) => (block.type === 'heading' && block.level <= deepest ? [{ id: block.id, text: inlineText(block.children), level: block.level }] : []))
}
