/**
 * What a person may type into an amount box of the Salary Structure grid, and what number that text stands for. Plain functions, so the rules are tested
 * without a screen.
 *
 * The box used to be `value={stored number}` with `onChange -> Number(text) || 0`. Clearing the box gave "", which became 0, which was written straight back
 * into the box: the 0 could never be erased, and a new amount had to be typed around it. The text a person is typing has to live apart from the number
 * that is stored; these two functions are the bridge between them.
 */

/** Ten integer digits is more than any monthly pay head, and keeps the number exact. */
const MAX_INTEGER_DIGITS = 10

/**
 * What the box keeps of what was typed or pasted: digits and one decimal point, at most two decimals, no sign, no leading zeros. Commas and a currency
 * sign are dropped, so "₹ 15,000.50" pasted from a spreadsheet becomes "15000.50". An empty string stays empty: a cleared box is a cleared box.
 */
export function sanitizeAmount(raw: string): string {
  let text = String(raw ?? '').replace(/[^\d.]/g, '')

  const dot = text.indexOf('.')
  let whole = dot === -1 ? text : text.slice(0, dot)
  const fraction = dot === -1 ? null : text.slice(dot + 1).replace(/\./g, '').slice(0, 2)

  whole = whole.replace(/^0+(?=\d)/, '').slice(0, MAX_INTEGER_DIGITS)
  if (fraction !== null && whole === '') whole = '0'

  text = fraction === null ? whole : `${whole}.${fraction}`
  return text
}

/** The number a box's text stands for. A cleared box, or a lone ".", is 0. */
export function amountOf(text: string): number {
  const value = Number(text)
  return text.trim() === '' || !Number.isFinite(value) ? 0 : value
}
