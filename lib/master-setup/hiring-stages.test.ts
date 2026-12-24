import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_WORDS,
  HIRING_STAGES_KEY,
  LABELS_PATH,
  STAGE_KEYS,
  WORD_MAX,
  acceptDefaults,
  anyListed,
  cleanDraft,
  defaultWord,
  labelPath,
  listedSettings,
  readDraft,
  readPreview,
  readStageList,
  sameDraft,
  stageOfStatus,
  withLabel,
  wordMax,
} from './hiring-stages'
import type { AreaSetting, PreviewResult } from '@/types/master-setup'

/**
 * "Hiring stages" as its form edits it, without a browser: what a rule is read as, what is sent, what counts as a change, how the server's worked examples are read, and how the
 * Recruitment screens read the server's list of the seven steps. The settings are shaped as the contract lists them (`labels.applied` to `labels.rejected`, each a word of one to 30
 * characters with the standard word as its default).
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'text', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = STAGE_KEYS.map((stage) => setting(`labels.${stage}`, { min: 1, max: 30, default: DEFAULT_WORDS[stage] }))

const NONE = { applied: '', screened: '', assessment: '', interview: '', offer: '', hired: '', rejected: '' }
const ALL_LISTED = { applied: true, screened: true, assessment: true, interview: true, offer: true, hired: true, rejected: true }

describe('the area', () => {
  it('is the one the server names, with the steps in the fixed order and the paths it uses for its sentences', () => {
    assert.equal(HIRING_STAGES_KEY, 'talent.hiring_stages')
    assert.deepEqual([...STAGE_KEYS], ['applied', 'screened', 'assessment', 'interview', 'offer', 'hired', 'rejected'])
    assert.equal(LABELS_PATH, 'labels')
    assert.deepEqual(STAGE_KEYS.map(labelPath), ['labels.applied', 'labels.screened', 'labels.assessment', 'labels.interview', 'labels.offer', 'labels.hired', 'labels.rejected'])
  })

  it('starts from the owner’s seven words, and a word has at most 30 characters', () => {
    assert.deepEqual({ ...DEFAULT_WORDS }, { applied: 'Applied', screened: 'Screened', assessment: 'Assessment', interview: 'Interview', offer: 'Offer', hired: 'Hired', rejected: 'Rejected' })
    assert.equal(WORD_MAX, 30)
  })
})

describe('reading a rule', () => {
  it('starts a new rule from no words at all, marked as not chosen yet', () => {
    assert.deepEqual(readDraft(null, SETTINGS), { labels: NONE, fromDefaults: true, listed: ALL_LISTED, defaults: { ...DEFAULT_WORDS }, max: 30 })
  })

  it('knows which of the boxes the server lists', () => {
    assert.deepEqual(listedSettings(SETTINGS), ALL_LISTED)
    assert.deepEqual(listedSettings([setting('labels.offer')]), { ...Object.fromEntries(STAGE_KEYS.map((stage) => [stage, false])), offer: true })
    assert.equal(anyListed(listedSettings([])), false)
    assert.equal(anyListed(listedSettings([setting('labels.offer')])), true)
    assert.equal(anyListed(listedSettings([setting('something_else')])), false)
  })

  it('takes the standard word of a step from the server when it gives a word, and from the owner’s seven when it does not', () => {
    assert.equal(defaultWord([setting('labels.screened', { default: 'Reviewed' })], 'screened'), 'Reviewed')
    assert.equal(defaultWord([setting('labels.screened', { default: '  Reviewed  ' })], 'screened'), 'Reviewed', 'trimmed')
    assert.equal(defaultWord([setting('labels.screened', { default: '' })], 'screened'), 'Screened')
    assert.equal(defaultWord([setting('labels.screened', { default: '   ' })], 'screened'), 'Screened')
    assert.equal(defaultWord([setting('labels.screened', { default: 3 })], 'screened'), 'Screened')
    assert.equal(defaultWord([setting('labels.screened', { default: null })], 'screened'), 'Screened')
    assert.equal(defaultWord([setting('labels.screened')], 'screened'), 'Screened')
    assert.equal(defaultWord([], 'screened'), 'Screened')
    assert.equal(readDraft(null, [setting('labels.offer', { default: 'Proposal' })]).defaults.offer, 'Proposal')
    assert.equal(readDraft(null, [setting('labels.offer', { default: 'Proposal' })]).defaults.hired, 'Hired', 'a step the server does not list keeps the owner’s word')
  })

  it('takes the most characters from the server when it says so, the smallest of the boxes it lists, and 30 when it says nothing usable', () => {
    assert.equal(wordMax(SETTINGS), 30)
    assert.equal(wordMax([setting('labels.applied', { max: 20 }), setting('labels.offer', { max: 25 })]), 20)
    assert.equal(wordMax([setting('labels.applied', { max: '24' as unknown as number })]), 24, 'a number sent as text')
    assert.equal(wordMax([setting('labels.applied', { max: 0 })]), 30)
    assert.equal(wordMax([setting('labels.applied', { max: -4 })]), 30)
    assert.equal(wordMax([setting('labels.applied', { max: 12.5 })]), 30)
    assert.equal(wordMax([setting('labels.applied')]), 30)
    assert.equal(wordMax([setting('other', { max: 5 })]), 30, 'only the boxes of this area count')
    assert.equal(wordMax([]), 30)
    assert.equal(readDraft(null, [setting('labels.applied', { max: 20 })]).max, 20)
  })

  it('reads a saved rule as it is: the words it holds, and no word for the steps it leaves out', () => {
    const draft = readDraft({ labels: { screened: 'Reviewed', offer: 'Proposal' } }, SETTINGS)
    assert.deepEqual(draft.labels, { ...NONE, screened: 'Reviewed', offer: 'Proposal' })
    assert.equal(draft.fromDefaults, false)
    assert.deepEqual(readDraft({ labels: { ...DEFAULT_WORDS } }, SETTINGS).labels, { ...DEFAULT_WORDS }, 'a rule that holds all seven words')
  })

  it('trims a word, and does not read what is not a word', () => {
    assert.equal(readDraft({ labels: { screened: '  Reviewed ' } }, SETTINGS).labels.screened, 'Reviewed')
    assert.deepEqual(readDraft({ labels: { screened: '', offer: '   ', hired: 3, interview: null, assessment: ['Test'], applied: { a: 1 } } }, SETTINGS).labels, NONE)
  })

  it('does not read a key that is not one of the seven steps, or the steps by another spelling', () => {
    assert.deepEqual(readDraft({ labels: { Screened: 'Reviewed', screening: 'Reviewed', stage: 'Reviewed', 0: 'Reviewed' } }, SETTINGS).labels, NONE)
  })

  it('reads a rule with no words, however it comes back: nothing is a rule that holds no word', () => {
    for (const labels of [[], {}, null, 'Reviewed', 4, undefined, ['Reviewed']]) {
      const draft = readDraft({ labels }, SETTINGS)
      assert.deepEqual(draft.labels, NONE, JSON.stringify(labels))
      assert.equal(draft.fromDefaults, false, 'a saved rule is not a starting form')
    }
    assert.deepEqual(readDraft({}, SETTINGS).labels, NONE, 'a rule with no `labels` at all')
  })
})

describe('what is sent', () => {
  it('is the words that were typed, and nothing for a step with no word', () => {
    assert.deepEqual(cleanDraft(readDraft({ labels: { screened: 'Reviewed', offer: 'Proposal' } }, SETTINGS)), { labels: { screened: 'Reviewed', offer: 'Proposal' } })
  })

  it('sends no word at all for the starting form: the standard words stay the standard, they are not copied into the rule', () => {
    assert.deepEqual(cleanDraft(readDraft(null, SETTINGS)), { labels: {} })
    assert.deepEqual(cleanDraft(acceptDefaults(readDraft(null, SETTINGS))), { labels: {} })
  })

  it('trims what was typed and leaves out a box that holds only spaces', () => {
    const draft = withLabel(withLabel(readDraft(null, SETTINGS), 'screened', '  Reviewed  '), 'offer', '   ')
    assert.deepEqual(cleanDraft(draft), { labels: { screened: 'Reviewed' } })
  })

  it('sends the steps in their fixed order, whatever order they were typed in', () => {
    let draft = readDraft(null, SETTINGS)
    for (const stage of [...STAGE_KEYS].reverse()) draft = withLabel(draft, stage, `Word ${stage}`)
    assert.deepEqual(Object.keys((cleanDraft(draft).labels as Record<string, string>)), [...STAGE_KEYS])
  })

  it('sends only what the server lists', () => {
    const rule = { labels: { screened: 'Reviewed', offer: 'Proposal' } }
    assert.deepEqual(cleanDraft(readDraft(rule, [])), {}, 'nothing listed, nothing sent')
    assert.deepEqual(cleanDraft(readDraft(rule, [setting('labels.offer')])), { labels: { offer: 'Proposal' } })
    assert.deepEqual(cleanDraft(readDraft(rule, [setting('labels.hired')])), { labels: {} }, 'a listed box with no word sends no word')
  })

  it('does not decide what a word may be: a word the server will refuse is sent as typed, so it can say why', () => {
    const long = 'A'.repeat(31)
    assert.deepEqual(cleanDraft(withLabel(readDraft(null, SETTINGS), 'applied', long)), { labels: { applied: long } })
    assert.deepEqual(cleanDraft(withLabel(readDraft(null, SETTINGS), 'applied', 'New <b>')), { labels: { applied: 'New <b>' } })
    assert.deepEqual(cleanDraft(withLabel(withLabel(readDraft(null, SETTINGS), 'applied', 'Same'), 'offer', 'same')), { labels: { applied: 'Same', offer: 'same' } }, 'the same word twice')
  })

  it('does not change the draft it was made from', () => {
    const draft = readDraft({ labels: { screened: 'Reviewed' } }, SETTINGS)
    const sent = cleanDraft(draft)
    ;(sent.labels as Record<string, string>).screened = 'Changed'
    assert.equal(draft.labels.screened, 'Reviewed')
  })
})

describe('what counts as a change', () => {
  const saved = readDraft({ labels: { screened: 'Reviewed', offer: 'Proposal' } }, SETTINGS)

  it('is a different word, and not the same word typed again', () => {
    assert.equal(sameDraft(saved, saved), true)
    assert.equal(sameDraft(saved, withLabel(saved, 'screened', 'Reviewed')), true)
    assert.equal(sameDraft(saved, withLabel(saved, 'screened', 'Reviewed ')), true, 'a space at the end is not a different word')
    assert.equal(sameDraft(saved, withLabel(saved, 'screened', 'Checked')), false)
    assert.equal(sameDraft(saved, withLabel(saved, 'hired', 'Joined')), false, 'a word for another step')
    assert.equal(sameDraft(saved, withLabel(saved, 'offer', '')), false, 'taking a word away goes back to the standard word')
    assert.equal(sameDraft(withLabel(saved, 'offer', ''), withLabel(saved, 'offer', '   ')), true)
  })

  it('is the words on the other steps too: the same two words the other way round are not the same rule', () => {
    const swapped = readDraft({ labels: { screened: 'Proposal', offer: 'Reviewed' } }, SETTINGS)
    assert.equal(sameDraft(saved, swapped), false)
  })

  it('is also the first save of the standard words, which nothing else would let a person save', () => {
    const start = readDraft(null, SETTINGS)
    assert.equal(sameDraft(start, start), true, 'untouched')
    assert.equal(sameDraft(start, acceptDefaults(start)), false, '"Use these values" is a change although no word was typed')
    assert.equal(sameDraft(start, withLabel(start, 'applied', '')), false, 'so is typing and taking it away')
    assert.equal(acceptDefaults(start).fromDefaults, false)
    assert.deepEqual(cleanDraft(acceptDefaults(start)), cleanDraft(start), 'and what is sent is what was on screen')
  })

  it('does not call a rule changed because it was read again with the same words', () => {
    assert.equal(sameDraft(readDraft({ labels: { screened: 'Reviewed', offer: 'Proposal' } }, SETTINGS), saved), true)
  })

  it('leaves the draft it came from untouched', () => {
    const changed = withLabel(saved, 'screened', 'Checked')
    assert.equal(changed.labels.screened, 'Checked')
    assert.equal(saved.labels.screened, 'Reviewed')
    assert.equal(changed.fromDefaults, false)
  })
})

/** What the server sends, shaped as the contract writes it: nothing about leave, no person. */
function result(person: Record<string, unknown>): PreviewResult {
  return { payload: {}, sentences: [], person: { as_of: '2026-12-23', typical: true, person: null, ...person } } as unknown as PreviewResult
}

