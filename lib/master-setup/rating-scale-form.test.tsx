import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, typeInto, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Performance rating scale", the fifth area, in a fake browser with a fake server shaped as the contract writes it (area key `performance.rating_scale`, payload
 * `{default_points: n}`, a preview with `points` and `examples: [{rating, label}]` and no leave types). The screen is the one Leave policy and the other areas use; what is checked
 * here is what is the area's own: the one group and the one box, what the server lists, the sentence next to the box, the worked examples, saving the starting number, and that
 * nothing about leave leaks in. The fake server words each example from the number of points it is given: the screen itself never turns a rating into a word.
 */

const KEY = 'performance.rating_scale'

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'number', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [setting('default_points', { min: 3, max: 10, default: 5 })]

interface Rule {
  default_points: number
}

const rule = (points: number): Rule => ({ default_points: points })

const SAVED = rule(7)
const TODAYS = rule(5)

const word = (count: number, one: string, many: string) => (count === 1 ? one : many)

function ruleSentences(value: Rule) {
  return [
    { key: 'default_points', label: 'Rating scale', sentence: `A new review cycle is rated on ${value.default_points} ${word(value.default_points, 'point', 'points')}.`, short: String(value.default_points) },
    { key: 'each_cycle', label: 'Each cycle', sentence: 'Each cycle can still choose its own.', short: 'its own' },
  ]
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
    title: 'Performance rating scale',
    purpose: 'How many points a new review cycle is rated on.',
    scopes: ['organisation'],
    settings: SETTINGS,
    presets: [],
    live: null,
    levels: value ? [policyLevel({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

const FIVE_WORDS = ['Below Expectations', 'Needs Improvement', 'Meets', 'Exceeds', 'Outstanding']

/** The word of a rating, as the fake SERVER works it out from the number of points it is given. The screen under test has no such function. */
function ratingWord(rating: number, points: number): string {
  return FIVE_WORDS[Math.max(1, Math.min(5, Math.ceil((rating / points) * 5))) - 1]
}

/** What the server sends for a payload: the sentences, the number of points, and a word for the middle and the top rating. */
function previewOf(request: PreviewRequest): PreviewResult {
  const value = request.payload as unknown as Rule
  const middle = value.default_points / 2

  return {
    payload: request.payload,
    sentences: ruleSentences(value),
    person: {
      as_of: TODAY,
      typical: request.user_id === undefined,
      person: null,
      points: value.default_points,
      examples: [middle, value.default_points].map((rating) => ({ rating, label: ratingWord(rating, value.default_points) })),
    },
  } as unknown as PreviewResult
}

/** The screen of this area, with a server that answers the preview the way this area's server does; a test replaces any answer. */
const open = (detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  openArea({ ...more, detail, props: { areaKey: KEY, ...more.props }, handlers: { previewPolicy: async (_key, body) => previewOf(body), ...more.handlers } })

const points = (e: Opened) => e.field('default_points') as HTMLInputElement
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
const rowOf = (box: HTMLElement) => box.closest('.grid') as HTMLElement

describe('performance rating scale: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and one group, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Performance rating scale')
    assert.match(e.text(), /How many points a new review cycle is rated on\./)
    assert.deepEqual(groups(e), ['Rating scale'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'one group, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws one number box with the rule’s number, its name and its unit, and says what is allowed', async () => {
    const e = await open()
    const boxes = e.k.all('input[data-field]') as HTMLInputElement[]
    assert.equal(boxes.length, 1, 'one box and nothing else')
    assert.equal(points(e).value, '7')
    assert.equal(points(e).getAttribute('aria-label'), 'Points on a new review cycle\'s rating scale')
    assert.match(textOf(rowOf(points(e))), /^Points on a new review cycle's rating scale/)
    assert.equal(textOf(points(e).parentElement), 'points', 'the unit is beside the box')
    assert.match(e.text(), /Use a whole number from 3 to 10\. Each review cycle can still choose its own\./)
  })

  it('says "point" for one and "points" for the rest', async () => {
    const one = await open(detailOf(rule(1)))
    assert.equal(textOf(points(one).parentElement), 'point')
    await disposeAll()

    const many = await open()
    assert.equal(textOf(points(many).parentElement), 'points')
  })

  it('takes the fewest and most points from what the server lists', async () => {
    const e = await open(detailOf(SAVED, { settings: [setting('default_points', { min: 4, max: 9, default: 6 })] }))
    assert.match(e.text(), /Use a whole number from 4 to 9\./)
  })

  it('shows only what the server lists', async () => {
    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
  })

  it('keeps the number as typed and takes nothing that is not a whole number', async () => {
    const e = await open()
    await typeInto(e.k, points(e), '9')
    assert.equal(points(e).value, '9')
    await typeInto(e.k, points(e), '8.5')
    assert.equal(points(e).value, '9', 'half a point is not a scale')
    await typeInto(e.k, points(e), 'abc')
    assert.equal(points(e).value, '9')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(9))
  })

  it('does not let the box be left empty: it shows the rule’s number again when it loses focus, and nothing has changed', async () => {
    const e = await open()
    await e.typeDays('default_points', '')
    await e.quiet(100)
    assert.equal(points(e).value, '', 'the box may be empty while the person types')
    assert.equal(e.save().disabled, true, 'an empty box is not a change')

    await e.k.act(async () => {
      points(e).dispatchEvent(new e.k.w.FocusEvent('focusout', { bubbles: true }))
      points(e).dispatchEvent(new e.k.w.FocusEvent('blur'))
    })
    await e.quiet()
    assert.equal(points(e).value, '7', 'on leaving the box it shows the rule’s number again')
  })

  it('has the screen’s forty-pixel target on the box, and a name on it', async () => {
    const e = await open()
    assert.match(points(e).className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
    assert.ok(points(e).getAttribute('aria-label'), 'a name')
  })

  it('lets a person who may only look see the number and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))
    assert.equal(points(e).disabled, true)
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('performance rating scale: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s sentences and the examples, each with the word the server gave', async () => {
    const e = await open()
    const text = textOf(panel(e))
    assert.match(text, /A new review cycle is rated on 7 points\./)
    assert.match(text, /Each cycle can still choose its own\./)
    assert.match(text, /A rating of 3\.5 out of 7 is Meets\./)
    assert.match(text, /A rating of 7 out of 7 is Outstanding\./)
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, SAVED)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'a typical person: no one is named')
  })

  it('follows a change a moment after it is typed, and each example moves to what the server says', async () => {
    const e = await open()
    await e.typeDays('default_points', '10')
    await e.quiet(150)
    const text = textOf(panel(e))
    assert.match(text, /A new review cycle is rated on 10 points\./)
    assert.match(text, /A rating of 5 out of 10 is Meets\./)
    assert.match(text, /A rating of 10 out of 10 is Outstanding\./)
    assert.doesNotMatch(text, /out of 7/)
  })

  it('never words a rating itself: a word the server sent is shown as it was sent', async () => {
    // The server says a rating of 7 out of 7 is "Meets" on purpose: that is what is read.
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person, examples: [{ rating: 7, label: 'Meets' }, { rating: 2.5, label: 'Whatever the server says' }] }

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /A rating of 7 out of 7 is Meets\./)
    assert.match(text, /A rating of 2\.5 out of 7 is Whatever the server says\./)
  })

  it('says it without "out of" when the server does not say how many points', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person } as Record<string, unknown>
          delete person.points

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    assert.match(textOf(panel(e)), /A rating of 7 is Outstanding\./)
    assert.doesNotMatch(textOf(panel(e)), /out of/)
  })

  it('offers no "Show for": the scale is the same for everybody, so naming a person would change nothing', async () => {
    const e = await open()
    assert.equal(e.doc()!.querySelector('input[aria-label="Show for"], [aria-label="Show for"]'), null, 'no person picker in the panel')
    assert.ok(!/Show for/.test(textOf(panel(e))), 'no "Show for" label either')
    assert.match(textOf(panel(e)), /A rating of 7 out of 7 is Outstanding\./, 'the examples are there for everyone')
  })

  it('asks nothing of the leave year: no "see the year" in the history', async () => {
    const e = await open()
    await e.press('History')
    assert.ok(dialog(e)!.querySelector('li[data-change]'), 'the history is there')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    const buttons = Array.from(dialog(e)!.querySelectorAll('button')).map(textOf)
    assert.ok(buttons.includes('Use this again'), 'and a change can still be brought back')
  })

  it('shows one line on a phone until the panel is opened, and then the examples', async () => {
    const e = await open(detailOf(), { phone: true })
    const toggle = e.named('Show what this does')!
    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: A new review cycle is rated on 7 points\./)
    await e.k.click(toggle)
    assert.match(textOf(panel(e)), /A rating of 7 out of 7 is Outstanding\./)
  })

  it('draws nothing it was not given: an answer without examples shows the sentences alone', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person } as Record<string, unknown>
          delete person.examples
          delete person.points

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })
    const text = textOf(panel(e))
    assert.match(text, /A new review cycle is rated on 7 points\./)
    assert.doesNotMatch(text, /A rating of/)
  })
})

