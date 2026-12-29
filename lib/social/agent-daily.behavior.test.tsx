import { strict as assert } from 'node:assert'
import { afterEach, describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// The real Daily agents drawer rendered in jsdom with `socialAgentService` replaced by a small server that remembers what it was told: what the list shows, which calls go out and in
// which order, what the person is told when the server says no, and that nothing keeps asking once the drawer is closed. Nothing here reaches a network.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
const domGlobals = Object.getOwnPropertyNames(dom.window).filter((n) => /^(HTML\w*Element|SVG\w*Element|Element|Node|Document|DocumentFragment|ShadowRoot|\w*Event|MutationObserver|DOMRect|CSSStyleDeclaration|getComputedStyle|requestAnimationFrame|cancelAnimationFrame|getSelection|NodeFilter|TreeWalker|Range|Selection|DOMParser|XMLSerializer|AbortController|AbortSignal|Text|Comment|Attr|NodeList|HTMLCollection|DOMTokenList|localStorage|sessionStorage)$/.test(n))
for (const name of domGlobals) {
  const v = (dom.window as unknown as Record<string, unknown>)[name]
  if (v !== undefined) Object.defineProperty(globalThis, name, { value: v, configurable: true, writable: true })
}
class NoopObserver { observe() {} unobserve() {} disconnect() {} }
Object.assign(globalThis, { ResizeObserver: NoopObserver })
;(globalThis as { self?: unknown }).self ??= globalThis
dom.window.Element.prototype.scrollIntoView = () => {}

import type { AgentRun, AgentRunSummary, AgentStep, DailyAgent } from '@/services/social/agent'
import { makeAccount, makeViewer } from './workspace-test-kit'

const hours = (count: number) => new Date(Date.now() + count * 3_600_000).toISOString()

const accounts = [
  makeAccount({ id: 1, platform: 'facebook_page', name: 'Triz Academy' }),
  makeAccount({ id: 2, platform: 'instagram_business', name: 'trizacademy' }),
]
const context = { token: 't', subInstituteId: '1', syear: '2026', userId: '7', organizationId: '1', orgType: 'school', profileId: '1' }

const summary = (patch: Partial<AgentRunSummary> = {}): AgentRunSummary => ({
  id: 3, status: 'done', source: 'daily', agent_id: 1, product_label: 'ScholarClone', headline: 'Open day on Saturday', image_provider: 'card', post: { id: 30, status: 'pending_approval' }, error: null, created_at: hours(-24), ...patch,
})
const agent = (patch: Partial<DailyAgent> = {}): DailyAgent => ({
  id: 1, name: 'Daily product post', status: 'active', product_keys: ['scholarclone'], connector_ids: [1, 2], run_time: '10:00', timezone: 'Asia/Kolkata', weekdays: '1111111', approval: 'review',
  picture_mode: 'auto', video: false, brief: '', last_run: summary(), next_run_at: hours(20), created_by_name: 'Maya', ...patch,
})
const auto = agent({ id: 2, name: 'Weekly campaign', approval: 'auto', product_keys: [], connector_ids: [1], last_run: null, run_time: '09:30', weekdays: '1111100' })

const step = (key: AgentStep['key'], state: AgentStep['state'], note: string | null = null): AgentStep => ({ key, state, note })
const run = (patch: Partial<AgentRun> = {}): AgentRun => ({
  id: 9, status: 'picture', source: 'manual', agent_id: 1, product: { key: 'scholarclone', label: 'ScholarClone' }, brief: '', draft: null,
  steps: [step('write', 'done'), step('picture', 'working'), step('video', 'skipped'), step('ready', 'waiting')],
  picture: null, video: { state: 'off', url: null, duration_ms: null, note: null }, schedule: { when: null, from: null }, review: { asked: 'review', effective: 'review', note: null }, llm: 'deepseek',
  connector_ids: [1, 2], picture_mode: 'auto', want_video: false, post: null, error: null, created_at: hours(0), finished_at: null, ...patch,
})
const finished = (patch: Partial<AgentRun> = {}): AgentRun => run({
  status: 'done', steps: [step('write', 'done'), step('picture', 'done'), step('video', 'skipped'), step('ready', 'done')], post: { id: 77, status: 'pending_approval' },
  draft: { headline: 'Admissions are open', caption: 'c', hashtags: [], cta: '', image_prompt: '', kicker: '', icon: '', motif: '', theme: '', product: 'scholarclone', schedule_when: null, publish_without_review: false },
  picture: { url: 'https://cdn.example/a.jpg', provider: 'card', note: null }, finished_at: hours(0), ...patch,
})

interface Script {
  agents?: DailyAgent[]
  /** What "Run now" answers (or the refusal). */
  runNow?: AgentRun | Error
  /** What the run is asked about once the test sets `server.finish`. */
  final?: AgentRun
  runs?: AgentRunSummary[]
  failRuns?: Error
  failStatus?: Error
  failDelete?: Error
  /** The first reads of the list that fail. */
  listFailures?: Error[]
  /** Holds the answer of the nth read of the list back until the promise is settled (the answer is the list as it was when the read started). */
  hold?: (read: number) => Promise<void> | undefined
  working?: number
  idle?: number
}

type Call = [string, ...unknown[]]

// A drawer left mounted by a failing test would keep its timers running and the test process would never end: every drawer is closed after its test, pass or fail.
const mounted: { close: () => Promise<void> }[] = []
afterEach(async () => {
  for (const screen of mounted.splice(0)) await screen.close().catch(() => {})
})

async function mount(script: Script = {}) {
  const { socialAgentService } = await import('@/services/social/agent')
  const { POLL, runToSummary } = await import('@/lib/social/agent-daily-model')
  const { default: SocialAgentDaily } = await import('@/components/domain/crm/social/social-agent-daily')
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')

  POLL.working = script.working ?? 25
  POLL.idle = script.idle ?? 1000

  const calls: Call[] = []
  const server = { agents: JSON.parse(JSON.stringify(script.agents ?? [])) as DailyAgent[], finish: false, reads: 0, polls: 0 }
  const setLastRun = (id: number, source: AgentRun) => {
    const found = server.agents.find((entry) => entry.id === id)
    if (found) found.last_run = runToSummary(source)
  }
  const svc = socialAgentService as unknown as Record<string, unknown>
  svc.agents = async () => {
    const read = ++server.reads
    calls.push(['agents'])
    const failure = script.listFailures?.shift()
    if (failure) throw failure
    const snapshot = JSON.parse(JSON.stringify(server.agents)) as DailyAgent[]
    await script.hold?.(read)
    return { status: 1, data: { agents: snapshot } }
  }
  svc.options = async () => ({ status: 1, data: { products: [{ key: 'scholarclone', label: 'ScholarClone', summary: '', live: true }, { key: 'g2g', label: 'G2G', summary: '', live: false }] } })
  svc.runAgentNow = async (_c: unknown, id: number) => {
    calls.push(['runAgentNow', id])
    if (script.runNow instanceof Error) throw script.runNow
    const started = script.runNow ?? run()
    setLastRun(id, started)
    return { status: 1, data: started }
  }
  svc.run = async (_c: unknown, id: number) => {
    server.polls += 1
    calls.push(['run', id])
    const answer = server.finish ? (script.final ?? finished()) : (script.runNow instanceof Error || !script.runNow ? run() : script.runNow)
    setLastRun(answer.agent_id ?? 0, answer)
    return { status: 1, data: answer }
  }
  svc.runs = async (_c: unknown, query: unknown) => {
    calls.push(['runs', query])
    if (script.failRuns) throw script.failRuns
    return { status: 1, data: { runs: script.runs ?? [] } }
  }
  svc.setAgentStatus = async (_c: unknown, id: number, status: 'active' | 'paused') => {
    calls.push(['setAgentStatus', id, status])
    if (script.failStatus) throw script.failStatus
    const found = server.agents.find((entry) => entry.id === id)!
    found.status = status
    found.next_run_at = status === 'paused' ? null : hours(20)
    return { status: 1, data: JSON.parse(JSON.stringify(found)) as DailyAgent }
  }
  svc.deleteAgent = async (_c: unknown, id: number) => {
    calls.push(['deleteAgent', id])
    if (script.failDelete) throw script.failDelete
    server.agents = server.agents.filter((entry) => entry.id !== id)
    return { status: 1, data: null }
  }

  const opener = document.createElement('button')
  opener.textContent = 'Daily agents'
  document.body.appendChild(opener)
  opener.focus()

  const posts: number[] = []
  let closed = 0
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const settle = (ms = 30) => React.act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)) })
  await React.act(async () => {
    root.render(React.createElement(SocialAgentDaily, { context, accounts, viewer: makeViewer({ userId: 7, canDecide: true }), onClose: () => { closed += 1 }, onOpenPost: (id: number) => { posts.push(id) } }))
  })
  await settle()

  const sheet = () => document.querySelector('[role="dialog"]')
  const buttons = (within: ParentNode = document) => [...within.querySelectorAll('button')]
  const button = (label: string, within: ParentNode = document) => buttons(within).find((b) => b.textContent?.trim() === label)
  const click = async (el: Element | null | undefined, what = 'element') => {
    assert.ok(el, `${what} not found in: ${(document.body.textContent ?? '').slice(0, 800)}`)
    await React.act(async () => { (el as HTMLElement).click() })
    await settle()
  }
  const row = (name: string) => [...document.querySelectorAll('li[data-agent-id]')].find((li) => li.querySelector('h3')?.textContent === name) as HTMLElement | undefined
  const rowNames = () => [...document.querySelectorAll('li[data-agent-id] h3')].map((h) => h.textContent)
  const dialog = () => document.querySelector('[role="alertdialog"]')
  const text = () => document.body.textContent ?? ''
  const count = (name: string) => calls.filter((call) => call[0] === name).length
  let unmounted = false
  /** What the workspace does when it takes the drawer away: the tree goes, the button that opened it stays. */
  const unmount = async () => {
    if (unmounted) return
    unmounted = true
    await React.act(async () => root.unmount())
    host.remove()
  }
  let ended = false
  const screen = {
    calls, server, posts, opener, closed: () => closed, sheet, button, buttons, click, row, rowNames, dialog, text, count, settle, act: React.act, unmount,
    close: async () => {
      if (ended) return
      ended = true
      await unmount()
      opener.remove()
    },
  }
  mounted.push(screen)
  return screen
}