describe('reading the worked examples', () => {
  it('reads the words of the steps in the fixed order, whatever order the server listed them in', () => {
    const read = readPreview(result({ labels: { rejected: 'Declined', applied: 'New', offer: 'Proposal', hired: 'Joined', screened: 'Reviewed', assessment: 'Test', interview: 'Meeting' } }))
    assert.deepEqual(read.words, [
      { stage: 'applied', word: 'New' },
      { stage: 'screened', word: 'Reviewed' },
      { stage: 'assessment', word: 'Test' },
      { stage: 'interview', word: 'Meeting' },
      { stage: 'offer', word: 'Proposal' },
      { stage: 'hired', word: 'Joined' },
      { stage: 'rejected', word: 'Declined' },
    ])
  })

  it('leaves out a step the server gave no word for, and a word that is not text', () => {
    const read = readPreview(result({ labels: { applied: 'New', screened: '', assessment: 4, interview: null, offer: '  Proposal ', unknown: 'x' } }))
    assert.deepEqual(read.words, [{ stage: 'applied', word: 'New' }, { stage: 'offer', word: 'Proposal' }])
  })

  it('reads the words from the examples that name a step and its word when the server sends no `labels`', () => {
    const read = readPreview(result({ examples: [{ stage: 'offer', label: 'Proposal' }, { stage: 'applied', label: 'New' }, { stage: 'nonsense', label: 'x' }, { stage: 'hired' }] }))
    assert.deepEqual(read.words, [{ stage: 'applied', word: 'New' }, { stage: 'offer', word: 'Proposal' }])
    assert.deepEqual(read.examples, [], 'a step and its word is a word, not a sentence')
  })

  it('prefers the `labels` to the examples when the server sends both', () => {
    const read = readPreview(result({ labels: { applied: 'New' }, examples: [{ stage: 'applied', label: 'Other' }, { stage: 'offer', label: 'Proposal' }] }))
    assert.deepEqual(read.words, [{ stage: 'applied', word: 'New' }])
  })

  it('reads where a stored status falls, in the server’s order, with the word the example gives or the word of its step', () => {
    const read = readPreview(
      result({
        labels: { screened: 'Reviewed', interview: 'Meeting' },
        examples: [
          { status: 'Shortlisted', stage: 'screened', label: 'Reviewed' },
          { status: 'Interview Scheduled', stage: 'interview' },
          { status: 'Pending Review', label: 'Applied' },
          { status: 'Hired', stage: 'hired' },
        ],
      }),
    )
    assert.deepEqual(read.examples, [
      { status: 'Shortlisted', word: 'Reviewed' },
      { status: 'Interview Scheduled', word: 'Meeting' },
      { status: 'Pending Review', word: 'Applied' },
    ])
  })

  it('reads a sentence the server wrote whole, as it is, among the others', () => {
    const read = readPreview(result({ examples: [{ sentence: 'A candidate who is shortlisted is in Screened.' }, 'Completed counts as Hired.', { status: 'Offered', label: 'Offer' }] }))
    assert.deepEqual(read.examples, [{ sentence: 'A candidate who is shortlisted is in Screened.' }, { sentence: 'Completed counts as Hired.' }, { status: 'Offered', word: 'Offer' }])
  })

  it('leaves out an example sent in a shape it cannot read', () => {
    assert.deepEqual(readPreview(result({})), { words: [], examples: [] })
    assert.deepEqual(readPreview(result({ examples: 'soon', labels: 'soon' })), { words: [], examples: [] })
    assert.deepEqual(readPreview(result({ examples: [null, 4, [], true, {}, { status: '' }, { status: 'Offered' }, { status: 'Offered', label: '   ' }, { sentence: '  ' }, { sentence: 7 }, '   '], labels: [] })), { words: [], examples: [] })
  })

  it('never works a step out itself: a word is only ever what the server sent', () => {
    // "Shortlisted" is put in Offer here on purpose: what is read is what the server said.
    assert.deepEqual(readPreview(result({ examples: [{ status: 'Shortlisted', stage: 'offer', label: 'Offer' }] })).examples, [{ status: 'Shortlisted', word: 'Offer' }])
  })
})

