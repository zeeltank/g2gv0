import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'

/**
 * CAPABILITY PROGRESS (the organisation's roster) and EMPLOYEE PROFILES (one person's file) answer different questions, but the per-person report is the same record. So the roster no
 * longer stops at a report: HR and administrators get a way into the person's full profile on its Progress tab, and an executive or auditor (who may read this roster but not other
 * people's files) is not offered a door the server would shut.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const ROSTER = {
  status: 1,
  data: {
    people: [
      { user_id: 64, name: 'Ravi Shah', department: 'Engineering', jobrole: 'Developer', changes: 3, improvements: 2, competencies_moved: 2, courses: 1, last_changed_at: '2026-12-01 10:00:00' },
      { user_id: 65, name: 'Mina Joshi', department: 'Support', jobrole: 'Agent', changes: 0, improvements: 0, competencies_moved: 0, courses: 0, last_changed_at: null },
    ],
    with_movement: 1,
    total: 2,
  },
}

async function mount(role: string, roster: typeof ROSTER = ROSTER) {
  const k = await kit()
  const router = await routerHarness('', '/module/talent-management/capability-progress')
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { apiClient } = await import('../../services/core')
  const { capabilityProgressService } = await import('../../services/competency/capability-progress')
  const { CapabilityProgressRecord } = await import('../../components/domain/talent/development/capability-progress-record')
  mock.method(apiClient, 'get', (async () => roster) as never)
  mock.method(capabilityProgressService, 'get', (async () => ({
    status: 1,
    data: { user: { id: 64, name: 'Ravi Shah' }, competencies: [], history: [], overall_score: null, overall_score_items: [], overall_score_history: [], is_self: false },
  })) as never)
  await k.render(router.wrap(k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never }, k.h(CapabilityProgressRecord, null))))
  await k.tick(120)
  return { k, router }
}

describe('the Capability Progress roster', () => {
  it('lets HR open the full profile of the person they chose, on the Progress tab', async () => {
    const { k, router } = await mount('administrator')
    await k.click(k.withText('Ravi Shah', 'button') ?? k.all('button').find((b) => b.textContent?.includes('Ravi Shah'))!)
    await k.tick(80)
    const open = k.all('button').find((b) => b.textContent?.trim() === 'Open full profile')
    assert.ok(open, 'a button to open the full profile')
    await k.click(open)
    assert.deepEqual(router.written, ['/module/talent-management/employee-profiles?user=64&tab=progress'])
  })

  it('offers nothing to open when the person has not been chosen yet', async () => {
    const { k } = await mount('administrator')
    assert.ok(!k.all('button').some((b) => b.textContent?.trim() === 'Open full profile'))
  })

  it('does not offer an executive a door the server would shut: the roster and report only', async () => {
    const { k } = await mount('executive')
    await k.click(k.all('button').find((b) => b.textContent?.includes('Ravi Shah'))!)
    await k.tick(80)
    assert.ok(!k.all('button').some((b) => b.textContent?.trim() === 'Open full profile'))
    assert.match(k.bodyText(), /Ravi Shah/, 'but the roster is there')
  })
})

describe('a long roster', () => {
  const many = {
    status: 1,
    data: {
      people: Array.from({ length: 120 }, (_, i) => ({ user_id: 1000 + i, name: `Person ${String(i).padStart(3, '0')}`, department: 'Engineering', jobrole: 'Developer', changes: 0, improvements: 0, competencies_moved: 0, courses: 0, last_changed_at: null })),
      with_movement: 0,
      total: 120,
    },
  }
  const rows = (k: Awaited<ReturnType<typeof kit>>) => k.all('ul li button').filter((b) => b.textContent?.includes('Person '))

  it('draws 50 people at a time and says how many are not shown yet', async () => {
    const { k } = await mount('administrator', many)
    assert.equal(rows(k).length, 50)
    const more = k.all('button').find((b) => b.textContent?.includes('more'))
    assert.ok(more, 'a button to show more')
    assert.ok(more.textContent?.includes('Show 50 more (70 not shown)'), more.textContent ?? '')
    await k.click(more)
    await k.tick(40)
    assert.equal(rows(k).length, 100)
    await k.click(k.all('button').find((b) => b.textContent?.includes('more'))!)
    await k.tick(40)
    assert.equal(rows(k).length, 120)
    assert.ok(!k.all('button').some((b) => b.textContent?.includes('more')), 'nothing left to show')
  })
})

