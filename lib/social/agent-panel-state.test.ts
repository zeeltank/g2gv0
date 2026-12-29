import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ApiError } from '@/services/core'
import type { AgentOptions, AgentRun, AgentStep } from '@/services/social/agent'
import {
  BRIEF_MAX, CAPTION_MAX, HEADLINE_MAX, MAX_POLL_FAILURES, PICTURE_EXPLAIN, POLL_MS, acceptedMessage, canRedoPicture, cleanCaption, cleanHeadline, dailyPublishQuestion, mediaVisible, optionsSummary, postText, videoWorking, pictureSourcesLine, addHashtags, agentErrorSentence, anyWeekday, availableAttach, blockedReason, chosenAttach, composeMessage, dailyName,
  dailySentence, draftChoice, takesOnlyVideo, editsFromDraft, formChangedSince, initialAgentForm, isTimeOfDay, nextPollDelay, normaliseHashtag, pendingSteps, pickedInstant, postProblems,
  previewMedia, primaryAction, removeHashtag, startCheck, startingAccounts, toAcceptInput, toDailyInput, toRunInput, toggleWeekday, withoutReviewReason, type AgentForm,
} from './agent-panel-state'
import { historyLines } from './workspace-events'
import { makeAccount, makePost, makeViewer } from './workspace-test-kit'

const now = new Date(2027, 0, 1, 9, 0, 0, 0)
const at = (day: number, hour: number) => new Date(2027, 0, day, hour, 0, 0, 0)

const options = (patch: Partial<AgentOptions> = {}): AgentOptions => ({
  enabled: true,
  products: [
    { key: 'g2g', label: 'G2G', summary: 'Runs the whole organisation from one place.', live: false },
    { key: 'scholarclone', label: 'ScholarClone', summary: 'Answers parents and students in their own words.', live: true },
  ],
  video: { available: true, reason: null },
  picture: { providers: [{ key: 'huggingface', label: 'Hugging Face', configured: true }, { key: 'pollinations', label: 'Pollinations', configured: false }], card: true },
  can_publish_without_review: false,
  timezone: 'Asia/Kolkata',
  runs_left_today: 5,
  examples: ['Post about ScholarClone on 2 Jan at 10 am', 'Write about G2G for school owners', 'Publish without review a post on admissions'],
  ...patch,
})

const steps = (states: AgentStep['state'][] = ['done', 'working', 'skipped', 'waiting']): AgentStep[] => (['write', 'picture', 'video', 'ready'] as const).map((key, index) => ({ key, state: states[index], note: null }))

const run = (patch: Partial<AgentRun> = {}): AgentRun => ({
  id: 12, status: 'ready', source: 'manual', agent_id: null, product: { key: 'scholarclone', label: 'ScholarClone' }, brief: 'Post about ScholarClone',
  draft: { headline: 'Answers at midnight', caption: 'Parents ask at night.', hashtags: ['#ScholarClone', '#Admissions'], cta: 'Book a demo', image_prompt: 'a lamp', kicker: '', icon: 'school', motif: 'books', theme: 'navy', product: 'ScholarClone', schedule_when: null, publish_without_review: false },
  steps: steps(['done', 'done', 'skipped', 'done']),
  picture: { url: 'https://cdn.example/p.jpg', provider: 'huggingface', note: null },
  video: { state: 'off', url: null, duration_ms: null, note: null },
  schedule: { when: null, from: null },
  review: { asked: 'review', effective: 'review', note: null },
  llm: 'deepseek', connector_ids: [1], picture_mode: 'auto', want_video: false, post: null, error: null, created_at: null, finished_at: null,
  ...patch,
})

const form = (patch: Partial<AgentForm> = {}): AgentForm => ({ ...initialAgentForm({ accounts: [makeAccount({ id: 1 })], now }), brief: 'Post about ScholarClone', ...patch })
const context = (patch: Partial<Parameters<typeof startCheck>[1]> = {}) => ({ options: options(), accounts: [makeAccount({ id: 1 })], now, target: 'run' as const, ...patch })