describe('performance rating scale: errors next to the box', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the box as the number is typed, and keeps Save off', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          if ((body.payload as unknown as Rule).default_points === 11) throw refusal({ default_points: 'A review cycle is rated on 3 to 10 points.' })
          return previewOf(body)
        },
      },
    })
    await e.typeDays('default_points', '11')
    await e.quiet(150)

    assert.match(textOf(rowOf(points(e))), /A review cycle is rated on 3 to 10 points\./)
    assert.equal(points(e).getAttribute('aria-invalid'), 'true')
    const described = points(e).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /A review cycle is rated on 3 to 10 points\./, 'read with the box')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await e.typeDays('default_points', '8')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /A review cycle is rated on 3 to 10 points\./)
    assert.equal(e.save().disabled, false)
  })

  it('puts a refused save under the box, lists it above the form, and keeps what was typed', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ default_points: 'A review cycle is rated on 3 to 10 points.' }) } } })
    await e.typeDays('default_points', '2')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(sentChange(e).payload, rule(2), 'it was sent, not stopped on the screen')
    assert.match(textOf(rowOf(points(e))), /A review cycle is rated on 3 to 10 points\./)
    assert.equal(points(e).getAttribute('aria-invalid'), 'true')
    assert.ok(e.doc().activeElement === points(e), 'focus is on the box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved A review cycle is rated on 3 to 10 points\./)
    assert.equal(points(e).value, '2', 'what was typed is kept')
  })
})

