import { safeInternalPath } from '@/lib/agent/model'
import type { AgentRunDetail } from '@/services/agent/types'

/**
 * What a step of a run says about the record it touched, and where to look at it (the Agent Run History dialog, chain effort W10).
 *
 * A step's `result_ref` is `table:id` for something the agent WROTE, and `rows:N` for something it only READ (the Ask agent counts the rows a lookup returned). The dialog used to print
 * every one as "wrote <table>:<id>", which is wrong for a read and says nothing a person can use for a write. Here each known ref is said in words and, where the run knows the
 * organisation's page, gets a link to the tab that shows the thing.
 *
 * The page address comes from the run's `organisation.href_hint` (the CRM organisation's page, only while that record exists). It is NEVER made from `subject.id`: that is the identity id, a
 * different number from the CRM organisation's. A ref that names ANOTHER identity (a link confirmed in favour of the other record) gets no link, because the run does not know that page.
 */

/** The organisation a run is about. `removed` is sent by a server that has the field; the screen only needs the address. */
export interface RunOrganisation {
  id: number
  name: string | null
  href_hint: string | null
  removed?: boolean
}

/**
 * A run as the API sends it once the run carries its organisation. `organisation` is optional on purpose: a server that is not updated yet sends none, and a run that is not about an
 * organisation (an Ask run is about a conversation) has `null`.
 */
export type RunWithOrganisation = AgentRunDetail & { organisation?: RunOrganisation | null }

/** The organisation of a run, or null when the server did not send one (or sent something that is not one). */
export function organisationOf(run: AgentRunDetail): RunOrganisation | null {
  const organisation = (run as RunWithOrganisation).organisation
  return organisation && typeof organisation === 'object' && typeof organisation.id === 'number' ? organisation : null
}

export interface StepResult {
  /** What the step did to the record, in words. */
  text: string
  /** Where to look at it, when the run knows a page for it. */
  link: { href: string; label: string } | null
}

/** The organisation's page opened on one of its tabs (`?tab=schedule`). */
function onTab(page: string, tab: string): string {
  return `${page}${page.includes('?') ? '&' : '?'}tab=${tab}`
}

/**
 * The page of the organisation, only when the run knows one: a plain path inside this application, for an organisation that has not been removed. Anything else the server sent is no link.
 */
function pageOf(organisation: RunOrganisation | null): string | null {
  if (!organisation || organisation.removed === true) return null
  return safeInternalPath(organisation.href_hint)
}

const REF = /^([a-z0-9_]+):(\d+)$/

/**
 * One step's result in words, with a link when there is a page to open. Null for a step that has no result (nothing to print).
 *
 * `outcome` decides only the words for a ref this screen has not been taught: a step that was carried out ("applied") wrote that record, anything else did not and is shown as it was sent,
 * so "wrote" is never printed for something that was only read.
 */
export function stepResult(resultRef: string | null, outcome: string, organisation: RunOrganisation | null): StepResult | null {
  const ref = typeof resultRef === 'string' ? resultRef.trim() : ''
  if (ref === '') return null

  const rows = /^rows:(\d+)$/.exec(ref)
  if (rows) {
    const count = Number(rows[1])
    return { text: `read ${count} ${count === 1 ? 'row' : 'rows'}`, link: null }
  }

  const known = REF.exec(ref)
  const page = pageOf(organisation)
  if (known) {
    const [, table, id] = known
    switch (table) {
      case 'task_management_calendar_events':
        return { text: 'added a task', link: page ? { href: onTab(page, 'schedule'), label: 'Open task' } : null }
      case 'crm_organization_comments':
        return { text: 'added a note', link: page ? { href: onTab(page, 'comments'), label: 'Open comments' } : null }
      case 'g2g_org_accounts':
        // The ref names the identity that holds the organisation after the link was confirmed. It is the run's own organisation only when the two are the same number.
        return { text: 'linked the records as one organisation', link: page && organisation && organisation.id === Number(id) ? { href: page, label: 'Open organisation' } : null }
      case 'g2g_agent_runs':
        return { text: 'brief saved', link: null }
      default:
        break
    }
  }
  return { text: outcome === 'applied' ? `wrote ${ref}` : ref, link: null }
}