describe('reading the list of the seven steps', () => {
  const entry = (key: string, over: Record<string, unknown> = {}) => ({ key, label: DEFAULT_WORDS[key as keyof typeof DEFAULT_WORDS] ?? key, default_label: DEFAULT_WORDS[key as keyof typeof DEFAULT_WORDS] ?? key, statuses: [], move_status: null, ...over })

  const FULL = [
    entry('applied', { statuses: ['Pending Review'], move_status: 'Pending Review' }),
    entry('screened', { label: 'Reviewed', statuses: ['Under Review', 'Shortlisted'], move_status: 'Shortlisted' }),
    entry('assessment', { statuses: ['Assessment'], move_status: 'Assessment' }),
    entry('interview', { statuses: ['Interview Scheduled'], move_status: 'Interview Scheduled' }),
    entry('offer', { statuses: ['Offered'], move_status: 'Offered' }),
    entry('hired', { statuses: ['Hired', 'Completed'], move_status: 'Hired' }),
    entry('rejected', { statuses: ['Rejected'], move_status: 'Rejected' }),
  ]

  it('reads the whole answer, its data, or the list itself', () => {
    for (const shape of [{ status: 1, data: { stages: FULL } }, { stages: FULL }, FULL, { status: 1, message: 'ok', data: FULL }]) {
      const read = readStageList(shape)
      assert.ok(read, 'a list is read')
      assert.deepEqual(read.map((step) => step.key), [...STAGE_KEYS])
    }
  })

  it('reads each step with its word, its standard word, the statuses that mean it and the status a move writes', () => {
    const read = readStageList({ status: 1, data: { stages: FULL } })!
    assert.deepEqual(read[1], { key: 'screened', label: 'Reviewed', defaultLabel: 'Screened', statuses: ['Under Review', 'Shortlisted'], moveStatus: 'Shortlisted' })
    assert.deepEqual(read[5], { key: 'hired', label: 'Hired', defaultLabel: 'Hired', statuses: ['Hired', 'Completed'], moveStatus: 'Hired' })
  })

  it('lists the steps in the fixed order whatever order the server sent them in', () => {
    const read = readStageList({ data: { stages: [...FULL].reverse() } })!
    assert.deepEqual(read.map((step) => step.key), [...STAGE_KEYS])
  })

  it('reads a list that has only some of the steps, and keeps the first entry of a step it lists twice', () => {
    const some = readStageList({ data: { stages: [entry('offer', { label: 'Proposal' }), entry('offer', { label: 'Other' }), entry('applied')] } })!
    assert.deepEqual(some.map((step) => [step.key, step.label]), [['applied', 'Applied'], ['offer', 'Proposal']])
  })

  it('leaves out a step that is not one of the seven, and reads the key whatever its capitals', () => {
    const read = readStageList({ data: { stages: [entry('screening'), { ...entry('hired'), key: ' HIRED ' }, 5, null, 'x'] } })!
    assert.deepEqual(read.map((step) => step.key), ['hired'])
  })

  it('takes the word of a step from its standard word, and that from the owner’s, when the server leaves one out', () => {
    const read = readStageList({ data: { stages: [{ key: 'offer', default_label: 'Offer made' }, { key: 'hired', label: '  ' }, { key: 'applied', label: 'New' }] } })!
    assert.deepEqual(read.map((step) => [step.key, step.label, step.defaultLabel]), [['applied', 'New', 'Applied'], ['offer', 'Offer made', 'Offer made'], ['hired', 'Hired', 'Hired']])
  })

  it('reads the statuses as text and drops what is not, and a missing status to move to as nothing', () => {
    const read = readStageList({ data: { stages: [{ key: 'screened', statuses: [' Under Review ', '', 4, null, 'Shortlisted'] }, { key: 'hired', statuses: 'Hired', move_status: '  ' }] } })!
    assert.deepEqual(read[0].statuses, ['Under Review', 'Shortlisted'])
    assert.equal(read[0].moveStatus, null)
    assert.deepEqual(read[1].statuses, [], 'a list that is not a list holds no status')
    assert.equal(read[1].moveStatus, null)
  })

  it('answers nothing for what holds no step it can read, so the screens keep their own rules and words', () => {
    for (const shape of [null, undefined, 'soon', 4, true, [], {}, { status: true, message: 'ok', data: [] }, { data: { stages: 'x' } }, { data: { stages: [] } }, { data: { stages: [null, 'x', { key: 'nonsense' }, {}] } }]) {
      assert.equal(readStageList(shape), null, JSON.stringify(shape))
    }
  })
})

