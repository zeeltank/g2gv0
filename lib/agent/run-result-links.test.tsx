import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { organisationOf, stepResult, type RunOrganisation } from './run-links'
import { agentScreen } from './screen-kit'
import { run, RUN_ORGANISATION, TRACE } from './fixtures'
import type { AgentTraceStep } from '../../services/agent/types'

/**
 * Agent Run History, chain effort W10: the audit trail says what a step did to a record in words and links to it, instead of printing "wrote <table>:<id>" for everything.
 *
 * What must hold: each known `result_ref` has its own words and, when the run knows the organisation's page, its own link (the Schedule tab for a task, the Comments tab for a note, the organisation
 * for a confirmed link); a brief saved and a lookup that only read rows have words and NO link, and "wrote" is never printed for them; a link exists only when the server sent an address that is a plain
 * path in this application; the address is the CRM organisation's (`href_hint`), never made from the identity id; a link to a different identity than the run's own is not made.
 */

const PAGE = '/module/crm/marketing/organizations/135'
const org = (over: Partial<RunOrganisation> = {}): RunOrganisation => ({ ...RUN_ORGANISATION, ...over })

describe('stepResult: each result in words, with a link only when there is a page to open', () => {
  it('a task: "added a task" and a link to the organisation\'s Schedule tab', () => {
    assert.deepEqual(stepResult('task_management_calendar_events:470', 'applied', org()), { text: 'added a task', link: { href: `${PAGE}?tab=schedule`, label: 'Open task' } })
  })

  it('a note: "added a note" and a link to the Comments tab', () => {
    assert.deepEqual(stepResult('crm_organization_comments:12', 'applied', org()), { text: 'added a note', link: { href: `${PAGE}?tab=comments`, label: 'Open comments' } })
  })

  it('a confirmed link: the organisation itself, only when the ref is the run\'s own organisation', () => {
    assert.deepEqual(stepResult('g2g_org_accounts:7', 'applied', org({ id: 7 })), { text: 'linked the records as one organisation', link: { href: PAGE, label: 'Open organisation' } })
    // The two were merged INTO another identity: the page the run knows is not that one, so no link is made rather than a wrong one.
    assert.equal(stepResult('g2g_org_accounts:99', 'applied', org({ id: 7 }))!.link, null)
    assert.equal(stepResult('g2g_org_accounts:99', 'applied', org({ id: 7 }))!.text, 'linked the records as one organisation')
  })

  it('a saved brief: words, no link', () => {
    assert.deepEqual(stepResult('g2g_agent_runs:10', 'applied', org()), { text: 'brief saved', link: null })
  })

  it('a lookup that read rows: "read N rows", never "wrote", no link; one row is singular', () => {
    assert.deepEqual(stepResult('rows:12', 'read', org()), { text: 'read 12 rows', link: null })
    assert.deepEqual(stepResult('rows:1', 'read', org()), { text: 'read 1 row', link: null })
    assert.deepEqual(stepResult('rows:0', 'denied', org()), { text: 'read 0 rows', link: null })
  })

  it('has no link when the run knows no page: no organisation, a removed one, no address, or an address that is not a plain path here', () => {
    for (const organisation of [null, org({ removed: true }), org({ href_hint: null }), org({ href_hint: 'https://evil.example/x' }), org({ href_hint: '//evil.example/x' }), org({ href_hint: 'javascript:alert(1)' }), org({ href_hint: '' })]) {
      assert.equal(stepResult('task_management_calendar_events:470', 'applied', organisation)!.link, null, JSON.stringify(organisation))
      assert.equal(stepResult('crm_organization_comments:12', 'applied', organisation)!.link, null, JSON.stringify(organisation))
      assert.equal(stepResult('g2g_org_accounts:7', 'applied', organisation)!.link, null, JSON.stringify(organisation))
    }
  })

  it('has nothing to say for a step with no result', () => {
    assert.equal(stepResult(null, 'read', org()), null)
    assert.equal(stepResult('', 'read', org()), null)
    assert.equal(stepResult('   ', 'applied', org()), null)
  })

  it('says "wrote" only for a result this screen has not been taught that a step really carried out; anything else is shown as it was sent', () => {
    assert.deepEqual(stepResult('g2g_agent_autonomy:3', 'applied', org()), { text: 'wrote g2g_agent_autonomy:3', link: null })
    assert.deepEqual(stepResult('crm_leads:3', 'read', org()), { text: 'crm_leads:3', link: null })
    assert.deepEqual(stepResult('something odd', 'applied', org()), { text: 'wrote something odd', link: null })
  })

  it('puts the tab after a query string the address already has', () => {
    assert.equal(stepResult('task_management_calendar_events:1', 'applied', org({ href_hint: `${PAGE}?x=1` }))!.link!.href, `${PAGE}?x=1&tab=schedule`)
  })
})

describe('organisationOf: what the server sent, or nothing', () => {
  it('reads the organisation of a run, and nothing for a server that sends none, for null and for something that is not one', () => {
    assert.deepEqual(organisationOf(run()), RUN_ORGANISATION)
    const bare = { ...run() } as Record<string, unknown>
    delete bare.organisation
    assert.equal(organisationOf(bare as never), null, 'a server that is not updated yet')
    assert.equal(organisationOf(run({ organisation: null })), null, 'a run that is not about an organisation')
    assert.equal(organisationOf(run({ organisation: 'Hillcrest' as never })), null)
    assert.equal(organisationOf(run({ organisation: { name: 'x' } as never })), null)
  })
})

