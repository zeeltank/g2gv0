import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  BAND_DEFAULTS,
  BAND_LEVELS,
  LEVEL_NAMES_HREF,
  acceptDefaults,
  anyBandListed,
  bandDefault,
  bandPath,
  cleanDraft,
  listedSettings,
  minQuestionsDefault,
  percentText,
  readDraft,
  readPreview,
  sameDraft,
  withBand,
  withMinQuestions,
} from './capability-scale'
import type { AreaSetting, PreviewResult } from '@/types/master-setup'

/**
 * "Capability scale and scoring" as its form edits it, without a browser: what a rule is read as, what is sent, what counts as a change, and how the server's worked examples are
 * read. The settings are shaped as the contract lists them (`bands.5`, `bands.4`, `bands.3`, `bands.2` and `min_questions`).
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'number', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [
  setting('bands.5', { unit: 'percent', min: 1, max: 100, default: 90 }),
  setting('bands.4', { unit: 'percent', min: 1, max: 100, default: 75 }),
  setting('bands.3', { unit: 'percent', min: 1, max: 100, default: 60 }),
  setting('bands.2', { unit: 'percent', min: 1, max: 100, default: 40 }),
  setting('min_questions', { min: 1, max: 10, default: 2 }),
]

const SAVED = { bands: { '5': 85, '4': 70, '3': 55, '2': 35 }, min_questions: 3 }

describe('the levels', () => {
  it('are 5, 4, 3 and 2 with a band each, highest first, and Level 1 has none', () => {
    assert.deepEqual([...BAND_LEVELS], [5, 4, 3, 2])
    assert.deepEqual({ ...BAND_DEFAULTS }, { 5: 90, 4: 75, 3: 60, 2: 40 }, 'the scale every test is scored with today')
  })

  it('name the box of a level the way the server names its sentence', () => {
    assert.equal(bandPath(5), 'bands.5')
    assert.equal(bandPath(2), 'bands.2')
  })

  it('send the level names to the Levels tab of Frameworks and requirements, where the words are set', () => {
    assert.equal(LEVEL_NAMES_HREF, '/module/capability-intelligence/competency-framework?tab=proficiency')
  })
})

describe('reading a rule', () => {
  it('starts a new rule from 90, 75, 60 and 40 percent and 2 questions, marked as not chosen yet', () => {
    assert.deepEqual(readDraft(null, SETTINGS), {
      bands: { 5: 90, 4: 75, 3: 60, 2: 40 },
      min_questions: 2,
      fromDefaults: true,
      listed: { bands: { 5: true, 4: true, 3: true, 2: true }, minQuestions: true },
    })
  })

  it('starts from the server’s own numbers when it gives them, and from the scale in use today when it gives none or something that is not a number', () => {
    const own = [setting('bands.5', { default: 95 }), setting('bands.2', { default: '45.5' }), setting('min_questions', { default: 3 })]
    assert.equal(bandDefault(own, 5), 95)
    assert.equal(bandDefault(own, 2), 45.5, 'a number sent as text')
    assert.equal(bandDefault(own, 4), 75, 'a band the server says nothing about')
    assert.equal(bandDefault([setting('bands.3', { default: 'high' })], 3), 60)
    assert.equal(bandDefault([setting('bands.3', { default: 0 })], 3), 60, '0 is not a band')
    assert.equal(bandDefault([setting('bands.3', { default: -5 })], 3), 60)
    assert.equal(bandDefault([setting('bands.3', { default: null })], 3), 60)
    assert.equal(bandDefault([], 5), 90)
    assert.equal(minQuestionsDefault(own), 3)
    assert.equal(minQuestionsDefault([setting('min_questions', { default: 0 })]), 2, '0 questions is not a minimum')
    assert.equal(minQuestionsDefault([setting('min_questions', { default: 'two' })]), 2)
    assert.equal(minQuestionsDefault([]), 2)
    assert.deepEqual(readDraft(null, own).bands, { 5: 95, 4: 75, 3: 60, 2: 45.5 })
    assert.equal(readDraft(null, own).min_questions, 3)
  })

  it('reads a saved rule as it is', () => {
    const draft = readDraft(SAVED, SETTINGS)
    assert.deepEqual(draft.bands, { 5: 85, 4: 70, 3: 55, 2: 35 })
    assert.equal(draft.min_questions, 3)
    assert.equal(draft.fromDefaults, false)
  })

  it('reads halves, numbers sent as text, and ignores what is not a number', () => {
    const draft = readDraft({ bands: { '5': '87.5', '4': 72.5, '3': 'most', '2': -3 }, min_questions: '4' }, SETTINGS)
    assert.deepEqual(draft.bands, { 5: 87.5, 4: 72.5, 3: 60, 2: 40 }, 'what is not a number is the starting number of that band')
    assert.equal(draft.min_questions, 4)
  })

  it('reads a rule that has no bands, or bands that are not an object, or no minimum', () => {
    assert.deepEqual(readDraft({ min_questions: 3 }, SETTINGS).bands, { 5: 90, 4: 75, 3: 60, 2: 40 })
    assert.deepEqual(readDraft({ bands: 'many' }, SETTINGS).bands, { 5: 90, 4: 75, 3: 60, 2: 40 })
    assert.deepEqual(readDraft({ bands: null }, SETTINGS).bands, { 5: 90, 4: 75, 3: 60, 2: 40 })
    assert.equal(readDraft({ bands: SAVED.bands }, SETTINGS).min_questions, 2)
    assert.equal(readDraft({ bands: SAVED.bands, min_questions: 2.5 }, SETTINGS).min_questions, 2, 'half a question is not a count')
  })

  it('knows which boxes the server lists', () => {
    assert.deepEqual(listedSettings(SETTINGS), { bands: { 5: true, 4: true, 3: true, 2: true }, minQuestions: true })
    assert.deepEqual(listedSettings([SETTINGS[0], SETTINGS[3], SETTINGS[4]]), { bands: { 5: true, 4: false, 3: false, 2: true }, minQuestions: true })
    assert.deepEqual(listedSettings([]), { bands: { 5: false, 4: false, 3: false, 2: false }, minQuestions: false })
    assert.equal(anyBandListed(listedSettings(SETTINGS)), true)
    assert.equal(anyBandListed(listedSettings([SETTINGS[4]])), false)
  })
})

describe('what is sent', () => {
  it('is the four bands (keyed by their level) and the minimum, and nothing else', () => {
    assert.deepEqual(cleanDraft(readDraft(SAVED, SETTINGS)), SAVED)
    assert.deepEqual(Object.keys((cleanDraft(readDraft(SAVED, SETTINGS)) as { bands: object }).bands).sort(), ['2', '3', '4', '5'])
  })

  it('sends the starting values as they are on screen', () => {
    assert.deepEqual(cleanDraft(readDraft(null, SETTINGS)), { bands: { '5': 90, '4': 75, '3': 60, '2': 40 }, min_questions: 2 })
  })

  it('sends only what the server lists', () => {
    assert.deepEqual(cleanDraft(readDraft(SAVED, [SETTINGS[0], SETTINGS[3]])), { bands: { '5': 85, '2': 35 } })
    assert.deepEqual(cleanDraft(readDraft(SAVED, [SETTINGS[4]])), { min_questions: 3 })
    assert.deepEqual(cleanDraft(readDraft(SAVED, [])), {})
  })

  it('does not decide what is allowed: numbers the server will refuse are sent so it can say why', () => {
    const draft = withMinQuestions(withBand(withBand(readDraft(SAVED, SETTINGS), 5, 101), 2, 90), 0)
    assert.deepEqual(cleanDraft(draft), { bands: { '5': 101, '4': 70, '3': 55, '2': 90 }, min_questions: 0 })
  })

  it('keeps bands that are not descending, so the server can refuse them in its words', () => {
    const draft = withBand(readDraft(SAVED, SETTINGS), 4, 95)
    assert.equal((cleanDraft(draft) as { bands: Record<string, number> }).bands['4'], 95)
  })
})

describe('what counts as a change', () => {
  const saved = readDraft(SAVED, SETTINGS)

  it('is a different number, and not the same number typed again', () => {
    assert.equal(sameDraft(saved, saved), true)
    assert.equal(sameDraft(saved, withBand(saved, 5, 85)), true)
    assert.equal(sameDraft(saved, withBand(saved, 5, 86)), false)
    assert.equal(sameDraft(saved, withBand(saved, 5, 85.5)), false, 'half a point is a change')
    assert.equal(sameDraft(saved, withBand(saved, 2, 36)), false)
    assert.equal(sameDraft(saved, withMinQuestions(saved, 3)), true)
    assert.equal(sameDraft(saved, withMinQuestions(saved, 4)), false)
  })

  it('is also the first save of the starting values, which nothing else would let a person save', () => {
    const start = readDraft(null, SETTINGS)
    assert.equal(sameDraft(start, start), true, 'untouched')
    assert.equal(sameDraft(start, acceptDefaults(start)), false, '"Use these values" is a change although no number moved')
    assert.equal(sameDraft(start, withBand(start, 5, 90)), false, 'so is typing the same thing')
    assert.equal(acceptDefaults(start).fromDefaults, false)
    assert.deepEqual(cleanDraft(acceptDefaults(start)), cleanDraft(start), 'and what is sent is what was on screen')
  })

  it('does not call a rule changed because it was read again with the same numbers', () => {
    assert.equal(sameDraft(readDraft(SAVED, SETTINGS), saved), true)
  })

  it('does not change the other bands when one is changed', () => {
    const changed = withBand(saved, 4, 80)
    assert.deepEqual(changed.bands, { 5: 85, 4: 80, 3: 55, 2: 35 })
    assert.deepEqual(saved.bands, { 5: 85, 4: 70, 3: 55, 2: 35 }, 'the draft it came from is untouched')
    assert.equal(changed.min_questions, 3)
  })
})

/** What the server sends, shaped as the contract writes it. The area is not about leave, so it sends no `leave_types`. */
function result(person: Record<string, unknown>): PreviewResult {
  return { payload: {}, sentences: [], person: { as_of: '2027-01-04', typical: true, person: null, ...person } } as unknown as PreviewResult
}

