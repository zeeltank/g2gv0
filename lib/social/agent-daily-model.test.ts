import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import type { AgentRun, AgentRunSummary, AgentStep, DailyAgent } from '@/services/social/agent'
import {
  AUTO_CAUTION, EMPTY_TEXT, NO_ACCOUNT_CHOSEN, NO_DAY_CHOSEN, NO_PRODUCTS, NO_RUN_PLANNED, PAUSED_NEXT, POLL,
  accountsCaution, accountsView, anyRunWorking, deleteWords, lastRunTone, nextRunLabel, pollDelay, prettyKey, productsLine, progressLine, runErrorSentence, runHeadline, runToSummary,
  runAutoWords, runProgress, scheduleLine, shownRun, sortAgents, statusNotice, statusSwitch,
} from './agent-daily-model'
import { makeAccount } from './workspace-test-kit'

const summary = (patch: Partial<AgentRunSummary> = {}): AgentRunSummary => ({
  id: 5, status: 'done', source: 'daily', agent_id: 1, product_label: 'ScholarClone', headline: 'Open day on Saturday', image_provider: 'card', post: { id: 41, status: 'pending_approval' }, error: null, created_at: '2027-01-11T04:30:00.000Z', ...patch,
})

const agent = (patch: Partial<DailyAgent> = {}): DailyAgent => ({
  id: 1, name: 'Daily product post', status: 'active', product_keys: ['scholarclone'], connector_ids: [1, 2], run_time: '10:00', timezone: 'Asia/Kolkata', weekdays: '1111111', approval: 'review',
  picture_mode: 'auto', video: false, brief: '', last_run: null, next_run_at: '2027-01-12T04:30:00.000Z', created_by_name: 'Maya', ...patch,
})

const step = (key: AgentStep['key'], state: AgentStep['state'], note: string | null = null): AgentStep => ({ key, state, note })
const run = (patch: Partial<AgentRun> = {}): AgentRun => ({
  id: 9, status: 'picture', source: 'manual', agent_id: 1, product: { key: 'scholarclone', label: 'ScholarClone' }, brief: '', draft: null,
  steps: [step('write', 'done'), step('picture', 'working'), step('video', 'skipped'), step('ready', 'waiting')],
  picture: null, video: { state: 'off', url: null, duration_ms: null, note: null }, schedule: { when: null, from: null }, review: { asked: 'review', effective: 'review', note: null }, llm: 'deepseek',
  connector_ids: [1], picture_mode: 'auto', want_video: false, post: null, error: null, created_at: '2027-01-11T04:30:00.000Z', finished_at: null, ...patch,
})

describe('the empty state points at the words the other screens really use', () => {
  const source = (file: string) => readFileSync(path.join(process.cwd(), 'components/domain/crm/social', file), 'utf8')

  it('names the choice and the switch exactly as the chooser and the agent form carry them', () => {
    // Read from the other screens' own source, so a rename there fails here instead of leaving two screens that say different words.
    assert.ok(source('social-agent-chooser.tsx').includes("'Let the agent write it'"), 'the choice that opens the agent')
    assert.ok(source('social-agent-form.tsx').includes('aria-label="Repeat every day"'), 'the switch that starts a daily agent')
    assert.equal(EMPTY_TEXT, 'Open New post, choose “Let the agent write it” and switch on “Repeat every day”.')
  })
})

describe('sortAgents', () => {
  it('puts the agents that are on first, then orders by name without minding case, with numbers in order', () => {
    const list = [
      agent({ id: 1, name: 'Alpha', status: 'paused' }), agent({ id: 2, name: 'beta' }), agent({ id: 3, name: 'Alpha 10' }), agent({ id: 4, name: 'alpha 2' }), agent({ id: 5, name: 'Zed', status: 'paused' }),
    ]
    assert.deepEqual(sortAgents(list).map((entry) => entry.name), ['alpha 2', 'Alpha 10', 'beta', 'Alpha', 'Zed'])
  })

  it('keeps two agents with the same name in the order of their ids, and does not change the list it was given', () => {
    const list = [agent({ id: 8, name: 'Same' }), agent({ id: 3, name: 'Same' })]
    assert.deepEqual(sortAgents(list).map((entry) => entry.id), [3, 8])
    assert.deepEqual(list.map((entry) => entry.id), [8, 3])
  })
})

describe('scheduleLine', () => {
  it('says the days with the time and the zone', () => {
    assert.equal(scheduleLine(agent()), 'Every day at 10:00 Asia/Kolkata')
    assert.equal(scheduleLine(agent({ weekdays: '1111100', run_time: '09:30' })), 'Mon to Fri at 09:30 Asia/Kolkata')
    assert.equal(scheduleLine(agent({ weekdays: '1010100' })), 'Mon, Wed, Fri at 10:00 Asia/Kolkata')
  })

  it('says plainly that an agent with no day never runs, instead of "Never at 10:00"', () => {
    assert.equal(scheduleLine(agent({ weekdays: '0000000' })), NO_DAY_CHOSEN)
  })
})