describe('how a new agent post starts', () => {
  const accounts = [makeAccount({ id: 1 }), makeAccount({ id: 2, platform: 'linkedin', account_name: 'Acme Learning' }), makeAccount({ id: 3, ready: false, publish_status: 'expired', needs_reconnect: true })]

  it('takes the accounts of the calendar filter first, then last time\'s, never one that cannot publish', () => {
    assert.deepEqual(startingAccounts({ accounts, now, initialConnectorIds: [2, 3], remembered: [1] }), [2])
    assert.deepEqual(startingAccounts({ accounts, now, remembered: [3, 1] }), [1])
    assert.deepEqual(startingAccounts({ accounts, now }), [1, 2], 'no hint and at most three accounts that can publish: they are all chosen already')
    const many = [...accounts, makeAccount({ id: 4, platform: 'youtube', account_name: 'Channel' }), makeAccount({ id: 5, platform: 'instagram_business', account_name: 'insta' })]
    assert.deepEqual(startingAccounts({ accounts: many, now }), [], 'four that can publish: none is chosen for the person')
    const channel = makeAccount({ id: 6, platform: 'youtube', account_name: 'Acme Channel', capabilities: { text: false, image: false, video: true, link: true, max_chars: 3000, image_types: [], video_types: ['video/mp4'], min_video_seconds: null, max_video_seconds: null } })
    const withChannel = [accounts[0], accounts[1], channel]
    assert.equal(takesOnlyVideo(channel), true)
    assert.equal(takesOnlyVideo(accounts[0]), false)
    assert.deepEqual(startingAccounts({ accounts: withChannel, now }), [1, 2], 'a channel takes only a video: it is not chosen for the person while the video is off')
    assert.deepEqual(startingAccounts({ accounts: withChannel, now, remembered: [6, 2] }), [2], 'nor from the accounts used last time')
    assert.deepEqual(startingAccounts({ accounts: withChannel, now, initialConnectorIds: [6] }), [1, 2], 'nor from the calendar\'s filter')
    assert.deepEqual(startingAccounts({ accounts: withChannel, now, video: true }), [1, 2, 6], 'with the video on it is chosen like any other')
    assert.deepEqual(startingAccounts({ accounts: [accounts[0], accounts[2]], now }), [1], 'an account that cannot publish is never chosen')
    assert.deepEqual(startingAccounts({ accounts, now, remembered: [1, 2], maxAccounts: 1 }), [1], 'and never more than one post may go to')
  })

  it('starts on "from my words" and "I check it first", and turns a clicked calendar time into the picked time', () => {
    const plain = initialAgentForm({ accounts, now })
    assert.deepEqual([plain.whenChoice, plain.whenLocal, plain.review, plain.pictureMode, plain.video, plain.daily], ['words', '', 'review', 'auto', false, false])
    const clicked = initialAgentForm({ accounts, now, initialPlannedFor: at(5, 9) })
    assert.deepEqual([clicked.whenChoice, clicked.whenLocal], ['picker', '2027-01-05T09:00'])
    assert.equal(pickedInstant(clicked), at(5, 9).toISOString())
    assert.equal(pickedInstant({ whenChoice: 'words', whenLocal: '2027-01-05T09:00' }), null, 'the words decide: no time is sent')
  })
})

describe('what the picture choices say', () => {
  it('names the picture sources that are set up, and the ones that are not', () => {
    assert.equal(pictureSourcesLine(options().picture), 'AI photos come from Hugging Face. Pollinations is not set up.')
    const all = options({ picture: { providers: [{ key: 'huggingface', label: 'Hugging Face', configured: true }, { key: 'cloudflare', label: 'Cloudflare', configured: true }], card: true } })
    assert.equal(pictureSourcesLine(all.picture), 'AI photos come from Hugging Face and Cloudflare.')
    const none = options({ picture: { providers: [{ key: 'huggingface', label: 'Hugging Face', configured: false }], card: true } })
    assert.equal(pictureSourcesLine(none.picture), 'No AI photo source is set up yet, so the agent can only make a designed card.')
    assert.equal(pictureSourcesLine({ providers: [], card: true }), 'No AI photo source is set up yet, so the agent can only make a designed card.')
  })

  it('explains each choice in one line', () => {
    assert.deepEqual(Object.keys(PICTURE_EXPLAIN), ['auto', 'photo', 'card'])
    assert.match(PICTURE_EXPLAIN.auto, /designed card is used instead/)
  })
})

describe('why "publish without review" is not offered', () => {
  it('says it plainly for a writer, for an administrator who needs a second approver, and otherwise', () => {
    assert.match(withoutReviewReason({ canDecide: false, requireSecondApprover: false }), /Only an administrator can publish without review/)
    assert.match(withoutReviewReason({ canDecide: true, requireSecondApprover: true }), /second approver/)
    assert.match(withoutReviewReason({ canDecide: true, requireSecondApprover: false }), /not available right now/)
  })
})

