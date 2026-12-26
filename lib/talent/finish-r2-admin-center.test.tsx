import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { failure, myTalentScreen, type Call } from './my-talent-kit'
import { codeOf } from './my-test-kit'
import { SINGLE, TEACHER, VISITING, fakeBackend } from './offer-templates-kit'

/**
 * Talent > Administration after round 2 of 25 Dec 2026 (track H-A): the page keeps only what exists nowhere else, the Hiring team and the offer letter Templates.
 * Workflows, Audit, Integrations and Configuration have a home of their own that every module shares (Platform Services > Workflows, the Audit Log, Communication, Master Setup).
 *
 * The REAL page, both panels, their hooks, services and API client in a fake browser; only `fetch` is a stand-in, answering with the shapes the two panels already read.
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const PATH = '/module/talent-management/administration'
const ROSTER_PATH = '/talent/hiring-team'
const TEMPLATES_PATH = '/talent/admin/offer-templates'

const ROSTER = {
  status: 1,
  message: 'ok',
  data: {
    members: [],
    summary: { total: 0, active: 0, by_role: { 'HR Manager': 0, Recruiter: 0, Interviewer: 0 } },
    roles: ['HR Manager', 'Recruiter', 'Interviewer'],
    assignable: [],
    departments: [],
  },
}

const NO_CUSTOM_FIELDS = { success: true, message: 'ok', data: { entity: 'talent_team_members', surface: 'create', can_manage: false, fields: [] } }

interface Options {
  search?: string
  /** Decides the answer of one call before the standard one. */
  respond?: (call: Call) => unknown
}

/** The page, opened the way a link opens it (`search` is the address's query). */
async function open(options: Options = {}) {
  const offers = fakeBackend([TEACHER, VISITING, SINGLE])
  const screen = await myTalentScreen({
    pathname: PATH,
    search: options.search,
    respond: (call) => {
      const own = options.respond ? options.respond(call) : undefined
      if (own !== undefined) return own
      if (call.method === 'GET' && call.path.endsWith(ROSTER_PATH)) return ROSTER
      if (call.path.includes('/field-settings/resolve/')) return NO_CUSTOM_FIELDS
      return offers.respond(call)
    },
  })
  active = screen
  const { AdminCenter } = await import('../../components/domain/talent/administration/admin-center')
  await screen.mount(screen.k.h(AdminCenter, null), 80, 'administrator')

  const { k } = screen
  const tabs = () => k.all('[role="tab"]')
  const tab = (label: string) => tabs().find((candidate) => textOf(candidate) === label)
  const selected = () => tabs().filter((candidate) => candidate.getAttribute('aria-selected') === 'true').map((candidate) => textOf(candidate))
  const page = () => textOf(k.w.document.body)
  const callsTo = (suffix: string) => screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith(suffix))
  return { ...screen, tabs, tab, selected, page, callsTo }
}

describe('the page', () => {
  it('is called Administration, says what it is for, and has exactly two tabs: Hiring team first, and open', async () => {
    const s = await open()

    assert.deepEqual(s.k.all('h1').map((heading) => textOf(heading)), ['Administration'])
    assert.ok(s.page().includes('Manage who is on the hiring team and the offer letter templates.'))

    const list = s.k.one('[role="tablist"]')
    assert.ok(list, 'the tabs are one tab list')
    assert.equal(list.getAttribute('aria-label'), 'Administration sections')
    assert.deepEqual(s.tabs().map((candidate) => textOf(candidate)), ['Hiring team', 'Templates'])
    assert.deepEqual(s.selected(), ['Hiring team'])
  })

  it('names its one panel by the open tab, and the Hiring team panel is the one that loads', async () => {
    const s = await open()

    const panels = s.k.all('[role="tabpanel"]')
    assert.equal(panels.length, 1)
    assert.equal(panels[0].getAttribute('aria-labelledby'), s.tab('Hiring team')?.id)
    assert.equal(s.tab('Hiring team')?.getAttribute('aria-controls'), panels[0].id)
    assert.equal(s.callsTo(ROSTER_PATH).length, 1, 'the roster is asked for')
    assert.equal(s.callsTo(TEMPLATES_PATH).length, 0, 'and the templates are not, until their tab is opened')
  })

  it('opens Hiring team for ?tab=hiring-team, and Templates for ?tab=templates', async () => {
    const hiring = await open({ search: 'tab=hiring-team' })
    assert.deepEqual(hiring.selected(), ['Hiring team'])
    assert.equal(hiring.callsTo(ROSTER_PATH).length, 1)
    await disposeAll()
    hiring.restore()

    const templates = await open({ search: 'tab=templates' })
    assert.deepEqual(templates.selected(), ['Templates'])
    assert.ok(templates.page().includes('Offer letter templates'), 'the offer letter templates are on the page')
    assert.equal(templates.callsTo(TEMPLATES_PATH).length, 1)
    assert.equal(templates.callsTo(ROSTER_PATH).length, 0, 'the roster is not asked for')
    assert.equal(templates.router.written.length, 0, 'opening a link writes nothing to the address')
  })

  it('opens Hiring team for a tab that does not exist, the old ones included', async () => {
    for (const search of ['tab=workflows', 'tab=audit', 'tab=integrations', 'tab=configuration', 'tab=Templates', 'tab=', 'tab', 'other=1']) {
      const s = await open({ search })
      assert.deepEqual(s.selected(), ['Hiring team'], `?${search}`)
      assert.equal(s.callsTo(TEMPLATES_PATH).length, 0, `?${search}`)
      await disposeAll()
      s.restore()
    }
  })
})

