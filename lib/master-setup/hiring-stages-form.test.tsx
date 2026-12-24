import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, HiringStageKey, PolicyLevel, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Hiring stages", the seventh area, in a fake browser with a fake server shaped as the contract writes it (area key `talent.hiring_stages`, payload
 * `{labels: {applied: 'Applied', ...}}` where a step left out keeps its standard word, a preview with `labels` and `examples` and no leave types, errors under `labels.applied` to
 * `labels.rejected`). The screen is the one Leave policy and the other areas use; what is checked here is what is the area's own: the one group, the seven rows in their fixed order
 * with what each step means, the box for each word, what the server lists, the sentence next to a box, the worked examples, saving the standard words, and that nothing about leave
 * leaks in. The fake server works each example out from the words it is given: the screen itself never decides which step a status is in.
 */

const KEY = 'talent.hiring_stages'

const STAGES: readonly HiringStageKey[] = ['applied', 'screened', 'assessment', 'interview', 'offer', 'hired', 'rejected']
const STANDARD: Record<HiringStageKey, string> = { applied: 'Applied', screened: 'Screened', assessment: 'Assessment', interview: 'Interview', offer: 'Offer', hired: 'Hired', rejected: 'Rejected' }
const STANDARD_WORDS = STAGES.map((stage) => STANDARD[stage])

const MEANING: Record<HiringStageKey, string> = {
  applied: 'Someone has applied',
  screened: 'The application was looked at and is going on',
  assessment: 'A test is set or taken',
  interview: 'An interview is booked or done',
  offer: 'An offer has been made',
  hired: 'The person has been hired',
  rejected: 'The application was turned down',
}

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'text', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = STAGES.map((stage) => setting(`labels.${stage}`, { min: 1, max: 30, default: STANDARD[stage] }))

interface Rule {
  labels: Partial<Record<HiringStageKey, string>>
}

const rule = (labels: Rule['labels']): Rule => ({ labels })

const SAVED = rule({ screened: 'Reviewed', offer: 'Proposal' })
const NOTHING = rule({})

/** What each step is called under a rule, as the fake SERVER works it out: the typed word, else the standard one. The screen under test has no such function. */
function wordsOf(value: Rule): Record<HiringStageKey, string> {
  return Object.fromEntries(STAGES.map((stage) => [stage, value.labels[stage] ?? STANDARD[stage]])) as Record<HiringStageKey, string>
}

/** The step the fake SERVER puts a stored status in. The screen under test has no such table. */
const STATUS_STAGE: Record<string, HiringStageKey> = { 'Pending Review': 'applied', Shortlisted: 'screened', 'Interview Scheduled': 'interview', Hired: 'hired' }
const EXAMPLE_STATUSES = ['Shortlisted', 'Interview Scheduled', 'Hired']

function ruleSentences(value: Rule) {
  const renamed = STAGES.filter((stage) => value.labels[stage] !== undefined)

  if (renamed.length === 0) return [{ key: 'labels', label: 'Words', sentence: 'Every step has its standard word.', short: 'standard words' }]

  return renamed.map((stage) => ({ key: `labels.${stage}`, label: STANDARD[stage], sentence: `${STANDARD[stage]} is called ${value.labels[stage]}.`, short: String(value.labels[stage]) }))
}

function policyLevel(over: Partial<PolicyLevel> & Pick<PolicyLevel, 'scope_type' | 'scope_id' | 'applies_to'>, value: Rule): PolicyLevel {
  const base = levelFixture(over)

  return { ...base, in_force: base.in_force ? { ...base.in_force, payload: JSON.parse(JSON.stringify(value)), sentences: ruleSentences(value) } : null }
}

