import assert from 'node:assert/strict'
import Module from 'node:module'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import type { AutomationBuilderProps } from '../../components/domain/automation/builder/AutomationBuilder'
import { registryFixture } from './builder/test-fixtures'
import { automationRow } from './fixtures'
import { realServer } from './real-server'
import { mountWorld, type World } from './screen-kit'

/**
 * The hand-off to the builder. The builder is the other track's component and these screens may use it for ONE thing: opening it. So this file puts a stand-in in its place (in
 * the module cache, before the screens are loaded, so the real file is never read: it may be half-written while its author works) and checks exactly what the screens give it
 * and what they do with what it gives back.
 */

interface Seen {
  props: AutomationBuilderProps
}

const seen: Seen[] = []
let mounts = 0

/** Replaces the builder module with a stand-in that records its props and draws a marker. Must run before anything imports the screens. */
function standIn(createElement: (type: string, props: Record<string, unknown>, ...children: unknown[]) => unknown, useEffect: (effect: () => void, deps: unknown[]) => void) {
  const path = require.resolve('../../components/domain/automation/builder/AutomationBuilder')
  const stub = new Module(path)
  stub.filename = path
  stub.loaded = true
  stub.exports = {
    AutomationBuilder: (props: AutomationBuilderProps) => {
      seen.push({ props })
      useEffect(() => { mounts += 1 }, [])

      return props.open ? createElement('div', { 'data-builder': props.automationId === null ? 'new' : String(props.automationId) }, 'The builder') : null
    },
  }
  require.cache[path] = stub
}

async function open(world: World, tab: 'tab' | 'panel', options: { moduleKey?: 'lms' | null; panel?: { module: string; allowedScopes?: Array<'department' | 'role' | 'personal' | 'team' | 'tenant'> } } = {}) {
  const m = await mountWorld(realServer(world))
  seen.length = 0
  mounts = 0
  const React = m.k.React as unknown as { createElement: (type: string, props: Record<string, unknown>, ...children: unknown[]) => unknown; useEffect: (effect: () => void, deps: unknown[]) => void }
  standIn(React.createElement, React.useEffect)

  if (tab === 'tab') {
    const { WorkflowsTab } = await import('../../app/platform-services/workflow/engine/WorkflowsTab')
    await m.k.render(m.router.wrap(m.k.h(WorkflowsTab, { moduleKey: options.moduleKey ?? null })))
  } else {
    const { AutomationsPanel } = await import('../../components/domain/automation/panel/AutomationsPanel')
    await m.k.render(m.k.h(AutomationsPanel, options.panel))
  }
  for (let i = 0; i < 3; i += 1) await m.k.tick(30)

  return m
}

const latest = () => seen[seen.length - 1]?.props
const builder = (m: Awaited<ReturnType<typeof open>>) => m.k.one('[data-builder]')
/** The reads of the LIST. The three one-row reads that fill the summary row (`limit=1`) are not list reads. */
const lists = (m: Awaited<ReturnType<typeof open>>) => m.calls.filter((c) => c.method === 'GET' && c.path === '/automations' && c.query.get('limit') !== '1')
const WORKFLOWS = [automationRow({ id: 1 }), automationRow({ id: 2, name: 'Birthday notice' })]

