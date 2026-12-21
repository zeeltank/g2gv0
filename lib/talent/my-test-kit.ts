/**
 * Test support for the employee Talent screens ("Internal jobs", "My performance", "My compensation").
 *
 * The REAL screens, hooks, services and API client run in the fake browser; only the network is replaced (the screen-access harness's `fetch`), so a screen that asks for
 * the wrong thing gets the wrong rows and every request is on record. A test answers each endpoint the way the Laravel controller does: `{ status: 1, message, data }`
 * for the mobility module, `{ status: 1, message, data, pagination }` for the performance module, and `{ status: 0, message }` with an HTTP error for a refusal.
 *
 * Imported only by tests. The components come in through `require` (see lib/screen-access/harness.ts): they must share one copy of the auth context and React.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- see above */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ComponentType } from 'react'
import { textOf } from '../fields/dom-helpers'
import { harness } from '../screen-access/harness'
import type { Call, FakeScreenAccessServer, Reply } from '../screen-access/fake-server'

export type { Call, Reply }
export type Answerer = (call: Call) => Reply | null

export const ok = (body: unknown): Reply => ({ status: 200, body })
export const created = (body: unknown): Reply => ({ status: 201, body })
export const refused = (status: number, message: string): Reply => ({ status, body: { status: 0, message } })

/** The mobility module's list envelope. */
export const mobilityList = (data: unknown[]): Reply => ok({ status: 1, message: 'Success', data, total: data.length, page: 1, per_page: 200 })

/** The performance module's list envelope. */
export const performanceList = (data: unknown[], summary: unknown = {}): Reply =>
  ok({ status: 1, message: 'Success', data, summary, pagination: { page: 1, per_page: 200, total: data.length, last_page: 1 } })

export const ME = 28

export interface MountOptions {
  /** The signed-in profile. */
  role?: string
  /** The signed-in person's user id, as the login bundle stores it. */
  userId?: number
  /** The address the router reports (the Compensation row and the Performance row differ only here). */
  pathname?: string
  answer: Answerer
  /** Lets the fake server be changed before the first request (to hold an answer back, for example). */
  configure?: (server: FakeScreenAccessServer) => void
}

/** Mounts `pick()` (a component, chosen after the fake browser exists) as the signed-in person. */
export async function mountScreen(pick: () => ComponentType, options: MountOptions) {
  const userId = options.userId ?? ME
  const t = await harness({
    pathname: options.pathname ?? '/module/talent-management/mobility-and-succession',
    session: { token: 'test-token', sub_institute_id: 6, user_id: userId, user_profile_id: 5 },
    delegate: options.answer,
    configure: options.configure,
  })
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const Screen = pick()
  const user = { id: String(userId), email: 'person@example.test', name: 'Test Person', role: options.role ?? 'employee' }
  await t.k.render(t.router.wrap(t.k.h(AuthContext.Provider, { value: { user } as never }, t.k.h(Screen, null))))
  return t
}

/** The text of one element as a person reads it: single spaces, and a space where one block ends and the next begins (the fake page's textContent runs them together). */
export { textOf }

/** The text of the whole page as a person reads it. */
export function pageText(t: { k: { w: { document: { body: Element } } } }): string {
  return textOf(t.k.w.document.body)
}

export function buttonNamed(t: { k: { all: (selector: string) => HTMLElement[] } }, name: string | RegExp): HTMLElement | null {
  return (
    t.k
      .all('button')
      .find((button) => (typeof name === 'string' ? button.textContent?.trim() === name : name.test(button.textContent?.trim() ?? ''))) ?? null
  )
}

export function tabNamed(t: { k: { all: (selector: string) => HTMLElement[] } }, name: string): HTMLElement | null {
  return t.k.all('[role="tab"]').find((tab) => (tab.textContent ?? '').replace(/\s*\(\d+\)\s*$/, '').trim() === name) ?? null
}

/** Types into a text box the way a person does: the box's own value setter, then an `input` event, so React hears it. */
export async function typeInto(t: { k: { act: (fn: () => Promise<void>) => Promise<void>; w: { Event: typeof Event } } }, element: Element, text: string) {
  await t.k.act(async () => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')?.set
    setter?.call(element, text)
    element.dispatchEvent(new t.k.w.Event('input', { bubbles: true }))
  })
}

/** The calls made to one endpoint, by method and the end of the path. */
export function callsTo(t: { server: { log: Call[] } }, method: string, endsWith: string): Call[] {
  return t.server.log.filter((call) => call.method === method && call.path.endsWith(endsWith))
}

/** The source of a file of this repository without its comments (a comment may name what the rule forbids). */
export function codeOf(relativePath: string): string {
  const root = join(__dirname, '..', '..')
  return readFileSync(join(root, relativePath), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
}

/**
 * The owner's design rules for these screens, as a gate over the files they are made of. A grep gate proves the ABSENCE of a pattern, not the presence of a design: the
 * screens' own tests and a look at a real browser do the rest. Returns one line per breach, so a failing test names the file and the rule.
 */
export function designBreaches(files: string[]): string[] {
  const rules: Array<[string, RegExp]> = [
    ['a raw hex colour', /#[0-9a-fA-F]{3,8}\b/],
    ['a named palette colour instead of the product\'s tokens', /\b(?:bg|text|border|ring|fill|stroke|from|to|via)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/],
    ['a gradient', /\bbg-gradient-|\bgradient-to-|linear-gradient|radial-gradient/],
    ['a glow, blur or large shadow', /backdrop-blur|\bblur-(?:sm|md|lg|xl|2xl|3xl)\b|shadow-(?:lg|xl|2xl)\b|shadow-\[|drop-shadow/],
    ['an animation of its own (the product\'s Skeleton is the only thing that pulses)', /transition-all|\banimate-(?:spin|ping|bounce|pulse)\b/],
    ['an uppercase or tracked label, a heavy weight or italics', /\buppercase\b|\btracking-(?:wide|wider|widest)\b|\bfont-(?:black|extrabold|bold)\b|\bitalic\b/],
    ['an emoji', /\p{Extended_Pictographic}/u],
    ['an exclamation mark in the interface text', /!['"`]|!<\/|[a-z]!\s/],
    ['placeholder text', /lorem ipsum|TODO|FIXME|XXX|coming soon/i],
    ['a day read or written through UTC or from text', /toISOString|Date\.parse|new Date\([^)]/],
    ['a browser date format', /toLocale(?:Date|Time)?String/],
    ['a native date box instead of the product DatePicker', /type=["']date["']/],
    ['a browser dialog', /\bwindow\.(?:alert|confirm|prompt)\b|\balert\(|\bconfirm\(/],
    ['a click on something that is not a control', /<(?:div|span|li|p|td|section)\b[^>]*\sonClick=/],
    ['a raw id written into the page', /\{[\w.?]*\b(?:user_id|employee_id|job_posting_id|review_id|approver_id|hiring_manager_id)\b\}/],
    ['the word "Employee #" or "User #"', /(?:Employee|User) #/],
  ]
  const found: string[] = []
  for (const file of files) {
    const source = codeOf(file)
    if (source.trim() === '') found.push(`${file}: is empty or missing, so nothing was checked`)
    for (const [rule, pattern] of rules) if (pattern.test(source)) found.push(`${file}: ${rule}`)
    for (const match of source.matchAll(/outline-none[^"'`]*/g)) {
      const around = source.slice(Math.max(0, (match.index ?? 0) - 200), (match.index ?? 0) + match[0].length + 200)
      if (!/focus-visible:/.test(around)) found.push(`${file}: outline-none without a focus-visible replacement`)
    }
  }
  return found
}