describe('performance rating scale: saving', () => {
  afterEach(disposeAll)

  it('saves the number as the area’s own rule, from today when asked, and says so', async () => {
    const e = await open()
    await e.typeDays('default_points', '8')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: rule(8), effective_from: TODAY })
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.equal(points(e).value, '8', 'the form does not flip back to the old number')
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await e.typeDays('default_points', '6')
    await e.quiet(100)
    const choice = bar(e).querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words and not leave’s', async () => {
    const e = await open()
    assert.match(textOf(bar(e)), /Review cycles already made are not changed\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation|Tasks already made|Ratings already given/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await e.typeDays('default_points', '6')
    await e.quiet(100)
    await e.press('Save')
    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. Review cycles already made are not changed\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
  })

  it('lets an organisation save the starting number as its own rule, which is what lets it keep it', async () => {
    const e = await open(detailOf(null))
    assert.match(e.text(), /Nothing is saved yet\. Until you save, a new review cycle is rated on 5 points\./)
    assert.equal(points(e).value, '5')
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    assert.equal(e.dirty.at(-1) ?? false, false)

    await e.press('Use these values')
    assert.equal(e.save().disabled, false, 'saying so is a choice')
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: TODAYS, effective_from: TODAY })
  })

  it('asks the server what the starting number does, so a first-time screen has examples', async () => {
    const e = await open(detailOf(null))
    assert.deepEqual((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).payload, TODAYS)
    assert.match(textOf(panel(e)), /A rating of 5 out of 5 is Outstanding\./)
  })

  it('starts a first rule today, and typing a number is as good as saying "Use these values"', async () => {
    const e = await open(detailOf(null))
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today')
    await e.typeDays('default_points', '7')
    await e.quiet(100)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, rule(7))
  })

  it('starts from the server’s own number when it lists another one', async () => {
    const e = await open(detailOf(null, { settings: [setting('default_points', { min: 3, max: 10, default: 7 })] }))
    assert.equal(points(e).value, '7')
    assert.match(e.text(), /a new review cycle is rated on 7 points/)
  })

  it('does not offer "Use these values" to someone who may only look', async () => {
    const e = await open(detailOf(null, { can_edit: false }))
    assert.match(e.text(), /Nothing is saved yet/)
    assert.ok(e.named('Use these values') === null, 'no button to choose with')
  })

  it('brings an earlier change back into the form from the history, and does not save it by itself', async () => {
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
    const e = await open(detailOf(), { handlers: { getHistory: async () => [entry(2, SAVED, '2026-12-12', 'Anita'), entry(1, TODAYS, '2026-03-20', 'Ravi')] } })
    await e.press('History')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    await e.press('Use the rules from 20 Mar again', dialog(e)!)
    await e.quiet()
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.equal(points(e).value, '5')
    assert.equal(e.save().disabled, false, 'and it can be saved as a new change')
  })
})