// ── The dialog ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const step = (seq: number, tool: string, outcome: string, resultRef: string | null, over: Partial<AgentTraceStep> = {}): AgentTraceStep => (
  { seq, tool, outcome, deny_reason: null, proposal_id: null, result_ref: resultRef, latency_ms: null, ...over }
)

async function openRun(detail: ReturnType<typeof run>) {
  const screen = await agentScreen({ overrides: { runDetail: async () => ({ status: 1, data: detail }) } })
  await screen.press(screen.k.one('[data-run="10"] button'))
  const dialog = screen.k.one('[role="dialog"]')!
  const stepRow = (seq: number) => dialog.querySelector(`tr[data-step="${seq}"]`) as HTMLElement
  const cell = (seq: number) => stepRow(seq).querySelectorAll('td')[3] as HTMLElement
  const links = (seq: number) => Array.from(cell(seq).querySelectorAll('a')) as HTMLAnchorElement[]
  return { ...screen, dialog, cell, links }
}

describe('Agent Run History: the audit trail of a run, in words and with links', () => {
  afterEach(disposeAll)

  it('says what each step did to a record and links a task and a note to the organisation\'s own tabs, the CRM address and not the identity id', async () => {
    const s = await openRun(run({
      trace: [
        step(1, 'read_context', 'read', null),
        step(2, 'write_brief', 'applied', 'g2g_agent_runs:10'),
        step(3, 'add_task', 'applied', 'task_management_calendar_events:470', { proposal_id: 2 }),
        step(4, 'add_note', 'applied', 'crm_organization_comments:31', { proposal_id: 1 }),
        step(5, 'confirm_link', 'applied', 'g2g_org_accounts:7', { proposal_id: 3 }),
      ],
    }))

    assert.equal(s.cell(1).textContent, '—', 'a step with nothing to say still prints the dash it always did')
    assert.equal(s.cell(2).textContent, 'brief saved')
    assert.equal(s.links(2).length, 0)

    assert.equal(s.cell(3).textContent, 'added a task Open task')
    assert.equal(s.links(3).length, 1)
    assert.equal(s.links(3)[0].getAttribute('href'), `${PAGE}?tab=schedule`)
    assert.ok(!s.links(3)[0].getAttribute('href')!.includes('/7'), 'the address carries the CRM organisation (135), not the identity (7)')

    assert.equal(s.cell(4).textContent, 'added a note Open comments')
    assert.equal(s.links(4)[0].getAttribute('href'), `${PAGE}?tab=comments`)

    assert.equal(s.cell(5).textContent, 'linked the records as one organisation Open organisation')
    assert.equal(s.links(5)[0].getAttribute('href'), PAGE)
    assert.ok(!s.dialog.textContent!.includes('wrote '), 'nothing in this trail is printed as "wrote <table>:<id>"')
  })

  it('says "read N rows" for a lookup, with no link and no "wrote"; the latency and a refusal still sit in the same cell, in the order they had', async () => {
    const s = await openRun(run({
      trace: [
        step(1, 'search_records', 'read', 'rows:12', { latency_ms: 40 }),
        step(2, 'list_signals', 'denied', 'rows:0', { deny_reason: 'unknown_tool' }),
        step(3, 'model_call', 'read', null, { latency_ms: 3921 }),
      ],
    }))

    assert.equal(s.cell(1).textContent, 'read 12 rows · 40 ms')
    assert.equal(s.links(1).length, 0)
    assert.equal(s.cell(2).textContent, 'Not an action the agent has. · read 0 rows')
    assert.equal(s.cell(3).textContent, '3921 ms')
    assert.ok(!s.dialog.textContent!.includes('wrote'))
  })

  it('shows the words and no link for a run that has no organisation (a server that is not updated yet, or a run about a conversation), and for an organisation with no page', async () => {
    const trace = [step(1, 'add_task', 'applied', 'task_management_calendar_events:470'), step(2, 'add_note', 'applied', 'crm_organization_comments:31')]
    const bare = { ...run({ trace }) } as Record<string, unknown>
    delete bare.organisation
    for (const detail of [bare, run({ trace, organisation: null }), run({ trace, organisation: { ...RUN_ORGANISATION, href_hint: null } }), run({ trace, organisation: { ...RUN_ORGANISATION, removed: true } })]) {
      const s = await openRun(detail as ReturnType<typeof run>)
      assert.equal(s.cell(1).textContent, 'added a task', JSON.stringify(detail.organisation))
      assert.equal(s.cell(2).textContent, 'added a note')
      assert.equal(s.dialog.querySelectorAll('a[data-step-link]').length, 0, 'no link anywhere')
      await disposeAll()
    }
  })

  it('never makes a link from an address that is not a plain path in this application', async () => {
    const s = await openRun(run({
      trace: [step(1, 'add_task', 'applied', 'task_management_calendar_events:470')],
      organisation: { ...RUN_ORGANISATION, href_hint: 'https://evil.example/organizations/135' },
    }))
    assert.equal(s.links(1).length, 0)
    assert.equal(s.cell(1).textContent, 'added a task')
  })

  it('keeps the fixture trail readable: the saved brief and the task of the fixture are in words', async () => {
    const s = await openRun(run())
    assert.equal(TRACE.length, 5)
    assert.equal(s.cell(3).textContent, 'brief saved')
    assert.equal(s.cell(4).textContent, 'added a task Open task')
    assert.equal(s.cell(5).textContent, 'Not an action the agent has.')
  })
})
