import { strict as assert } from 'node:assert'
import { createRequire } from 'node:module'
import { afterEach, describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// The real agent screen rendered in jsdom with `socialAgentService` replaced by a script: what the form sends, how the progress track follows the run row, that the screen asks about a
// run only while it works, what the big button says and sends, and what the person is told when the server says no. The workspace's question "by hand or by the agent?" is tried the same
// way with stand-ins for both screens. Nothing here reaches a network: every call is a function in this file.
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
Object.assign(dom.window, { ResizeObserver: NoopObserver })
Object.defineProperty(globalThis, 'self', { value: dom.window, configurable: true, writable: true })   // next/link reads `self` when it mounts
createRequire(import.meta.url).extensions['.css'] = (module: { exports: unknown }) => { module.exports = {} }   // the calendar's style sheet
dom.window.Element.prototype.scrollIntoView = () => {}

import type { SocialAccount, SocialPost, SocialViewer } from '@/services/social'
import type { AgentAccepted, AgentOptions, AgentRun, AgentStep, DailyAgent } from '@/services/social/agent'
import { formatWhen } from '@/components/domain/crm/social/social-platform'
import { makeAccount, makePost } from './workspace-test-kit'

const inDays = (days: number, hour: number) => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, 0, 0, 0) }

const instagram = makeAccount({
  id: 2, platform: 'instagram_business', name: 'acme_insta', account_name: 'acme_insta',
  capabilities: { text: false, image: true, video: true, link: false, max_chars: 2200, image_types: ['image/jpeg'], video_types: ['video/mp4'], min_video_seconds: 3, max_video_seconds: 900, max_video_mb: 300 },
})
const accounts: SocialAccount[] = [makeAccount({ id: 1 }), instagram]
const admin: SocialViewer = { userId: 7, canDecide: true, requireSecondApprover: false }
const writer: SocialViewer = { userId: 9, canDecide: false, requireSecondApprover: false }
const limits = { max_image_mb: 8, max_video_mb: 200, max_accounts: 10, max_chars: 3000 }
const context = { token: 't', subInstituteId: '1', syear: '2026', userId: '7', organizationId: '1', orgType: 'school', profileId: '1' }

const options = (patch: Partial<AgentOptions> = {}): AgentOptions => ({
  enabled: true,
  products: [
    { key: 'g2g', label: 'G2G', summary: 'Runs the whole organisation from one place.', live: false },
    { key: 'scholarclone', label: 'ScholarClone', summary: 'Answers parents and students in their own words.', live: true },
  ],
  video: { available: true, reason: null },
  picture: { providers: [{ key: 'huggingface', label: 'Hugging Face', configured: true }, { key: 'cloudflare', label: 'Cloudflare', configured: true }], card: true },
  can_publish_without_review: false,
  timezone: 'Asia/Kolkata',
  runs_left_today: 5,
  examples: ['Post about ScholarClone for parents on 2 Jan at 10 am', 'Write about G2G for school owners', 'Publish without review a post on admissions'],
  ...patch,
})

const steps = (states: AgentStep['state'][], notes: (string | null)[] = []): AgentStep[] => (['write', 'picture', 'video', 'ready'] as const).map((key, index) => ({ key, state: states[index], note: notes[index] ?? null }))

const run = (patch: Partial<AgentRun> = {}): AgentRun => ({
  id: 12, status: 'ready', source: 'manual', agent_id: null, product: { key: 'scholarclone', label: 'ScholarClone' }, brief: 'Tell parents about ScholarClone',
  draft: { headline: 'Answers at midnight', caption: 'Parents ask at night. ScholarClone answers.', hashtags: ['#ScholarClone', '#Admissions'], cta: 'Book a demo', image_prompt: 'a lamp', kicker: '', icon: 'school', motif: 'books', theme: 'navy', product: 'ScholarClone', schedule_when: null, publish_without_review: false },
  steps: steps(['done', 'done', 'skipped', 'done']),
  picture: { url: 'https://cdn.example/p.jpg', provider: 'huggingface', note: null },
  video: { state: 'off', url: null, duration_ms: null, note: null },
  schedule: { when: null, from: null },
  review: { asked: 'review', effective: 'review', note: null },
  llm: 'deepseek', connector_ids: [1], picture_mode: 'auto', want_video: false, post: null, error: null, created_at: null, finished_at: null,
  ...patch,
})

/** The run as the server answers right after the words are written: the picture is being made. */
const making = (patch: Partial<AgentRun> = {}) => run({ status: 'picture', steps: steps(['done', 'working', 'skipped', 'waiting']), picture: null, ...patch })

const daily: DailyAgent = {
  id: 3, name: 'ScholarClone at 10:00', status: 'active', product_keys: ['scholarclone'], connector_ids: [1], run_time: '10:00', timezone: 'Asia/Kolkata', weekdays: '1111111', approval: 'review',
  picture_mode: 'auto', video: false, brief: '', last_run: null, next_run_at: null, created_by_name: 'Maya',
}

type Call = [string, ...unknown[]]

// A screen left mounted by a failing test would keep its timers running and the test process would never end: every screen is closed after its test, pass or fail.
const mounted: { close: () => Promise<void> }[] = []
afterEach(async () => {
  for (const screen of mounted.splice(0)) await screen.close().catch(() => {})
  document.body.innerHTML = ''
})

interface World {
  options?: AgentOptions
  viewer?: SocialViewer
  /** What `createRun` answers. */
  created?: AgentRun
  failCreate?: Error
  /** What the next polls answer, one after the other (the last one repeats). */
  polls?: AgentRun[]
  /** What `newPicture` answers. */
  pictured?: AgentRun
  failAccept?: Error
  accepted?: Partial<AgentAccepted>
  initialPlannedFor?: Date | null
  pollMs?: number
  /** The connected accounts (a Facebook page and an Instagram account by default). */
  accounts?: SocialAccount[]
  /** What the browser remembers from earlier (the last accounts, whether More options was open). */
  storage?: Record<string, string>
}