describe('what stops the start button, in the order a person fixes it', () => {
  it('asks for nothing: no product and no words is fine, the agent chooses', () => {
    assert.deepEqual(startCheck(form({ brief: '   ' }), context()), { ok: true, reason: null })
    assert.equal(startCheck(form({ brief: '', productKey: 'g2g' }), context()).ok, true, 'a product alone is enough')
    assert.equal(startCheck(form(), context()).ok, true, 'and so are words alone')
    assert.equal(startCheck(form({ brief: '', connectorIds: [] }), context()).ok, true, 'and a draft needs no account')
  })

  it('stops over 1,000 characters, a photo with no photo source, a video that cannot be made, and an empty quota', () => {
    assert.match(startCheck(form({ brief: 'a'.repeat(BRIEF_MAX + 1) }), context()).reason ?? '', /over 1,000 characters/)
    const noPhoto = options({ picture: { providers: [{ key: 'huggingface', label: 'Hugging Face', configured: false }], card: true } })
    assert.match(startCheck(form({ pictureMode: 'photo' }), context({ options: noPhoto })).reason ?? '', /No AI photo source is set up/)
    assert.equal(startCheck(form({ pictureMode: 'card' }), context({ options: noPhoto })).ok, true, 'a card needs no photo source')
    assert.equal(startCheck(form({ pictureMode: 'auto' }), context({ options: noPhoto })).ok, true, 'auto falls back to the card')
    assert.match(startCheck(form({ video: true }), context({ options: options({ video: { available: false, reason: 'ffmpeg is not installed' } }) })).reason ?? '', /cannot be made here: ffmpeg is not installed/)
    assert.match(startCheck(form(), context({ options: options({ runs_left_today: 0 }) })).reason ?? '', /all the posts it may write today/)
  })

  it('does not let "publish without review" start when it is not allowed, or when no account is chosen', () => {
    assert.match(startCheck(form({ review: 'auto' }), context()).reason ?? '', /not available to you/)
    const allowed = context({ options: options({ can_publish_without_review: true }) })
    assert.equal(startCheck(form({ review: 'auto' }), allowed).ok, true)
    assert.match(startCheck(form({ review: 'auto', connectorIds: [] }), allowed).reason ?? '', /Choose an account to publish to/)
    assert.equal(startCheck(form({ review: 'review', connectorIds: [] }), context()).ok, true, 'a draft needs no account')
  })

  it('asks for a real, later time when the person picks one', () => {
    assert.match(startCheck(form({ whenChoice: 'picker', whenLocal: '' }), context()).reason ?? '', /Choose a date and a time/)
    assert.match(startCheck(form({ whenChoice: 'picker', whenLocal: '2027-01-01T09:00' }), context()).reason ?? '', /has passed or is too close/)
    assert.equal(startCheck(form({ whenChoice: 'picker', whenLocal: '2027-01-02T10:00' }), context()).ok, true)
    assert.equal(startCheck(form({ whenChoice: 'picker', whenLocal: '' }), context({ target: 'daily' })).ok, true, 'a daily agent has its own time, not a picked one')
  })

  it('a daily agent needs an account, a time of day and a day, and does not use up a run', () => {
    const daily = (patch: Partial<AgentForm> = {}) => startCheck(form({ daily: true, ...patch }), context({ target: 'daily' }))
    assert.equal(daily().ok, true)
    assert.match(daily({ connectorIds: [] }).reason ?? '', /at least one account/)
    assert.match(daily({ dailyTime: '25:00' }).reason ?? '', /hours and minutes/)
    assert.match(daily({ weekdays: '0000000' }).reason ?? '', /at least one day/)
    assert.equal(startCheck(form({ daily: true }), context({ target: 'daily', options: options({ runs_left_today: 0 }) })).ok, true)
  })
})

