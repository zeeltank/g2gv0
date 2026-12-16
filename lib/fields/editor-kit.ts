/**
 * Field settings tests: the editor in a fake browser with a fake server, and the few ways a test reaches into it. Shared by the editor's test files.
 *
 * A test file imports `../scaffolds/dom-test-kit` FIRST (it installs the fake browser), then this one.
 */

import assert from 'node:assert/strict'
import { kit } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from './dom-helpers'
import { catalogueFixture, createFakeFieldsClient } from './fake-client'
import type { Catalogue, FieldRow } from './types'

export interface OpenOptions {
  catalogue?: Partial<Catalogue>
  rows?: Array<FieldRow & { entity?: string }>
  props?: Record<string, unknown>
}

export async function open(options: OpenOptions = {}) {
  const k = await kit()
  const client = createFakeFieldsClient({ catalogue: catalogueFixture(options.catalogue), rows: options.rows })
  const { FieldsEditor } = await import('../../components/domain/fields/editor/fields-editor')
  const render = (props: Record<string, unknown> = {}) => k.render(k.h('div', { 'data-test-root': true }, k.h(FieldsEditor, { client, ...options.props, ...props })))
  await render()
  await settle(k, 6)

  const root = () => k.one('[data-test-root]') as HTMLElement
  const dialogs = () => k.all('[role="dialog"]')
  const dialog = () => dialogs()[0] ?? null
  const alert = () => k.one('[role="alertdialog"]')

  const must = <T,>(value: T | null | undefined, what: string): T => {
    assert.ok(value, `could not find ${what}`)
    return value as T
  }

  /** A button, link or tab by its name: its aria-label, else its text. */
  const named = (name: string, scope: ParentNode = k.w.document) =>
    (Array.from(scope.querySelectorAll('button, a, [role="tab"]')) as HTMLElement[]).find((element) => (element.getAttribute('aria-label') ?? textOf(element)) === name) ?? null

  const press = async (name: string, scope?: ParentNode) => {
    await k.click(must(named(name, scope), `the button "${name}"`))
    await settle(k, 6)
  }

  /** The control a visible label in `scope` is tied to. */
  const labelled = (text: string, scope: ParentNode = k.w.document) => {
    const label = (Array.from(scope.querySelectorAll('label')) as HTMLElement[]).find((candidate) => textOf(candidate).replace(/\*$/, '').trim() === text)
    const id = must(label, `the label "${text}"`).getAttribute('for')
    return must(scope.querySelector(`[id="${id}"]`), `the control of "${text}"`) as HTMLElement
  }

  const nameBox = () => must(dialog()?.querySelector('input[maxlength="50"]'), 'the Name box') as HTMLInputElement
  const type = async (text: string) => {
    await typeInto(k, nameBox(), text)
    await settle(k, 2)
  }
  const tile = (title: string) =>
    must(Array.from(dialog()?.querySelectorAll('fieldset label') ?? []).find((label) => textOf(label).startsWith(title)), `the "${title}" tile`).querySelector('input') as HTMLInputElement
  const pickType = async (title: string) => {
    await k.click(tile(title))
    await settle(k, 3)
  }
  /** The line in the panel that says what happened. */
  const saidInPanel = () => dialog()?.querySelector('[role="status"]') as HTMLElement | null
  /** The line on the page that says what happened. */
  const saidOnPage = () => root().querySelector('p[role="status"][tabindex="-1"]') as HTMLElement | null

  return { k, client, root, dialog, dialogs, alert, named, must, press, labelled, nameBox, type, tile, pickType, saidInPanel, saidOnPage, render }
}

export type Editor = Awaited<ReturnType<typeof open>>

/** The names of the fields in the rows of a section, top to bottom. */
export const rowsOf = (e: Editor, section: string) =>
  Array.from(e.root().querySelectorAll(`ol[aria-label="Your fields in ${section}"] > li > button:first-child`)).map((button) => textOf(button.querySelector('span > span')))

/** The row of a field, by its name. */
export const rowOf = (e: Editor, name: string) =>
  e.must(Array.from(e.root().querySelectorAll('li')).find((item) => textOf(item.querySelector(':scope > button span span')) === name), `the row "${name}"`) as HTMLElement

/** Opens a field in the panel by clicking its name. */
export async function openRow(e: Editor, name: string) {
  await e.k.click(e.must(rowOf(e, name).querySelector(':scope > button'), `the name of "${name}"`) as HTMLElement)
  await settle(e.k, 6)
}

export { catalogueFixture }
