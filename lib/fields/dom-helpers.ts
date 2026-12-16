/**
 * Field settings tests: the few things a test does to a fake page that the shared kit does not.
 *
 * Importing this file does NOT install the fake browser; a test imports `../scaffolds/dom-test-kit` first, as every DOM test in this repo does.
 */

import type { kit } from '../scaffolds/dom-test-kit'

export type Kit = Awaited<ReturnType<typeof kit>>

/** Types into a text box the way a person does: the box's own value setter, then an `input` event, so React hears it. */
export async function typeInto(k: Kit, element: Element, text: string) {
  await k.act(async () => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set
    setter?.call(element, text)
    element.dispatchEvent(new k.w.Event('input', { bubbles: true }))
  })
}

/** Chooses an option of a native list. */
export async function choose(k: Kit, select: Element, value: string) {
  await k.act(async () => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(select), 'value')?.set
    setter?.call(select, value)
    select.dispatchEvent(new k.w.Event('change', { bubbles: true }))
  })
}

/** Lets pending promises and the timers that follow them finish, a few rounds. */
export async function settle(k: Kit, rounds = 4, ms = 5) {
  for (let round = 0; round < rounds; round += 1) await k.tick(ms)
}

/** Elements a browser starts a new line for, and the children of a column: the fake page's `textContent` runs their text together. */
const BLOCKS = 'p, div, li, label, legend, h1, h2, h3, h4, button, dt, dd, section, td, th, option, .block, .flex-col > *'

/**
 * The text of one element as a person reads it: whitespace made single, a space where one block ends and the next begins (a browser puts one there; the fake
 * page's `textContent` does not, so "The label" over "Ravi" would read "The labelRavi"), and nothing from what is hidden.
 */
export function textOf(element: Element | null | undefined): string {
  if (!element) return ''
  const copy = element.cloneNode(true) as Element
  for (const hidden of Array.from(copy.querySelectorAll('[hidden]'))) hidden.remove()
  for (const block of Array.from(copy.querySelectorAll(BLOCKS))) block.append(' ')
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
}