describe('the step a stored status is in, as the server says', () => {
  const read = readStageList({
    data: {
      stages: [
        { key: 'applied', statuses: ['Pending Review'] },
        { key: 'screened', statuses: ['Under Review', 'Shortlisted'] },
        { key: 'hired', statuses: ['Hired', 'Completed'] },
      ],
    },
  })!

  it('is the step that lists the status, whatever its capitals and the spaces around it', () => {
    assert.equal(stageOfStatus(read, 'Pending Review'), 'applied')
    assert.equal(stageOfStatus(read, 'shortlisted'), 'screened')
    assert.equal(stageOfStatus(read, '  UNDER REVIEW '), 'screened')
    assert.equal(stageOfStatus(read, 'Completed'), 'hired')
  })

  it('is nothing for a status the server has not listed, so the caller’s own rules decide', () => {
    assert.equal(stageOfStatus(read, 'Interview Scheduled'), null)
    assert.equal(stageOfStatus(read, 'Pending'), null, 'a part of a status is not the status')
    assert.equal(stageOfStatus(read, ''), null)
    assert.equal(stageOfStatus(read, '   '), null)
    assert.equal(stageOfStatus(read, undefined as unknown as string), null)
  })

  it('is nothing when there is no list', () => {
    assert.equal(stageOfStatus(null, 'Hired'), null)
    assert.equal(stageOfStatus(undefined, 'Hired'), null)
    assert.equal(stageOfStatus([], 'Hired'), null)
  })
})