describe('the hand-off to the builder', () => {
  afterEach(async () => { await disposeAll() })

  it('does not draw the builder until it is asked for', async () => {
    const m = await open({ automations: WORKFLOWS }, 'tab')
    assert.equal(builder(m), null)
    assert.equal(mounts, 0)
  })

  it('opens it for a NEW workflow from the one primary button, on the central view, with nothing decided for it', async () => {
    const m = await open({ automations: WORKFLOWS }, 'tab')
    await m.press(m.buttons().filter((b) => (b.textContent ?? '').trim() === 'New workflow')[0])
    assert.ok(builder(m))
    assert.equal(latest()!.open, true)
    assert.equal(latest()!.automationId, null)
    assert.equal(latest()!.defaults, undefined, 'the builder itself shows the starting choices')
    assert.equal(latest()!.template, undefined)
  })

  it('gives a module\'s screen\'s module as the default, and only that', async () => {
    const m = await open({ automations: WORKFLOWS }, 'tab', { moduleKey: 'lms' })
    await m.press(m.button('New workflow'))
    assert.deepEqual(latest()!.defaults, { module: 'lms' })
    assert.equal(latest()!.allowedScopes, undefined)
  })

  it('gives the panel\'s module and the scopes the host allows', async () => {
    const m = await open({ automations: WORKFLOWS }, 'panel', { panel: { module: 'competency', allowedScopes: ['department', 'role'] } })
    await m.press(m.button('New workflow'))
    assert.deepEqual(latest()!.defaults, { module: 'competency' })
    assert.deepEqual(latest()!.allowedScopes, ['department', 'role'])
  })

  it('opens it for EDIT with the workflow\'s id, from the row\'s menu', async () => {
    const m = await open({ automations: WORKFLOWS }, 'tab')
    await m.openMenu('More actions for Birthday notice')
    await m.k.click(m.menuItem('Edit')!)
    await m.k.tick(30)
    assert.equal(latest()!.automationId, 2)
    assert.equal(builder(m)!.getAttribute('data-builder'), '2')
  })

  it('opens it for EDIT from the drawer, and closes the drawer so only one is on the screen', async () => {
    const m = await open({ automations: WORKFLOWS }, 'tab')
    await m.press(m.k.all('li[data-automation="1"] button')[0])
    assert.ok(m.dialog())
    await m.press(m.button('Edit', m.dialog()!))
    assert.equal(latest()!.automationId, 1)
    assert.equal(m.dialog(), null, 'the workflow\'s drawer is gone')
    assert.ok(builder(m))
  })

  it('closes it without reading the list again when it is closed without saving', async () => {
    const m = await open({ automations: WORKFLOWS }, 'tab')
    await m.press(m.button('New workflow'))
    const before = lists(m).length
    await m.k.act(async () => { latest()!.onClose() })
    await m.k.tick(30)
    assert.equal(builder(m), null)
    assert.equal(lists(m).length, before)
    assert.ok(!m.text().includes('Saved'))
  })

  it('closes it, says so, and reads the list again when it saved', async () => {
    const m = await open({ automations: WORKFLOWS }, 'tab')
    await m.press(m.button('New workflow'))
    const before = lists(m).length
    await m.k.act(async () => { latest()!.onSaved({ id: 9, activated: false }) })
    await m.k.tick(30)
    assert.equal(builder(m), null)
    assert.ok(m.text().includes('Saved.'))
    assert.notEqual((m.k.w.document.activeElement as HTMLElement | null)?.getAttribute('role'), 'status', 'the sentence does not take the focus: it goes back to where the person was')
    assert.equal(lists(m).length, before + 1)
  })

  it('puts the focus on the sentence when a workflow made with "Change it first" is saved: the card that opened the builder goes with the empty list', async () => {
    const m = await open({ automations: [], registry: registryFixture() }, 'tab')
    await m.press(m.button('Change it first: Welcome a new joiner'))
    assert.ok(latest()!.template, 'the builder was given the ready-made workflow')
    await m.k.act(async () => { latest()!.onSaved({ id: 9, activated: false }) })
    await m.k.tick(30)
    const said = m.k.w.document.activeElement as HTMLElement | null
    assert.equal(said?.getAttribute('role'), 'status')
    assert.ok((said?.textContent ?? '').includes('Saved.'), said?.textContent ?? '')
  })

  it('says it was switched on when the builder says it was', async () => {
    const m = await open({ automations: WORKFLOWS }, 'tab')
    await m.press(m.button('New workflow'))
    await m.k.act(async () => { latest()!.onSaved({ id: 9, activated: true }) })
    await m.k.tick(30)
    assert.ok(m.text().includes('Saved, and switched on.'))
  })

  it('makes a fresh builder every time, so nothing typed into the last one is still there', async () => {
    const m = await open({ automations: WORKFLOWS }, 'tab')
    await m.press(m.button('New workflow'))
    await m.k.act(async () => { latest()!.onClose() })
    await m.press(m.button('New workflow'))
    assert.equal(mounts, 2)
  })
})
