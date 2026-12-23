import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/screenCandidate/route'

test('candidate screening refuses an unsigned request before provider work', async () => {
  const request = new NextRequest('http://localhost/api/screenCandidate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ resume: 'candidate text', jdData: { core_skills: [] } }),
  })

  const response = await POST(request)

  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { error: 'Sign in is required for candidate screening' })
})

test('candidate screening refuses an incomplete provider verdict instead of filling canned values', async () => {
  const previousKey = process.env.SCREENING_DEEPSEEK_API_KEY
  const previousFetch = globalThis.fetch
  process.env.SCREENING_DEEPSEEK_API_KEY = 'test-key'
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify({ competency_match: 72 }) } }],
  }), { status: 200, headers: { 'content-type': 'application/json' } })

  try {
    const request = new NextRequest('http://localhost/api/screenCandidate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: 'gtg-session=present' },
      body: JSON.stringify({ resume: 'candidate text', jdData: { core_skills: [] } }),
    })

    const response = await POST(request)

    assert.equal(response.status, 502)
    assert.equal((await response.json()).code, 'SCREENING_UNPARSEABLE')
  } finally {
    globalThis.fetch = previousFetch
    if (previousKey === undefined) delete process.env.SCREENING_DEEPSEEK_API_KEY
    else process.env.SCREENING_DEEPSEEK_API_KEY = previousKey
  }
})