describe('the daily agents drawer: the list', () => {
  it('says what it is and how to start an agent when there is none, and shows no made-up rows', async () => {
    const screen = await mount({ agents: [] })
    assert.match(screen.sheet()?.textContent ?? '', /Daily agents/)
    assert.match(screen.text(), /Each agent writes a post for its products every day\. By default the post waits for someone to approve it\./)
    assert.match(screen.text(), /No daily agent yet/)
    assert.match(screen.text(), /Open New post, choose “Let the agent write it” and switch on “Repeat every day”\./)
    assert.equal(screen.rowNames().length, 0)
    assert.ok(!screen.button('Run now') && !screen.button('Delete'), 'nothing to act on')
    await screen.close()
  })

  it('shows an agent that waits for approval and one that posts by itself, and the caution only on the second', async () => {
    const screen = await mount({ agents: [agent(), auto] })
    assert.deepEqual(screen.rowNames(), ['Daily product post', 'Weekly campaign'])

    const first = screen.row('Daily product post')!
    assert.match(first.textContent ?? '', /ScholarClone/, 'the product name, not its key')
    assert.match(first.textContent ?? '', /Every day at 10:00 Asia\/Kolkata/)
    assert.match(first.textContent ?? '', /Next: (Today|Tomorrow|[A-Z][a-z]{2}) \d{2}:\d{2}/)
    assert.match(first.textContent ?? '', /Waits for approval/)
    assert.ok(!/Posts without anyone checking/.test(first.textContent ?? ''), 'no caution for an agent that is checked')
    assert.ok(first.querySelector('[aria-label="Facebook, Instagram"]'), 'one logo per network of its accounts')
    assert.match(first.textContent ?? '', /Triz Academy, trizacademy/)
    assert.match(first.textContent ?? '', /Active/)

    const second = screen.row('Weekly campaign')!
    assert.match(second.textContent ?? '', /The agent picks/)
    assert.match(second.textContent ?? '', /Mon to Fri at 09:30 Asia\/Kolkata/)
    assert.match(second.textContent ?? '', /Posts by itself/)
    assert.match(second.textContent ?? '', /Posts without anyone checking\. Pause it to stop\./)
    assert.match(second.textContent ?? '', /It has not run yet\./)
    assert.equal(screen.text().split('Posts without anyone checking. Pause it to stop.').length - 1, 1, 'said once')
    await screen.close()
  })

  it('shows the last run: its result, the picture source, where the post stands, and a way into the post', async () => {
    const screen = await mount({ agents: [agent()] })
    const first = screen.row('Daily product post')!
    assert.match(first.textContent ?? '', /Post created/)
    assert.match(first.textContent ?? '', /Open day on Saturday/)
    assert.match(first.textContent ?? '', /Designed card/)
    assert.match(first.textContent ?? '', /Post: Waiting for approval/)
    assert.equal(first.querySelector('dd[aria-live="polite"]')?.textContent?.includes('Post created'), true, 'the last run is announced when it changes by itself')
    await screen.click(screen.button('Open post', first), 'Open post')
    assert.deepEqual(screen.posts, [30])
    await screen.close()
  })

  it('says it plainly when a run did not finish, with the server\'s own sentence and no way into a post that was never made', async () => {
    const failed = summary({ id: 4, status: 'failed', headline: null, image_provider: null, post: null, error: { code: 'picture_failed', message: 'No picture could be made. Nothing was posted.' } })
    const screen = await mount({ agents: [agent({ last_run: failed })] })
    const first = screen.row('Daily product post')!
    assert.match(first.textContent ?? '', /Did not finish/)
    assert.match(first.textContent ?? '', /No picture could be made\. Nothing was posted\./)
    assert.match(first.textContent ?? '', /Nothing was written/)
    assert.ok(!screen.button('Open post', first))
    await screen.close()
  })

  it('names an account that is no longer connected instead of showing a logo for it', async () => {
    const screen = await mount({ agents: [agent({ connector_ids: [1, 99] })] })
    assert.match(screen.row('Daily product post')?.textContent ?? '', /1 account is no longer connected\./)
    await screen.close()
  })

  it('reads the list again on its own, and shows what changed', async () => {
    const screen = await mount({ agents: [agent()], idle: 40 })
    assert.deepEqual(screen.rowNames(), ['Daily product post'])
    screen.server.agents.push(agent({ id: 5, name: 'Admissions reminder', last_run: null }))
    await screen.settle(130)
    assert.deepEqual(screen.rowNames(), ['Admissions reminder', 'Daily product post'])
    assert.ok(screen.count('agents') >= 2)
    await screen.close()
  })

  it('says the list could not be read, with the server\'s sentence, and reads it again on request', async () => {
    const { ApiError } = await import('@/services/core')
    const screen = await mount({ agents: [agent()], listFailures: [new ApiError('The server had a problem. Please try again in a moment.', 500)] })
    assert.match(screen.text(), /The daily agents could not be opened\./)
    assert.match(document.querySelector('[role="alert"]')?.textContent ?? '', /The server had a problem\. Please try again in a moment\./)
    assert.equal(screen.rowNames().length, 0)
    await screen.click(screen.button('Try again'), 'Try again')
    assert.deepEqual(screen.rowNames(), ['Daily product post'])
    assert.equal(document.querySelector('[role="alert"]'), null)
    await screen.close()
  })
})