describe('productsLine', () => {
  it('says "The agent picks" when no product is named', () => {
    assert.equal(productsLine([]), NO_PRODUCTS)
    assert.equal(NO_PRODUCTS, 'The agent picks')
  })

  it('uses the product names, and a readable form of a key whose name is not known', () => {
    assert.equal(productsLine(['scholarclone', 'g2g'], { scholarclone: 'ScholarClone', g2g: 'G2G' }), 'ScholarClone, G2G')
    assert.equal(productsLine(['enterprise_brain']), 'Enterprise brain')
    assert.equal(productsLine(['g2g', 'enterprise_brain'], { g2g: 'G2G' }), 'G2G, Enterprise brain')
    assert.equal(prettyKey('a-b_c'), 'A b c')
  })
})

describe('the accounts of an agent', () => {
  const accounts = [
    makeAccount({ id: 1, platform: 'facebook_page', name: 'Triz Academy' }),
    makeAccount({ id: 2, platform: 'instagram_business', name: 'trizacademy' }),
    makeAccount({ id: 3, platform: 'linkedin', name: 'Triz Ltd', ready: false, needs_reconnect: true }),
    makeAccount({ id: 4, platform: 'facebook_page', name: 'Triz School' }),
  ]

  it('reads the connector ids through the connected accounts: names, one logo per network, nothing to warn about', () => {
    const mine = agent({ connector_ids: [1, 2, 4] })
    const view = accountsView(mine, accounts)
    assert.deepEqual(view.platforms, ['facebook_page', 'instagram_business'])
    assert.deepEqual(view.names, ['Triz Academy', 'trizacademy', 'Triz School'])
    assert.equal(view.missing, 0)
    assert.equal(accountsCaution(mine, view), null)
  })

  it('names an account that is no longer connected and one whose publishing needs renewing', () => {
    const mine = agent({ connector_ids: [1, 3, 9] })
    const view = accountsView(mine, accounts)
    assert.equal(view.missing, 1)
    assert.deepEqual(view.notReady, ['Triz Ltd'])
    assert.equal(accountsCaution(mine, view), '1 account is no longer connected. Publishing needs renewing for Triz Ltd.')
    const gone = agent({ connector_ids: [8, 9] })
    assert.equal(accountsCaution(gone, accountsView(gone, accounts)), '2 accounts are no longer connected.')
  })

  it('says when no account is chosen at all', () => {
    const none = agent({ connector_ids: [] })
    assert.equal(accountsCaution(none, accountsView(none, accounts)), NO_ACCOUNT_CHOSEN)
  })
})

describe('nextRunLabel', () => {
  const at = '2027-01-12T04:30:00.000Z' // Tuesday 12 Jan 2027, 10:00 in Asia/Kolkata
  const label = (now: string, patch: Partial<DailyAgent> = {}) => nextRunLabel(agent({ next_run_at: at, ...patch }), new Date(now))

  it('names the weekday when the run is two to six days away', () => {
    assert.equal(label('2027-01-10T05:00:00.000Z'), 'Next: Tue 10:00')
  })

  it('says Today and Tomorrow', () => {
    assert.equal(label('2027-01-12T01:00:00.000Z'), 'Next: Today 10:00')
    assert.equal(label('2027-01-11T10:00:00.000Z'), 'Next: Tomorrow 10:00')
  })

  it('gives the date when the run is a week or more away, and for a time that has already passed', () => {
    assert.equal(label('2027-01-02T00:00:00.000Z'), 'Next: Tue 12 Jan, 10:00')
    assert.equal(nextRunLabel(agent({ next_run_at: '2027-01-05T04:30:00.000Z' }), new Date('2027-01-10T05:00:00.000Z')), 'Next: Tue 5 Jan, 10:00')
  })

  it('counts the days in the agent\'s own zone, not in UTC, and writes midnight as 00:00', () => {
    // 20:00 UTC on the 12th is 01:30 on the 13th in Kolkata: tomorrow there, though the same date in UTC
    assert.equal(nextRunLabel(agent({ next_run_at: '2027-01-12T20:00:00.000Z' }), new Date('2027-01-12T10:00:00.000Z')), 'Next: Tomorrow 01:30')
    assert.equal(nextRunLabel(agent({ next_run_at: '2027-01-12T18:30:00.000Z' }), new Date('2027-01-12T10:00:00.000Z')), 'Next: Tomorrow 00:00')
  })

  it('has no next run for a paused agent, and says so when the server gave no time or one that is not a date', () => {
    assert.equal(label('2027-01-10T05:00:00.000Z', { status: 'paused' }), PAUSED_NEXT)
    assert.equal(label('2027-01-10T05:00:00.000Z', { next_run_at: null }), NO_RUN_PLANNED)
    assert.equal(label('2027-01-10T05:00:00.000Z', { next_run_at: 'not a date' }), NO_RUN_PLANNED)
  })

  it('does not fail on a zone name the browser does not know', () => {
    assert.match(label('2027-01-10T05:00:00.000Z', { timezone: 'Mars/Olympus' }), /^Next: /)
    assert.match(label('2027-01-10T05:00:00.000Z', { timezone: '' }), /^Next: /)
  })
})

