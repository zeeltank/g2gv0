/**
 * Test support for the Process builder screens: a fake browser with a signed-in person, a fake SERVER behind `fetch`, and the real components, scaffolds and client on top.
 * It has no tests of its own and is imported only by tests.
 *
 * Only `fetch` is replaced, so the real client runs (its query strings, its envelope, its error mapping) and the server it talks to is a table of answers that FILTERS AND PAGES
 * like the real one, and checks the etag of a save, so a screen that asks for the wrong thing gets the wrong rows and a stale save gets a 409. Every call is recorded.
 */

import assert from 'node:assert/strict'
import { kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import { catalog as catalogFixture, detail as detailFixture, summary as summaryFixture } from './fixtures'
import { forbiddenWordIn } from './labels'
import type { Catalog, ImportPreview, ProcessDetail, ProcessSummary, QueueItem, Run, RunSummary, VersionRow } from './types'

export type Kit = Awaited<ReturnType<typeof kit>>

export interface Call {
  method: string
  /** The path under `/platform`, for example `/process-builder/processes/7/graph`. */
  path: string
  query: URLSearchParams
  body: Record<string, unknown> | undefined
}

export type Answer = ((call: Call) => unknown) | object | string | number | boolean | null

export interface World {
  catalog?: Catalog
  processes?: ProcessSummary[]
  details?: Record<number, ProcessDetail>
  versions?: Record<number, VersionRow[]>
  runs?: RunSummary[]
  runDetails?: Record<number, Run>
  queue?: QueueItem[]
  /** Overrides by `METHOD /path` (the path without `/process-builder`), for example `'POST /processes/7/publish'`. They win over everything above. */
  answers?: Record<string, Answer>
  /** The person's own user id. */
  me?: number
}

export const ME = 5
const PREFIX = '/process-builder'

export const failure = (status: number, message: string, errors: Record<string, unknown> | null = null) => ({ __status: status, message, errors })

/**
 * `assert.ok(text.includes(expected))` that says what was missing and what was there instead. It takes a message on purpose: a bare `assert.ok(...)` that fails makes Node parse
 * the test file to name the expression, which takes minutes in a file as long as these, and a failing test should not be slower than a passing one.
 */
export const says = (text: string, expected: string) => assert.ok(text.includes(expected), `expected "${expected}" in: ${text.slice(0, 400)}`)

function jsonOf(data: unknown): { status: number; body: Record<string, unknown> } {
  const status = (data as { __status?: number } | null)?.__status ?? 200
  if (status >= 400) {
    const f = data as { message?: string; errors?: unknown }

    return { status, body: { success: false, message: f.message ?? 'Failed', data: null, errors: f.errors ?? null } }
  }

  return { status, body: { success: true, message: 'ok', data } }
}

/** What the server's list reader does with a pasted list: numbered or dashed lines are steps, anything else is reported with its line number. */
export function readList(text: string): ImportPreview {
  const steps: ImportPreview['steps'] = []
  const issues: ImportPreview['issues'] = []

  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim()
    if (line === '') return
    const found = /^(?:\d+[.)]|[-*])\s+(.*)$/.exec(line)

    if (!found) {
      issues.push({ line: index + 1, text: line, message: 'Start a step with a number or a dash.', severity: 'problem' })
      return
    }

    const approval = /\[approval\]/i.test(found[1])
    const actor = /\(([^)]+)\)\s*$/.exec(found[1])?.[1] ?? null
    steps.push({ title: found[1].replace(/\[approval\]/i, '').replace(/\([^)]+\)\s*$/, '').trim(), step_type: approval ? 'approval' : 'task', actor_hint: actor })
  })

  return { steps, issues }
}

function page<T>(rows: T[], query: URLSearchParams) {
  const limit = Math.max(1, Math.min(200, Number(query.get('limit') ?? 25)))
  const number = Math.max(1, Number(query.get('page') ?? 1))

  return { rows: rows.slice((number - 1) * limit, number * limit), total: rows.length, page: number, per_page: limit, has_more: number * limit < rows.length }
}

