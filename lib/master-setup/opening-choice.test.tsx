import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit, w } from '../scaffolds/dom-test-kit'
import { openArea, textOf, type Opened } from './kit'
import { livePreviewFixture, OPENING_MODES } from './fake-client'
import { bannedIn, readableParts, sentencesOf } from './vocabulary'
import { COPY } from '../../components/domain/master-setup/copy'

/**
 * HOW PEOPLE START, on the turn-on step. The server offers two ways ("The days people have left now" and the new rules as if they had applied since the leave year began), says which
 * one to preselect, and gives each person's number for both. The screen shows the choice above the table, a column for each way, marks the column that will be used with the word
 * "Used" (not only by weight), and sends the chosen way on confirming. A server that offers no choice changes nothing on screen.
 */

const LEGACY = OPENING_MODES[0].label
const RULES = OPENING_MODES[1].label

const dialog = (e: Opened) => e.k.one('[role="dialog"]') as HTMLElement
const turnOnCalls = (e: Opened) => e.fake.callsTo('turnOn')

/** The column headings of the opening table that say they are the ones in use, as a person reads them. */
const usedHeadings = (e: Opened) => Array.from(dialog(e).querySelectorAll('table thead th[data-used="true"]')).map((th) => textOf(th))

/** What the used column holds, row by row. */
const usedValues = (e: Opened) => Array.from(dialog(e).querySelectorAll('table[aria-label="What people start with"] tbody td[data-used="true"]')).map((td) => textOf(td))

const policyDefault = { getLivePreview: async () => livePreviewFixture({ default_mode: 'policy' }) }

describe('the turn-on step: how should people start?', () => {
  afterEach(disposeAll)

  it('shows the two ways above the table, in the server’s words, with the server’s default chosen', async () => {
    const e = await openArea()
    await e.press('Turn on')

    const group = dialog(e).querySelector('fieldset') as HTMLElement
    assert.ok(group, 'a group of choices')
    assert.equal(textOf(dialog(e).querySelector(`#${group.getAttribute('aria-labelledby')}`)), 'How should people start?')
    assert.deepEqual(Array.from(group.querySelectorAll('label')).map(textOf), [LEGACY, RULES])
    assert.equal(e.radio(LEGACY, dialog(e)).checked, true, 'the days people have left now: the default of this fixture')
    assert.equal(e.radio(RULES, dialog(e)).checked, false)

    // above the table
    const table = dialog(e).querySelector('table') as HTMLElement
    assert.ok(group.compareDocumentPosition(table) & 4 /* DOCUMENT_POSITION_FOLLOWING */, 'the choice comes before the numbers')
    assert.match(textOf(dialog(e)), /It starts today\. Choose how people begin\./)
  })

  it('preselects whatever the server says is the default', async () => {
    const e = await openArea({ handlers: policyDefault })
    await e.press('Turn on')

    assert.equal(e.radio(RULES, dialog(e)).checked, true)
    assert.equal(e.radio(LEGACY, dialog(e)).checked, false)
    assert.deepEqual(usedHeadings(e), ['By the new rules Used'])
  })

  it('has a column for each way, and the one that will be used says so in a word', async () => {
    const e = await openArea()
    await e.press('Turn on')

    const heads = Array.from(dialog(e).querySelectorAll('table thead th')).map(textOf)
    assert.deepEqual(heads.slice(0, 4), ['Person', 'Leave', 'Left now Used', 'By the new rules'])
    assert.deepEqual(usedHeadings(e), ['Left now Used'])
    assert.deepEqual(usedValues(e), ['12', '9'])
    assert.equal((textOf(dialog(e).querySelector('table')).match(/\bUsed\b/g) ?? []).length, 1, 'the word is there once, on one column')
    assert.match(textOf(dialog(e)), /Priya Shah Casual leave 12 21 Ravi Menon ?Changes from 9 days to 11 days\. The new rule counts his joining month Casual leave 9 11/, 'both numbers are on every row, and the changed balance is said under its person')
  })

  it('moves the word “Used” to the other column when the other way is chosen, and back', async () => {
    const e = await openArea()
    await e.press('Turn on')

    await e.choosing(RULES, dialog(e))
    assert.equal(e.radio(RULES, dialog(e)).checked, true)
    assert.equal(e.radio(LEGACY, dialog(e)).checked, false)
    assert.deepEqual(usedHeadings(e), ['By the new rules Used'])
    assert.deepEqual(usedValues(e), ['21', '11'])
    assert.equal((textOf(dialog(e).querySelector('table')).match(/\bUsed\b/g) ?? []).length, 1)

    await e.choosing(LEGACY, dialog(e))
    assert.deepEqual(usedHeadings(e), ['Left now Used'])
    assert.deepEqual(usedValues(e), ['12', '9'])
  })

  it('sends the way that is chosen when it is confirmed, and nothing is sent before', async () => {
    const e = await openArea()
    await e.press('Turn on')
    await e.choosing(RULES, dialog(e))
    assert.equal(turnOnCalls(e).length, 0, 'choosing turns nothing on')

    await e.press('Turn on for 124 people', dialog(e))
    assert.deepEqual(turnOnCalls(e)[0].args, ['leave.policy', '2026-12-21', 'policy'])
    assert.match(e.text(), /Leave policy is on for 124 people from 21 Dec\./)
  })

  it('sends the server’s default when the person has not chosen, and the old way when they changed back', async () => {
    const preselected = await openArea({ handlers: policyDefault })
    await preselected.press('Turn on')
    await preselected.press('Turn on for 124 people', dialog(preselected))
    assert.deepEqual(turnOnCalls(preselected)[0].args, ['leave.policy', '2026-12-21', 'policy'])
    await disposeAll()

    const changed = await openArea({ handlers: policyDefault })
    await changed.press('Turn on')
    await changed.choosing(LEGACY, dialog(changed))
    await changed.press('Turn on for 124 people', dialog(changed))
    assert.deepEqual(turnOnCalls(changed)[0].args, ['leave.policy', '2026-12-21', 'legacy'])
  })

  it('shows no choice, and sends none, when the server offers none', async () => {
    const e = await openArea({ handlers: { getLivePreview: async () => livePreviewFixture({ modes: [], default_mode: null }) } })
    await e.press('Turn on')

    assert.equal(dialog(e).querySelector('fieldset'), null)
    assert.doesNotMatch(textOf(dialog(e)), /How should people start/)
    assert.match(textOf(dialog(e)), /It starts today\. People begin with the days they have left now\./)
    assert.deepEqual(Array.from(dialog(e).querySelectorAll('table thead th')).map(textOf).slice(0, 3), ['Person', 'Leave', 'Days left'])
    assert.deepEqual(usedHeadings(e), [])
    assert.doesNotMatch(textOf(dialog(e)), /\bUsed\b/)

    await e.press('Turn on for 124 people', dialog(e))
    assert.deepEqual(turnOnCalls(e)[0].args, ['leave.policy', '2026-12-21', undefined])
  })

  it('does not ask how to start while the server lists a reason why it cannot be turned on', async () => {
    const e = await openArea({ handlers: { getLivePreview: async () => livePreviewFixture({ ready: false, blockers: ['Two people have no joining date.'], opening: [] }) } })
    await e.press('Turn on')

    assert.match(textOf(dialog(e)), /Not ready to turn on Two people have no joining date\./)
    assert.equal(dialog(e).querySelector('fieldset'), null)
    assert.equal((e.named('Turn on for 124 people', dialog(e)) as HTMLButtonElement).disabled, true)
  })

  it('names every control and keeps to plain words: no “policy”, “engine”, “ledger”, “replay” or “accrual”, and no database word', async () => {
    const e = await openArea()
    await e.press('Turn on')
    await e.choosing(RULES, dialog(e))

    for (const part of readableParts(dialog(e))) {
      assert.deepEqual(bannedIn(part), [], part)
      assert.doesNotMatch(part, /\b[a-z]+(?:_[a-z]+)+\b/, `${part} has a database word`)
      assert.doesNotMatch(part, /\b(replay|replayed)\b/i, part)
    }

    // The words of this file are the ones that are new here; the server's labels carry the word "rules", never "policy".
    const own = sentencesOf(COPY)
    assert.ok(own.length > 150)
    // The four lines of the door in Leave Configuration name the screen they point to, and that screen is called "Leave policy": they are the only place the word is allowed.
    const doorWords = new Set<string>([COPY.leavePolicyTab, COPY.managedInPolicy, COPY.managedWhileOn, COPY.openLeavePolicy])
    for (const sentence of own) {
      if (doorWords.has(sentence)) continue
      assert.doesNotMatch(sentence, /\bpolic(y|ies)\b/i, `copy.ts says "policy": ${sentence}`)
      assert.doesNotMatch(sentence, /\b(replay|replayed|replays)\b/i, sentence)
    }
    assert.equal(COPY.openingChoiceTitle, 'How should people start?')
    assert.equal(COPY.openingLeftNow, 'Left now')
    assert.equal(COPY.openingByRules, 'By the new rules')
    assert.equal(COPY.openingUsed, 'Used')
  })
})

