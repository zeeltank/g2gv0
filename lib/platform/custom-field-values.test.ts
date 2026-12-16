import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { installDom } from '../ui-regression/dom-env'

/**
 * `saveCustomFieldValues`: what sixteen record screens (the CRM detail pages, the Leave drawer, the person panel, the product page) call when somebody presses Save on a record's custom
 * fields, and then print "Saved." for if it does not throw. The server answers 200 when it kept at least one answer, even if it refused another, so the one place that can stop those
 * screens from saying "Saved." over a refused answer is here. The network is replaced; the fake page gives the client its session.
 */

const w = installDom()

interface Sent {
  url: string
  method: string
  body: unknown
}

let sent: Sent[] = []
/** What the server answers each kind of request with, by method and the end of the path. */
let routes: Record<string, { status: number; body: unknown }> = {}

globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
  const method = init?.method ?? 'GET'
  const path = new URL(String(url), 'http://localhost').pathname.replace(/^\/api\/platform\/field-settings/, '')
  sent.push({ url: String(url), method, body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) })
  const found = routes[`${method} ${path}`] ?? { status: 404, body: { success: false, message: 'Not found.' } }
  return new Response(JSON.stringify(found.body), { status: found.status })
}) as typeof fetch

const ok = (data: unknown) => ({ status: 200, body: { success: true, message: 'ok', data } })

const FIELDS = [
  { id: 11, key: 'budget', label: 'Budget', type: 'number', required: false, editable: true, masked: false, help_text: null, section: null, options: [], number_min: null, number_max: '100', preset: null, reason: '' },
  { id: 12, key: 'source', label: 'Source', type: 'text', required: false, editable: true, masked: false, help_text: null, section: null, options: [], number_min: null, number_max: null, preset: null, reason: '' },
]

beforeEach(() => {
  sent = []
  routes = {}
  w.localStorage.setItem('userData', JSON.stringify({ token: 'tok-123' }))
})

const shim = () => import('./custom-field-values')

describe('saveCustomFieldValues', () => {
  it('returns what the server kept when every answer was kept', async () => {
    routes['POST /values/crm_leads/60'] = ok({ saved: 2, ignored: [], invalid: {}, warnings: [] })
    const { saveCustomFieldValues } = await shim()

    const result = await saveCustomFieldValues('crm_leads', 60, { 11: '40', 12: 'Web' })

    assert.deepEqual(result, { saved: 2, ignored: [], invalid: {} })
    assert.equal(sent.length, 1, 'one request, nothing extra when nothing was refused')
  })

  it('is not an error that the server ignored a field the record no longer has', async () => {
    routes['POST /values/crm_leads/60'] = ok({ saved: 1, ignored: [99], invalid: {}, warnings: [] })
    const { saveCustomFieldValues } = await shim()

    const result = await saveCustomFieldValues('crm_leads', 60, { 12: 'Web', 99: 'x' })

    assert.equal(result.saved, 1)
    assert.deepEqual(result.ignored, [99])
  })

  it('throws, naming the question and saying the others were kept, when the server kept some answers and refused one (the screen must not say Saved.)', async () => {
    routes['POST /values/crm_leads/60'] = ok({ saved: 1, ignored: [], invalid: { 11: 'Above the maximum of 100.' }, warnings: [] })
    routes['GET /resolve/crm_leads/edit'] = ok({ entity: 'crm_leads', surface: 'edit', can_manage: false, fields: FIELDS })
    const { saveCustomFieldValues } = await shim()
    const { describePlatformError } = await import('../fields/client')

    await assert.rejects(
      () => saveCustomFieldValues('crm_leads', 60, { 11: '500', 12: 'Web' }),
      (cause: unknown) => {
        assert.equal(describePlatformError(cause, 'Could not save these fields.'), 'Budget: Above the maximum of 100. The other answers were saved.')
        return true
      },
    )

    const asked = sent.find((call) => call.method === 'GET')
    assert.ok(asked, 'the labels were read to name the question')
    assert.match(asked.url, /\/resolve\/crm_leads\/edit\?record=60/)
  })

  it('does not claim the others were saved when none was, and names every refused question', async () => {
    routes['POST /values/crm_leads/60'] = {
      status: 422,
      body: { success: false, message: 'None of the answers could be saved. Check the fields marked.', data: { saved: 0, ignored: [], invalid: {} }, errors: { 'custom_fields.11': ['Above the maximum of 100.'], 'custom_fields.12': ['Enter text.'] } },
    }
    routes['GET /resolve/crm_leads/edit'] = ok({ entity: 'crm_leads', surface: 'edit', can_manage: false, fields: FIELDS })
    const { saveCustomFieldValues } = await shim()
    const { describePlatformError } = await import('../fields/client')

    await assert.rejects(
      () => saveCustomFieldValues('crm_leads', 60, { 11: '500', 12: '' }),
      (cause: unknown) => {
        assert.equal(describePlatformError(cause, 'x'), 'Budget: Above the maximum of 100. Source: Enter text.')
        return true
      },
    )
  })

  it('gives the server’s sentence on its own when the labels cannot be read', async () => {
    routes['POST /values/crm_leads/60'] = ok({ saved: 0, ignored: [], invalid: { 11: 'Above the maximum of 100.' }, warnings: [] })
    // no route for the labels: the request fails
    const { saveCustomFieldValues } = await shim()
    const { describePlatformError } = await import('../fields/client')

    await assert.rejects(
      () => saveCustomFieldValues('crm_leads', 60, { 11: '500' }),
      (cause: unknown) => {
        assert.equal(describePlatformError(cause, 'x'), 'Above the maximum of 100.')
        return true
      },
    )
  })

  it('lets any other failure through as it was (a refusal that is not about an answer, a dropped connection)', async () => {
    routes['POST /values/crm_leads/60'] = { status: 403, body: { success: false, message: 'You cannot change this record.' } }
    const { saveCustomFieldValues } = await shim()
    const { describePlatformError } = await import('../fields/client')

    await assert.rejects(
      () => saveCustomFieldValues('crm_leads', 60, { 12: 'Web' }),
      (cause: unknown) => {
        assert.equal(describePlatformError(cause, 'x'), 'You cannot change this record.')
        return true
      },
    )
    assert.equal(sent.filter((call) => call.method === 'GET').length, 0, 'no labels were asked for')
  })

  it('does not dress up a failure that is not a refusal as one, even when its reply happens to name an answer', async () => {
    routes['POST /values/crm_leads/60'] = { status: 403, body: { success: false, message: 'You cannot change this record.', errors: { 'values.12': ['Enter text.'] } } }
    const { saveCustomFieldValues } = await shim()

    await assert.rejects(
      () => saveCustomFieldValues('crm_leads', 60, { 12: 'Web' }),
      (cause: unknown) => {
        assert.ok((cause as { status?: number }).status === 403, 'still the 403 the server gave, not a 422 made here')
        return true
      },
    )
    assert.equal(sent.filter((call) => call.method === 'GET').length, 0, 'no labels were asked for')
  })
})