/** The area as the server reads it: a rule for everyone, or (null) nothing saved yet. */
function detailOf(value: Rule | null = SAVED, over: Partial<AreaDetail> = {}): AreaDetail {
  return detailFixture({
    key: KEY,
    module: 'talent',
    title: 'Hiring stages',
    purpose: 'The words recruiters and reports use for each step of hiring. The steps and their order are fixed.',
    scopes: ['organisation'],
    settings: SETTINGS,
    presets: [],
    live: null,
    levels: value ? [policyLevel({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

/** What the server sends for a payload: the sentences, the seven words, and where three stored statuses fall. */
function previewOf(request: PreviewRequest): PreviewResult {
  const value = request.payload as unknown as Rule
  const words = wordsOf(value)

  return {
    payload: request.payload,
    sentences: ruleSentences(value),
    person: {
      as_of: TODAY,
      typical: request.user_id === undefined,
      person: null,
      labels: words,
      examples: EXAMPLE_STATUSES.map((status) => ({ status, stage: STATUS_STAGE[status], label: words[STATUS_STAGE[status]] })),
    },
  } as unknown as PreviewResult
}

/** What the server refuses, in its own plain words and under the box it is about: a word of more than 30 characters, one with `<` or `>`, and one that two steps share. */
function problems(value: Rule): Record<string, string> {
  const errors: Record<string, string> = {}
  const seen = new Map<string, HiringStageKey>()

  for (const stage of STAGES) {
    const typed = value.labels[stage]
    const path = `labels.${stage}`

    if (typed !== undefined && typed.length > 30) errors[path] = 'Use at most 30 characters.'
    else if (typed !== undefined && /[<>]/.test(typed)) errors[path] = 'A word cannot have < or > in it.'

    const word = (typed ?? STANDARD[stage]).toLowerCase()
    const first = seen.get(word)

    if (first === undefined) seen.set(word, stage)
    else if (!errors[path]) errors[typed !== undefined ? path : `labels.${first}`] = 'Two stages cannot have the same word.'
  }

  return errors
}

/** The screen of this area, with a server that answers the preview the way this area's server does; a test replaces any answer. */
const open = (detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  openArea({
    ...more,
    detail,
    props: { areaKey: KEY, ...more.props },
    handlers: {
      previewPolicy: async (_key, body) => {
        const errors = problems(body.payload as unknown as Rule)
        if (Object.keys(errors).length > 0) throw refusal(errors)

        return previewOf(body)
      },
      ...more.handlers,
    },
  })

const box = (e: Opened, stage: HiringStageKey) => e.field(`labels.${stage}`) as HTMLInputElement
const boxes = (e: Opened) => Array.from(e.root().querySelectorAll('input[data-field^="labels."]')) as HTMLInputElement[]
const values = (e: Opened) => boxes(e).map((input) => input.value)
const typeWord = (e: Opened, stage: HiringStageKey, word: string) => e.typeDays(`labels.${stage}`, word)
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const dialog = (e: Opened) => e.k.one('[role="dialog"]')
const alertDialog = (e: Opened) => e.k.one('[role="alertdialog"]')

/** The "What this does" panel: the section that has that heading (the form's own group is a section too). */
function panel(e: Opened): HTMLElement {
  const heading = Array.from(e.root().querySelectorAll('h3')).find((h) => textOf(h) === 'What this does')
  assert.ok(heading, 'the panel has its heading')

  return heading.closest('section') as HTMLElement
}

const groups = (e: Opened) => Array.from(e.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does')
const sentChange = (e: Opened, index = 0) => saves(e)[index].args[1] as { payload: unknown; scope_type: string; scope_id: unknown; state: string; effective_from: string }
const rowOf = (input: HTMLElement) => input.closest('.grid') as HTMLElement
const orderedWords = (e: Opened) => Array.from(panel(e).querySelectorAll('ol li')).map(textOf)

describe('hiring stages: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and one group, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Hiring stages')
    assert.match(e.text(), /The words recruiters and reports use for each step of hiring\. The steps and their order are fixed\./)
    assert.deepEqual(groups(e), ['Words for each step'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'one group, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws seven rows in the fixed order, each with the step’s name, what it means in one plain line, and one box for the word', async () => {
    const e = await open()
    assert.deepEqual(boxes(e).map((input) => input.getAttribute('data-field')), STAGES.map((stage) => `labels.${stage}`), 'the order is fixed')
    assert.equal(e.k.all('input[data-field]').length, 7, 'one box for each step and nothing else')

    for (const stage of STAGES) {
      const text = textOf(rowOf(box(e, stage)))
      assert.ok(text.startsWith(`${STANDARD[stage]} ${MEANING[stage]}`), `${stage}: "${text}"`)
    }
  })

  it('shows the saved words in their boxes, and leaves the box of a step with no word of its own empty', async () => {
    const e = await open()
    assert.deepEqual(values(e), ['', 'Reviewed', '', '', 'Proposal', '', ''])
  })

  it('gives each box the standard word as its hint, a name that says which step it is for, and a box of 30 characters', async () => {
    const e = await open()
    assert.deepEqual(boxes(e).map((input) => input.getAttribute('placeholder')), STANDARD_WORDS)
    assert.deepEqual(boxes(e).map((input) => input.getAttribute('aria-label')), STANDARD_WORDS.map((word) => `Word for ${word}`))
    assert.deepEqual(boxes(e).map((input) => input.getAttribute('maxlength')), STAGES.map(() => '30'))
    assert.equal(box(e, 'applied').type, 'text')
  })

  it('says what a word may be, once, in a line under the group', async () => {
    const e = await open()
    assert.match(e.text(), /The steps and their order stay the same\. Give a step your own word, or leave its box empty to keep the standard word\. A word can have up to 30 characters, and no two steps can share one\./)
  })

  it('takes the length of a word from the server when it says so', async () => {
    const e = await open(detailOf(SAVED, { settings: STAGES.map((stage) => setting(`labels.${stage}`, { max: 20, default: STANDARD[stage] })) }))
    assert.match(e.text(), /up to 20 characters/)
    assert.deepEqual(boxes(e).map((input) => input.getAttribute('maxlength')), STAGES.map(() => '20'))
  })

  it('starts each box from the server’s own standard word when it lists another one', async () => {
    const own = STAGES.map((stage) => setting(`labels.${stage}`, { default: stage === 'screened' ? 'Reviewed first' : STANDARD[stage] }))
    const e = await open(detailOf(NOTHING, { settings: own }))
    assert.equal(box(e, 'screened').getAttribute('placeholder'), 'Reviewed first')
    assert.match(textOf(rowOf(box(e, 'screened'))), /^Reviewed first /)
    assert.equal(box(e, 'screened').getAttribute('aria-label'), 'Word for Reviewed first')
  })

  it('shows only what the server lists', async () => {
    const onlyTwo = await open(detailOf(SAVED, { settings: [SETTINGS[1], SETTINGS[4]] }))
    assert.deepEqual(groups(onlyTwo), ['Words for each step'])
    assert.deepEqual(onlyTwo.k.all('input[data-field]').map((input) => input.getAttribute('data-field')), ['labels.screened', 'labels.offer'])
    await typeWord(onlyTwo, 'screened', 'Checked')
    await onlyTwo.quiet(100)
    await onlyTwo.press('Save')
    assert.deepEqual(sentChange(onlyTwo).payload, { labels: { screened: 'Checked', offer: 'Proposal' } }, 'an unlisted step is not sent')
    await disposeAll()

    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
  })

  it('keeps a word as typed, spaces inside it included, and trims it only when it is sent', async () => {
    const e = await open()
    await typeWord(e, 'assessment', '  Phone screen ')
    assert.equal(box(e, 'assessment').value, '  Phone screen ', 'what is typed stays in the box')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule({ screened: 'Reviewed', assessment: 'Phone screen', offer: 'Proposal' }))
  })

  it('gives one step its word without touching the others', async () => {
    const e = await open()
    await typeWord(e, 'hired', 'Joined')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule({ screened: 'Reviewed', offer: 'Proposal', hired: 'Joined' }))
  })

  it('sends no word for an empty box: taking a word away goes back to the standard word, and counts as a change', async () => {
    const e = await open()
    assert.equal(e.save().disabled, true, 'nothing has changed yet')
    await typeWord(e, 'screened', '')
    await e.quiet(100)
    assert.equal(box(e, 'screened').value, '', 'the box may stay empty: it keeps the standard word')
    assert.equal(e.save().disabled, false, 'a word taken away is a change')
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule({ offer: 'Proposal' }))
  })

  it('does not call the same word typed again a change', async () => {
    const e = await open()
    await typeWord(e, 'screened', 'Reviewed')
    await e.quiet(100)
    assert.equal(e.save().disabled, true)
    assert.equal(e.dirty.at(-1) ?? false, false)
  })

  it('has the screen’s forty-pixel box on every step, and a name on each', async () => {
    const e = await open()
    assert.equal(boxes(e).length, 7)
    for (const input of boxes(e)) {
      assert.match(input.className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
      assert.ok(input.getAttribute('aria-label'), 'a name')
    }
  })

  it('reads the meaning of a step with its box, so a screen reader says both', async () => {
    const e = await open()
    const described = box(e, 'screened').getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /The application was looked at and is going on/)
  })

  it('lets a person who may only look see the words and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))
    for (const input of boxes(e)) assert.equal(input.disabled, true)
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('hiring stages: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s sentences, the seven words in order, and where three stored statuses fall', async () => {
    const e = await open()
    const text = textOf(panel(e))
    assert.match(text, /Screened is called Reviewed\./)
    assert.match(text, /Offer is called Proposal\./)
    assert.match(text, /The steps, in order/)
    assert.deepEqual(orderedWords(e), ['Applied', 'Reviewed', 'Assessment', 'Interview', 'Proposal', 'Hired', 'Rejected'])
    assert.match(text, /A candidate marked Shortlisted is in Reviewed\./)
    assert.match(text, /A candidate marked Interview Scheduled is in Interview\./)
    assert.match(text, /A candidate marked Hired is in Hired\./)
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, SAVED)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'a typical person: no one is named')
  })

  it('draws the words as a numbered list, so the order is said as well as shown', async () => {
    const e = await open()
    assert.equal(panel(e).querySelectorAll('ol').length, 1)
    assert.equal(panel(e).querySelectorAll('ol li').length, 7)
  })

  it('follows a change a moment after it is typed, and each example moves to the word the server says', async () => {
    const e = await open()
    await typeWord(e, 'hired', 'Joined')
    await e.quiet(150)
    const text = textOf(panel(e))
    assert.match(text, /A candidate marked Hired is in Joined\./, 'the server moved it')
    assert.doesNotMatch(text, /A candidate marked Hired is in Hired\./)
    assert.deepEqual(orderedWords(e), ['Applied', 'Reviewed', 'Assessment', 'Interview', 'Proposal', 'Joined', 'Rejected'])
    assert.deepEqual((e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest).payload, rule({ screened: 'Reviewed', offer: 'Proposal', hired: 'Joined' }), 'the server is asked about the words on screen')
  })

  it('never decides which step a status is in itself: what the server sent is shown as it was sent', async () => {
    // The server puts "Shortlisted" in "Whatever The Server Says" on purpose: that is what is read.
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person, examples: [{ status: 'Shortlisted', stage: 'offer', label: 'Whatever The Server Says' }, { sentence: 'Completed counts as Hired.' }] }

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /A candidate marked Shortlisted is in Whatever The Server Says\./)
    assert.match(text, /Completed counts as Hired\./, 'a sentence the server wrote whole is shown as it is')
  })

  it('offers no "Show for": the words are the same for everybody, so naming a person would change nothing', async () => {
    const e = await open()
    assert.equal(e.doc()!.querySelector('input[aria-label="Show for"], [aria-label="Show for"]'), null, 'no person picker in the panel')
    assert.ok(!/Show for/.test(textOf(panel(e))), 'no "Show for" label either')
    assert.match(textOf(panel(e)), /A candidate marked Shortlisted is in Reviewed\./, 'the examples are there for everyone')
  })

  it('asks nothing of the leave year: no "see the year" in the history', async () => {
    const e = await open()
    await e.press('History')
    assert.ok(dialog(e)!.querySelector('li[data-change]'), 'the history is there')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    const buttons = Array.from(dialog(e)!.querySelectorAll('button')).map(textOf)
    assert.ok(buttons.includes('Use this again'), 'and a change can still be brought back')
  })

  it('shows one line on a phone until the panel is opened, and then the words and examples', async () => {
    const e = await open(detailOf(), { phone: true })
    const toggle = e.named('Show what this does')!
    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: Screened is called Reviewed\./)
    await e.k.click(toggle)
    assert.match(textOf(panel(e)), /A candidate marked Shortlisted is in Reviewed\./)
    assert.deepEqual(orderedWords(e).length, 7)
  })

  it('draws nothing it was not given: an answer without words or examples shows the sentences alone', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person } as Record<string, unknown>
          delete person.examples
          delete person.labels

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /Screened is called Reviewed\./)
    assert.doesNotMatch(text, /The steps, in order|A candidate marked/)
    assert.equal(panel(e).querySelectorAll('ol').length, 0)
  })

  it('reads the words from the examples when the server sends no `labels`', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person, examples: STAGES.map((stage) => ({ stage, label: wordsOf(body.payload as unknown as Rule)[stage] })) } as Record<string, unknown>
          delete person.labels

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    assert.deepEqual(orderedWords(e), ['Applied', 'Reviewed', 'Assessment', 'Interview', 'Proposal', 'Hired', 'Rejected'])
  })
})