describe('the requests', () => {
  it('sends the product as null when the agent chooses, the trimmed words, and a time only when it was picked', () => {
    assert.deepEqual(toRunInput(form({ brief: '  Post about it  ', connectorIds: [1, 2], video: true })), {
      productKey: null, brief: 'Post about it', connectorIds: [1, 2], pictureMode: 'auto', video: true, when: null, review: 'review',
    })
    const picked = toRunInput(form({ productKey: 'g2g', whenChoice: 'picker', whenLocal: '2027-01-02T10:00', pictureMode: 'card' }))
    assert.equal(picked.productKey, 'g2g')
    assert.equal(picked.when, at(2, 10).toISOString())
    assert.equal(picked.pictureMode, 'card')
  })

  it('makes a daily agent from the same form, in the organisation\'s zone, and names it by product and time', () => {
    const input = toDailyInput(form({ daily: true, productKey: 'scholarclone', dailyTime: '09:30', weekdays: '1111100', review: 'review', video: true }), options())
    assert.deepEqual(input, {
      name: 'ScholarClone at 09:30', productKeys: ['scholarclone'], connectorIds: [1], runTime: '09:30', timezone: 'Asia/Kolkata', weekdays: '1111100', approval: 'review',
      pictureMode: 'auto', video: true, brief: 'Post about ScholarClone',
    })
    assert.equal(dailyName({ productKey: '', dailyTime: '10:00' }, options()), 'Daily post at 10:00')
    assert.deepEqual(toDailyInput(form({ daily: true }), options()).productKeys, [])
  })

  it('says back, before it starts, when a daily agent runs and what happens to each post', () => {
    assert.equal(dailySentence({ dailyTime: '10:00', weekdays: '1111111', review: 'review' }, options()), 'Every day at 10:00 (Asia/Kolkata), the agent writes a post and sends it for approval.')
    assert.equal(dailySentence({ dailyTime: '08:15', weekdays: '1111100', review: 'auto' }, options()), 'Mon to Fri at 08:15 (Asia/Kolkata), the agent writes a post and publishes it without review.')
  })

  it('knows a time of day, and switches one day at a time', () => {
    assert.deepEqual(['10:00', '00:00', '23:59', '24:00', '9:30', '10:60', ''].map(isTimeOfDay), [true, true, true, false, false, false, false])
    assert.equal(toggleWeekday('1111111', 6), '1111110')
    assert.equal(toggleWeekday('1111110', 6), '1111111')
    assert.equal(toggleWeekday('111', 0), '0110000', 'a short value is made seven characters first')
    assert.equal(toggleWeekday('1111111', 9), '1111111')
    assert.equal(anyWeekday('0000000'), false)
    assert.equal(anyWeekday('0000100'), true)
  })

  it('notices that the form was changed after the post was written, comparing the form with the form it was written from', () => {
    const written = form()
    assert.equal(formChangedSince(form(), written), false)
    assert.equal(formChangedSince(form({ brief: 'Post about something else' }), written), true)
    assert.equal(formChangedSince(form({ brief: '  Post about ScholarClone  ' }), written), false, 'spaces at the ends are not a change')
    assert.equal(formChangedSince(form({ video: true }), written), true)
    assert.equal(formChangedSince(form({ pictureMode: 'card' }), written), true)
    assert.equal(formChangedSince(form({ review: 'auto' }), written), true)
    assert.equal(formChangedSince(form({ productKey: 'g2g' }), written), true)
    assert.equal(formChangedSince(form({ connectorIds: [1, 2] }), written), false, 'the accounts can change at any time: the post is sent to the ones chosen then')
    assert.equal(formChangedSince(form({ whenLocal: '2027-01-03T10:00' }), written), false, 'a picked time that is not used is no change')
    const picked = form({ whenChoice: 'picker', whenLocal: '2027-01-02T10:00' })
    assert.equal(formChangedSince(picked, written), true)
    assert.equal(formChangedSince(form({ whenChoice: 'picker', whenLocal: '2027-01-02T10:00' }), picked), false, 'the time is compared as typed, never as an instant')
    assert.equal(formChangedSince(form({ whenChoice: 'picker', whenLocal: '2027-01-02T11:00' }), picked), true)
  })
})

describe('a run that is working', () => {
  it('shows the write step working and the rest waiting while the request is on its way, and a video that was not asked for as skipped', () => {
    assert.deepEqual(pendingSteps({ video: false }).map((step) => step.state), ['working', 'waiting', 'skipped', 'waiting'])
    assert.deepEqual(pendingSteps({ video: true }).map((step) => step.state), ['working', 'waiting', 'waiting', 'waiting'])
    assert.deepEqual(pendingSteps({ video: true }).map((step) => step.key), ['write', 'picture', 'video', 'ready'])
  })

  it('asks every 3 seconds while a run works, backs off after answers that did not come, and stops for a finished run', () => {
    assert.equal(nextPollDelay('picture'), POLL_MS)
    assert.equal(nextPollDelay('video', 0), 3000)
    assert.equal(nextPollDelay('writing', 1), 3000)
    assert.deepEqual([2, 3, 4, 5].map((failures) => nextPollDelay('picture', failures)), [6000, 12_000, 15_000, 15_000])
    assert.equal(nextPollDelay('picture', MAX_POLL_FAILURES), null, 'six failures in a row: give up and say so')
    for (const status of ['ready', 'done', 'failed'] as const) assert.equal(nextPollDelay(status), null, status)
  })
})

