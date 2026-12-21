/**
 * Master setup tests: the words a person never reads here, and the ways to find them in text. Shared by components/domain/master-setup/copy.test.ts (every sentence the copy file
 * can produce) and lib/master-setup/vocabulary.test.tsx (what the screens really draw, including what a server sentence is placed next to).
 *
 * The maker's vocabulary: engine, ledger, version (say "change" or "saved on"), accrual or accrue, LOP (say "unpaid"), resolver, payload, effective-dated, scope, tenant, id (as a
 * word), null, JSON, API, endpoint, migration.
 */

export const BANNED: ReadonlyArray<readonly [string, RegExp]> = [
  ['engine', /\bengine\b/i],
  ['ledger', /\bledger\b/i],
  ['version', /\bversions?\b/i],
  ['accrual', /accru/i],
  ['LOP', /\blop\b/i],
  ['resolver', /\bresolver\b/i],
  ['payload', /payload/i],
  ['effective-dated', /effective[- ]dated/i],
  ['scope', /\bscopes?\b/i],
  ['tenant', /\btenants?\b/i],
  ['id', /\bids?\b/i],
  ['null', /\bnull\b/i],
  ['JSON', /\bjson\b/i],
  ['API', /\bapi\b/i],
  ['endpoint', /\bendpoints?\b/i],
  ['migration', /migrat/i],
]

/** The banned words found in a piece of text, by name. */
export function bannedIn(text: string): string[] {
  return BANNED.filter(([, pattern]) => pattern.test(text)).map(([name]) => name)
}

/** Every sentence a copy table can produce: strings as they are, functions called with plain stand-ins. */
export function sentencesOf(table: unknown): string[] {
  const out: string[] = []
  const stand: unknown[][] = [
    [],
    ['Name'],
    ['Name', 'Other'],
    ['Name', 'Other', 'More'],
    [1],
    [2, 3],
    [0],
    [1.5],
    [0, 1],
    ['Name', 3],
    ['', 'Name'],
    [['Anita', 'Ravi'], 3],
    [['Anita', 'Ravi'], 0],
    [['Anita']],
    ['Label', 'before', 'after'],
    ['Label', null, 'after'],
    ['Label', 'before', null],
    ['Name', null],
    ['Name', 'Day'],
  ]

  const visit = (value: unknown) => {
    if (typeof value === 'string') out.push(value)
    else if (typeof value === 'function') {
      for (const args of stand) {
        try {
          const made = (value as (...a: unknown[]) => unknown)(...args)
          // A stand-in of null in a place that takes a word prints "null": that is the stand-in, not the copy.
          if (typeof made === 'string' && !(args.includes(null) && /\bnull\b/.test(made))) out.push(made)
        } catch {
          /* a stand-in that does not fit this function: ignore */
        }
      }
    } else if (value && typeof value === 'object') Object.values(value).forEach(visit)
  }

  visit(table)

  return out
}

const ATTRIBUTES = ['aria-label', 'aria-description', 'title', 'placeholder', 'alt']

/**
 * What a person (or a screen reader) is given on a page: every piece of text, one at a time (so a word at the end of one element and the start of the next are not run together
 * into a word that is not there), and every label-like attribute. Not `data-*`: nobody reads those.
 */
export function readableParts(root: ParentNode): string[] {
  const parts: string[] = []

  const visit = (node: Node) => {
    if (node.nodeType === 3) {
      const text = (node.nodeValue ?? '').trim()
      if (text !== '') parts.push(text)
      return
    }
    if (node.nodeType !== 1) return

    const element = node as Element
    for (const name of ATTRIBUTES) {
      const value = element.getAttribute(name)
      if (value) parts.push(`${name}: ${value}`)
    }
    // A hidden-from-everyone element is read by no one.
    if (element.tagName === 'SCRIPT' || element.tagName === 'STYLE') return
    element.childNodes.forEach(visit)
  }

  root.childNodes.forEach(visit)

  return parts
}
