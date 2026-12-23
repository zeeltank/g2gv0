import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { ALL_LINKS, ONBOARDING, SUMMARY, failure, myTalentScreen, ok, type Call } from './my-talent-kit'

/**
 * "My Talent", the Talent Dashboard as an employee sees it, and the three gates that choose between the employee's screen and the HR center.
 * The REAL screens, hooks, services and API client; only `fetch` is a stand-in, answering in the shapes of the contract.
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let active: Screen | null = null
const releases: Array<() => void> = []

afterEach(async () => {
  for (const release of releases.splice(0)) release()
  active?.restore()
  active = null
  await disposeAll()
})

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value))

function listOf(total: number) {
  return { status: 1, message: 'ok', data: [], pagination: { page: 1, per_page: 1, total, last_page: Math.max(1, total) }, summary: null }
}

interface Options {
  summary?: unknown
  onboarding?: unknown
  reviews?: number | 'refused' | 'broken'
  goals?: number
  links?: string[]
  respond?: (call: Call) => unknown | Promise<unknown>
}

async function openDashboard(opts: Options = {}) {
  const screen = await myTalentScreen({
    links: opts.links,
    pathname: '/module/talent-management/talent-dashboard',
    respond: async (call) => {
      const own = opts.respond ? await opts.respond(call) : undefined
      if (own !== undefined) return own
      if (call.path.endsWith('/me/talent/summary')) return ok(clone(opts.summary === undefined ? SUMMARY : opts.summary))
      if (call.path.endsWith('/me/talent/onboarding')) return ok(clone(opts.onboarding === undefined ? ONBOARDING : opts.onboarding))
      if (call.path.endsWith('/performance/reviews')) {
        if (opts.reviews === 'refused') return failure(403, 'You do not have permission to perform this action.')
        if (opts.reviews === 'broken') return failure(500, 'The reviews service is down.')
        return listOf(opts.reviews ?? 3)
      }
      if (call.path.endsWith('/performance/goals')) return listOf(opts.goals ?? 4)
      return undefined
    },
  })
  active = screen
  const { MyTalent } = await import('../../components/domain/talent/dashboard/my-talent')
  await screen.mount(screen.k.h(MyTalent, null), 100)
  return screen
}

const text = (screen: Screen) => textOf(screen.k.w.document.body)
const links = (screen: Screen) => screen.k.all('a').map((anchor) => ({ label: textOf(anchor), href: anchor.getAttribute('href') }))
const button = (screen: Screen, label: string) => screen.k.all('button').find((candidate) => textOf(candidate) === label)

describe('what My Talent shows', () => {
  it('has one row each for onboarding, exit, internal jobs and performance, in plain sentences', async () => {
    const screen = await openDashboard({ summary: { ...SUMMARY, onboarding: { ...SUMMARY.onboarding, joining_date: '2099-01-12' } } })
    const page = text(screen)

    assert.match(page, /My Talent/)
    assert.match(page, /Your onboarding Stage: First day\. 3 tasks are still open out of 5\. You join on 12 Jan 2099\./)
    assert.match(page, /40% done/)
    assert.match(page, /Next for you: Upload your bank details, due 10 Jan 2027\./)
    assert.match(page, /Your exit You have no exit in progress\./)
    assert.match(page, /Internal jobs 2 internal jobs are open for applications\./)
    assert.match(page, /Your performance You have 3 reviews and 4 goals\./)
  })

  it('says "joined" for a joining date that has passed', async () => {
    const screen = await openDashboard({ summary: { ...SUMMARY, onboarding: { ...SUMMARY.onboarding, joining_date: '2020-01-12' } } })
    assert.match(text(screen), /You joined on 12 Jan 2020\./)
  })

  it('asks for the person\'s own lists, and never for the organisation\'s figures', async () => {
    const screen = await openDashboard()
    const asked = screen.calls.map((call) => `${call.method} ${call.path.replace(/^.*\/api/, '')}`)

    assert.ok(asked.includes('GET /me/talent/summary'))
    assert.ok(asked.includes('GET /me/talent/onboarding'), 'the next task comes from the person\'s own journey')
    assert.ok(asked.includes('GET /performance/reviews'))
    assert.ok(asked.includes('GET /performance/goals'))
    assert.ok(!asked.some((call) => /\/talent\/dashboard|\/performance\/overview/.test(call)), 'the HR dashboard and the organisation-wide overview are never asked')
    assert.equal(screen.to('/performance/reviews')[0].query.get('per_page'), '1', 'only the total is wanted')
    assert.equal(screen.to('/performance/goals')[0].query.get('per_page'), '1')
    // the goals list answers the whole organisation unless it is asked for one person, so both lists are asked for this person (session user 28)
    assert.equal(screen.to('/performance/goals')[0].query.get('user_id_filter'), '28', 'goals are asked for the signed-in person only')
    assert.equal(screen.to('/performance/reviews')[0].query.get('user_id_filter'), '28')
  })

  it('draws a link for each screen the person can open, to the address in their own menu', async () => {
    const screen = await openDashboard()
    assert.deepEqual(links(screen), [
      { label: 'Open my onboarding', href: '/module/talent-management/onboarding' },
      { label: 'See internal jobs', href: '/module/talent-management/mobility-and-succession' },
      { label: 'Open my performance', href: '/module/talent-management/performance-reviews-and-appraisals' },
    ])
  })

  it('draws NO link to a screen whose menu row this person does not have - the row and its figure stay', async () => {
    const screen = await openDashboard({ links: ALL_LINKS.filter((link) => !/mobility|performance/.test(link)) })
    assert.deepEqual(links(screen).map((link) => link.label), ['Open my onboarding'])
    const page = text(screen)
    assert.match(page, /2 internal jobs are open for applications\./)
    assert.match(page, /You have 3 reviews and 4 goals\./)
  })

  it('a person whose menu holds only the dashboard is sent nowhere at all', async () => {
    const screen = await openDashboard({ links: ['/module/talent-management/talent-dashboard'] })
    assert.deepEqual(links(screen), [])
    assert.match(text(screen), /Your onboarding Stage: First day/, 'the rows are still there')
  })

  it('shows the exit status and last working day when there is a case, with a link to it', async () => {
    const screen = await openDashboard({ summary: { ...SUMMARY, exit: { has_case: true, status: 'notice-period', last_working_day: '2027-01-31' } } })
    assert.match(text(screen), /Your exit Serving notice\. You are working your notice period\. Your last working day is 31 Jan 2027\./)
    assert.ok(links(screen).some((link) => link.label === 'Open my exit' && link.href === '/module/talent-management/offboarding'))
  })

  it('says so, and asks nothing about a journey, when HR has not started onboarding', async () => {
    const screen = await openDashboard({ summary: { ...SUMMARY, onboarding: null } })
    assert.match(text(screen), /Your onboarding HR has not started your onboarding yet\./)
    assert.equal(screen.to('/me/talent/onboarding').length, 0, 'there is no journey to read')
    assert.ok(!links(screen).some((link) => link.label === 'Open my onboarding'), 'and nothing to open')
  })

  it('says "none" in words: no jobs, no reviews, no goals', async () => {
    const screen = await openDashboard({ summary: { ...SUMMARY, internal_jobs_open: 0 }, reviews: 0, goals: 0 })
    const page = text(screen)
    assert.match(page, /No internal jobs are open right now\./)
    assert.match(page, /You have no reviews or goals yet\./)
  })

  it('singular where there is one', async () => {
    const screen = await openDashboard({ summary: { ...SUMMARY, internal_jobs_open: 1, onboarding: { ...SUMMARY.onboarding, tasks_open: 1 } }, reviews: 1, goals: 1 })
    const page = text(screen)
    assert.match(page, /1 internal job is open for applications\./)
    assert.match(page, /1 task is still open out of 5\./)
    assert.match(page, /You have 1 review and 1 goal\./)
  })

  it('draws the page with no uppercase labels, gradients or glass', async () => {
    const screen = await openDashboard()
    assert.doesNotMatch(screen.k.w.document.body.innerHTML, /uppercase|tracking-(wide|wider|widest)|gradient|backdrop-blur|sparkle/i)
  })
})

describe('when something does not load', () => {
  it('a failed summary says so with a Retry that asks again', async () => {
    let reads = 0
    const screen = await openDashboard({
      respond: (call) => {
        if (call.path.endsWith('/me/talent/summary')) { reads += 1; if (reads === 1) return failure(500, 'The summary service is down.') }
        return undefined
      },
    })
    assert.match(text(screen), /The summary service is down\./)
    assert.doesNotMatch(text(screen), /Stage: First day/, 'no half-drawn rows behind the failure')
    await screen.k.click(button(screen, 'Retry')!)
    await screen.k.tick(100)
    assert.equal(reads, 2)
    assert.match(text(screen), /Your onboarding Stage: First day/)
  })

  it('a loading placeholder stands in until the summary arrives', async () => {
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    releases.push(release)
    const screen = await openDashboard({ respond: async (call) => { if (call.path.endsWith('/me/talent/summary')) await held; return undefined } })
    const loading = screen.k.one('[role="status"][aria-busy="true"]')
    assert.ok(loading)
    assert.match(textOf(loading), /Loading your talent summary/)
    release()
    await screen.k.tick(100)
    assert.match(text(screen), /Your onboarding/)
  })

  it('a performance failure costs only the performance row, which gets its own Retry', async () => {
    const screen = await openDashboard({ reviews: 'broken' })
    const page = text(screen)
    assert.match(page, /Your onboarding Stage: First day/, 'the rest of the page is intact')
    assert.match(page, /2 internal jobs are open/)
    const alert = screen.k.all('[role="alert"]').find((candidate) => textOf(candidate).includes('The reviews service is down.'))
    assert.ok(alert, 'the row says what failed')
    assert.ok(button(screen, 'Retry'))
  })

  it('a profile that is refused the performance numbers is simply not shown that row', async () => {
    const screen = await openDashboard({ reviews: 'refused' })
    const page = text(screen)
    assert.doesNotMatch(page, /Your performance/)
    assert.equal(screen.k.all('[role="alert"]').length, 0, 'no error for something the person could do nothing about')
    assert.match(page, /Your onboarding Stage: First day/)
  })

  it('a failure to read the journey costs only the "next task" line', async () => {
    const screen = await openDashboard({ respond: (call) => (call.path.endsWith('/me/talent/onboarding') ? failure(500, 'Boom') : undefined) })
    const page = text(screen)
    assert.match(page, /3 tasks are still open out of 5/)
    assert.doesNotMatch(page, /Next for you/)
    assert.equal(screen.k.all('[role="alert"]').length, 0)
  })
})

describe('the three gates', () => {
  /** What the HR centers ask for, refused: a management screen shows its own refusal, and the test only needs to see that it was ASKED for. */
  const hrRefused = (call: Call) => (/\/(onboarding|offboarding)\/|\/talent\/dashboard/.test(call.path) && !call.path.includes('/me/talent') ? failure(403, 'You do not have permission to perform this action.') : undefined)

  const screens = [
    { name: 'Talent Dashboard', module: '../../components/domain/talent/dashboard/talent-dashboard', component: 'TalentDashboard', mine: /My Talent/, hr: /\/talent\/dashboard/ },
    { name: 'Onboarding', module: '../../components/domain/talent/onboarding/onboarding-center', component: 'OnboardingCenter', mine: /My onboarding/, hr: /\/onboarding\/(overview|filters)/ },
    { name: 'Offboarding', module: '../../components/domain/talent/offboarding/offboarding-center', component: 'OffboardingCenter', mine: /My exit/, hr: /\/offboarding\/(overview|filters|cases)/ },
  ] as const

  for (const gate of screens) {
    it(`${gate.name}: an Employee gets their own screen and the HR center is never asked for anything`, async () => {
      const screen = await myTalentScreen({
        role: 'employee',
        respond: (call) => hrRefused(call) ?? (call.path.endsWith('/me/talent/summary') ? ok(SUMMARY) : call.path.endsWith('/me/talent/onboarding') ? ok(ONBOARDING) : call.path.endsWith('/me/talent/exit') ? ok(null) : undefined),
      })
      active = screen
      const loaded = (await import(gate.module)) as Record<string, unknown>
      await screen.mount(screen.k.h(loaded[gate.component], null), 100)

      assert.match(text(screen), gate.mine)
      assert.ok(screen.mine().length > 0, 'the employee endpoints were used')
      assert.ok(!screen.calls.some((call) => gate.hr.test(call.path) && !call.path.includes('/me/talent')), 'no HR endpoint was called')
    })

    it(`${gate.name}: every other role keeps the management center, and the employee endpoints are never asked for`, async () => {
      for (const role of ['hr_manager', 'administrator', 'reporting_manager', 'auditor']) {
        const screen = await myTalentScreen({ role, respond: hrRefused })
        active = screen
        const loaded = (await import(gate.module)) as Record<string, unknown>
        await screen.mount(screen.k.h(loaded[gate.component], null), 100)

        assert.doesNotMatch(text(screen), gate.mine, role)
        assert.deepEqual(screen.mine(), [], `${role} does not use the employee endpoints`)
        assert.ok(screen.calls.some((call) => gate.hr.test(call.path)), `${role} gets the HR center, which asks its own endpoints`)
        screen.restore()
        await disposeAll()
      }
    })

    it(`${gate.name}: changing role while the screen is open switches screens without breaking the order of hooks`, async () => {
      const screen = await myTalentScreen({
        role: 'employee',
        respond: (call) => hrRefused(call) ?? (call.path.endsWith('/me/talent/summary') ? ok(SUMMARY) : call.path.endsWith('/me/talent/onboarding') ? ok(ONBOARDING) : call.path.endsWith('/me/talent/exit') ? ok(null) : undefined),
      })
      active = screen
      const loaded = (await import(gate.module)) as Record<string, unknown>
      await screen.mount(screen.k.h(loaded[gate.component], null), 100)
      assert.match(text(screen), gate.mine)

      // a profile switch in the app changes `user.role` under the same mounted screen
      await screen.mount(screen.k.h(loaded[gate.component], null), 100, 'hr_manager')
      assert.doesNotMatch(text(screen), gate.mine)
      assert.ok(screen.calls.some((call) => gate.hr.test(call.path) && !call.path.includes('/me/talent')), 'the management center took over')

      await screen.mount(screen.k.h(loaded[gate.component], null), 100, 'employee')
      assert.match(text(screen), gate.mine, 'and back again')
    })
  }
})