describe('hiring stages: errors next to the box', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the box it is about, as the word is typed, and keeps Save off', async () => {
    const e = await open()
    await typeWord(e, 'hired', 'Applied')
    await e.quiet(150)

    assert.match(textOf(rowOf(box(e, 'hired'))), /Two stages cannot have the same word\./)
    assert.equal(box(e, 'hired').getAttribute('aria-invalid'), 'true')
    const described = box(e, 'hired').getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Two stages cannot have the same word\./, 'read with the box')
    assert.equal(box(e, 'applied').getAttribute('aria-invalid'), null, 'and not under the other boxes')
    assert.doesNotMatch(textOf(rowOf(box(e, 'applied'))), /Two stages cannot/)
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await typeWord(e, 'hired', 'Joined')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Two stages cannot have the same word\./)
    assert.equal(box(e, 'hired').getAttribute('aria-invalid'), null)
    assert.equal(e.save().disabled, false)
  })

  it('says a word is too long in the server’s words, though the box would not let a person type that far', async () => {
    const e = await open()
    await typeWord(e, 'offer', 'A'.repeat(31))
    await e.quiet(150)
    assert.match(textOf(rowOf(box(e, 'offer'))), /Use at most 30 characters\./)
    assert.equal(box(e, 'offer').getAttribute('aria-invalid'), 'true')
    assert.equal(e.save().disabled, true)
  })

  it('says a word with a `<` or `>` in it cannot be used, under its box', async () => {
    const e = await open()
    await typeWord(e, 'assessment', 'Test <b>')
    await e.quiet(150)
    assert.match(textOf(rowOf(box(e, 'assessment'))), /A word cannot have < or > in it\./)
  })

  it('puts a sentence about the words as a whole under the first box', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ labels: 'Give each step a word of its own.' }) } } })
    await typeWord(e, 'hired', 'Joined')
    await e.quiet(100)
    await e.press('Save')

    assert.match(textOf(rowOf(box(e, 'applied'))), /Give each step a word of its own\./)
    assert.equal(box(e, 'applied').getAttribute('aria-invalid'), 'true')
    assert.equal(box(e, 'hired').getAttribute('aria-invalid'), null)
    assert.ok(e.doc().activeElement === box(e, 'applied'), 'focus goes to the first box of the words')
  })

  it('puts a refused save under the box, lists it above the form, and puts the cursor in the first box it names', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'labels.interview': 'Two stages cannot have the same word.', 'labels.hired': 'Use at most 30 characters.' }) } } })
    await typeWord(e, 'hired', 'Joined')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, rule({ screened: 'Reviewed', offer: 'Proposal', hired: 'Joined' }), 'it was sent, not stopped on the screen')
    assert.match(textOf(rowOf(box(e, 'interview'))), /Two stages cannot have the same word\./)
    assert.match(textOf(rowOf(box(e, 'hired'))), /Use at most 30 characters\./)
    assert.equal(box(e, 'interview').getAttribute('aria-invalid'), 'true')
    assert.ok(e.doc().activeElement === box(e, 'interview'), 'focus is on the first box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved Two stages cannot have the same word\. Use at most 30 characters\./)
    assert.equal(box(e, 'hired').value, 'Joined', 'what was typed is kept')
  })
})