describe('lastRunTone', () => {
  it('reads each status at a glance', () => {
    assert.equal(lastRunTone(null), 'none')
    for (const status of ['writing', 'picture', 'video'] as const) assert.equal(lastRunTone(summary({ status })), 'working', status)
    assert.equal(lastRunTone(summary({ status: 'ready' })), 'attention')
    assert.equal(lastRunTone(summary({ status: 'done' })), 'good')
    assert.equal(lastRunTone(summary({ status: 'failed' })), 'bad')
  })
})

describe('what a run says about itself', () => {
  it('gives the server\'s sentence for a run that did not finish, and a plain one when there is none', () => {
    assert.equal(runErrorSentence(summary({ status: 'failed', error: { code: 'llm_down', message: 'The writing service did not answer.' } })), 'The writing service did not answer.')
    assert.equal(runErrorSentence(summary({ status: 'failed', error: null })), 'The run did not finish and no reason was given.')
    assert.equal(runErrorSentence(summary({ status: 'failed', error: { code: 'x', message: '  ' } })), 'The run did not finish and no reason was given.')
    assert.equal(runErrorSentence(summary({ status: 'done' })), null)
  })

  it('names a run by its headline, or by what it was doing when it has none', () => {
    assert.equal(runHeadline(summary({ headline: '  Open day  ' })), 'Open day')
    assert.equal(runHeadline(summary({ headline: null, status: 'failed' })), 'Nothing was written')
    assert.equal(runHeadline(summary({ headline: null, status: 'picture' })), 'Making the picture')
    assert.equal(runHeadline(summary({ headline: '', status: 'done' })), 'No headline')
  })

  it('makes the short form of a whole run', () => {
    const full = run({
      status: 'done', source: 'daily', post: { id: 77, status: 'pending_approval' },
      draft: { headline: 'Admissions are open', caption: 'c', hashtags: [], cta: '', image_prompt: '', kicker: '', icon: '', motif: '', theme: '', product: 'scholarclone', schedule_when: null, publish_without_review: false },
      picture: { url: 'https://cdn.example/a.jpg', provider: 'cloudflare', note: null },
    })
    assert.deepEqual(runToSummary(full), {
      id: 9, status: 'done', source: 'daily', agent_id: 1, product_label: 'ScholarClone', headline: 'Admissions are open', image_provider: 'cloudflare', post: { id: 77, status: 'pending_approval' }, error: null, created_at: '2027-01-11T04:30:00.000Z',
    })
    assert.deepEqual(runToSummary(run({ product: null })).product_label, null)
    assert.equal(runToSummary(run()).headline, null, 'no draft yet: no headline')
  })
})

describe('progressLine', () => {
  it('says the step it is on and how many there are, leaving out a video nobody asked for', () => {
    assert.equal(progressLine(run()), 'Making the picture… step 2 of 3.')
    assert.equal(progressLine(run({ steps: [step('write', 'done'), step('picture', 'working'), step('video', 'waiting'), step('ready', 'waiting')] })), 'Making the picture… step 2 of 4.')
    assert.equal(progressLine(run({ status: 'video', steps: [step('write', 'done'), step('picture', 'done'), step('video', 'working'), step('ready', 'waiting')] })), 'Making the video… step 3 of 4.')
    assert.equal(progressLine(run({ status: 'writing', steps: [step('write', 'working'), step('picture', 'waiting'), step('video', 'skipped'), step('ready', 'waiting')] })), 'Writing the post… step 1 of 3.')
  })

  it('adds the step\'s own note after it', () => {
    const noted = run({ steps: [step('write', 'done'), step('picture', 'working', 'Hugging Face credit is finished, so the card is used.'), step('video', 'skipped'), step('ready', 'waiting')] })
    assert.equal(progressLine(noted), 'Making the picture… step 2 of 3. Hugging Face credit is finished, so the card is used.')
  })

  it('falls back to the status when no step is marked as working', () => {
    assert.equal(progressLine(run({ steps: [] })), 'Making the picture…')
  })

  it('says how a finished run ended', () => {
    assert.equal(progressLine(run({ status: 'ready' })), 'Ready to check')
    assert.equal(progressLine(run({ status: 'done' })), 'Post created')
    assert.equal(progressLine(run({ status: 'failed', error: { code: 'picture_failed', message: 'No picture could be made.' } })), 'No picture could be made.')
    assert.equal(progressLine(run({ status: 'failed', error: null })), 'The run did not finish and no reason was given.')
  })
})