describe('choosing a tab', () => {
  it('opens it, and writes ?tab= to the address without scrolling, so a refresh and a copied link keep it', async () => {
    const s = await open()

    await s.k.click(s.tab('Templates')!)
    await s.k.tick(60)

    assert.deepEqual(s.selected(), ['Templates'])
    assert.ok(s.page().includes('Offer letter templates'))
    assert.equal(s.callsTo(TEMPLATES_PATH).length, 1)
    assert.deepEqual(s.router.written, [`${PATH}?tab=templates`])
    // The stand-in router drops the options of replace(); the call itself is pinned in the source, as the other screens' address writes are.
    assert.match(codeOf('components/domain/talent/administration/admin-center.tsx'), /router\.replace\([^)]*\{ scroll: false \}\)/)
  })

  it('takes ?tab= out of the address when the first tab is chosen again, and keeps every other part of it', async () => {
    const s = await open({ search: 'view=compact&tab=templates' })
    assert.deepEqual(s.selected(), ['Templates'])

    await s.k.click(s.tab('Hiring team')!)
    await s.k.tick(60)

    assert.deepEqual(s.selected(), ['Hiring team'])
    assert.deepEqual(s.router.written, [`${PATH}?view=compact`])
    assert.equal(s.callsTo(ROSTER_PATH).length, 1)
  })

  it('moves with the arrow keys, Home and End, one tab in the tab order at a time', async () => {
    const s = await open()
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('tabindex')), ['0', '-1'])

    await s.k.press('ArrowRight', s.tab('Hiring team'))
    await s.k.tick(40)
    assert.deepEqual(s.selected(), ['Templates'])
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('tabindex')), ['-1', '0'])
    assert.equal(s.k.w.document.activeElement, s.tab('Templates'), 'focus follows the choice')

    await s.k.press('Home', s.tab('Templates'))
    await s.k.tick(40)
    assert.deepEqual(s.selected(), ['Hiring team'])

    await s.k.press('End', s.tab('Hiring team'))
    await s.k.tick(40)
    assert.deepEqual(s.selected(), ['Templates'])

    await s.k.press('ArrowLeft', s.tab('Templates'))
    await s.k.tick(40)
    assert.deepEqual(s.selected(), ['Hiring team'])
  })
})

describe('what is gone', () => {
  it('shows no trace of Workflows, Integrations, Configuration, Audit or Governance on either tab', async () => {
    const s = await open()
    const GONE = /\bWorkflows?\b|\bIntegrations?\b|\bConfiguration\b|\bAudit\b|\bGovernance\b|Active workflows|User roles|not available yet/i

    assert.doesNotMatch(s.page(), GONE, 'the Hiring team tab')
    assert.equal(s.k.all('button').filter((button) => /Audit|Workflow/i.test(textOf(button))).length, 0, 'no Audit Logs button, no workflow menu')

    await s.k.click(s.tab('Templates')!)
    await s.k.tick(60)
    assert.doesNotMatch(s.page(), GONE, 'the Templates tab')
    assert.equal(s.k.all('[role="dialog"]').length, 0, 'no workflow side sheet')
  })

  it('never asks the server for the workflows or the audit trail of the old page', async () => {
    const s = await open()
    await s.k.click(s.tab('Templates')!)
    await s.k.tick(60)
    await s.k.click(s.tab('Hiring team')!)
    await s.k.tick(60)

    const removed = s.calls.filter((call) => /\/talent\/admin\/(workflows|audit-logs)/.test(call.path))
    assert.deepEqual(removed.map((call) => `${call.method} ${call.path}`), [])
  })

  it('leaves the two dead files deleted and the two shared files in place', () => {
    const root = join(__dirname, '..', '..')
    for (const gone of ['components/domain/talent/administration/admin-data.ts', 'services/talent/admin-service.ts']) {
      assert.equal(existsSync(join(root, gone)), false, `${gone} is deleted`)
    }
    // Both are used outside this page: the bulk e-mail dialog inserts details with offer-templates-format, the resume review block reads the roster with hiring-team.
    for (const stays of ['components/domain/talent/administration/offer-templates-format.ts', 'services/talent/hiring-team.ts']) {
      assert.equal(existsSync(join(root, stays)), true, `${stays} stays`)
    }
  })
})

describe('a refusal belongs to the panel, not to the page', () => {
  it('keeps the heading and both tabs when the templates are refused, and the panel says so in its own words', async () => {
    const s = await open({
      search: 'tab=templates',
      respond: (call) => (call.method === 'GET' && call.path.endsWith(TEMPLATES_PATH) ? failure(403, 'You do not have permission to perform this action.') : undefined),
    })

    assert.deepEqual(s.k.all('h1').map((heading) => textOf(heading)), ['Administration'])
    assert.deepEqual(s.tabs().map((candidate) => textOf(candidate)), ['Hiring team', 'Templates'])
    assert.deepEqual(s.selected(), ['Templates'])
    assert.match(s.page(), /You do not have access to offer letter templates\./)
    // The page itself puts nothing in front of the panel: no second refusal and no page-level message.
    assert.equal(s.k.all('[role="alert"]').length, 1, 'one refusal, the panel’s')
  })

  it('keeps the heading and both tabs when the hiring team is refused', async () => {
    const s = await open({
      respond: (call) => (call.method === 'GET' && call.path.endsWith(ROSTER_PATH) ? failure(403, 'You do not have permission to perform this action.') : undefined),
    })

    assert.deepEqual(s.k.all('h1').map((heading) => textOf(heading)), ['Administration'])
    assert.deepEqual(s.tabs().map((candidate) => textOf(candidate)), ['Hiring team', 'Templates'])
    assert.deepEqual(s.selected(), ['Hiring team'])
    // The other tab still opens: one refused panel does not take the page down.
    await s.k.click(s.tab('Templates')!)
    await s.k.tick(60)
    assert.ok(s.page().includes('Offer letter templates'))
  })
})
