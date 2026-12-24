import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchJobRoleSkills, jobRoleSkillsUrl, type JobRoleSkillsSession } from './job-role-skills-request'

const session: JobRoleSkillsSession = { APP_URL: 'https://api.example.test', token: 'secret-token-1', sub_institute_id: 7, org_type: 'Education' }

type Call = { url: string; init?: RequestInit }

/** A fake fetch that answers each call with the next status and remembers what it was asked. */
function fakeFetch(statuses: number[]): { fetcher: typeof fetch; calls: Call[] } {
  const calls: Call[] = []
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return new Response('{}', { status: statuses[calls.length - 1] ?? 200 })
  }) as typeof fetch
  return { fetcher, calls }
}

test('the address carries the role and the organisation and no token unless asked', () => {
  const plain = jobRoleSkillsUrl(session, 'Accountant', false)
  assert.ok(plain.startsWith('https://api.example.test/jobrole_library/create?'))
  assert.ok(plain.includes('jobrole=Accountant'))
  assert.ok(plain.includes('sub_institute_id=7'))
  assert.ok(plain.includes('type=API'))
  assert.ok(plain.includes('formType=skills'))
  assert.equal(plain.includes('token='), false)
  assert.equal(plain.includes('secret-token-1'), false)
  assert.ok(jobRoleSkillsUrl(session, 'Accountant', true).includes('token=secret-token-1'))
})

test('the first call has the bearer header and no token in the address', async () => {
  const { fetcher, calls } = fakeFetch([200])
  const response = await fetchJobRoleSkills(session, 'Accountant', fetcher)
  assert.equal(response.status, 200)
  assert.equal(calls.length, 1, 'a 200 triggers no retry')
  assert.equal(calls[0].url.includes('token='), false)
  assert.equal((calls[0].init?.headers as Record<string, string>).Authorization, 'Bearer secret-token-1')
})

test('a 401 triggers exactly one retry in the old form (token in the address, no header)', async () => {
  const { fetcher, calls } = fakeFetch([401, 200])
  const response = await fetchJobRoleSkills(session, 'Accountant', fetcher)
  assert.equal(response.status, 200)
  assert.equal(calls.length, 2)
  assert.ok(calls[1].url.includes('token=secret-token-1'))
  assert.equal(calls[1].init, undefined, 'the retry sends no header')
})

test('a second 401 is handed back as it is and there is no third call', async () => {
  const { fetcher, calls } = fakeFetch([401, 401, 200])
  const response = await fetchJobRoleSkills(session, 'Accountant', fetcher)
  assert.equal(response.status, 401)
  assert.equal(calls.length, 2)
})

test('any other failure is not retried', async () => {
  for (const status of [403, 404, 500]) {
    const { fetcher, calls } = fakeFetch([status])
    const response = await fetchJobRoleSkills(session, 'Accountant', fetcher)
    assert.equal(response.status, status)
    assert.equal(calls.length, 1, String(status))
  }
})