describe('the daily agents drawer: pause, resume, run now, delete', () => {
  it('Pause asks the server, then shows the server\'s answer: Paused, Resume, and the agent moves below the ones that are on', async () => {
    const screen = await mount({ agents: [agent(), auto] })
    await screen.click(screen.button('Pause', screen.row('Daily product post')!), 'Pause')
    assert.deepEqual(screen.calls.filter((call) => call[0] === 'setAgentStatus'), [['setAgentStatus', 1, 'paused']])
    const first = screen.row('Daily product post')!
    assert.ok(screen.button('Resume', first) && !screen.button('Pause', first))
    assert.match(first.textContent ?? '', /Paused/)
    assert.match(first.textContent ?? '', /Paused: it does not run until you resume it\./)
    assert.deepEqual(screen.rowNames(), ['Weekly campaign', 'Daily product post'])
    assert.match(screen.text(), /“Daily product post” is paused\. It does not run until you resume it\./, 'the message says what the server did')
    await screen.click(screen.button('Resume', first), 'Resume')
    assert.deepEqual(screen.calls.filter((call) => call[0] === 'setAgentStatus')[1], ['setAgentStatus', 1, 'active'])
    assert.match(screen.text(), /“Daily product post” is on again\. Next: /)
    assert.deepEqual(screen.rowNames(), ['Daily product post', 'Weekly campaign'])
    await screen.close()
  })

  it('shows the server\'s sentence inside the row when pausing is refused, and leaves the agent as it was', async () => {
    const { ApiError } = await import('@/services/core')
    const screen = await mount({ agents: [agent(), auto], failStatus: new ApiError('Only an administrator can change this agent.', 403) })
    await screen.click(screen.button('Pause', screen.row('Weekly campaign')!), 'Pause')
    const alert = screen.row('Weekly campaign')!.querySelector('[role="alert"]')
    assert.equal(alert?.textContent, 'Only an administrator can change this agent.')
    assert.equal(screen.row('Daily product post')!.querySelector('[role="alert"]'), null, 'only that row')
    assert.ok(screen.button('Pause', screen.row('Weekly campaign')!), 'still on')
    await screen.close()
  })

  it('never lets a read that was on its way before a change put the old state back', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => { release = resolve })
    // Reads after the held one never answer, so the next timed read cannot put the right state back before the screen is looked at: only what the held answer does is seen.
    const never = new Promise<void>(() => undefined)
    const screen = await mount({ agents: [agent(), auto], idle: 30, hold: (read) => (read === 2 ? gate : read > 2 ? never : undefined) })
    await screen.settle(60) // the second read has started and is being held: it carries both agents as they are now
    assert.equal(screen.count('agents'), 2)
    await screen.click(screen.button('Pause', screen.row('Daily product post')!), 'Pause')
    assert.ok(screen.button('Resume', screen.row('Daily product post')!))
    await screen.act(async () => { release() })
    await screen.settle(10)
    assert.ok(screen.button('Resume', screen.row('Daily product post')!), 'the old answer was dropped: it is still paused')
    assert.match(screen.row('Daily product post')!.textContent ?? '', /Paused/)
    await screen.close()
  })

  it('Run now shows the progress of the run, then its result and a way into the post, and stops asking when it is done', async () => {
    const screen = await mount({ agents: [agent()], runNow: run(), final: finished() })
    await screen.click(screen.button('Run now'), 'Run now')
    assert.deepEqual(screen.calls.filter((call) => call[0] === 'runAgentNow'), [['runAgentNow', 1]])
    const first = () => screen.row('Daily product post')!
    assert.match(first().textContent ?? '', /Making the picture… step 2 of 3\./, 'a real step, not a spinner alone')
    assert.ok(!screen.button('Run now', first()), 'one run at a time')
    assert.equal((screen.button('Running…', first()) as HTMLButtonElement).disabled, true)
    assert.ok(!screen.button('Open post', first()), 'the post of the run before is not the post of this one')
    await screen.settle(80)
    assert.ok(screen.server.polls >= 2, 'it keeps asking about the run while it is worked on')

    screen.server.finish = true
    await screen.settle(120)
    assert.match(first().textContent ?? '', /Post created/)
    assert.match(first().textContent ?? '', /Admissions are open/)
    assert.ok(!/Making the picture/.test(first().textContent ?? ''), 'the progress line is gone')
    assert.ok(screen.button('Run now', first()) && !(screen.button('Run now', first()) as HTMLButtonElement).disabled, 'it can be run again')
    await screen.click(screen.button('Open post', first()), 'Open post')
    assert.deepEqual(screen.posts, [77])

    const asked = screen.count('run')
    await screen.settle(120)
    assert.equal(screen.count('run'), asked, 'nothing asks about a finished run')
    await screen.close()
  })

  it('shows a run that failed with its sentence, and does not offer a post', async () => {
    const failed = finished({ status: 'failed', post: null, draft: null, picture: null, error: { code: 'llm_down', message: 'The writing service did not answer. Nothing was posted.' } })
    const screen = await mount({ agents: [agent()], runNow: run(), final: failed })
    await screen.click(screen.button('Run now'))
    screen.server.finish = true
    await screen.settle(120)
    const first = screen.row('Daily product post')!
    assert.match(first.textContent ?? '', /Did not finish/)
    assert.match(first.textContent ?? '', /The writing service did not answer\. Nothing was posted\./)
    assert.ok(!screen.button('Open post', first))
    await screen.close()
  })

  it('says why in the row when Run now is refused, and the button is there again', async () => {
    const { ApiError } = await import('@/services/core')
    const screen = await mount({ agents: [agent()], runNow: new ApiError('Five runs a minute is the most. Try again in a moment.', 429) })
    await screen.click(screen.button('Run now'))
    assert.equal(screen.row('Daily product post')!.querySelector('[role="alert"]')?.textContent, 'Five runs a minute is the most. Try again in a moment.')
    assert.ok(screen.button('Run now', screen.row('Daily product post')!))
    await screen.close()
  })

  it('asks before running an agent that posts without anyone checking, and runs it only on a yes', async () => {
    const screen = await mount({ agents: [auto], runNow: run({ agent_id: 2 }) })
    await screen.click(screen.button('Run now'), 'Run now')
    assert.match(screen.dialog()?.textContent ?? '', /Run “Weekly campaign” now\?/)
    assert.match(screen.dialog()?.textContent ?? '', /posts without anyone checking/)
    assert.equal(screen.count('runAgentNow'), 0, 'nothing is sent before the question is answered')
    await screen.click(screen.button('Cancel', screen.dialog() as ParentNode), 'Cancel')
    assert.equal(screen.dialog(), null)
    assert.equal(screen.count('runAgentNow'), 0)
    await screen.click(screen.button('Run now'))
    await screen.click(screen.button('Run now', screen.dialog() as ParentNode), 'confirm')
    assert.deepEqual(screen.calls.filter((call) => call[0] === 'runAgentNow'), [['runAgentNow', 2]])
    await screen.close()
  })

  it('asks before a delete, sends nothing on Cancel, and on Delete removes the row, says so and keeps focus inside the drawer', async () => {
    const screen = await mount({ agents: [agent(), auto] })
    await screen.click(screen.button('Delete', screen.row('Daily product post')!), 'Delete')
    assert.match(screen.dialog()?.textContent ?? '', /Delete “Daily product post”\?/)
    assert.match(screen.dialog()?.textContent ?? '', /cannot be brought back/)
    assert.equal(screen.count('deleteAgent'), 0, 'nothing is sent before the question is answered')
    await screen.click(screen.button('Cancel', screen.dialog() as ParentNode), 'Cancel')
    assert.equal(screen.dialog(), null)
    assert.equal(screen.count('deleteAgent'), 0)
    assert.deepEqual(screen.rowNames(), ['Daily product post', 'Weekly campaign'])

    await screen.click(screen.button('Delete', screen.row('Daily product post')!))
    await screen.click(screen.button('Delete agent', screen.dialog() as ParentNode), 'confirm')
    assert.deepEqual(screen.calls.filter((call) => call[0] === 'deleteAgent'), [['deleteAgent', 1]])
    assert.deepEqual(screen.rowNames(), ['Weekly campaign'])
    assert.match(screen.text(), /“Daily product post” was deleted\./)
    const active = document.activeElement as HTMLElement | null
    assert.ok(active && active !== document.body && screen.sheet()?.contains(active), 'focus did not fall to the top of the page')
    await screen.close()
  })

  it('shows the server\'s sentence in the row when a delete is refused, and the row stays', async () => {
    const { ApiError } = await import('@/services/core')
    const screen = await mount({ agents: [agent()], failDelete: new ApiError('This agent cannot be deleted while it is running.', 409) })
    await screen.click(screen.button('Delete'))
    await screen.click(screen.button('Delete agent', screen.dialog() as ParentNode))
    assert.equal(screen.row('Daily product post')!.querySelector('[role="alert"]')?.textContent, 'This agent cannot be deleted while it is running.')
    assert.deepEqual(screen.rowNames(), ['Daily product post'])
    await screen.close()
  })
})