describe('hiring stages: saving', () => {
  afterEach(disposeAll)

  it('saves the words as the area’s own rule, from today when asked, and says so', async () => {
    const e = await open()
    await typeWord(e, 'applied', 'New')
    await typeWord(e, 'rejected', 'Declined')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: rule({ applied: 'New', screened: 'Reviewed', offer: 'Proposal', rejected: 'Declined' }), effective_from: TODAY })
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.equal(box(e, 'applied').value, 'New', 'the form does not flip back to the old words')
    assert.equal(box(e, 'hired').value, '')
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await typeWord(e, 'applied', 'New')
    await e.quiet(100)
    const choice = bar(e).querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words and not leave’s', async () => {
    const e = await open()
    assert.match(textOf(bar(e)), /Only the words change\. No application moves\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation|Tasks already made|Ratings already given|Review cycles|Reminders already sent/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await typeWord(e, 'applied', 'New')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. Only the words change\. No application moves\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
  })

  it('lets an organisation keep the standard words as its own choice, which sends no word at all', async () => {
    const e = await open(detailOf(null))
    assert.match(e.text(), /Nothing is saved yet\. Until you save, the steps are called Applied, Screened, Assessment, Interview, Offer, Hired and Rejected\./)
    assert.deepEqual(values(e), ['', '', '', '', '', '', ''])
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    assert.equal(e.dirty.at(-1) ?? false, false)

    await e.press('Use these values')
    assert.equal(e.save().disabled, false, 'saying so is a choice')
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    assert.deepEqual(values(e), ['', '', '', '', '', '', ''], 'the standard words are not copied into the boxes')
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: NOTHING, effective_from: TODAY })
  })

  it('asks the server what the standard words do, so a first-time screen has examples', async () => {
    const e = await open(detailOf(null))
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, NOTHING)
    assert.match(textOf(panel(e)), /Every step has its standard word\./)
    assert.deepEqual(orderedWords(e), STANDARD_WORDS)
    assert.match(textOf(panel(e)), /A candidate marked Shortlisted is in Screened\./)
  })

  it('starts a first rule today, and typing a word is as good as saying "Use these values"', async () => {
    const e = await open(detailOf(null))
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today')
    await typeWord(e, 'offer', 'Proposal')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule({ offer: 'Proposal' }), 'only the word that was typed is sent')
  })

  it('does not offer "Use these values" to someone who may only look', async () => {
    const e = await open(detailOf(null, { can_edit: false }))
    assert.match(e.text(), /Nothing is saved yet/)
    assert.ok(e.named('Use these values') === null, 'no button to choose with')
  })

  it('reads a rule that comes back with no words as nothing typed, and with all seven as seven words', async () => {
    const none = await open(detailOf(NOTHING))
    assert.deepEqual(values(none), ['', '', '', '', '', '', ''])
    assert.doesNotMatch(none.text(), /Nothing is saved yet/, 'a saved rule is not a starting form')
    await disposeAll()

    const all = await open(detailOf(rule(Object.fromEntries(STAGES.map((stage) => [stage, `${STANDARD[stage]} step`])) as Rule['labels'])))
    assert.deepEqual(values(all), STANDARD_WORDS.map((word) => `${word} step`))
  })

  it('brings an earlier change back into the form from the history, words and all, and does not save it by itself', async () => {
    const entry = (version: number, value: Rule, day: string, by: string) => ({
      version,
      effective_from: day,
      state: 'set' as const,
      payload: JSON.parse(JSON.stringify(value)) as Record<string, unknown>,
      note: null,
      by,
      created_at: `${day} 09:30:00`,
      sentences: ruleSentences(value),
    })
    const older = rule({ applied: 'New', hired: 'Joined' })
    const e = await open(detailOf(), { handlers: { getHistory: async () => [entry(2, SAVED, '2026-12-12', 'Anita'), entry(1, older, '2026-03-20', 'Ravi')] } })
    await e.press('History')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    await e.press('Use the rules from 20 Mar again', dialog(e)!)
    await e.quiet()
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.deepEqual(values(e), ['New', '', '', '', '', 'Joined', ''])
    assert.equal(e.save().disabled, false, 'and it can be saved as a new change')
  })
})