async function mount(world: World = {}) {
  window.localStorage.clear()
  for (const [key, value] of Object.entries(world.storage ?? {})) window.localStorage.setItem(key, value)
  const { socialAgentService } = await import('@/services/social/agent')
  const { SocialAgentPanel } = await import('@/components/domain/crm/social/social-agent-panel')
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')

  const calls: Call[] = []
  const answers = [...(world.polls ?? [])]
  const accepted: { post: SocialPost; message: string }[] = []
  const opened: SocialPost[] = []
  const started: DailyAgent[] = []
  let closed = 0
  const svc = socialAgentService as unknown as Record<string, (...args: never[]) => unknown>
  const set = (name: string, fn: (...args: unknown[]) => unknown) => { svc[name] = fn as never }
  set('createRun', async (_c, input) => { calls.push(['createRun', input]); if (world.failCreate) throw world.failCreate; return { status: 1, data: world.created ?? run() } })
  set('run', async (_c, id) => { calls.push(['run', id]); const next = answers.length > 1 ? answers.shift() : answers[0]; return { status: 1, data: next ?? run() } })
  set('newPicture', async (_c, id, mode) => { calls.push(['newPicture', id, mode]); return { status: 1, data: world.pictured ?? making() } })
  set('accept', async (_c, id, input) => {
    calls.push(['accept', id, input])
    if (world.failAccept) throw world.failAccept
    const action = (input as { action: string }).action
    const when = (input as { when: string | null }).when
    const post = makePost({ id: 77, status: action === 'draft' ? 'draft' : action === 'submit' ? 'pending_approval' : 'scheduled', scheduled_for: action === 'release' && when && when !== 'now' ? when : null })
    return { status: 1, data: { post, downgraded: null, ...world.accepted } }
  })
  set('createAgent', async (_c, input) => { calls.push(['createAgent', input]); return { status: 1, data: daily } })

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const props = {
    context, accounts: world.accounts ?? accounts, viewer: world.viewer ?? admin, limits, options: world.options ?? options(), initialPlannedFor: world.initialPlannedFor, pollMs: world.pollMs ?? 60,
    onAccepted: (post: SocialPost, message: string) => { accepted.push({ post, message }) },
    onOpenInComposer: (post: SocialPost) => { opened.push(post) },
    onDailyStarted: (agent: DailyAgent) => { started.push(agent) },
    onClose: () => { closed += 1 },
  }
  await React.act(async () => { root.render(React.createElement(SocialAgentPanel, props)) })

  const sleep = (ms: number) => React.act(async () => { await new Promise((r) => setTimeout(r, ms)) })
  const text = () => document.body.textContent ?? ''
  const button = (label: string, within: ParentNode = document) => [...within.querySelectorAll('button')].find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  const click = async (el: Element | null | undefined, what = 'element') => {
    assert.ok(el, `${what} not found in: ${text().slice(0, 700)}`)
    await React.act(async () => { (el as HTMLElement).click() })
    await sleep(10)
  }
  const setValue = async (el: HTMLTextAreaElement | HTMLInputElement, value: string) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    await React.act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })) })
  }
  const until = async (check: () => boolean, what: string, limitMs = 3000) => {
    const began = Date.now()
    while (!check()) {
      if (Date.now() - began > limitMs) assert.fail(`${what} did not happen: ${text().slice(0, 700)}`)
      await sleep(15)
    }
  }
  let ended = false
  const screen = {
    calls, accepted, opened, started, closed: () => closed, text, button, click, setValue, until, sleep, act: React.act,
    polls: () => calls.filter((call) => call[0] === 'run').length,
    brief: () => document.querySelector('[data-agent-section="brief"] textarea') as HTMLTextAreaElement,
    caption: () => document.querySelector('textarea[id$="-caption"]') as HTMLTextAreaElement,
    headline: () => document.querySelector('input[id$="-headline"]') as HTMLInputElement,
    tagBox: () => document.querySelector('input[id$="-tag"]') as HTMLInputElement,
    chooseAccount: (label: string) => [...document.querySelectorAll('label')].find((l) => l.textContent?.includes(label))?.querySelector('input[type="checkbox"]') as HTMLInputElement | undefined,
    switchOf: (label: string) => document.querySelector(`input[role="switch"][aria-label="${label}"]`) as HTMLInputElement | null,
    steps: () => [...document.querySelectorAll('[aria-label="Progress of the post"] li')].map((li) => li.textContent ?? ''),
    heading: () => document.querySelector('[aria-label="Progress of the post"] h3, [aria-label="Progress of the post"] [role="status"]')?.textContent ?? '',
    more: () => [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith('More options')) as HTMLButtonElement | undefined,
    openMore: async () => {
      const toggle = () => [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith('More options'))
      if (toggle()?.getAttribute('aria-expanded') !== 'true') await click(toggle(), 'More options')
    },
    only: async (...labels: string[]) => {
      for (const label of ['Acme Academy', 'acme_insta']) {
        const box = [...document.querySelectorAll('label')].find((l) => l.textContent?.includes(label))?.querySelector('input[type="checkbox"]') as HTMLInputElement | undefined
        if (box && box.checked !== labels.includes(label)) await click(box, label)
      }
    },
    dialog: () => document.querySelector('[role="alertdialog"]'),
    close: async () => {
      if (ended) return
      ended = true
      await React.act(async () => root.unmount())
      host.remove()
    },
  }
  mounted.push(screen)
  return screen
}

type Screen = Awaited<ReturnType<typeof mount>>

/** Types the words, takes the Facebook page, presses "Write the post" and waits for the first answer to be on screen. */
async function writeIt(screen: Screen, words = 'Tell parents about ScholarClone') {
  if (words !== '') await screen.setValue(screen.brief(), words)
  await screen.only('Acme Academy')
  await screen.click(screen.button('Write the post'), 'Write the post')
}