describe('hashtags', () => {
  it('keeps letters and digits behind one #, and drops what is left of nothing', () => {
    assert.equal(normaliseHashtag('ScholarClone'), '#ScholarClone')
    assert.equal(normaliseHashtag('##Open Day!'), '#OpenDay')
    assert.equal(normaliseHashtag('#2027'), '#2027')
    assert.equal(normaliseHashtag('#'), null)
    assert.equal(normaliseHashtag('!!'), null)
    assert.equal(normaliseHashtag('#शिक्षा'), null, 'the server keeps ASCII letters and digits only')
    assert.equal(normaliseHashtag('#a'), null, 'two characters at least')
    assert.equal(normaliseHashtag(`#${'x'.repeat(40)}`), `#${'x'.repeat(30)}`, 'and thirty at most')
  })

  it('adds several at once, never twice (case aside), and never more than eight', () => {
    assert.deepEqual(addHashtags(['#Aa'], 'bb, #Cc  #aA, x'), ['#Aa', '#bb', '#Cc'])
    assert.deepEqual(addHashtags([], '#t1 #t2 #t3 #t4 #t5 #t6 #t7 #t8 #t9 #t10'), ['#t1', '#t2', '#t3', '#t4', '#t5', '#t6', '#t7', '#t8'])
    assert.deepEqual(addHashtags(['#Aa'], '   '), ['#Aa'])
  })

  it('removes the one chosen, and writes the post text as the server does (words, a blank line, tags)', () => {
    assert.deepEqual(removeHashtag(['#A', '#B', '#C'], '#B'), ['#A', '#C'])
    assert.equal(composeMessage('Hello.  ', ['#A', '#B']), 'Hello.\n\n#A #B')
    assert.equal(composeMessage('Hello.', []), 'Hello.')
    const edits = editsFromDraft(run().draft!)
    assert.deepEqual(edits, { headline: 'Answers at midnight', caption: 'Parents ask at night.', hashtags: ['#ScholarClone', '#Admissions'] })
    assert.deepEqual(editsFromDraft({ ...run().draft!, hashtags: ['ScholarClone', '#ScholarClone', 'Open day'] }).hashtags, ['#ScholarClone', '#Openday'], 'a tag without its # gets one, and a repeat goes')
  })
})

describe('the big button of a finished run', () => {
  const viewer = makeViewer({ canDecide: true })
  const writer = makeViewer({ canDecide: false })
  const choose = (patch: Partial<AgentRun>, extra: { connectorIds?: number[]; viewer?: typeof viewer } = {}) =>
    primaryAction({ connectorIds: extra.connectorIds ?? [1], accountNames: ['Facebook Acme Academy'], run: run(patch), viewer: extra.viewer ?? viewer, now })

  it('with no account can only save a draft, and says how to send it', () => {
    const choice = choose({}, { connectorIds: [] })
    assert.deepEqual([choice.action, choice.label], ['draft', 'Save draft'])
    assert.match(choice.note, /Choose an account/)
  })

  it('"I check it first" sends for approval, with the time of the words as its time when there is one', () => {
    const plain = choose({})
    assert.deepEqual([plain.action, plain.label, plain.when, plain.confirm], ['submit', 'Send for approval', null, false])
    assert.match(plain.note, /Nothing goes out until an administrator approves it/)
    const timed = choose({ schedule: { when: at(2, 10).toISOString(), from: 'words' } })
    assert.equal(timed.action, 'submit')
    assert.equal(timed.when, at(2, 10).toISOString())
    assert.match(timed.note, /with .*10:00 AM.* the time in your words as its time/)
  })

  it('"without review" with a time schedules for it, names the time on the button, and does not ask first', () => {
    const choice = choose({ review: { asked: 'auto', effective: 'auto', note: null }, schedule: { when: at(2, 10).toISOString(), from: 'picker' } })
    assert.deepEqual([choice.action, choice.when, choice.confirm], ['release', at(2, 10).toISOString(), false])
    assert.match(choice.label, /^Schedule for \w{3} 2 Jan, 10:00 AM$/)
    assert.match(choice.note, /It goes out by itself on Facebook Acme Academy at .*the time you picked, without another check/)
  })

  it('"without review" with no time publishes now, and asks first because it goes public at once', () => {
    const choice = choose({ review: { asked: 'auto', effective: 'auto', note: null } })
    assert.deepEqual([choice.action, choice.label, choice.when, choice.confirm], ['release', 'Publish now', 'now', true])
    assert.match(choice.note, /goes live at once on Facebook Acme Academy/)
  })

  it('"without review" asked but not allowed is sent for approval instead (the server said so in `effective`)', () => {
    const choice = choose({ review: { asked: 'auto', effective: 'review', note: 'Another administrator must approve a post you wrote.' } })
    assert.deepEqual([choice.action, choice.label], ['submit', 'Send for approval'])
  })

  it('a writer is never offered to publish, even if the run says so', () => {
    const choice = choose({ review: { asked: 'auto', effective: 'auto', note: null } }, { viewer: writer })
    assert.deepEqual([choice.action, choice.label], ['submit', 'Send for approval'])
  })

  it('a time that has passed cannot be scheduled: the button is stopped and says why', () => {
    const choice = choose({ review: { asked: 'auto', effective: 'auto', note: null }, schedule: { when: at(1, 8).toISOString(), from: 'words' } })
    assert.equal(choice.action, 'release')
    assert.match(choice.problem ?? '', /has passed\. Write the post again with a later time/)
    assert.equal(choose({ schedule: { when: at(1, 8).toISOString(), from: 'words' } }).when, null, 'and a past time is not sent with an approval either')
  })

  it('a draft keeps a time that is still ahead and drops one that has passed', () => {
    assert.equal(draftChoice(run({ schedule: { when: at(2, 10).toISOString(), from: 'words' } }), now).when, at(2, 10).toISOString())
    assert.equal(draftChoice(run({ schedule: { when: at(1, 8).toISOString(), from: 'words' } }), now).when, null)
    assert.equal(draftChoice(run(), now).label, 'Save draft')
  })
})

