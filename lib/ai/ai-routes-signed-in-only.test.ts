import assert from 'node:assert/strict'
import test from 'node:test'
import { POST as chatPost } from '@/app/api/ai/chat/route'
import { DELETE as historyDelete, GET as historyGet } from '@/app/api/conversation/history/route'
import { GET as capabilitiesGet } from '@/app/api/mcp/capabilities/route'
import { GET as healthGet } from '@/app/api/mcp/health/route'
import { POST as queryBusinessDataPost } from '@/app/api/mcp/queryBusinessData/route'
import { POST as synthesizePost } from '@/app/api/voice/synthesize/route'
import { POST as transcribePost } from '@/app/api/voice/transcribe/route'
import { listAuditEvents } from '@/lib/ai/audit/audit-log.service'
import { appendConversationHistory, getConversationHistory } from '@/lib/ai/conversation/history.service'
import { verifiedChatContext } from '@/lib/ai/conversation/verified-context'
import { resolveAuthenticatedTenant } from '@/lib/crm/request-auth'

/*
 * S1, 30 Dec 2026: the AI and data routes of the Next app answer only a signed-in caller, and the person is the one Laravel verifies from the bearer token, never the one the request names.
 * Laravel's `/account/me` is replaced by a fake `fetch`; a call with no token must not even reach it.
 */

const ME_OK = (userId: number, tenantId: number, role: string | null = 'employee') =>
  new Response(JSON.stringify({ status: true, data: { profile: { id: userId, sub_institute_id: tenantId }, role } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
const ME_REFUSED = () => new Response(JSON.stringify({ message: 'Invalid token' }), { status: 401, headers: { 'content-type': 'application/json' } })

function withLaravel<T>(answer: () => Response, run: (calls: string[]) => Promise<T>): Promise<T> {
  const calls: string[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input))
    return answer()
  }) as typeof fetch
  return run(calls).finally(() => {
    globalThis.fetch = original
  })
}

const BASE = 'http://localhost'
const json = { 'content-type': 'application/json' }
const bearer = { authorization: 'Bearer test-token', ...json }

/** Every handler of the routes S1 closed, called the way a browser would, as a function of its headers. */
const CALLS: Array<[string, (headers: Record<string, string>) => Promise<Response>]> = [
  ['POST /api/ai/chat', (h) => chatPost(new Request(`${BASE}/api/ai/chat`, { method: 'POST', headers: h, body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }) }))],
  ['GET /api/conversation/history', (h) => historyGet(new Request(`${BASE}/api/conversation/history?userId=7&sessionId=s1`, { headers: h }))],
  ['DELETE /api/conversation/history', (h) => historyDelete(new Request(`${BASE}/api/conversation/history?userId=7`, { method: 'DELETE', headers: h }))],
  ['POST /api/mcp/queryBusinessData', (h) => queryBusinessDataPost(new Request(`${BASE}/api/mcp/queryBusinessData`, { method: 'POST', headers: h, body: JSON.stringify({ analysisType: 'total_leave_risk' }) }))],
  ['GET /api/mcp/capabilities', (h) => capabilitiesGet(new Request(`${BASE}/api/mcp/capabilities`, { headers: h }))],
  ['GET /api/mcp/health', (h) => healthGet(new Request(`${BASE}/api/mcp/health`, { headers: h }))],
  ['POST /api/voice/synthesize', (h) => synthesizePost(new Request(`${BASE}/api/voice/synthesize`, { method: 'POST', headers: h, body: JSON.stringify({ text: 'hello', userId: '999' }) }))],
  ['POST /api/voice/transcribe', (h) => transcribePost(new Request(`${BASE}/api/voice/transcribe`, { method: 'POST', headers: h, body: JSON.stringify({ transcript: 'hello', userId: '999' }) }))],
]

test('a call with no token is 401 on every route and never reaches Laravel', async () => {
  await withLaravel(() => ME_OK(7, 3), async (calls) => {
    for (const [name, call] of CALLS) {
      const response = await call(json)
      assert.equal(response.status, 401, name)
    }
    assert.deepEqual(calls, [], 'nothing was asked of Laravel')
  })
})

test('a token Laravel does not recognise is 401 on every route', async () => {
  await withLaravel(ME_REFUSED, async () => {
    for (const [name, call] of CALLS) {
      const response = await call(bearer)
      assert.equal(response.status, 401, name)
    }
  })
})

