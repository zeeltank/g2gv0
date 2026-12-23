/**
 * Test support for the Onboarding screens: a fake browser with a signed-in person, a fake SERVER behind `fetch` that answers `/api/platform/onboarding/*` in the shapes of
 * CONTRACT.md section 6, and the real screen, client and scaffolds on top. Imported only by tests.
 *
 * Only `fetch` is replaced, so the real client's address building, envelope reading and error mapping run. Every call is recorded in `calls`. The world is READ AT CALL TIME,
 * so a test can change what the server will say next (a step that is now done) and then make the screen read again, which is how a flip is shown without any code of the
 * screen's own being involved.
 */
import assert from 'node:assert/strict'
import { kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import type { Journey, OnboardingModule, OnboardingOverview, PeoplePage } from '@/services/onboarding-guide/types'

export type Kit = Awaited<ReturnType<typeof kit>>

export interface Call {
  method: string
  /** The path under `/platform`, for example `/onboarding/overview`. */
  path: string
  query: URLSearchParams
  body: Record<string, unknown> | undefined
}

/** A refusal as the server sends it: the platform envelope with `success: false`, a sentence, and a field map or null. */
export const failure = (status: number, message: string, errors: Record<string, string[]> | null = null) => ({ __status: status, message, errors })

type Failure = ReturnType<typeof failure>
type Answer = object | string | number | boolean | null | ((call: Call) => unknown | Promise<unknown>)

export interface GuideWorld {
  overview?: OnboardingOverview | Failure | ((call: Call) => unknown | Promise<unknown>)
  journeys?: Partial<Record<OnboardingModule, Journey | Failure | ((call: Call) => unknown | Promise<unknown>)>>
  people?: PeoplePage | Failure | ((call: Call) => unknown | Promise<unknown>)
  /** Overrides by `METHOD /path`, for example `'POST /onboarding/steps/hrms.leave_types'`. They win over everything above. */
  answers?: Record<string, Answer>
}

function jsonOf(data: unknown): { status: number; body: Record<string, unknown> } {
  const status = (data as { __status?: number } | null)?.__status ?? 200
  if (status >= 400) {
    const refusal = data as { message?: string; errors?: unknown }

    return { status, body: { success: false, message: refusal.message ?? 'Failed', data: null, errors: refusal.errors ?? null } }
  }

  return { status, body: { success: true, message: 'ok', data } }
}

export function fakeServer(world: GuideWorld) {
  const calls: Call[] = []
  const original = globalThis.fetch

  const route = async (call: Call): Promise<unknown> => {
    const key = `${call.method} ${call.path}`
    const custom = world.answers?.[key]
    if (custom !== undefined) return typeof custom === 'function' ? custom(call) : custom

    if (call.method === 'GET' && call.path === '/onboarding/overview') {
      const answer = typeof world.overview === 'function' ? await world.overview(call) : world.overview
      const only = call.query.get('module')
      // The real server narrows the answer to one journey when asked for one.
      if (only && answer && typeof answer === 'object' && 'journeys' in answer) {
        const full = answer as OnboardingOverview

        return { ...full, journeys: full.journeys.filter((journey) => journey.module === only) }
      }

      return answer ?? failure(404, 'The fake server has no overview.')
    }

    const journeyOf = /^\/onboarding\/journeys\/([a-z]+)$/.exec(call.path)
    if (call.method === 'GET' && journeyOf) {
      const answer = world.journeys?.[journeyOf[1] as OnboardingModule]

      return typeof answer === 'function' ? answer(call) : (answer ?? failure(404, 'There is nothing here for you.'))
    }

    if (call.method === 'POST' && /^\/onboarding\/steps\/[^/]+$/.test(call.path)) return { ok: true }
    if (call.method === 'POST' && call.path === '/onboarding/seen') return { ok: true }

    if (call.method === 'GET' && call.path === '/onboarding/people') {
      return typeof world.people === 'function' ? world.people(call) : (world.people ?? { people: [], page: 1, pages: 1, total: 0 })
    }

    return failure(404, `The fake server has no answer for ${key}.`)
  }

  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname.slice(url.pathname.indexOf('/platform') + '/platform'.length),
      query: url.searchParams,
      body: init?.body ? JSON.parse(init.body) : undefined,
    }
    calls.push(call)
    const { status, body } = jsonOf(await route(call))

    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  return { calls, restore: () => { globalThis.fetch = original } }
}