describe('why the big button waits', () => {
  const edits = editsFromDraft(run().draft!)
  const submit = primaryAction({ connectorIds: [1], accountNames: ['Facebook Acme Academy'], run: run(), viewer: makeViewer({ canDecide: true }), now })

  it('names what the run is still doing', () => {
    assert.equal(blockedReason({ choice: submit, run: run({ status: 'writing' }), edits, problems: [] }), 'The agent is still writing the post.')
    assert.equal(blockedReason({ choice: submit, run: run({ status: 'picture' }), edits, problems: [] }), 'The picture is still being made.')
    assert.equal(blockedReason({ choice: submit, run: run({ status: 'video' }), edits, problems: [] }), 'The video is still being made.')
    assert.equal(blockedReason({ choice: submit, run: run({ status: 'ready' }), edits, problems: [] }), null)
  })

  it('shows the run\'s own sentence for a failure, and points to the card when the picture failed', () => {
    const failed = run({ status: 'failed', error: { code: 'llm_failed', message: 'The writing service did not answer.' } })
    assert.equal(blockedReason({ choice: submit, run: failed, edits, problems: [] }), 'The writing service did not answer.')
    const noPicture = run({ status: 'failed', error: { code: 'picture_failed', message: 'No picture could be made.' } })
    assert.match(blockedReason({ choice: submit, run: noPicture, edits, problems: [] }) ?? '', /Use the card instead/)
  })

  it('needs words, and the networks\' rules for everything but a draft', () => {
    assert.match(blockedReason({ choice: submit, run: run(), edits: { ...edits, caption: '  ' }, problems: [] }) ?? '', /no words/)
    assert.equal(blockedReason({ choice: submit, run: run(), edits, problems: ['Instagram allows 2,200 characters; this is 2,400.'] }), 'Instagram allows 2,200 characters; this is 2,400.')
    assert.equal(blockedReason({ choice: draftChoice(run(), now), run: run(), edits, problems: ['Instagram allows 2,200 characters; this is 2,400.'] }), null, 'a draft is not held up by them')
    const passed = { ...submit, problem: 'The time has passed.' }
    assert.equal(blockedReason({ choice: passed, run: run(), edits, problems: [] }), 'The time has passed.')
  })

  it('finds the rules a network would refuse the post for', () => {
    const accounts = [makeAccount({ id: 1 }), makeAccount({ id: 2, platform: 'instagram_business', account_name: 'acme', capabilities: { text: false, image: true, video: true, link: false, max_chars: 2200, image_types: ['image/jpeg'], video_types: ['video/mp4'], min_video_seconds: 3, max_video_seconds: 900 } }),
      makeAccount({ id: 5, platform: 'youtube', account_name: 'Acme Channel', capabilities: { text: false, image: false, video: true, link: true, max_chars: 3000, image_types: [], video_types: ['video/mp4'], min_video_seconds: null, max_video_seconds: null, title: { required: true, max_chars: 100 }, made_for_kids: true } })]
    const base = { edits, run: run(), attach: 'picture' as const, accounts }
    assert.deepEqual(postProblems({ ...base, connectorIds: [1] }), [])
    assert.deepEqual(postProblems({ ...base, connectorIds: [] }), [], 'no account, nothing to judge')
    assert.deepEqual(postProblems({ ...base, edits: { ...edits, caption: 'a'.repeat(2300) }, connectorIds: [1, 2] }), ['The text is 2327 characters; Instagram allows 2,200.'], 'Instagram alone is over: 2,300 characters, a blank line and the tags')
    assert.deepEqual(postProblems({ ...base, connectorIds: [5] }), ['YouTube takes only a video. Switch on Video and write the post again, or untick Acme Channel.'], 'a picture cannot go to YouTube, and the sentence says what to do')
    const withVideo = run({ video: { state: 'ready', url: 'https://cdn.example/v.mp4', duration_ms: 12_000, note: null } })
    assert.deepEqual(postProblems({ ...base, run: withVideo, attach: 'video', connectorIds: [5] }), [], 'a video can, and the headline is its title')
    assert.deepEqual(postProblems({ ...base, run: withVideo, attach: 'video', edits: { ...edits, headline: '' }, connectorIds: [5] }), ['YouTube needs a title.'])
  })
})