test('a conversation belongs to the signed-in person: another person\'s id is a 403 and touches nothing', async () => {
  appendConversationHistory({ sessionId: 's1', userId: '7', messages: [{ role: 'user', content: 'mine' }] })
  appendConversationHistory({ sessionId: 's1', userId: '8', messages: [{ role: 'user', content: 'theirs' }] })

  await withLaravel(() => ME_OK(7, 3), async () => {
    const other = await historyGet(new Request(`${BASE}/api/conversation/history?userId=8&sessionId=s1`, { headers: bearer }))
    assert.equal(other.status, 403)
    assert.ok(!JSON.stringify(await other.json()).includes('theirs'), 'the other person\'s words are not returned')

    const own = await historyGet(new Request(`${BASE}/api/conversation/history?sessionId=s1`, { headers: bearer }))
    assert.equal(own.status, 200)
    assert.ok(JSON.stringify(await own.json()).includes('mine'), 'with no userId the signed-in person is meant')

    const cleared = await historyDelete(new Request(`${BASE}/api/conversation/history?userId=8&sessionId=s1`, { method: 'DELETE', headers: bearer }))
    assert.equal(cleared.status, 403)
    assert.ok(getConversationHistory('8', 's1'), 'the other person\'s chat is still there')

    const mine = await historyDelete(new Request(`${BASE}/api/conversation/history?sessionId=s1`, { method: 'DELETE', headers: bearer }))
    assert.equal(mine.status, 200)
    assert.equal(getConversationHistory('7', 's1'), null, 'my own chat is cleared')
    assert.ok(getConversationHistory('8', 's1'), 'and nobody else\'s')
  })
})

test('leave analytics across all companies is off for a signed-in caller until it is limited to one company', async () => {
  const previous = process.env.MCP_BUSINESS_DATA_ALL_COMPANIES
  delete process.env.MCP_BUSINESS_DATA_ALL_COMPANIES
  try {
    await withLaravel(() => ME_OK(7, 3, 'administrator'), async (calls) => {
      const response = await queryBusinessDataPost(
        new Request(`${BASE}/api/mcp/queryBusinessData`, { method: 'POST', headers: bearer, body: JSON.stringify({ analysisType: 'total_leave_risk' }) })
      )
      assert.equal(response.status, 403)
      assert.match(String((await response.json()).error), /switched off/)
      assert.equal(calls.length, 1, 'only the sign-in check was made: the data server was not asked')
    })
  } finally {
    if (previous !== undefined) process.env.MCP_BUSINESS_DATA_ALL_COMPANIES = previous
  }
})

test('the voice routes write the signed-in person and company into the audit line, not the one in the body', async () => {
  await withLaravel(() => ME_OK(7, 3), async () => {
    const played = await synthesizePost(new Request(`${BASE}/api/voice/synthesize`, { method: 'POST', headers: bearer, body: JSON.stringify({ text: 'hello', userId: '999' }) }))
    assert.equal(played.status, 200)
    const heard = await transcribePost(new Request(`${BASE}/api/voice/transcribe`, { method: 'POST', headers: bearer, body: JSON.stringify({ transcript: ' hi ', userId: '999' }) }))
    assert.equal(heard.status, 200)
  })

  const mine = listAuditEvents('7').filter((record) => record.type.startsWith('voice.'))
  assert.equal(mine.length >= 2, true)
  assert.ok(mine.every((record) => record.organizationId === '3'))
  assert.deepEqual(listAuditEvents('999'), [], 'the person named in the body was never audited')
})

test('the chat context takes user, company, role and token from the verified sign-in and keeps the rest', () => {
  const spoofed = { userId: '999', subInstituteId: '123', orgId: '55', role: 'administrator', token: 'evil', syear: '2026', sessionId: 'abc', profileName: 'Somebody' }

  const context = verifiedChatContext(spoofed, { userId: 7, tenantId: 3, role: 'employee' }, 'good-token')
  assert.deepEqual(context, { userId: '7', subInstituteId: '3', orgId: '3', role: 'employee', token: 'good-token', syear: '2026', sessionId: 'abc', profileName: 'Somebody' })

  const unknownRole = verifiedChatContext(spoofed, { userId: 7, tenantId: 3, role: null }, 'good-token')
  assert.equal(unknownRole.role, undefined, 'a role Laravel did not report is dropped, never taken from the request')

  assert.equal(verifiedChatContext(undefined, { userId: 7, tenantId: 3, role: 'employee' }, 't').userId, '7')
})

test('the sign-in check reads the organisation from what Laravel says, and a body or a header cannot name another', async () => {
  await withLaravel(() => ME_OK(7, 3, 'hr_manager'), async () => {
    assert.deepEqual(await resolveAuthenticatedTenant({ headers: new Headers({ authorization: 'Bearer t', 'x-sub-institute-id': '99' }) }), { userId: 7, tenantId: 3, role: 'hr_manager' })
  })
  await withLaravel(() => new Response(JSON.stringify({ data: { profile: {} } }), { status: 200 }), async () => {
    assert.equal(await resolveAuthenticatedTenant({ headers: new Headers({ authorization: 'Bearer t' }) }), null, 'no person in the answer, no sign-in')
  })
  assert.equal(await resolveAuthenticatedTenant({ headers: new Headers({ authorization: 'Basic abc' }) }), null, 'only a bearer token counts')
})