const EXAMPLES = [95, 80, 65, 45, 20].map((percent, index) => ({ percent, level: 5 - index }))

describe('reading the worked examples', () => {
  it('reads the five examples in the server’s order, and the minimum', () => {
    const read = readPreview(result({ examples: EXAMPLES, min_questions: 2, bands: [{ level: 5, from: 90, to: 100 }] }))
    assert.deepEqual(read.examples, EXAMPLES)
    assert.equal(read.minQuestions, 2)
  })

  it('reads a score of 0 and a score sent as text', () => {
    assert.deepEqual(readPreview(result({ examples: [{ percent: 0, level: 1 }, { percent: '87.5', level: '4' }] })).examples, [{ percent: 0, level: 1 }, { percent: 87.5, level: 4 }])
  })

  it('leaves out an example sent in a shape it cannot read', () => {
    assert.deepEqual(readPreview(result({})).examples, [])
    assert.deepEqual(readPreview(result({ examples: 'soon' })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [null, 'x', 4] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ percent: 'high', level: 5 }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ percent: -4, level: 1 }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ percent: 95, level: 6 }] })).examples, [], 'there is no Level 6')
    assert.deepEqual(readPreview(result({ examples: [{ percent: 95, level: 0 }] })).examples, [], 'there is no Level 0')
    assert.deepEqual(readPreview(result({ examples: [{ percent: 95, level: 'five' }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ percent: 95 }] })).examples, [])
  })

  it('does not take a minimum that is not a count of questions', () => {
    assert.equal(readPreview(result({ min_questions: 0 })).minQuestions, null)
    assert.equal(readPreview(result({ min_questions: 'two' })).minQuestions, null)
    assert.equal(readPreview(result({})).minQuestions, null)
    assert.equal(readPreview(result({ min_questions: '3' })).minQuestions, 3)
  })

  it('never works a level out itself: a level is only ever what the server sent', () => {
    // 95 percent is Level 5 on today's scale; the server says Level 3 (an organisation with higher bands), and that is what is read.
    assert.deepEqual(readPreview(result({ examples: [{ percent: 95, level: 3 }] })).examples, [{ percent: 95, level: 3 }])
  })
})

describe('words for a percent', () => {
  it('says a percent with at most two decimals and no trailing zeros', () => {
    assert.equal(percentText(95), '95%')
    assert.equal(percentText(87.5), '87.5%')
    assert.equal(percentText(87.25), '87.25%')
    assert.equal(percentText(87.256), '87.26%')
    assert.equal(percentText(0), '0%')
    assert.equal(percentText(100), '100%')
  })
})