describe('the call that turns an area on', () => {
  afterEach(disposeAll)

  /** Runs `turnOn` of the real service against a fetch that answers `data`, and returns what was sent and what came back. */
  async function call(data: unknown, run: (turnOn: typeof import('../../services/platform/master-setup').turnOn) => Promise<unknown>) {
    await kit()
    w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token' }))
    const sent: Array<{ url: string; method: string | undefined; body: unknown }> = []
    const before = globalThis.fetch
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      sent.push({ url: String(url), method: init?.method, body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) })
      return new Response(JSON.stringify({ success: true, message: 'Turned on.', data }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }) as typeof fetch

    try {
      const { turnOn } = await import('../../services/platform/master-setup')
      const result = await run(turnOn)
      return { sent, result }
    } finally {
      globalThis.fetch = before
      w.localStorage.removeItem('userData')
    }
  }

  it('sends the day and the way people start, and gives back the way that was used', async () => {
    const { sent, result } = await call({ live: { live: true, from: '2026-12-21' }, opening_mode: 'policy' }, (turnOn) => turnOn('leave.policy', '2026-12-21', 'policy'))

    assert.equal(sent.length, 1)
    assert.match(sent[0].url, /\/platform\/master-setup\/areas\/leave\.policy\/turn-on$/)
    assert.equal(sent[0].method, 'POST')
    assert.deepEqual(sent[0].body, { from: '2026-12-21', opening: 'policy' })
    assert.deepEqual(result, { live: { live: true, from: '2026-12-21' }, opening_mode: 'policy' })
  })

  it('sends only the day when there is no choice to send', async () => {
    const { sent } = await call({ live: { live: true, from: '2026-12-21' }, opening_mode: null }, (turnOn) => turnOn('leave.policy', '2026-12-21'))

    assert.deepEqual(sent[0].body, { from: '2026-12-21' })
  })
})
