import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * The gate in front of the three screens that show everybody's records (QF24, 5 Dec 2026; gap GAP9): the Dashboard, the assessment campaigns and the certification register.
 *
 * What these pin down is the point of the gate: for a person the server refuses, the screen must NOT mount at all, because a screen that mounts fires its requests on the way in and
 * every one of them comes back 403 - the page then looks broken. So the test counts how many times a probe child mounted, not only what is on the page.
 */

afterEach(disposeAll)

type Own = { label: string; holds: string; onOpen: (() => void) | null }

async function mount(allowed: boolean | null, own: Partial<Own> = {}, screen = 'The Dashboard') {
  const k = await kit()
  const { RecordReadersOnly } = await import('../../components/domain/competency/record-readers-only')
  const opened = { n: 0 }
  const probe = { mounts: 0 }
  function Probe() {
    k.React.useEffect(() => { probe.mounts++ }, [])
    return k.h('div', { 'data-testid': 'the-screen' }, 'everybody\'s records')
  }
  const element = (a: boolean | null) => k.h(
    RecordReadersOnly,
    { allowed: a, screen, own: { label: 'My Capability', holds: 'your own capability', onOpen: () => { opened.n++ }, ...own } },
    k.h(Probe),
  )
  await k.render(element(allowed))
  return { k, opened, probe, rerender: (a: boolean | null) => k.render(element(a)) }
}

const gate = (k: Awaited<ReturnType<typeof kit>>) => k.one('[data-testid="record-readers-only"]')

describe('record readers gate - a person the server answers', () => {
  it('shows the screen and no refusal', async () => {
    const { k, probe } = await mount(true)
    assert.ok(k.one('[data-testid="the-screen"]'), 'the screen is on the page')
    assert.equal(gate(k), null)
    assert.equal(probe.mounts, 1)
  })
})

describe('record readers gate - a person the server refuses', () => {
  it('never mounts the screen, so none of its requests are fired', async () => {
    const { k, probe } = await mount(false)
    assert.equal(probe.mounts, 0, 'the screen was mounted, so its requests would have been fired and refused')
    assert.equal(k.one('[data-testid="the-screen"]'), null)
  })

  it('says which screen it is, who it is for, and where their own is', async () => {
    const { k } = await mount(false)
    const text = (gate(k)?.textContent ?? '').replace(/\s+/g, ' ')
    assert.match(text, /The Dashboard is for HR and managers/)
    assert.match(text, /shows other people's records/)
    assert.match(text, /HR, managers, executives and auditors/)
    assert.match(text, /Find your own capability on My Capability/)
  })

  it('names the screen it guards, so the same gate reads right on the other two', async () => {
    const { k } = await mount(false, { label: 'My Certifications', holds: 'your own certifications' }, 'The certification register')
    const text = (gate(k)?.textContent ?? '').replace(/\s+/g, ' ')
    assert.match(text, /The certification register is for HR and managers/)
    assert.match(text, /Find your own certifications on My Certifications/)
  })

  it('offers one button to their own screen, and it opens it once', async () => {
    const { k, opened } = await mount(false)
    const buttons = k.all('button')
    assert.equal(buttons.length, 1)
    assert.equal(buttons[0].textContent?.trim(), 'Open My Capability')
    await k.click(buttons[0])
    assert.equal(opened.n, 1)
  })

  it('offers no button when their profile cannot open their own screen, and says to ask', async () => {
    const { k } = await mount(false, { onOpen: null })
    assert.equal(k.all('button').length, 0)
    const text = (gate(k)?.textContent ?? '').replace(/\s+/g, ' ')
    assert.match(text, /Ask an administrator for access to My Capability/)
    assert.doesNotMatch(text, /Find your own capability/)
  })

  it('uses no exclamation mark and no full stop after the headline', async () => {
    const { k } = await mount(false)
    const text = gate(k)?.textContent ?? ''
    assert.doesNotMatch(text, /!/)
    const title = gate(k)?.querySelector('h3')?.textContent ?? ''
    assert.ok(title.length > 0)
    assert.doesNotMatch(title, /\.$/)
  })
})

describe('record readers gate - before the session is known', () => {
  it('shows nothing and mounts nothing', async () => {
    const { k, probe } = await mount(null)
    assert.equal(probe.mounts, 0)
    assert.equal(gate(k), null)
    assert.equal(k.one('[data-testid="the-screen"]'), null)
  })

  it('a person who turns out to be refused never sees the screen mount, not even for a moment', async () => {
    const { k, probe, rerender } = await mount(null)
    await rerender(false)
    assert.equal(probe.mounts, 0)
    assert.ok(gate(k))
  })

  it('a person who turns out to be allowed gets the screen once', async () => {
    const { k, probe, rerender } = await mount(null)
    await rerender(true)
    assert.equal(probe.mounts, 1)
    assert.ok(k.one('[data-testid="the-screen"]'))
    assert.equal(gate(k), null)
  })
})