describe('the agent screen: the form', () => {
  it('starts ready: one optional line, the accounts already chosen, a summary of the rest, and a button that works at once', async () => {
    const screen = await mount()
    assert.match(screen.text(), /Anything to include\?/)
    assert.match(screen.text(), /Optional\. Leave it empty and the agent chooses what to write about\./)
    assert.match(screen.text(), /2 chosen/, 'both accounts that can publish are chosen already, and the count is shown')
    assert.equal(screen.chooseAccount('Acme Academy')?.checked, true)
    assert.equal(screen.button('Write the post')?.disabled, false, 'nothing is required')
    assert.match(screen.text(), /You can ask the agent for 5 more posts today\./)
    assert.match(screen.text(), /It is sent for approval before it goes out\./, 'the Review choice is hidden, so the default is said next to the button')
    for (const example of options().examples) assert.ok(screen.button(example), `the example "${example}" is a button`)
    assert.equal(screen.more()?.getAttribute('aria-expanded'), 'false')
    assert.match(screen.text(), /Agent picks the product, auto picture, you check first/)
    assert.equal(document.querySelector('[data-agent-section="product"]'), null, 'product, picture, video, when, review and repeat wait under More options')
    assert.match(screen.text(), /The agent has not written anything yet\./)
    assert.match(screen.text(), /You read it, change what you like, then choose what happens to it\./)
    assert.ok(screen.brief().hasAttribute('data-no-ai-assist'), 'the page-wide writing helper stays off the agent\'s line')
  })

  it('does not choose a channel that takes only a video: a plain post can be sent for approval at once', async () => {
    const channel = makeAccount({
      id: 6, platform: 'youtube', name: 'Acme Channel', account_name: 'Acme Channel',
      capabilities: { text: false, image: false, video: true, link: true, max_chars: 3000, image_types: [], video_types: ['video/mp4'], min_video_seconds: null, max_video_seconds: null, title: { required: true, max_chars: 100 }, made_for_kids: true },
    })
    const screen = await mount({ accounts: [...accounts, channel] })
    assert.equal(screen.chooseAccount('Acme Channel')?.checked, false)
    assert.match(screen.text(), /2 chosen/)
    await screen.click(screen.button('Write the post'))
    assert.deepEqual((screen.calls[0][1] as { connectorIds: number[] }).connectorIds, [1, 2])
    assert.equal(screen.button('Send for approval')?.disabled, false)
    assert.doesNotMatch(screen.text(), /YouTube takes only a video/)
  })

  it('shows the examples only while the line is empty', async () => {
    const screen = await mount()
    assert.ok(screen.button(options().examples[0]))
    await screen.setValue(screen.brief(), 'Open day on Saturday')
    assert.equal(screen.button(options().examples[0]), undefined)
    assert.equal(document.querySelector('ul[aria-label="Examples"]'), null)
  })

  it('writes with nothing filled in: no product, no words, the accounts that were chosen', async () => {
    const screen = await mount()
    await screen.click(screen.button('Write the post'), 'Write the post')
    assert.deepEqual(screen.calls[0], ['createRun', { productKey: null, brief: '', connectorIds: [1, 2], pictureMode: 'auto', video: false, when: null, review: 'review' }])
    assert.equal(screen.heading(), 'Ready to check')
  })

  it('"More options" opens and closes, says what is set while it is closed, and is remembered', async () => {
    const screen = await mount()
    await screen.click(screen.more())
    assert.equal(screen.more()?.getAttribute('aria-expanded'), 'true')
    assert.ok(document.querySelector('[data-agent-section="product"]') && document.querySelector('[data-agent-section="review"]') && document.querySelector('[data-agent-section="daily"]'))
    assert.doesNotMatch(screen.text(), /Agent picks the product, auto picture, you check first/, 'the summary is for the closed state')
    await screen.click(screen.button('Card'), 'Card')
    await screen.click(screen.switchOf('Make a short video'))
    assert.equal(window.localStorage.getItem('g2g.social.agent.more'), 'open')
    await screen.click(screen.more())
    assert.equal(document.querySelector('[data-agent-section="product"]'), null)
    assert.match(screen.text(), /Agent picks the product, designed card, with a video, you check first/)
    assert.equal(window.localStorage.getItem('g2g.social.agent.more'), 'closed')
    await screen.close()
    const again = await mount({ storage: { 'g2g.social.agent.more': 'open' } })
    await again.sleep(20)
    assert.ok(document.querySelector('[data-agent-section="product"]'), 'it opens the way it was left')
  })

  it('chooses the accounts already: the last ones used, else all of them up to three, else none', async () => {
    const four = [...accounts, makeAccount({ id: 3, platform: 'linkedin', name: 'Acme Learning', account_name: 'Acme Learning' }), makeAccount({ id: 4, platform: 'linkedin', name: 'Acme Careers', account_name: 'Acme Careers' })]
    const many = await mount({ accounts: four })
    assert.equal(many.chooseAccount('Acme Academy')?.checked, false)
    assert.match(many.text(), /None chosen/)
    assert.equal(many.button('Write the post')?.disabled, false, 'and a draft needs no account')
    await many.close()
    const remembered = await mount({ accounts: four, storage: { 'g2g-social:last-accounts:1:7': '[2,3]' } })
    assert.equal(remembered.chooseAccount('acme_insta')?.checked, true)
    assert.equal(remembered.chooseAccount('Acme Learning')?.checked, true)
    assert.equal(remembered.chooseAccount('Acme Academy')?.checked, false)
    assert.match(remembered.text(), /2 chosen/)
  })

  it('an example fills the box, and then the post can be written', async () => {
    const screen = await mount()
    await screen.click(screen.button('Write about G2G for school owners'), 'an example')
    assert.equal(screen.brief().value, 'Write about G2G for school owners')
    assert.equal(screen.button('Write the post')?.disabled, false)
    assert.match(screen.text(), /You can ask the agent for 5 more posts today\./)
  })

  it('names the product it will write about, and says when it is not live yet', async () => {
    const screen = await mount()
    await screen.openMore()
    await screen.click(document.querySelector('button[role="combobox"][aria-label="Product"]'), 'the product list')
    await screen.click([...document.querySelectorAll('[role="option"]')].find((option) => option.textContent?.startsWith('G2G')), 'G2G')
    assert.match(screen.text(), /Runs the whole organisation from one place\./)
    assert.match(screen.text(), /Not live yet: the agent will not say it is in use\./)
    await screen.click(screen.button('Write the post'), 'Write the post')
    assert.equal((screen.calls[0][1] as { productKey: string | null }).productKey, 'g2g')
  })

  it('shows which picture sources are set up, and says what each choice does', async () => {
    const screen = await mount()
    await screen.openMore()
    assert.doesNotMatch(screen.text(), /AI photos come from/, 'which servers make the pictures is not the person\'s business')
    assert.match(screen.text(), /An AI photo\. If a photo cannot be made, a designed card is used instead\./)
    await screen.click(screen.button('Card'), 'Card')
    assert.match(screen.text(), /A designed card with the headline on it\. No AI photo\./)
  })

  it('switches the video off with the server\'s reason when it cannot be made', async () => {
    const screen = await mount({ options: options({ video: { available: false, reason: 'The video tool is not installed on this server.' } }) })
    await screen.openMore()
    assert.equal(screen.switchOf('Make a short video')?.disabled, true)
    assert.match(screen.text(), /The video tool is not installed on this server\./)
    await screen.close()
    const ready = await mount({ storage: { 'g2g.social.agent.more': 'open' } })
    await ready.sleep(20)
    assert.equal(ready.switchOf('Make a short video')?.disabled, false)
  })

  it('offers "publish without review" only to someone who may, and says why not to everyone else', async () => {
    const writerScreen = await mount({ viewer: writer })
    await writerScreen.openMore()
    assert.ok(![...document.querySelectorAll('input[type="radio"]')].some((radio) => /Publish without review/.test(radio.closest('label')?.textContent ?? '')))
    assert.match(writerScreen.text(), /Only an administrator can publish without review\. Your posts are sent for approval\./)
    await writerScreen.close()
    const adminScreen = await mount({ options: options({ can_publish_without_review: true }) })
    await adminScreen.openMore()
    assert.ok([...document.querySelectorAll('input[type="radio"]')].some((radio) => /Publish without review/.test(radio.closest('label')?.textContent ?? '')))
    assert.doesNotMatch(adminScreen.text(), /Only an administrator can publish without review/)
  })

  it('a time picked on the calendar starts as the picked time, and a past one stops the button with the reason', async () => {
    const screen = await mount({ initialPlannedFor: inDays(2, 9) })
    assert.match(screen.text(), /\w{3} \d{1,2} \w{3}, 9:00 AM, you check first/, 'the closed summary names the time that was clicked')
    await screen.openMore()
    assert.equal(screen.button('Pick a time')?.getAttribute('aria-pressed'), 'true')
    assert.equal((document.querySelector('input[type="date"]') as HTMLInputElement).value.length, 10)
    await screen.setValue(screen.brief(), 'A post')
    assert.equal(screen.button('Write the post')?.disabled, false)
    await screen.setValue(document.querySelector('input[type="date"]') as HTMLInputElement, '2020-01-01')
    assert.equal(screen.button('Write the post')?.disabled, true)
    assert.match(screen.text(), /That time has passed or is too close\. Choose a later time\./)
  })
})