describe('hiring stages: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Talent area, with a chip that narrows the list to it', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'talent', title: 'Hiring stages', purpose: 'The words recruiters and reports use for each step of hiring. The steps and their order are fixed.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Talent'), `chips: ${chips.join(', ')}`)

    await e.press('Talent')
    assert.match(e.text(), /Hiring stages/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Hiring stages')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()
    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('hiring stages: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|labels\.|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

  function check(e: Opened, where: string) {
    const parts = readableParts(e.doc().body)
    assert.ok(parts.join(' ').length > 40, `${where}: there is something to read`)

    for (const part of parts) {
      assert.deepEqual(bannedIn(part), [], `${where}: "${part.slice(0, 120)}"`)
      assert.doesNotMatch(part, DATABASE_WORDS, `${where}: "${part.slice(0, 120)}" has a database word`)
    }
  }

  it('holds none of the maker’s vocabulary in any state a person can reach', async () => {
    check(await open(), 'saved words')
    await disposeAll()
    check(await open(detailOf(null)), 'nothing saved yet')
    await disposeAll()
    check(await open(detailOf(rule(Object.fromEntries(STAGES.map((stage) => [stage, `${STANDARD[stage]} step`])) as Rule['labels']))), 'seven words')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'labels.hired': 'Two stages cannot have the same word.' }) } } })
    await typeWord(refused, 'hired', 'Applied')
    await refused.quiet(100)
    check(refused, 'a word two steps share')
    await disposeAll()

    const history = await open()
    await history.press('History')
    check(history, 'the history')
  })

  it('names every control: the seven boxes, the button, the choice of day, the two buttons of the bar', async () => {
    const e = await open(detailOf(null))
    const doc = e.doc() as Document
    const controls = Array.from(doc.body.querySelectorAll('button, input, select, a')) as HTMLElement[]
    assert.ok(controls.length >= 10, 'there are controls to check')
    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      const label = control.getAttribute('aria-label') ?? textOf(control)
      assert.ok(label.trim() !== '', `a ${control.tagName.toLowerCase()} has no name: ${control.outerHTML.slice(0, 90)}`)
    }
  })
})