describe('which file goes with the post', () => {
  const withVideo = run({ video: { state: 'ready', url: 'https://cdn.example/v.mp4', duration_ms: 12_000, note: null } })
  const accounts = [makeAccount({ id: 1 }), makeAccount({ id: 5, platform: 'youtube', capabilities: { text: false, image: false, video: true, link: true, max_chars: 3000, image_types: [], video_types: ['video/mp4'], min_video_seconds: null, max_video_seconds: null } })]

  it('offers the picture, and the video once it is ready', () => {
    assert.deepEqual(availableAttach(run()), ['picture'])
    assert.deepEqual(availableAttach(withVideo), ['picture', 'video'])
    assert.deepEqual(availableAttach(run({ video: { state: 'working', url: null, duration_ms: null, note: null } })), ['picture'])
    assert.deepEqual(availableAttach(run({ picture: null })), [])
  })

  it('goes with the person\'s choice, the video for a network that takes nothing else, otherwise the picture', () => {
    assert.equal(chosenAttach(withVideo, null, ['facebook_page'], accounts), 'picture')
    assert.equal(chosenAttach(withVideo, 'video', ['facebook_page'], accounts), 'video')
    assert.equal(chosenAttach(withVideo, null, ['youtube'], accounts), 'video')
    assert.equal(chosenAttach(run(), 'video', ['facebook_page'], accounts), 'picture', 'a video that is not ready cannot be chosen')
    assert.equal(chosenAttach(run({ picture: null }), null, ['facebook_page'], accounts), null)
  })

  it('draws the previews from what goes with the post', () => {
    assert.deepEqual(previewMedia(withVideo, 'picture'), { kind: 'image', url: 'https://cdn.example/p.jpg' })
    assert.deepEqual(previewMedia(withVideo, 'video'), { kind: 'video', url: 'https://cdn.example/v.mp4', durationMs: 12_000 })
    assert.equal(previewMedia(withVideo, null), null)
  })
})

describe('what the server is asked, and what the person is told afterwards', () => {
  const edits = { headline: 'Answers at midnight', caption: 'My own words.', hashtags: ['#ScholarClone'] }

  it('sends the edited words, the accounts and what goes with the post', () => {
    const choice = primaryAction({ connectorIds: [1], accountNames: ['Facebook Acme Academy'], run: run(), viewer: makeViewer({ canDecide: true }), now })
    assert.deepEqual(toAcceptInput(choice, edits, [1], 'picture'), { action: 'submit', when: null, caption: 'My own words.', hashtags: ['#ScholarClone'], headline: 'Answers at midnight', connectorIds: [1], attach: 'picture' })
    assert.equal('attach' in toAcceptInput(choice, edits, [1], null), false, 'nothing to attach: the field is left out')
  })

  it('says what happened, and says why when the server did less than was asked', () => {
    const answer = (patch: Partial<ReturnType<typeof makePost>>, downgraded: Parameters<typeof acceptedMessage>[1]['downgraded'] = null) => ({ post: makePost(patch), downgraded })
    assert.equal(acceptedMessage({ action: 'draft' }, answer({ status: 'draft' })), 'Saved as a draft.')
    assert.equal(acceptedMessage({ action: 'submit' }, answer({ status: 'pending_approval' })), 'Sent for approval.')
    assert.match(acceptedMessage({ action: 'release' }, answer({ status: 'scheduled', scheduled_for: at(2, 10).toISOString() })), /^Scheduled for \w{3} 2 Jan, 10:00 AM/)
    assert.equal(acceptedMessage({ action: 'release' }, answer({ status: 'published' })), 'Published.')
    assert.equal(acceptedMessage({ action: 'submit' }, { ...answer({ status: 'pending_approval' }), notes: ['The caption was shortened to 3,000 characters.'] } as never), 'Sent for approval. The caption was shortened to 3,000 characters.', 'what the server changed is said')
    assert.equal(acceptedMessage({ action: 'release', when: 'now' }, answer({ status: 'scheduled', scheduled_for: at(1, 9).toISOString() })), 'Queued. It goes out within a minute.', 'a video sent now is queued, not published')
    assert.equal(acceptedMessage({ action: 'release' }, answer({ status: 'failed' })), 'It did not go out. Open the post to see why.')
    assert.match(acceptedMessage({ action: 'release' }, answer({ status: 'needs_check' })), /^Check the account/)
    assert.equal(
      acceptedMessage({ action: 'release' }, answer({ status: 'pending_approval' }, { to: 'submit', reason: 'Another administrator must approve a post you wrote.' })),
      'Sent for approval instead. Another administrator must approve a post you wrote.',
    )
    assert.equal(acceptedMessage({ action: 'release' }, answer({ status: 'draft' }, { to: 'draft', reason: 'No account can publish right now.' })), 'Saved as a draft instead. No account can publish right now.')
  })

  it('shows the server\'s own sentence for a refusal, and plain words for too many requests', () => {
    assert.equal(agentErrorSentence(new ApiError('Choose at least one account.', 422), 'x'), 'Choose at least one account.')
    assert.match(agentErrorSentence(new ApiError('Too Many Attempts.', 429), 'x'), /asked too many times in a minute/, 'the framework words say nothing to a person')
    assert.equal(agentErrorSentence(new ApiError('The agent has written as many posts as it may today. Try again tomorrow.', 429), 'x'), 'The agent has written as many posts as it may today. Try again tomorrow.', 'the daily limit is a 429 too, with a good sentence')
    assert.match(agentErrorSentence(new ApiError('API Error: 429 Too Many Requests', 429), 'x'), /asked too many times in a minute/)
    assert.match(agentErrorSentence(new ApiError('Not Found', 404), 'x'), /no longer there/)
    assert.equal(agentErrorSentence(null, 'The agent could not write the post.'), 'The agent could not write the post.')
  })
})