describe('the agent screen: a run from the first click to a ready post', () => {
  it('sends what the form holds, then follows the run row: the track moves only when the server says so, and nobody asks once it is ready', async () => {
    const note = 'Hugging Face credit is finished, so the card was used.'
    const screen = await mount({
      created: making(),
      polls: [making(), run({ steps: steps(['done', 'done', 'skipped', 'done'], [null, note, null, null]), picture: { url: 'https://cdn.example/card.jpg', provider: 'card', note } })],
    })
    await writeIt(screen)
    assert.deepEqual(screen.calls[0], ['createRun', { productKey: null, brief: 'Tell parents about ScholarClone', connectorIds: [1], pictureMode: 'auto', video: false, when: null, review: 'review' }])

    // the words are written: the track says the picture is being made, and the post can already be read
    assert.equal(screen.heading(), 'The agent is working')
    assert.ok(document.querySelector('[aria-label="Progress of the post"] ol[aria-live="polite"]'), 'a screen reader hears each change of the track once')
    assert.match(screen.steps()[0], /^Writing the post: done/)
    assert.match(screen.steps()[1], /^Making the picture: working/)
    assert.match(screen.steps()[3], /^Ready to check: waiting/)
    assert.match(screen.caption().value, /Parents ask at night\./)
    assert.equal(document.querySelector('img'), null, 'no picture yet, and none is invented')
    assert.equal(screen.button('Send for approval')?.disabled, true)
    assert.match(screen.text(), /The picture is still being made\./)
    assert.equal(screen.button('Write the post'), undefined, 'the form waits while the agent works')
    assert.equal(screen.button('Write it again')?.disabled, true)

    // the second answer says ready: the track, the picture and its note appear, and the button works
    await screen.until(() => screen.heading() === 'What the agent did', 'the run becoming ready')
    assert.match(screen.steps()[1], /^Making the picture: done/)
    assert.ok(screen.text().includes(note), 'the step\'s own sentence is shown')
    const picture = document.querySelector('img[src="https://cdn.example/card.jpg"]')
    assert.ok(picture, 'the picture is on screen')
    assert.match(picture?.getAttribute('alt') ?? '', /Answers at midnight/, 'its text for a screen reader comes from the headline')
    assert.match(screen.text(), /Designed card\./)
    assert.equal(screen.button('Send for approval')?.disabled, false)

    const asked = screen.polls()
    assert.ok(asked >= 2, `the run was asked about ${asked} times`)
    await screen.sleep(150)
    assert.equal(screen.polls(), asked, 'nothing asks once the run is ready')
  })

  it('the track shows a failed step and a step that was not used, each in its own state', async () => {
    const screen = await mount({ created: run({ status: 'failed', steps: steps(['done', 'failed', 'skipped', 'waiting'], [null, 'The picture could not be made.', null, null]), picture: null, error: { code: 'picture_failed', message: 'No picture could be made.' } }) })
    await writeIt(screen)
    assert.match(screen.steps()[1], /^Making the picture: did not work/)
    assert.match(screen.steps()[2], /^Making the video: not used/)
    assert.match(screen.steps()[2], /Not used for this post\./)
    assert.equal(screen.heading(), 'What the agent did')
  })

  it('editing the caption, the headline and the hashtags is what the server is sent when the post is made', async () => {
    const screen = await mount()
    await writeIt(screen)
    assert.equal(screen.heading(), 'Ready to check')
    assert.match(screen.text(), /The agent wrote this\. Read it before it goes out\./)
    await screen.setValue(screen.caption(), 'My own words.')
    await screen.setValue(screen.headline(), 'My own headline')
    await screen.click(screen.button('Take off #Admissions'), 'the chip of #Admissions')
    await screen.setValue(screen.tagBox(), 'OpenDay')
    await screen.click(screen.button('Add'), 'Add')
    assert.ok(screen.button('Take off #OpenDay'), 'a typed hashtag becomes a chip with its #')
    await screen.click(screen.button('Send for approval'), 'Send for approval')
    assert.deepEqual(screen.calls.at(-1), ['accept', 12, {
      action: 'submit', when: null, caption: 'My own words.', hashtags: ['#ScholarClone', '#OpenDay'], headline: 'My own headline', connectorIds: [1], attach: 'picture',
    }])
    assert.equal(screen.accepted.length, 1)
    assert.equal(screen.accepted[0].message, 'Sent for approval.')
    assert.equal(screen.accepted[0].post.id, 77)
    assert.equal(screen.polls(), 0, 'a run that was already ready was never asked about')
  })

  it('shows the previews with the edited words, and a changed headline is said not to change the card', async () => {
    const screen = await mount({ created: run({ picture: { url: 'https://cdn.example/card.jpg', provider: 'card', note: null } }) })
    await writeIt(screen)
    await screen.setValue(screen.caption(), 'Edited words')
    assert.ok(document.querySelector('[role="tablist"][aria-label="Preview by network"]'), 'the composer\'s own previews')
    assert.match(document.querySelector('[role="tabpanel"]')?.textContent ?? '', /Edited words/)
    assert.match(document.querySelector('[role="tabpanel"]')?.textContent ?? '', /#ScholarClone #Admissions/)
    await screen.setValue(screen.headline(), 'Another headline')
    assert.match(screen.text(), /The card still shows the headline the agent wrote\./)
  })
})

describe('the agent screen: the big button is named by what it does', () => {
  const tomorrow = () => inDays(1, 10)
  const auto = { asked: 'auto' as const, effective: 'auto' as const, note: null }

  it('with no time and "I check it first": Send for approval, and the time of the words travels with it', async () => {
    const screen = await mount({ created: run({ schedule: { when: tomorrow().toISOString(), from: 'words' } }) })
    await writeIt(screen)
    assert.ok(screen.button('Send for approval'))
    assert.match(screen.text(), /What will happen\. It is sent for approval with .* the time in your words as its time\./)
    await screen.click(screen.button('Send for approval'))
    assert.equal((screen.calls.at(-1)?.[2] as { when: string }).when, tomorrow().toISOString())
  })

  it('"publish without review" with a time: Schedule for that time, sent as a release, with no question first', async () => {
    const screen = await mount({ options: options({ can_publish_without_review: true }), created: run({ review: auto, schedule: { when: tomorrow().toISOString(), from: 'words' } }) })
    await writeIt(screen)
    const label = `Schedule for ${formatWhen(tomorrow())}`
    assert.ok(screen.button(label), `the button says ${label}: ${screen.text().slice(-400)}`)
    await screen.click(screen.button(label))
    assert.equal(screen.dialog(), null, 'scheduling is not asked twice')
    assert.equal((screen.calls.at(-1)?.[2] as { action: string }).action, 'release')
    assert.equal((screen.calls.at(-1)?.[2] as { when: string }).when, tomorrow().toISOString())
    assert.match(screen.accepted[0].message, /^Scheduled for /)
  })

  it('"publish without review" with no time: Publish now, which asks first and names the accounts, and sends nothing until the answer is yes', async () => {
    const screen = await mount({ options: options({ can_publish_without_review: true }), created: run({ review: auto }) })
    await writeIt(screen)
    await screen.click(screen.button('Publish now'), 'Publish now')
    assert.equal(screen.calls.filter((call) => call[0] === 'accept').length, 0, 'nothing is sent before the question is answered')
    assert.match(screen.dialog()?.textContent ?? '', /This goes live at once on Facebook Acme Academy\./)
    await screen.click(screen.button('Cancel', screen.dialog() as ParentNode))
    assert.equal(screen.calls.filter((call) => call[0] === 'accept').length, 0)
    await screen.click(screen.button('Publish now'))
    await screen.click(screen.button('Publish now', screen.dialog() as ParentNode), 'the confirm button')
    assert.equal((screen.calls.at(-1)?.[2] as { action: string }).action, 'release')
    assert.equal((screen.calls.at(-1)?.[2] as { when: string }).when, 'now')
  })

  it('"without review" asked but not allowed: the server\'s reason is shown, and the button is Send for approval', async () => {
    const note = 'Another administrator must approve a post you wrote.'
    const screen = await mount({ created: run({ review: { asked: 'auto', effective: 'review', note } }) })
    await writeIt(screen)
    assert.ok(screen.text().includes(note))
    assert.ok(screen.button('Send for approval'))
    assert.ok(!screen.button('Publish now'))
  })

  it('with no account chosen only a draft can be saved, and the way to send it is said', async () => {
    const screen = await mount()
    await writeIt(screen)
    await screen.click(screen.chooseAccount('Acme Academy'), 'taking the account off')
    assert.ok(screen.button('Save draft'))
    assert.ok(!screen.button('Send for approval'))
    assert.match(screen.text(), /Choose an account to send it for approval or to schedule it\./)
    await screen.click(screen.button('Save draft'))
    assert.equal((screen.calls.at(-1)?.[2] as { action: string }).action, 'draft')
    assert.equal(screen.accepted[0].message, 'Saved as a draft.')
  })

  it('says what the server did when it did less than was asked', async () => {
    const reason = 'Another administrator must approve a post you wrote.'
    const screen = await mount({ options: options({ can_publish_without_review: true }), created: run({ review: auto }), accepted: { post: makePost({ id: 78, status: 'pending_approval' }), downgraded: { to: 'submit', reason } } })
    await writeIt(screen)
    await screen.click(screen.button('Publish now'))
    await screen.click(screen.button('Publish now', screen.dialog() as ParentNode))
    assert.equal(screen.accepted[0].message, `Sent for approval instead. ${reason}`)
  })

  it('"Save as draft" and "Open in composer" both save a draft, and the second hands the post to the workspace', async () => {
    const screen = await mount()
    await writeIt(screen)
    await screen.click(screen.button('Save draft'))
    assert.equal((screen.calls.at(-1)?.[2] as { action: string }).action, 'draft')
    assert.equal(screen.accepted.length, 1)
    await screen.click(screen.button('Open in composer'))
    assert.equal((screen.calls.at(-1)?.[2] as { action: string }).action, 'draft')
    assert.equal(screen.opened.length, 1)
    assert.equal(screen.opened[0].id, 77)
    assert.equal(screen.accepted.length, 1, 'the composer path is not also a toast')
  })

  it('a time that passed while the post was being read stops the button and says so', async () => {
    const screen = await mount({ options: options({ can_publish_without_review: true }), created: run({ review: auto, schedule: { when: new Date(Date.now() - 3_600_000).toISOString(), from: 'words' } }) })
    await writeIt(screen)
    assert.equal(screen.button('Schedule')?.disabled, true)
    assert.match(screen.text(), /has passed\. Write the post again with a later time, or save it as a draft\./)
    assert.equal(screen.button('Save draft')?.disabled, false, 'the draft is still there')
  })

  it('shows a refusal in the server\'s own words, keeps the post, and lets the person try again', async () => {
    const { ApiError } = await import('@/services/core')
    const screen = await mount({ failAccept: new ApiError('Choose at least one account that can publish.', 422) })
    await writeIt(screen)
    await screen.setValue(screen.caption(), 'My own words.')
    await screen.click(screen.button('Send for approval'))
    assert.match(document.querySelector('[role="alert"]')?.textContent ?? '', /Choose at least one account that can publish\./)
    assert.equal(screen.accepted.length, 0)
    assert.equal(screen.caption().value, 'My own words.', 'what was typed is still there')
    assert.equal(screen.button('Send for approval')?.disabled, false)
  })

  it('names the networks\' rules instead of sending a post they would refuse', async () => {
    const screen = await mount()
    await writeIt(screen)
    await screen.click(screen.chooseAccount('acme_insta'), 'Instagram')
    await screen.setValue(screen.caption(), 'a'.repeat(2300))
    assert.equal(screen.button('Send for approval')?.disabled, true)
    assert.match(screen.text(), /The text is 2\d{3} characters; Instagram allows 2,200\./)
    assert.equal(screen.button('Save draft')?.disabled, false, 'a draft is not held up by it')
  })
})

describe('the agent screen: pictures and failures', () => {
  it('a failed picture shows the run\'s sentence and one button to use the card, which starts the track again', async () => {
    const failed = run({ status: 'failed', steps: steps(['done', 'failed', 'skipped', 'waiting']), picture: null, error: { code: 'picture_failed', message: 'No AI photo could be made.' } })
    const screen = await mount({ created: failed, pictured: making({ picture_mode: 'card' }), polls: [run({ picture_mode: 'card', picture: { url: 'https://cdn.example/card.jpg', provider: 'card', note: null } })] })
    await writeIt(screen)
    assert.match(document.querySelector('[role="alert"]')?.textContent ?? '', /No AI photo could be made\./)
    assert.equal(screen.button('Send for approval'), undefined, 'a failed run has its own box with its own buttons, so the bar does not offer to send it')
    assert.ok(screen.button('Try the picture again'), 'a failed run with its words can have the picture made again')
    await screen.click(screen.button('Use the card instead'))
    assert.deepEqual(screen.calls.find((call) => call[0] === 'newPicture'), ['newPicture', 12, 'card'])
    await screen.until(() => screen.heading() === 'Ready to check', 'the card being made')
    assert.ok(document.querySelector('img[src="https://cdn.example/card.jpg"]'))
  })

  it('a failure that is not the picture offers to write the post again', async () => {
    const screen = await mount({ created: run({ status: 'failed', draft: null, picture: null, steps: steps(['failed', 'waiting', 'skipped', 'waiting']), error: { code: 'writing_failed', message: 'The writing service did not answer.' } }) })
    await writeIt(screen)
    assert.match(document.querySelector('[role="alert"]')?.textContent ?? '', /The writing service did not answer\./)
    assert.ok(!screen.button('Use the card instead'))
    assert.ok(screen.button('Write it again'))
    assert.equal(document.querySelector('textarea[id$="-caption"]'), null, 'no draft, so nothing to edit')
  })

  it('"New picture" asks for another one in the same mode, and a card has no "Use the card instead"', async () => {
    const screen = await mount({ created: run({ picture: { url: 'https://cdn.example/card.jpg', provider: 'card', note: null } }), pictured: making({ picture_mode: 'auto' }), polls: [run()] })
    await writeIt(screen)
    assert.ok(!screen.button('Use the card instead'), 'it already is the card')
    await screen.click(screen.button('New picture'))
    assert.deepEqual(screen.calls.find((call) => call[0] === 'newPicture'), ['newPicture', 12, 'auto'])
    await screen.until(() => screen.heading() === 'Ready to check', 'the new picture')
  })

  it('a video that is ready can be chosen instead of the picture, and is what goes with the post', async () => {
    const screen = await mount({ created: run({ video: { state: 'ready', url: 'https://cdn.example/v.mp4', duration_ms: 12_000, note: null }, want_video: true }) })
    await screen.openMore()
    await screen.click(screen.switchOf('Make a short video'))
    await writeIt(screen)
    assert.ok(document.querySelector('video[src="https://cdn.example/v.mp4"]'), 'the video is on screen with controls')
    assert.equal(document.querySelector('video')?.hasAttribute('controls'), true)
    await screen.click(screen.button('The video'), 'The video')
    await screen.click(screen.button('Send for approval'))
    assert.equal((screen.calls.at(-1)?.[2] as { attach: string }).attach, 'video')
  })

  it('a refusal to write the post is shown by the button that was pressed, and the form is free again', async () => {
    const { ApiError } = await import('@/services/core')
    const screen = await mount({ failCreate: new ApiError('The agent is switched off for your organisation.', 403) })
    await writeIt(screen)
    assert.match(document.querySelector('[role="alert"]')?.textContent ?? '', /The agent is switched off for your organisation\./)
    assert.equal(screen.button('Write the post')?.disabled, false)
    assert.match(screen.text(), /The agent has not written anything yet\./)
  })

  it('stops asking about the run when the screen goes away, and when the person leaves with the post unsaved asks first', async () => {
    const screen = await mount({ created: making(), polls: [making()] })
    await writeIt(screen)
    await screen.until(() => screen.polls() >= 2, 'two polls')
    await screen.click(screen.button('Back'))
    assert.equal(screen.closed(), 0, 'a post the agent wrote is not dropped without a question')
    assert.match(screen.dialog()?.textContent ?? '', /Leave without saving\?/)
    await screen.click(screen.button('Cancel', screen.dialog() as ParentNode))
    await screen.close()
    const asked = screen.polls()
    await new Promise((resolve) => setTimeout(resolve, 150))
    assert.equal(screen.polls(), asked, 'no answer is asked for after the screen is gone')
  })

  it('a run the screen cannot read about says so and offers to look again', async () => {
    const screen = await mount({ created: making(), polls: [making()], pollMs: 20 })
    const { socialAgentService } = await import('@/services/social/agent')
    ;(socialAgentService as unknown as Record<string, unknown>).run = async () => { screen.calls.push(['run', 12]); throw new Error('Failed to fetch') }
    await writeIt(screen)
    await screen.until(() => /could not be read just now/.test(screen.text()), 'the problem being said', 4000)
    const asked = screen.polls()
    await screen.sleep(200)
    assert.equal(screen.polls(), asked, 'after six answers that did not come it stops asking')
    assert.ok(screen.button('Check again'))
  })
})

describe('the agent screen: repeat every day', () => {
  it('turns the button into Start daily agent, asks for a time and days, and creates the agent from the same form', async () => {
    const screen = await mount()
    await screen.setValue(screen.brief(), 'Tell parents about ScholarClone')
    await screen.only('Acme Academy')
    await screen.openMore()
    await screen.click(screen.switchOf('Repeat every day'), 'the switch')
    assert.ok(screen.button('Start daily agent'))
    assert.ok(screen.button('Preview one post now'))
    assert.ok(!screen.button('Write the post'))
    assert.match(screen.text(), /Every day at 10:00 \(Asia\/Kolkata\), the agent writes a post and sends it for approval\./)
    assert.equal(document.querySelector('[data-agent-section="when"]'), null, 'a daily agent has its own time')
    await screen.click(screen.button('Sat'))
    await screen.click(screen.button('Sun'))
    await screen.setValue(document.querySelector('input[type="time"]') as HTMLInputElement, '09:30')
    assert.match(screen.text(), /Mon to Fri at 09:30 \(Asia\/Kolkata\)/)
    await screen.click(screen.button('Start daily agent'))
    assert.deepEqual(screen.calls.at(-1), ['createAgent', {
      name: 'Daily post at 09:30', productKeys: [], connectorIds: [1], runTime: '09:30', timezone: 'Asia/Kolkata', weekdays: '1111100', approval: 'review', pictureMode: 'auto', video: false, brief: 'Tell parents about ScholarClone',
    }])
    assert.equal(screen.started.length, 1)
    assert.equal(screen.started[0].id, 3)
  })

  it('Preview writes one post now and sends nothing; the result keeps its buttons but the daily agent\'s button stays the big one', async () => {
    const screen = await mount()
    await screen.setValue(screen.brief(), 'Tell parents about ScholarClone')
    await screen.only('Acme Academy')
    await screen.openMore()
    await screen.click(screen.switchOf('Repeat every day'))
    await screen.click(screen.button('Preview one post now'))
    assert.equal(screen.calls.at(-1)?.[0], 'createRun')
    assert.equal(screen.calls.filter((call) => call[0] === 'createAgent').length, 0)
    assert.equal(screen.heading(), 'Ready to check')
    assert.ok(screen.button('Start daily agent'), 'still there')
    assert.ok(screen.button('Send for approval'), 'the preview can still be made into a post')
  })

  it('does not start without an account, a day or a time, and says which', async () => {
    const screen = await mount()
    await screen.setValue(screen.brief(), 'Tell parents about ScholarClone')
    await screen.only()
    await screen.openMore()
    await screen.click(screen.switchOf('Repeat every day'))
    assert.equal(screen.button('Start daily agent')?.disabled, true)
    assert.match(screen.text(), /Choose at least one account for the daily post\./)
    await screen.click(screen.chooseAccount('Acme Academy'))
    assert.equal(screen.button('Start daily agent')?.disabled, false)
    for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) await screen.click(screen.button(day))
    assert.equal(screen.button('Start daily agent')?.disabled, true)
    assert.match(screen.text(), /Choose at least one day\./)
  })
})

