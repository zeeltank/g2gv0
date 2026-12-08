import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchSkillsByJobRole } from './hp-api.ts'

/**
 * L1-C: the assistant's "skills of a job role" step asks a NAMED endpoint (jobrole/{name}/skills, which reads the migrated role-skill reference) instead of the generic table reader
 * `/table_data?table=s_user_skill_jobrole`. fetch is replaced so no server is called.
 */

type Call = { url: string; headers: Record<string, string> }

function stubFetch(body: unknown, calls: Call[]) {
  const original = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: { headers?: Record<string, string> }) => {
    calls.push({ url: String(url), headers: init?.headers ?? {} })
    return { ok: true, status: 200, json: async () => body } as unknown as Response
  }) as typeof fetch
  return () => {
    globalThis.fetch = original
  }
}

test('with a token the skills of a role come from the named endpoint, by role name, with the bearer token', async () => {
  const calls: Call[] = []
  const restore = stubFetch(
    {
      jobRoles: 'Quality & Audit Lead',
      skills: [
        { skill_id: 101, skill: 'Audit standards', proficiency_level: 4, category: 'Core', sub_category: 'Assurance', description: 'Apply the standards', source: 'reference' },
        { skill_id: 102, skill: 'Active listening', proficiency_level: 2, category: 'Core', source: 'reference' },
      ],
    },
    calls,
  )
  try {
    const skills = await fetchSkillsByJobRole('Quality & Audit Lead', { subInstituteId: 7, token: 'tok-1' })

    assert.equal(calls.length, 1)
    assert.ok(calls[0].url.endsWith('/api/jobrole/Quality%20%26%20Audit%20Lead/skills?role=Quality%20%26%20Audit%20Lead'), calls[0].url)
    assert.equal(calls[0].headers.Authorization, 'Bearer tok-1')
    assert.ok(!calls.some((c) => c.url.includes('table_data')), 'the generic table reader is not called')
    assert.ok(!calls.some((c) => c.url.includes('get-kaba')), 'the old JD map is not called')
    assert.deepEqual(
      skills.map((s) => [s.id, s.name, s.expectedProficiency, s.category, s.subCategory]),
      [
        [101, 'Audit standards', 4, 'Core', 'Assurance'],
        [102, 'Active listening', 2, 'Core', ''],
      ],
    )
  } finally {
    restore()
  }
})

test('a role name with a slash travels in the role parameter, not as a path segment', async () => {
  const calls: Call[] = []
  const restore = stubFetch({ jobRoles: 'x', skills: [] }, calls)
  try {
    await fetchSkillsByJobRole('Computer Systems Engineers/Architects', { token: 'tok-1' })
    assert.equal(calls.length, 1)
    assert.ok(calls[0].url.endsWith('/api/jobrole/Computer%20Systems%20Engineers-Architects/skills?role=Computer%20Systems%20Engineers%2FArchitects'), calls[0].url)
    assert.ok(!calls[0].url.split('?')[0].includes('%2F'), 'no encoded slash in the path')
  } finally {
    restore()
  }
})

test('an entry without a level (an old-table answer) keeps the default level of 3', async () => {
  const calls: Call[] = []
  const restore = stubFetch({ jobRoles: 'Planner', skills: [{ skill: 'Budgeting', source: 'legacy' }] }, calls)
  try {
    const skills = await fetchSkillsByJobRole('Planner', { token: 'tok-1' })
    assert.deepEqual(skills.map((s) => [s.name, s.expectedProficiency]), [['Budgeting', 3]])
  } finally {
    restore()
  }
})

test('with no token the old by-name read is the labelled fallback (the chat chain carries no token yet) and the JD map is not used', async () => {
  const calls: Call[] = []
  const restore = stubFetch({ data: [{ skill: 'Budgeting', proficiency_level: '3' }] }, calls)
  try {
    const skills = await fetchSkillsByJobRole('Planner', { jobRoleId: 12, subInstituteId: 7 })
    assert.equal(calls.length, 1)
    assert.ok(calls[0].url.includes('/table_data?table=s_user_skill_jobrole'), calls[0].url)
    assert.ok(!calls[0].url.includes('get-kaba'))
    assert.deepEqual(skills.map((s) => s.name), ['Budgeting'])
  } finally {
    restore()
  }
})
