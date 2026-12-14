/**
 * The requests the Role & Permissions screen sends, read off the wire: `fetch` is replaced, so everything between the call and the network is the real
 * thing (webClient, withLaravelParams, the error builder). What the screen can know about a failure - the server's sentence and the HTTP status - is
 * checked here too, because those two are all the transport keeps of an error body.
 */
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { ApiError } from '../../services/core'
import { errorMessage, errorStatus, menuRightsService } from '../../services/navigation/menu-rights'
import type { LaravelContext } from '../laravel-context'

const context: LaravelContext = {
  token: 'tok-1',
  subInstituteId: '6',
  syear: '2026',
  userId: '2',
  organizationId: '6',
  orgType: 'ORG',
  profileId: '1',
}

interface Seen {
  method: string
  path: string
  query: URLSearchParams
  body: Record<string, unknown> | undefined
}

let seen: Seen[]
let answer: { status?: number; body: unknown }
const realFetch = globalThis.fetch

beforeEach(() => {
  seen = []
  answer = { body: { status_code: 1, message: 'ok', data: [] } }
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    seen.push({
      method: init?.method ?? 'GET',
      path: url.pathname,
      query: url.searchParams,
      body: init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : undefined,
    })
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

const only = () => {
  assert.equal(seen.length, 1, 'one request')
  return seen[0]
}

describe('the reads', () => {
  it('lists the roles of the signed-in organisation', async () => {
    await menuRightsService.getRoles(context)
    const call = only()
    assert.equal(call.method, 'GET')
    assert.ok(call.path.endsWith('/user/ajax_user_profiles_g2g'), call.path)
    assert.equal(call.query.get('token'), 'tok-1')
    assert.equal(call.query.get('sub_institute_id'), '6')
  })

  it('reads the rights of the role being edited, not of the role the caller holds', async () => {
    await menuRightsService.getRights(context, '5')
    const call = only()
    assert.equal(call.method, 'GET')
    assert.ok(call.path.endsWith('/user/ajax_groupwiserights_g2g'), call.path)
    assert.equal(call.query.get('profile_id'), '5', 'the context says 1: the caller\'s own')
  })
})

describe('saving rights', () => {
  const rights = [{ menu_id: 3, can_view: 1, can_add: 0, can_edit: 0, can_delete: 0, dashboard_right: 0, is_mobile: 0 }]

  it('posts the role, the rows, and the revision they were read at', async () => {
    await menuRightsService.saveRights(context, '5', rights, 'a1b2c3d4e5f60718')
    const call = only()
    assert.equal(call.method, 'POST')
    assert.ok(call.path.endsWith('/user/save_groupwiserights_g2g'), call.path)
    assert.equal(call.body?.profile_id, '5')
    assert.deepEqual(call.body?.rights, rights)
    assert.equal(call.body?.revision, 'a1b2c3d4e5f60718')
    assert.equal(call.body?.token, 'tok-1')
  })

  it('leaves revision out entirely when there is none to send', async () => {
    await menuRightsService.saveRights(context, '5', rights)
    await menuRightsService.saveRights(context, '5', rights, null)
    await menuRightsService.saveRights(context, '5', rights, '')
    assert.equal(seen.length, 3)
    for (const call of seen) assert.equal('revision' in (call.body ?? {}), false)
  })

  it('hands back the server\'s answer, including what the save did', async () => {
    answer = { body: { status_code: 1, message: 'saved', data: { saved: 1, normalized: 2, kept_unlisted: 0, revision: 'newrev' } } }
    const response = await menuRightsService.saveRights(context, '5', rights, 'old')
    assert.equal(response.data?.normalized, 2)
    assert.equal(response.data?.revision, 'newrev')
  })
})

describe('managing roles', () => {
  it('creates a role with its name and description', async () => {
    await menuRightsService.createRole(context, { name: 'Sales Director', description: 'Leads sales' })
    const call = only()
    assert.equal(call.method, 'POST')
    assert.ok(call.path.endsWith('/user/save_user_profile_g2g'), call.path)
    assert.equal(call.body?.name, 'Sales Director')
    assert.equal(call.body?.description, 'Leads sales')
  })

  it('sends an empty description when there is none', async () => {
    await menuRightsService.createRole(context, { name: 'Intern' })
    assert.equal(only().body?.description, '')
  })

  it('renames or re-describes a role with PUT on its id, sending only what changed', async () => {
    await menuRightsService.updateRole(context, 7, { description: 'New text' })
    const call = only()
    assert.equal(call.method, 'PUT')
    assert.ok(call.path.endsWith('/user/update_user_profile_g2g/7'), call.path)
    assert.equal(call.body?.description, 'New text')
    assert.equal('name' in (call.body ?? {}), false, 'a built-in role is never sent a name')
  })

  it('can send both fields', async () => {
    await menuRightsService.updateRole(context, 7, { name: 'Renamed', description: '' })
    const body = only().body
    assert.equal(body?.name, 'Renamed')
    assert.equal(body?.description, '', 'an empty description clears it')
  })

  it('deletes a role with DELETE on its id, carrying the session in the query string', async () => {
    await menuRightsService.deleteRole(context, 7)
    const call = only()
    assert.equal(call.method, 'DELETE')
    assert.ok(call.path.endsWith('/user/delete_user_profile_g2g/7'), call.path)
    assert.equal(call.body, undefined)
    assert.equal(call.query.get('token'), 'tok-1')
    assert.equal(call.query.get('sub_institute_id'), '6')
  })
})

describe('a refusal', () => {
  const refuse = async (status: number, body: Record<string, unknown>, call: () => Promise<unknown>) => {
    answer = { status, body }
    return call().then(
      () => assert.fail('the request should have been refused'),
      (error: unknown) => error,
    )
  }

  it('reaches the screen with the server\'s sentence and the HTTP status (stale revision)', async () => {
    const error = await refuse(
      409,
      { status_code: 0, code: 'stale_revision', message: 'Someone else changed this role\'s permissions after you opened it.', revision: 'x' },
      () => menuRightsService.saveRights(context, '5', [], 'old'),
    )
    assert.ok(error instanceof ApiError)
    assert.equal(errorStatus(error), 409)
    assert.equal(errorMessage(error, 'fallback'), 'Someone else changed this role\'s permissions after you opened it.')
  })

  it('does the same for the Administrator guard, a read that is not allowed, a role that is gone and a name that is taken', async () => {
    const cases: Array<[number, string, () => Promise<unknown>]> = [
      [422, 'The Administrator role must keep Role & Permissions.', () => menuRightsService.saveRights(context, '1', [], 'r')],
      [403, 'Your role does not have View on Role & Permissions.', () => menuRightsService.getRoles(context)],
      [404, 'Profile not found', () => menuRightsService.getRights(context, '99')],
      [422, 'A role with that name already exists.', () => menuRightsService.createRole(context, { name: 'Intern' })],
      [409, '3 people still hold this role. Move them to another role first.', () => menuRightsService.deleteRole(context, 7)],
      [409, 'This is a built-in role, so its name cannot be changed.', () => menuRightsService.updateRole(context, 1, { name: 'Boss' })],
    ]
    for (const [status, message, call] of cases) {
      const error = await refuse(status, { status_code: 0, message }, call)
      assert.equal(errorStatus(error), status, message)
      assert.equal(errorMessage(error, 'fallback'), message)
    }
  })
})

describe('errorStatus and errorMessage', () => {
  it('read a status wherever one is, and nothing from anything else', () => {
    assert.equal(errorStatus(new ApiError('nope', 403)), 403)
    assert.equal(errorStatus({ status: '409' }), 409)
    assert.equal(errorStatus({ status: 'abc' }), null)
    assert.equal(errorStatus(new Error('offline')), null)
    assert.equal(errorStatus(null), null)
    assert.equal(errorStatus('boom'), null)
  })

  it('use the error\'s own sentence, or the fallback when it has none', () => {
    assert.equal(errorMessage(new Error('Failed to fetch'), 'fallback'), 'Failed to fetch')
    assert.equal(errorMessage(new Error(''), 'fallback'), 'fallback')
    assert.equal(errorMessage('boom', 'fallback'), 'fallback')
    assert.equal(errorMessage(undefined, 'fallback'), 'fallback')
  })
})
