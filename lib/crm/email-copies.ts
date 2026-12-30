/**
 * Cc and Bcc of one e-mail (30 Dec 2026): the rules the Send dialog and the old send route share. Pure, no network. The server checks every rule again, so a changed browser
 * cannot get past it; these exist so a person is told at once, in words, before anything is sent.
 */

/** At most this many addresses in Cc, and this many in Bcc (the server's own limit). */
export const MAX_COPIES = 10

const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * What was typed or pasted, as a list of addresses: commas, semicolons, spaces and new lines separate them; empty pieces and repeats (in any case) are dropped and the first
 * spelling is kept.
 */
export function parseAddresses(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const piece of text.split(/[\s,;]+/)) {
    const address = piece.trim()
    if (address === '') continue
    const key = address.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(address)
  }

  return out
}

/** The first thing wrong with the two lists, in words, or null when they can be used. */
export function copyProblem(cc: readonly string[], bcc: readonly string[]): string | null {
  for (const [label, list] of [['Cc', cc], ['Bcc', bcc]] as const) {
    if (list.length > MAX_COPIES) return `${label} can hold up to ${MAX_COPIES} addresses.`
    const bad = list.find((address) => !ADDRESS.test(address) || address.length > 191)
    if (bad !== undefined) return `"${bad}" is not a valid email address.`
  }

  return null
}
