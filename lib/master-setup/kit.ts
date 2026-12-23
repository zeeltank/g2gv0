/**
 * Master setup tests: the console in a fake browser with a fake server, and the few ways a test reaches into it. Shared by the test files of this folder.
 *
 * A test file imports `../scaffolds/dom-test-kit` FIRST (it installs the fake browser), then this one.
 */

import assert from 'node:assert/strict'
import { kit } from '../scaffolds/dom-test-kit'
import { choose, settle, textOf, typeInto } from '../fields/dom-helpers'
import { createFakeClient, detailFixture, type FakeClient } from './fake-client'
import type { AreaDetail } from '@/types/master-setup'

export { choose, settle, textOf, typeInto }

export type Kit = Awaited<ReturnType<typeof kit>>

export interface OpenOptions {
  detail?: AreaDetail
  handlers?: Parameters<typeof createFakeClient>[0]
  props?: Record<string, unknown>
  /** A phone-width screen. */
  phone?: boolean
}

/** next/link reads `self` (the window) when it schedules a prefetch; the fake browser publishes `window` only. */
function publishSelf(k: Kit) {
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })
}

export function must<T>(value: T | null | undefined, what: string): T {
  assert.ok(value, `could not find ${what}`)
  return value as T
}

/** The area screen of leave policy, with a short wait before the server is asked what a change does. */
export async function openArea(options: OpenOptions = {}) {
  const k = await kit()
  publishSelf(k)
  const detail = options.detail ?? detailFixture()
  const fake: FakeClient = createFakeClient({ getArea: async () => detail, ...options.handlers })

  // The fake window is shared by every test of a file, so the width is set every time: a phone test must not leave the next one on a phone.
  const media = (query: string) => ({ matches: Boolean(options.phone) && query.includes('max-width: 639px'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
  k.w.matchMedia = media
  ;(globalThis as unknown as { matchMedia: unknown }).matchMedia = media

  const { MasterSetupConsole } = await import('../../components/domain/master-setup/master-setup-console')
  const dirty: boolean[] = []
  const opened: Array<string | null> = []

  await k.render(
    k.h(
      'div',
      { 'data-test-root': true },
      k.h(MasterSetupConsole, {
        client: fake.client,
        areaKey: 'leave.policy',
        previewDelayMs: 20,
        onDirtyChange: (value: boolean) => dirty.push(value),
        onOpenArea: (key: string | null) => opened.push(key),
        ...options.props,
      }),
    ),
  )
  await settle(k, 8, 12)

  return helpers(k, fake, dirty, opened)
}

/** The list of areas. */
export async function openList(handlers: OpenOptions['handlers'] = {}, props: Record<string, unknown> = {}) {
  const k = await kit()
  publishSelf(k)
  const fake = createFakeClient(handlers)
  const { MasterSetupConsole } = await import('../../components/domain/master-setup/master-setup-console')
  const opened: Array<string | null> = []

  await k.render(k.h('div', { 'data-test-root': true }, k.h(MasterSetupConsole, { client: fake.client, onOpenArea: (key: string | null) => opened.push(key), ...props })))
  await settle(k, 8, 12)

  return helpers(k, fake, [], opened)
}

function helpers(k: Kit, fake: FakeClient, dirty: boolean[], opened: Array<string | null>) {
  const root = () => must(k.one('[data-test-root]'), 'the test root')
  const text = () => textOf(root())
  const doc = () => k.w.document as Document

  /** A button, link or tab by its name: its aria-label, else its text. */
  const named = (name: string, scope: ParentNode = doc()) =>
    (Array.from(scope.querySelectorAll('button, a, [role="tab"]')) as HTMLElement[]).find((element) => (element.getAttribute('aria-label') ?? textOf(element)) === name) ?? null

  const press = async (name: string, scope?: ParentNode) => {
    await k.click(must(named(name, scope), `the button "${name}"`))
    await settle(k, 6, 12)
  }

  /** The control that carries a field's path. */
  const field = (path: string, scope: ParentNode = doc()) =>
    must(Array.from(scope.querySelectorAll('[data-field]')).find((element) => element.getAttribute('data-field') === path) as HTMLElement | undefined, `the field ${path}`)

  /** A control by its accessible name (aria-label). */
  const labelled = (label: string, scope: ParentNode = doc()) =>
    must((Array.from(scope.querySelectorAll('[aria-label]')) as HTMLElement[]).find((element) => element.getAttribute('aria-label') === label), `the control "${label}"`)

  /** The radio of a segmented choice by the visible word on it. */
  const radio = (word: string, scope: ParentNode = doc()) => {
    const label = (Array.from(scope.querySelectorAll('label')) as HTMLElement[]).find((candidate) => textOf(candidate) === word && candidate.querySelector('input[type="radio"]'))
    return must(label?.querySelector('input'), `the choice "${word}"`) as HTMLInputElement
  }

  const choosing = async (word: string, scope?: ParentNode) => {
    await k.click(radio(word, scope))
    await settle(k, 4, 12)
  }

  const typeDays = async (path: string, value: string) => {
    await typeInto(k, field(path), value)
    await settle(k, 2, 5)
  }

  /** Lets the debounce, the answer and the next render finish. */
  const quiet = (ms = 80) => settle(k, 4, ms / 4)

  const save = () => must(named('Save'), 'the Save button') as HTMLButtonElement

  return { k, fake, dirty, opened, root, text, doc, named, press, field, labelled, radio, choosing, typeDays, quiet, save }
}

export type Opened = Awaited<ReturnType<typeof openArea>>