describe('which run the row shows', () => {
  it('shows the list\'s last run when this person started nothing', () => {
    const last = summary({ id: 5 })
    assert.equal(shownRun(last, null), last)
    assert.equal(shownRun(null, null), null)
  })

  it('shows the run this person started while it is worked on, even before the list has heard of it', () => {
    const live = run({ id: 9, status: 'picture' })
    assert.equal(shownRun(summary({ id: 5 }), live)?.id, 9)
    assert.equal(shownRun(null, live)?.status, 'picture')
    assert.equal(shownRun(summary({ id: 9, status: 'picture' }), live)?.id, 9)
  })

  it('goes back to the list once the run has ended (the list also knows what happened to the post), but not while the list is behind', () => {
    const ended = run({ id: 9, status: 'done', post: { id: 77, status: 'pending_approval' } })
    const later = summary({ id: 9, status: 'done', post: { id: 77, status: 'scheduled' } })
    assert.equal(shownRun(later, ended), later)
    assert.equal(shownRun(summary({ id: 5 }), ended)?.id, 9, 'the list has not caught up yet')
    assert.equal(shownRun(summary({ id: 12 }), ended)?.id, 12, 'a newer run from the list wins')
    assert.equal(shownRun(summary({ id: 12 }), run({ id: 9, status: 'picture' }))?.id, 12, 'also over a run that was still being followed')
  })

  it('says what is being worked on: in detail for the run being followed, plainly for any other', () => {
    const live = run({ id: 9 })
    assert.equal(runProgress(summary({ id: 9, status: 'picture' }), live), 'Making the picture… step 2 of 3.')
    assert.equal(runProgress(summary({ id: 4, status: 'video' }), live), 'Making the video…')
    assert.equal(runProgress(summary({ id: 4, status: 'writing' }), null), 'Writing the post…')
    assert.equal(runProgress(summary({ id: 4, status: 'done' }), null), null)
    assert.equal(runProgress(null, live), null)
  })
})

describe('the pace of reading the list', () => {
  it('reads every few seconds while an agent has a run being worked on, and every fifteen otherwise', () => {
    const idle = [agent({ last_run: summary({ status: 'done' }) }), agent({ id: 2, last_run: null })]
    const busy = [...idle, agent({ id: 3, last_run: summary({ id: 6, status: 'picture' }) })]
    assert.equal(anyRunWorking(idle), false)
    assert.equal(anyRunWorking(busy), true)
    assert.equal(anyRunWorking(null), false)
    assert.equal(pollDelay(idle), POLL.idle)
    assert.equal(pollDelay(busy), POLL.working)
    assert.equal(pollDelay(null), POLL.idle)
    assert.ok(POLL.working < POLL.idle)
  })
})

describe('what a button does and says', () => {
  it('offers Pause to an agent that is on and Resume to one that is paused', () => {
    assert.deepEqual(statusSwitch(agent()), { next: 'paused', label: 'Pause', busy: 'Pausing…' })
    assert.deepEqual(statusSwitch(agent({ status: 'paused' })), { next: 'active', label: 'Resume', busy: 'Resuming…' })
  })

  it('says what the server did, from the agent as the server now has it', () => {
    const now = new Date('2027-01-10T05:00:00.000Z')
    assert.equal(statusNotice(agent({ status: 'paused' }), now), '“Daily product post” is paused. It does not run until you resume it.')
    assert.equal(statusNotice(agent(), now), '“Daily product post” is on again. Next: Tue 10:00')
  })

  it('asks before a delete in words that say what it costs', () => {
    const words = deleteWords(agent())
    assert.equal(words.title, 'Delete “Daily product post”?')
    assert.match(words.description, /cannot be brought back/)
    assert.equal(words.label, 'Delete agent')
  })

  it('asks before "Run now" on an agent that posts without anyone checking, and says what it risks', () => {
    const words = runAutoWords(agent({ approval: 'auto' }))
    assert.equal(words.title, 'Run “Daily product post” now?')
    assert.match(words.description, /posts without anyone checking/)
    assert.match(words.description, /Pause it instead/)
    assert.equal(words.label, 'Run now')
  })

  it('has the one sentence that warns about an agent that posts without anyone checking', () => {
    assert.equal(AUTO_CAUTION, 'Posts without anyone checking. Pause it to stop.')
  })
})