describe('the history of a post the agent wrote', () => {
  it('reads "Written by the agent" for the event the server records', () => {
    const [line] = historyLines({ ...makePost(), events: [{ action: 'agent_created', detail: null, by: null, at: '2027-01-08T05:00:00+00:00', target_id: null }] })
    assert.equal(line.sentence, 'Written by the agent')
    assert.equal(line.tone, 'neutral')
  })
})

describe('the words as the person typed them', () => {
  it('keeps the caption as typed: links, e-mails, emoji and tags stay; only the line breaks and the ends are made the same', () => {
    assert.equal(cleanCaption('  Join us https://example.com/open-day or mail hello@example.com #OpenDay  '), 'Join us https://example.com/open-day or mail hello@example.com #OpenDay')
    assert.equal(cleanCaption('One\r\nTwo\rThree'), 'One\nTwo\nThree')
    assert.equal(cleanHeadline('  A   long\n headline  '), 'A long headline')
    assert.equal(postText({ caption: 'See https://example.com', hashtags: ['#A1', '#B2'] }), 'See https://example.com\n\n#A1 #B2')
    assert.deepEqual([CAPTION_MAX, HEADLINE_MAX], [3000, 70])
  })
})

describe('minimal input', () => {
  it('says in one line what More options holds while it is closed', () => {
    assert.equal(optionsSummary(form(), options()), 'Agent picks the product, auto picture, you check first')
    assert.equal(optionsSummary(form({ productKey: 'scholarclone', pictureMode: 'card', video: true, review: 'auto' }), options()), 'ScholarClone, designed card, with a video, publishes without review')
    assert.equal(optionsSummary(form({ daily: true, dailyTime: '09:30' }), options()), 'Agent picks the product, auto picture, you check first, every day at 09:30')
    assert.match(optionsSummary(form({ whenChoice: 'picker', whenLocal: '2027-01-02T10:00' }), options()), /Agent picks the product, auto picture, \w{3} 2 Jan, 10:00 AM, you check first/)
  })

  it('asks a daily agent that publishes by itself in plain words, with the time, the days and the accounts', () => {
    assert.equal(dailyPublishQuestion({ dailyTime: '10:00', weekdays: '1111111' }, options(), ['Facebook Acme Academy']), 'This agent will publish every day at 10:00 (Asia/Kolkata) on Facebook Acme Academy without anyone reading the post first.')
    assert.match(dailyPublishQuestion({ dailyTime: '08:15', weekdays: '1111100' }, options(), ['Facebook A', 'Instagram b']), /publish Mon to Fri at 08:15 .* on Facebook A and Instagram b without anyone/)
  })

  it('shows the picture and video block only when there is a picture or the video is being made, and the video line only on its own step', () => {
    const picture = run({ status: 'picture', picture: null, steps: steps(['done', 'working', 'working', 'waiting']) })
    assert.equal(mediaVisible(picture), false)
    assert.equal(videoWorking(picture), true, 'the video step says working')
    assert.equal(videoWorking(run({ status: 'picture', picture: null, steps: steps(['done', 'working', 'waiting', 'waiting']) })), false, 'while the picture is made the video is not')
    assert.equal(mediaVisible(run({ status: 'video', picture: null })), true)
    assert.equal(videoWorking(run({ status: 'video' })), true)
    assert.equal(mediaVisible(run()), true)
  })

  it('lets a run that has its words have its picture made again, ready or failed', () => {
    assert.equal(canRedoPicture(run({ status: 'failed', error: { code: 'video_failed', message: 'x' } })), true)
    assert.equal(canRedoPicture(run({ status: 'ready' })), true)
    assert.equal(canRedoPicture(run({ status: 'failed', draft: null })), false)
    assert.equal(canRedoPicture(run({ status: 'picture' })), false)
  })
})