describe('the agent screen: the fixes of the review', () => {
  it('never says "the form changed" for what the server writes or reads on its own', async () => {
    const said = /The form changed after this post was written/
    // the server writes a time its own way, cleans the words, reads "without review" from the words, and a redo of the picture changes the mode
    const screen = await mount({
      created: run({
        brief: 'Line one See', schedule: { when: '2027-01-02T04:30:00+00:00', from: 'words' }, review: { asked: 'auto', effective: 'review', note: 'Another administrator must approve a post you wrote.' },
        picture_mode: 'card', picture: { url: 'https://cdn.example/card.jpg', provider: 'huggingface', note: null },
      }),
      pictured: making({ picture_mode: 'card' }),
      polls: [run({ picture_mode: 'card', picture: { url: 'https://cdn.example/card.jpg', provider: 'card', note: null } })],
    })
    await writeIt(screen, 'Line one\nSee https://example.com/page')
    assert.doesNotMatch(screen.text(), said)
    await screen.click(screen.button('Use the card instead'))
    await screen.until(() => screen.heading() === 'Ready to check', 'the card')
    assert.doesNotMatch(screen.text(), said, 'and not after the card was used')
    await screen.setValue(screen.brief(), 'Something else')
    assert.match(screen.text(), said, 'but it is said when the person did change the form')
  })

  it('keeps the person\'s caption as typed: links and tags stay in the preview and in what is sent; the boxes allow a long caption and a 70 character headline', async () => {
    const screen = await mount()
    await writeIt(screen)
    assert.equal(screen.caption().getAttribute('maxlength'), '3000')
    assert.equal(screen.headline().getAttribute('maxlength'), '70')
    assert.ok(screen.caption().hasAttribute('data-no-ai-assist'), 'the page-wide writing helper stays off the caption')
    assert.doesNotMatch(screen.text(), /typed here are removed/)
    await screen.setValue(screen.caption(), 'Book at https://example.com/open-day #OpenDay 🎉')
    assert.match(document.querySelector('[role="tabpanel"]')?.textContent ?? '', /Book at https:\/\/example\.com\/open-day #OpenDay 🎉/)
    await screen.click(screen.button('Send for approval'))
    assert.equal((screen.calls.at(-1)?.[2] as { caption: string }).caption, 'Book at https://example.com/open-day #OpenDay 🎉')
  })

  it('keeps focus on the button that asked: cancelling "Publish now?" returns to it', async () => {
    const screen = await mount({ options: options({ can_publish_without_review: true }), created: run({ review: { asked: 'auto', effective: 'auto', note: null } }) })
    await writeIt(screen)
    const big = screen.button('Publish now') as HTMLButtonElement
    await screen.click(big, 'Publish now')
    assert.ok(screen.dialog())
    await screen.click(screen.button('Cancel', screen.dialog() as ParentNode))
    await screen.sleep(60)
    assert.equal(screen.dialog(), null)
    assert.ok(document.activeElement === screen.button('Publish now'), 'focus is back on the big button, not on the page')
  })

  it('says in the warning tone that nobody reads a post that publishes without review again, and does not for one that waits for approval', async () => {
    const auto = await mount({ options: options({ can_publish_without_review: true }), created: run({ review: { asked: 'auto', effective: 'auto', note: null } }) })
    await writeIt(auto)
    assert.match(auto.text(), /Nobody reads this again before it goes out\./)
    await auto.close()
    const waits = await mount()
    await writeIt(waits)
    assert.doesNotMatch(waits.text(), /Nobody reads this again/)
  })

  it('asks before "Write it again" throws away the post on screen, and gives focus back when the answer is no', async () => {
    const screen = await mount()
    await writeIt(screen)
    await screen.click(screen.button('Write it again'))
    assert.match(screen.dialog()?.textContent ?? '', /Write it again\?/)
    assert.match(screen.dialog()?.textContent ?? '', /The post you have now is lost/)
    assert.equal(screen.calls.filter((call) => call[0] === 'createRun').length, 1)
    await screen.click(screen.button('Cancel', screen.dialog() as ParentNode))
    await screen.sleep(60)
    assert.ok(document.activeElement === screen.button('Write it again'), 'focus is back on the button that asked')
    await screen.click(screen.button('Write it again'))
    await screen.click(screen.button('Write it again', screen.dialog() as ParentNode), 'the confirm button')
    assert.equal(screen.calls.filter((call) => call[0] === 'createRun').length, 2)
  })

  it('asks before a daily agent that publishes by itself starts, naming the time and the accounts, and not before one that waits for approval', async () => {
    const screen = await mount({ options: options({ can_publish_without_review: true }) })
    await screen.only('Acme Academy')
    await screen.openMore()
    await screen.click(screen.switchOf('Repeat every day'))
    await screen.click(screen.button('Start daily agent'))
    assert.equal(screen.calls.filter((call) => call[0] === 'createAgent').length, 1, 'waiting for approval: no question')
    await screen.close()

    const auto = await mount({ options: options({ can_publish_without_review: true }) })
    await auto.only('Acme Academy')
    await auto.openMore()
    await auto.click(auto.switchOf('Repeat every day'))
    await auto.click([...document.querySelectorAll('input[type="radio"]')].find((radio) => /Publish without review/.test(radio.closest('label')?.textContent ?? '')), 'Publish without review')
    await auto.click(auto.button('Start daily agent'))
    assert.equal(auto.calls.filter((call) => call[0] === 'createAgent').length, 0, 'nothing starts before the answer')
    assert.match(auto.dialog()?.textContent ?? '', /This agent will publish every day at 10:00 \(Asia\/Kolkata\) on Facebook Acme Academy without anyone reading the post first\./)
    await auto.click(auto.button('Cancel', auto.dialog() as ParentNode))
    await auto.sleep(60)
    assert.ok(document.activeElement === auto.button('Start daily agent'), 'focus is back on the button that asked')
    await auto.click(auto.button('Start daily agent'))
    await auto.click(auto.button('Start daily agent', auto.dialog() as ParentNode), 'the confirm button')
    assert.equal((auto.calls.find((call) => call[0] === 'createAgent')?.[1] as { approval: string }).approval, 'auto')
  })

  it('says why "Preview one post now" waits when the day\'s posts are used up, while the daily agent can still start', async () => {
    const screen = await mount({ options: options({ runs_left_today: 0 }) })
    await screen.only('Acme Academy')
    await screen.openMore()
    await screen.click(screen.switchOf('Repeat every day'))
    assert.equal(screen.button('Preview one post now')?.disabled, true)
    assert.equal(screen.button('Start daily agent')?.disabled, false)
    assert.match(screen.text(), /The agent has written all the posts it may write today\./)
  })

  it('a failed run that has its words can have the picture made again, whatever went wrong', async () => {
    const screen = await mount({ created: run({ status: 'failed', picture: null, steps: steps(['done', 'failed', 'skipped', 'waiting']), error: { code: 'video_failed', message: 'The video could not be made.' } }), pictured: making() })
    await writeIt(screen)
    assert.match(document.querySelector('[role="alert"]')?.textContent ?? '', /The video could not be made\./)
    await screen.click(screen.button('Try the picture again'))
    assert.deepEqual(screen.calls.find((call) => call[0] === 'newPicture'), ['newPicture', 12, 'auto'])
  })

  it('shows the picture and video block, and "The video is being made.", only once the picture exists or the video step is on', async () => {
    const working = steps(['done', 'working', 'working', 'waiting'])
    const screen = await mount({
      created: making({ want_video: true, steps: working, video: { state: 'working', url: null, duration_ms: null, note: null } }),
      polls: [making({ want_video: true, steps: working, video: { state: 'working', url: null, duration_ms: null, note: null } }),
        run({ status: 'video', want_video: true, steps: steps(['done', 'done', 'working', 'waiting']), video: { state: 'working', url: null, duration_ms: null, note: null } })],
    })
    await writeIt(screen)
    assert.equal(document.querySelector('[aria-label="Picture and video"]'), null, 'no picture yet: no block')
    assert.doesNotMatch(screen.text(), /The video is being made\./, 'the picture is still being made, not the video')
    await screen.until(() => /The video is being made\./.test(screen.text()), 'the video step')
    assert.ok(document.querySelector('[aria-label="Picture and video"]'))
    assert.ok(document.querySelector('img[src="https://cdn.example/p.jpg"]'))
  })

  it('one request for a double press of the big button, and one for a double press of "New picture"', async () => {
    const screen = await mount({ pictured: making() })
    await writeIt(screen)
    const big = screen.button('Send for approval') as HTMLButtonElement
    await screen.act(async () => { big.click(); big.click() })
    await screen.sleep(30)
    assert.equal(screen.calls.filter((call) => call[0] === 'accept').length, 1)
    const picture = screen.button('New picture') as HTMLButtonElement
    await screen.act(async () => { picture.click(); picture.click() })
    await screen.sleep(30)
    assert.equal(screen.calls.filter((call) => call[0] === 'newPicture').length, 1)
  })
})

// ── the workspace's question ──────────────────────────────────────────────────

const COUNTS = { all: 0, draft: 0, pending_approval: 0, approved: 0, scheduled: 0, publishing: 0, published: 0, failed: 0, needs_check: 0, removed: 0 }

async function openWorkspace(agent: 'on' | 'off' | 'fails', screenKind: 'laptop' | 'phone' = 'laptop') {
  window.localStorage.clear()
  window.localStorage.setItem('userData', JSON.stringify({ token: 't', sub_institute_id: 1, user_id: 7 }))
  window.localStorage.setItem('g2g.social.mode', screenKind === 'phone' ? 'calendar' : 'posts')
  // The phone's calendar is a list of days with a "New post for ..." button: the one calendar a test can click.
  if (screenKind === 'phone') (window as unknown as { matchMedia: unknown }).matchMedia = (query: string) => ({ matches: /max-width: 639px/.test(query), media: query, addEventListener() {}, removeEventListener() {} })
  const { socialService } = await import('@/services/social')
  const { socialAgentService } = await import('@/services/social/agent')
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { SocialWorkspace } = await import('@/components/domain/crm/social/social-workspace')

  const svc = socialService as unknown as Record<string, (...args: unknown[]) => unknown>
  svc.accounts = async () => ({ status: 1, user_id: 7, can_decide: true, require_second_approver: false, data: accounts, limits, timezone: 'Asia/Kolkata', server_time: new Date().toISOString() })
  svc.posts = async () => ({ status: 1, data: { items: [], total: 0, page: 1, last_page: 1, counts: COUNTS } })
  svc.calendar = async () => ({ status: 1, data: { items: [], unplanned_count: 0, from: '', to: '', truncated: false } })
  let asked = 0
  ;(socialAgentService as unknown as Record<string, unknown>).options = async () => {
    asked += 1
    if (agent === 'fails') throw new TypeError('Failed to fetch')
    return { status: 1, data: options({ enabled: agent === 'on' }) }
  }

  const composerProps: unknown[] = []
  const agentProps: unknown[] = []
  const dailyProps: unknown[] = []
  const Composer = (props: unknown) => { composerProps.push(props); return React.createElement('div', { 'data-testid': 'composer' }, React.createElement('button', { type: 'button', onClick: (props as { onClose: () => void }).onClose }, 'Back')) }
  const Agent = (props: unknown) => { agentProps.push(props); return React.createElement('div', { 'data-testid': 'agent' }, React.createElement('button', { type: 'button', onClick: (props as { onClose: () => void }).onClose }, 'Back')) }
  const Daily = (props: unknown) => { dailyProps.push(props); return React.createElement('div', { 'data-testid': 'daily' }, React.createElement('button', { type: 'button', onClick: (props as { onClose: () => void }).onClose }, 'Close daily')) }

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const settle = () => React.act(async () => { await new Promise((r) => setTimeout(r, 40)) })
  await React.act(async () => { root.render(React.createElement(SocialWorkspace, { composerComponent: Composer as never, agentComponent: Agent as never, dailyComponent: Daily as never })) })
  for (let i = 0; i < 4; i += 1) await settle()

  const buttons = (label: string) => [...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === label)
  const click = async (el: Element | undefined | null, what = 'the control') => {
    assert.ok(el, `${what} was not on the screen: ${(document.body.textContent ?? '').slice(0, 600)}`)
    await React.act(async () => { (el as HTMLElement).click() })
    await settle()
  }
  const screen = {
    composerProps, agentProps, dailyProps, buttons, click, settle, asked: () => asked,
    text: () => document.body.textContent ?? '',
    headerNewPost: () => document.querySelector('header button[aria-haspopup], header span button') as HTMLButtonElement | null,
    chooser: () => document.querySelector('[role="dialog"][aria-label="How do you want to write the post?"]'),
    choice: (label: string) => [...(document.querySelector('[role="dialog"][aria-label="How do you want to write the post?"]')?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.startsWith(label)),
    pressEscape: async () => {
      await React.act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
      await new Promise((resolve) => setTimeout(resolve, 40))
      await settle()
    },
    close: async () => { await React.act(async () => root.unmount()); host.remove(); delete (window as unknown as { matchMedia?: unknown }).matchMedia },
  }
  mounted.push(screen)
  return screen
}

describe('the workspace: "New post" with the agent', () => {
  it('asks how the post is written, with two equal choices, and "Write it myself" opens today\'s composer', async () => {
    const screen = await openWorkspace('on')
    assert.equal(screen.asked(), 1, 'the agent is asked about once')
    assert.ok(screen.buttons('Daily agents').length === 1, 'the daily agents entry is there')
    await screen.click(screen.headerNewPost(), 'New post')
    const chooser = screen.chooser()
    assert.ok(chooser, 'the question is a small popover hanging from the button')
    assert.equal(screen.headerNewPost()?.getAttribute('aria-expanded'), 'true')
    assert.match(chooser?.textContent ?? '', /Write it myself/)
    assert.match(chooser?.textContent ?? '', /Let the agent write it/)
    assert.equal(screen.composerProps.length, 0, 'nothing opened yet')
    await screen.click(screen.choice('Write it myself'), 'Write it myself')
    assert.equal(screen.chooser(), null)
    const props = screen.composerProps[0] as { post: unknown; initialPlannedFor: unknown }
    assert.equal(props.post, null)
    assert.equal(props.initialPlannedFor, null)
    assert.equal(screen.agentProps.length, 0)
  })

  it('"Let the agent write it" opens the agent\'s screen in place of the workspace, and Back brings the workspace and the button back', async () => {
    const screen = await openWorkspace('on')
    await screen.click(screen.headerNewPost(), 'New post')
    await screen.click(screen.choice('Let the agent write it'), 'Let the agent write it')
    assert.ok(document.querySelector('[data-testid="agent"]'), 'the agent\'s screen is on screen')
    assert.ok(!document.querySelector('h1'), 'the workspace\'s own header is gone while the agent works')
    const props = screen.agentProps[0] as { options: AgentOptions; initialPlannedFor: unknown; accounts: unknown[]; viewer: { canDecide: boolean } }
    assert.equal(props.options.enabled, true)
    assert.equal(props.initialPlannedFor, null)
    assert.equal(props.accounts.length, 2)
    assert.equal(props.viewer.canDecide, true)
    assert.equal(screen.composerProps.length, 0)
    await screen.click(screen.buttons('Back')[0], 'Back')
    assert.ok(!document.querySelector('[data-testid="agent"]'))
    assert.ok(document.querySelector('h1'))
    assert.ok(document.activeElement === screen.headerNewPost(), 'focus is back on the button the person came from')
  })

  it('Escape closes the question and gives focus back to the button; a second press on the button closes it too', async () => {
    const screen = await openWorkspace('on')
    await screen.click(screen.headerNewPost(), 'New post')
    assert.ok(screen.chooser())
    await screen.pressEscape()
    assert.equal(screen.chooser(), null)
    assert.ok(document.activeElement === screen.headerNewPost(), 'the button the question hung from has focus again')
    await screen.click(screen.headerNewPost(), 'New post')
    assert.ok(screen.chooser())
    await screen.click(screen.headerNewPost(), 'New post')
    assert.equal(screen.chooser(), null, 'pressing the button again closes it')
    assert.equal(screen.composerProps.length + screen.agentProps.length, 0, 'nothing was opened by closing')
  })

  it('a day clicked on the calendar carries its time through the question into the agent\'s screen (and into the composer)', async () => {
    const { format, addDays } = await import('date-fns')
    const screen = await openWorkspace('on', 'phone')
    const tomorrow = addDays(new Date(), 1)
    const cell = [...document.querySelectorAll('button[aria-pressed]')].find((b) => (b.getAttribute('aria-label') ?? '').startsWith(format(tomorrow, 'EEEE d MMMM')))
    await screen.click(cell, 'tomorrow\'s cell')
    await screen.click(screen.buttons(`New post for ${format(tomorrow, 'EEE d MMM')}`)[0], 'the day\'s New post button')
    assert.match(screen.chooser()?.textContent ?? '', /The time you clicked, \w{3} \d{1,2} \w{3}, 9:00 AM, goes with either choice\./)
    await screen.click(screen.choice('Let the agent write it'), 'Let the agent write it')
    const planned = (screen.agentProps[0] as { initialPlannedFor: Date }).initialPlannedFor
    assert.ok(planned instanceof Date)
    assert.equal(format(planned, 'yyyy-MM-dd HH:mm'), `${format(tomorrow, 'yyyy-MM-dd')} 09:00`)
    await screen.click(screen.buttons('Back')[0])
    await screen.click(screen.buttons(`New post for ${format(tomorrow, 'EEE d MMM')}`)[0])
    await screen.click(screen.choice('Write it myself'))
    assert.equal((screen.composerProps[0] as { initialPlannedFor: Date }).initialPlannedFor.getTime(), planned.getTime())
  })

  it('the empty list\'s own New post button asks the same question, so there is one place that decides', async () => {
    const screen = await openWorkspace('on')
    const [header, emptyList] = screen.buttons('New post')
    assert.ok(header && emptyList, 'one in the header and one in the empty state')
    await screen.click(emptyList, 'the empty list\'s New post')
    assert.ok(screen.chooser(), 'the question is asked')
    assert.equal(screen.composerProps.length, 0, 'the composer did not open behind the question\'s back')
  })

  it('the daily agents entry opens the drawer with the workspace\'s accounts, and closing it gives the button focus back', async () => {
    const screen = await openWorkspace('on')
    const entry = screen.buttons('Daily agents')[0]
    await screen.click(entry, 'Daily agents')
    assert.ok(document.querySelector('[data-testid="daily"]'))
    const props = screen.dailyProps[0] as { accounts: unknown[]; viewer: { canDecide: boolean } }
    assert.equal(props.accounts.length, 2)
    await screen.click(screen.buttons('Close daily')[0], 'Close daily')
    await new Promise((resolve) => setTimeout(resolve, 60))
    assert.ok(!document.querySelector('[data-testid="daily"]'))
    assert.ok(document.activeElement === screen.buttons('Daily agents')[0], 'the Daily agents button has focus again')
  })
})

describe('the workspace: "New post" without the agent', () => {
  for (const kind of ['off', 'fails'] as const) {
    it(`${kind === 'off' ? 'switched off' : 'when its answer never comes'}: New post opens the composer at once, and there is no daily agents entry`, async () => {
      const screen = await openWorkspace(kind)
      assert.equal(screen.buttons('Daily agents').length, 0)
      await screen.click(screen.headerNewPost(), 'New post')
      assert.equal(screen.chooser(), null, 'no question')
      assert.ok(document.querySelector('[data-testid="composer"]'), 'the composer is open')
      const props = screen.composerProps[0] as { post: unknown; initialPlannedFor: unknown }
      assert.equal(props.post, null)
      assert.equal(props.initialPlannedFor, null)
      assert.equal(screen.agentProps.length, 0)
    })
  }
})