describe('the daily agents drawer: history', () => {
  const runs: AgentRunSummary[] = [
    summary({ id: 12, headline: 'Admissions are open', image_provider: 'cloudflare', post: { id: 120, status: 'published' }, created_at: hours(-2) }),
    summary({ id: 11, status: 'failed', headline: null, image_provider: null, post: null, error: { code: 'picture_failed', message: 'No picture could be made. Nothing was posted.' }, created_at: hours(-26) }),
    summary({ id: 10, source: 'manual', headline: 'Open day on Saturday', image_provider: 'card', post: { id: 100, status: 'pending_approval' }, created_at: hours(-50) }),
  ]

  it('lists the last 20 runs of that agent: when, what it wrote, the picture source, how it ended, and a way into each post', async () => {
    const screen = await mount({ agents: [agent()], runs })
    await screen.click(screen.button('History'), 'History')
    assert.deepEqual(screen.calls.filter((call) => call[0] === 'runs'), [['runs', { agentId: 1, limit: 20 }]])
    const section = document.querySelector('section[aria-label="History of Daily product post"]')!
    assert.ok(section)
    const items = [...section.querySelectorAll('li')]
    assert.equal(items.length, 3)
    assert.match(items[0].textContent ?? '', /Admissions are open/)
    assert.match(items[0].textContent ?? '', /AI photo \(Cloudflare\)/)
    assert.match(items[0].textContent ?? '', /Post created/)
    assert.match(items[0].textContent ?? '', /Post: Published/)
    assert.match(items[1].textContent ?? '', /Did not finish/)
    assert.match(items[1].textContent ?? '', /No picture could be made\. Nothing was posted\./)
    assert.ok(!screen.button('Open post', items[1]), 'no post, no link')
    assert.match(items[2].textContent ?? '', /Run by hand/)
    assert.match(items[0].textContent ?? '', /Daily run/)
    assert.equal(screen.button('History')?.getAttribute('aria-expanded'), 'true')
    await screen.click(screen.button('Open post', items[2]), 'Open post')
    assert.deepEqual(screen.posts, [100])
    await screen.click(screen.button('History'))
    assert.equal(document.querySelector('section[aria-label="History of Daily product post"]'), null, 'it closes again')
    await screen.close()
  })

  it('says so when the agent has not run yet, and when the history cannot be read', async () => {
    const screen = await mount({ agents: [agent({ last_run: null })], runs: [] })
    await screen.click(screen.button('History'))
    assert.match(screen.text(), /This agent has not run yet\./)
    await screen.close()

    const { ApiError } = await import('@/services/core')
    const broken = await mount({ agents: [agent()], failRuns: new ApiError('The history is not available right now.', 503) })
    await broken.click(broken.button('History'))
    assert.equal(broken.row('Daily product post')!.querySelector('section [role="alert"]')?.textContent?.startsWith('The history is not available right now.'), true)
    assert.ok(broken.button('Try again'))
    await broken.close()
  })
})