describe('performance rating scale: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Talent area, with a chip that narrows the list to it', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'talent', title: 'Performance rating scale', purpose: 'How many points a new review cycle is rated on.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Talent'), `chips: ${chips.join(', ')}`)

    await e.press('Talent')
    assert.match(e.text(), /Performance rating scale/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Performance rating scale')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()
    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('performance rating scale: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|default_points|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

  function check(e: Opened, where: string) {
    const parts = readableParts(e.doc().body)
    assert.ok(parts.join(' ').length > 40, `${where}: there is something to read`)

    for (const part of parts) {
      assert.deepEqual(bannedIn(part), [], `${where}: "${part.slice(0, 120)}"`)
      assert.doesNotMatch(part, DATABASE_WORDS, `${where}: "${part.slice(0, 120)}" has a database word`)
    }
  }

  it('holds none of the maker’s vocabulary in any state a person can reach', async () => {
    check(await open(), 'a saved rule')
    await disposeAll()
    check(await open(detailOf(null)), 'nothing saved yet')
    await disposeAll()
    check(await open(detailOf(rule(1))), 'a scale of one point')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ default_points: 'A review cycle is rated on 3 to 10 points.' }) } } })
    await refused.typeDays('default_points', '2')
    await refused.quiet(100)
    await refused.press('Save')
    check(refused, 'a refused save')
    await disposeAll()

    const history = await open()
    await history.press('History')
    check(history, 'the history')
  })

  it('names every control: the box, the button, the choice of day, the two buttons of the bar', async () => {
    const e = await open(detailOf(null))
    const doc = e.doc() as Document
    const controls = Array.from(doc.body.querySelectorAll('button, input, select, a')) as HTMLElement[]
    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      const label = control.getAttribute('aria-label') ?? textOf(control)
      assert.ok(label.trim() !== '', `a ${control.tagName.toLowerCase()} has no name: ${control.outerHTML.slice(0, 90)}`)
    }
  })
})