/** What a test can do with the screen it mounted. */
export function helpers(k: Kit) {
  const doc = k.w.document as Document
  const text = () => doc.body.textContent ?? ''
  const buttons = (within: ParentNode = doc) => Array.from(within.querySelectorAll('button, a[href]')) as HTMLElement[]
  const nameOf = (el: HTMLElement) => el.getAttribute('aria-label') ?? (el.textContent ?? '').replace(/\s+/g, ' ').trim()
  /** A button or link by its visible text or accessible name, exactly. */
  const button = (name: string, within: ParentNode = doc) => buttons(within).find((el) => nameOf(el) === name) ?? null
  const buttonStarting = (prefix: string, within: ParentNode = doc) => buttons(within).find((el) => nameOf(el).startsWith(prefix)) ?? null
  const press = async (el: Element | null, settle = 20) => {
    assert.ok(el, 'the control exists')
    await k.click(el)
    await k.tick(settle)
    await k.tick(settle)
  }
  const setValue = async (el: Element, value: string) => {
    const proto = el.tagName === 'SELECT' ? k.w.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? k.w.HTMLTextAreaElement.prototype : k.w.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    await k.act(async () => { el.dispatchEvent(new k.w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) })
  }
  /** The cell of a step on the ribbon (or its `li` in the stacked list), by its key. */
  const row = (key: string) => doc.querySelector(`[data-step="${key}"]`) as HTMLElement | null
  /** The button of a step (the ribbon segment, or its card in the stacked list), by its key. It opens the step's drawer. */
  const rowButton = (key: string) => doc.getElementById(`onboarding-step-${key}`) as HTMLButtonElement | null
  /** The open step drawer, or null. It is portalled to the body, so it is not inside the screen's own tree. */
  const drawer = () => doc.querySelector('[data-step-drawer]') as HTMLElement | null
  /** Presses a step's button and waits for its drawer, which is where the step's words and its buttons are. */
  const openStep = async (key: string) => {
    await press(rowButton(key))
    assert.ok(drawer(), `the drawer of ${key} is open`)

    return drawer()!
  }
  /** Bring the window back to the front, as a person does when they return from another screen. */
  const comeBack = async (settle = 30) => {
    await k.act(async () => { k.w.dispatchEvent(new k.w.Event('focus')) })
    await k.tick(settle)
    await k.tick(settle)
  }

  return { text, buttons, button, buttonStarting, press, setValue, row, rowButton, drawer, openStep, comeBack, nameOf }
}

/**
 * Mounts the real Onboarding screen with a fake server behind it. `links` is what the person's own menu would say: by default every link resolves to a path with ids in it.
 * `time` is a pause between renders so the chain of reads (overview, then journey) has landed.
 */
export type Viewport = 'wide' | 'medium' | 'narrow'

/** What `matchMedia` answers for each width the ribbon cares about: from 1024px three segments a row, from 640px two, below that the stacked list. */
function fakeMatchMedia(viewport: Viewport) {
  return (query: string) => ({
    matches: query.includes('1024') ? viewport === 'wide' : query.includes('640') ? viewport !== 'narrow' : false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  })
}

export async function mountGuide(world: GuideWorld, options: { search?: string; pathname?: string; module?: OnboardingModule; viewport?: Viewport; links?: { resolve: (link: string) => string | null; ready: boolean } } = {}) {
  const k = await kit()
  const matchMedia = fakeMatchMedia(options.viewport ?? 'wide')
  ;(globalThis as { matchMedia?: unknown }).matchMedia = matchMedia
  ;(k.w as unknown as { matchMedia?: unknown }).matchMedia = matchMedia
  const router = await routerHarness(options.search ?? '', options.pathname ?? '/platform-services/onboarding')
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 1, user_id: 5 }))
  // next/link reads `self` while it renders; the fake browser does not define it.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })
  const server = fakeServer(world)
  const { OnboardingGuideScreen } = await import('../../components/domain/onboarding-guide/onboarding-guide-screen')
  const links = options.links ?? { resolve: (link: string) => `/module/12${link.replace('/module/hrit-solutions', '')}`, ready: true }

  await k.render(router.wrap(k.h(OnboardingGuideScreen, { module: options.module, links })))
  for (let i = 0; i < 4; i += 1) await k.tick(30)

  return { k, router, calls: server.calls, restore: server.restore, ...helpers(k) }
}

export type Mounted = Awaited<ReturnType<typeof mountGuide>>