describe('the daily agents drawer: closing', () => {
  it('tells the workspace once the sheet has slid away, and gives focus back to the button that opened it', async () => {
    const screen = await mount({ agents: [agent()] })
    assert.equal(document.activeElement === screen.opener, false, 'the drawer took focus')
    await screen.click(screen.button('Close', screen.sheet() as ParentNode), 'Close')
    await screen.settle(240)
    assert.equal(screen.closed(), 1)
    assert.equal(document.activeElement, screen.opener)
    await screen.close()
  })

  it('gives focus back to its button when the workspace takes it away, but not when it was closed to open a post (the post drawer has the focus then)', async () => {
    const plain = await mount({ agents: [agent()] })
    await plain.unmount()
    await new Promise((resolve) => setTimeout(resolve, 30))
    assert.equal(document.activeElement, plain.opener, 'taken away on its own: back to the button that opened it')
    await plain.close()

    const handed = await mount({ agents: [agent()] })
    await handed.click(handed.button('Open post', handed.row('Daily product post')!), 'Open post')
    assert.deepEqual(handed.posts, [30])
    await handed.unmount()
    await new Promise((resolve) => setTimeout(resolve, 30))
    assert.notEqual(document.activeElement, handed.opener, 'the opening button did not pull focus away from the post that is opening')
    await handed.close()
  })

  it('stops asking the server once it is closed: neither the list nor a run that was being followed', async () => {
    const screen = await mount({ agents: [agent()], runNow: run(), idle: 30 })
    await screen.click(screen.button('Run now'))
    await screen.settle(80)
    assert.ok(screen.server.polls >= 1)
    await screen.close()
    const reads = screen.count('agents')
    const polls = screen.count('run')
    await new Promise((resolve) => setTimeout(resolve, 150))
    assert.equal(screen.count('agents'), reads, 'no more reads of the list')
    assert.equal(screen.count('run'), polls, 'no more questions about the run')
  })
})