/** Installs the fake server on `globalThis.fetch` and returns what was asked of it. `restore()` puts the real one back. */
export function fakeServer(world: World) {
  const calls: Call[] = []
  const original = globalThis.fetch
  const etags = new Map<number, number>()
  let created = 500

  const etagOf = (id: number) => `etag-${etags.get(id) ?? 1}`
  const bump = (id: number) => etags.set(id, (etags.get(id) ?? 1) + 1)
  const moduleKey = (key: string | null | undefined) => (key === 'hrms' ? 'hrit-solutions' : key === 'task' ? 'task-management' : key)

  const filter = (query: URLSearchParams): ProcessSummary[] =>
    (world.processes ?? []).filter((row) => {
      if (query.get('scope') && row.scope_type !== query.get('scope')) return false
      if (query.get('module') && row.module_key !== moduleKey(query.get('module'))) return false
      if (query.get('submodule') && row.submodule_key !== query.get('submodule')) return false
      if (query.get('department') && String(row.department_id) !== query.get('department')) return false
      if (query.get('group') && row.group_key !== query.get('group')) return false
      if (query.get('status') && row.status !== query.get('status')) return false
      const q = query.get('q')?.toLowerCase()

      return !q || row.name.toLowerCase().includes(q)
    })

  const route = (call: Call): unknown => {
    const key = `${call.method} ${call.path.replace(PREFIX, '')}`
    const custom = world.answers?.[key]
    if (custom !== undefined) return typeof custom === 'function' ? (custom as (c: Call) => unknown)(call) : custom

    const p = call.path.replace(PREFIX, '')
    const id = (pattern: RegExp) => Number(pattern.exec(p)?.[1])

    if (call.method === 'GET' && p === '/catalog') return world.catalog ?? catalogFixture()
    if (call.method === 'GET' && p === '/processes') return page(filter(call.query), call.query)
    if (call.method === 'GET' && /^\/processes\/\d+$/.test(p)) {
      const found = world.details?.[id(/\/(\d+)$/)]

      return found ? { ...found, etag: etagOf(found.id) } : failure(404, 'There is no such process.')
    }
    if (call.method === 'PUT' && /^\/processes\/\d+\/graph$/.test(p)) {
      const processId = id(/\/(\d+)\//)
      if (call.body?.etag !== etagOf(processId)) return failure(409, 'Somebody saved this process after you opened it.')
      bump(processId)

      return { etag: etagOf(processId), validation: [] }
    }
    if (call.method === 'PUT' && /^\/processes\/\d+$/.test(p)) {
      const processId = id(/\/(\d+)$/)
      if (call.body?.etag !== etagOf(processId)) return failure(409, 'Somebody saved this process after you opened it.')
      bump(processId)

      return { etag: etagOf(processId), validation: [] }
    }
    if (call.method === 'POST' && p === '/processes') {
      created += 1

      return { ...detailFixture({ id: created, name: String(call.body?.name ?? 'New') }, []), etag: 'etag-1' }
    }
    if (call.method === 'POST' && p === '/import-preview') return readList(String(call.body?.source_text ?? ''))
    if (call.method === 'POST' && p === '/groups') {
      const label = String(call.body?.label ?? '')

      return { id: 90, group_key: `u_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, label, module_key: null }
    }
    if (call.method === 'GET' && /^\/processes\/\d+\/versions$/.test(p)) return world.versions?.[id(/\/(\d+)\//)] ?? []
    if (call.method === 'POST' && /^\/processes\/\d+\/publish$/.test(p)) return { current_version: 2, status: 'active', validation: [] }
    if (call.method === 'POST' && /^\/processes\/\d+\/versions\/\d+\/restore$/.test(p)) return {}
    if (call.method === 'POST' && /^\/processes\/\d+\/duplicate$/.test(p)) return { ...detailFixture({ id: 502, name: 'Copy' }, []), etag: 'etag-1' }
    if (call.method === 'DELETE' && /^\/processes\/\d+$/.test(p)) return { archived: false }
    if (call.method === 'POST' && /^\/processes\/\d+\/runs$/.test(p)) return { id: 901 }
    if (call.method === 'GET' && p === '/runs') {
      const rows = (world.runs ?? []).filter((row) => (!call.query.get('process_id') || String(row.process_id) === call.query.get('process_id')) && (!call.query.get('status') || row.status === call.query.get('status')))

      return page(rows, call.query)
    }
    if (call.method === 'GET' && /^\/runs\/\d+$/.test(p)) {
      const found = world.runDetails?.[id(/\/(\d+)$/)]

      return found ?? failure(404, 'There is no such run.')
    }
    if (call.method === 'GET' && p === '/queue') return world.queue ?? []
    if (call.method === 'POST' && /^\/runs\/\d+\/(steps\/[^/]+\/(complete|claim|skip|reassign)|cancel)$/.test(p)) return {}

    return failure(404, `The fake server has no answer for ${key}.`)
  }

  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname.slice(url.pathname.indexOf('/platform') + '/platform'.length),
      query: url.searchParams,
      body: init?.body ? JSON.parse(init.body) : undefined,
    }
    calls.push(call)

    // An answer written as `() => { throw new TypeError('Failed to fetch') }` is a dropped connection: this async function rejects, as fetch does.
    const { status, body } = jsonOf(await route(call))

    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  return { calls, restore: () => { globalThis.fetch = original } }
}

/** What a test can do with the screen it mounted. */
export function helpers(k: Kit) {
  const doc = k.w.document as Document

  const setValue = async (el: Element, value: string) => {
    const proto = el.tagName === 'SELECT' ? k.w.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? k.w.HTMLTextAreaElement.prototype : k.w.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    await k.act(async () => { el.dispatchEvent(new k.w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) })
  }
  const nameOf = (el: HTMLElement) => el.getAttribute('aria-label') ?? (el.textContent ?? '').replace(/\s+/g, ' ').trim()
  const buttons = (within: ParentNode = doc) => Array.from(within.querySelectorAll('button, a[href]')) as HTMLElement[]
  /** A button or link by its accessible name or its visible text, exactly. */
  const button = (name: string, within: ParentNode = doc) => buttons(within).find((el) => nameOf(el) === name || (el.textContent ?? '').replace(/\s+/g, ' ').trim() === name) ?? null
  const buttonStarting = (prefix: string, within: ParentNode = doc) => buttons(within).find((el) => nameOf(el).startsWith(prefix)) ?? null
  const press = async (el: Element | null | undefined, settle = 20) => {
    assert.ok(el, 'the control exists')
    await k.click(el)
    await k.tick(settle)
    await k.tick(settle)
  }
  const text = () => doc.body.textContent ?? ''
  /** The open sheet or dialog, or, when there is none, the open question (a confirmation is an alert dialog). */
  const dialog = () => k.one('[role="dialog"]') ?? k.one('[role="alertdialog"]')
  const input = (label: string, within: ParentNode = doc) => {
    const found = Array.from(within.querySelectorAll('label')).find((l) => (l.textContent ?? '').replace(/\s*\*$/, '').trim() === label)
    const byLabel = found ? (doc.getElementById(found.getAttribute('for') ?? '') as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null) : null

    return byLabel ?? (within.querySelector(`[aria-label="${label}"]`) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null)
  }
  /** Opens a Radix menu the way a keyboard does (Enter on its button) and returns the names of its items. */
  const openMenu = async (label: string) => {
    const trigger = buttons().find((el) => el.getAttribute('aria-label') === label || (el.textContent ?? '').trim() === label)
    assert.ok(trigger, `there is a menu button called "${label}"`)
    await k.act(async () => { trigger!.dispatchEvent(new k.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    await k.tick(30)

    return menuItems()
  }
  const menuItems = () => k.all('[role="menuitem"]').map((item) => (item.querySelector('span')?.textContent ?? item.textContent ?? '').trim())
  const menuItem = (name: string) => k.all('[role="menuitem"]').find((item) => (item.querySelector('span')?.textContent ?? item.textContent ?? '').trim() === name || (item.textContent ?? '').trim() === name) ?? null
  /** Opens a searchable select by its name and picks the option with this label. */
  const choose = async (label: string, option: string) => {
    const trigger = k.all('[role="combobox"]').find((el) => el.getAttribute('aria-label') === label)
    assert.ok(trigger, `there is a select called "${label}"`)
    await press(trigger, 5)
    const picked = k.all('[role="option"]').find((el) => (el.textContent ?? '').trim().startsWith(option))
    assert.ok(picked, `"${option}" is on the list of "${label}"`)
    await press(picked, 5)
  }
  const dropEvent = (type: string) => {
    const event = new k.w.Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: { setData() {}, getData: () => '', effectAllowed: 'move', dropEffect: 'move' } })

    return event
  }
  /** Drags one element onto another the way a browser fires it: start, over, drop, end. */
  const drag = async (from: Element, to: Element) => {
    await k.act(async () => { from.dispatchEvent(dropEvent('dragstart')) })
    await k.act(async () => { to.dispatchEvent(dropEvent('dragover')) })
    await k.act(async () => { to.dispatchEvent(dropEvent('drop')) })
    await k.act(async () => { from.dispatchEvent(dropEvent('dragend')) })
  }
  /** The screen must never say a word the vocabulary forbids (CONTRACT section 1). */
  const assertVocabulary = () => assert.equal(forbiddenWordIn(text()), null, `a forbidden word is on the screen: ${forbiddenWordIn(text())}`)

  return { setValue, nameOf, buttons, button, buttonStarting, press, text, dialog, input, openMenu, menuItems, menuItem, choose, drag, assertVocabulary }
}

/** A fake browser with a signed-in person, the fake server, and a stand-in router that keeps the address. */
export async function mountWorld(world: World, search = '', pathname = '/platform-services/add-process') {
  const k = await kit()
  const router = await routerHarness(search, pathname)
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 1, user_id: world.me ?? ME }))
  // next/link reads `self` while it renders; the fake browser does not define it.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })
  const server = fakeServer(world)

  return { k, router, calls: server.calls, restore: server.restore, ...helpers(k) }
}

export { catalogFixture, detailFixture, summaryFixture }
