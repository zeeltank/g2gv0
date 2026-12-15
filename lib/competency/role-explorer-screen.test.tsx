import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import type { Needs, NeedsGroup, NeedsKind } from '../../services/competency/role-needs'

/**
 * ROLE EXPLORER (menu row 43, 15 Dec 2026).
 *
 * The screen used to read a separate competency graph (Neo4j). That graph is filled by its own import and not by the requirements the gap engine measures people against,
 * so it could show a role needing something the engine never asked for. It now reads `GET /competency/role-needs`, the answer Frameworks & Requirements and the gap engine share.
 * The real screen is rendered; only the service calls are replaced by fakes in the shape the back end sends, so a call can be counted.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const KINDS: [NeedsKind, string][] = [['knowledge', 'Knowledge'], ['ability', 'Ability'], ['skill', 'Skill'], ['behaviour', 'Behaviour'], ['attitude', 'Attitude']]

const ROLES = [
  { id: 4342, jobrole: 'Full Stack Developer', department: 'Development' },
  { id: 4381, jobrole: 'Sales Executive', department: 'Sales' },
]

const groups = (by: Partial<Record<NeedsKind, string[]>>): NeedsGroup[] =>
  KINDS.map(([kind, label]) => ({
    kind,
    label,
    items: (by[kind] ?? []).map((name, i) => ({
      key: `${kind}:${i}`, item_id: i + 1, name, name_missing: false,
      competencies: [{ competency_id: 444, competency_name: 'Back-End Design', required_level: 3, is_mandatory: true }],
    })),
  }))

function developerNeeds(): Needs {
  const g = groups({ knowledge: ['Server-side architecture patterns'], skill: ['Designing an API', 'Writing migrations'] })
  return {
    scope: 'role',
    subject: { id: 4342, name: 'Full Stack Developer', context: 'Development' },
    state: 'ready',
    levels: true,
    requirements: [{ competency_id: 444, competency_name: 'Back-End Design', competency_code: null, required_level: 3, is_mandatory: true, item_count: 3 }],
    not_counted: 0,
    groups: g,
    counts: { competencies: 1, items: 3, shared_items: 0, by_kind: { knowledge: 1, ability: 0, skill: 2, behaviour: 0, attitude: 0 } },
  }
}

function emptyNeeds(): Needs {
  return {
    scope: 'role',
    subject: { id: 4381, name: 'Sales Executive', context: 'Sales' },
    state: 'empty',
    levels: true,
    requirements: [],
    not_counted: 0,
    groups: groups({}),
    counts: { competencies: 0, items: 0, shared_items: 0, by_kind: { knowledge: 0, ability: 0, skill: 0, behaviour: 0, attitude: 0 } },
  }
}

async function mount(initialSearch = '', needsFor: (id: number) => Promise<unknown> = async (id) => ({ status: 1, data: id === 4342 ? developerNeeds() : emptyNeeds() })) {
  const k = await kit()
  const router = await routerHarness(initialSearch, '/module/capability-intelligence/capability-explorer')
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { competencyLibrariesService } = await import('../../services/competency/libraries')
  const { roleNeedsService } = await import('../../services/competency/role-needs')
  const { competencyStudioService } = await import('../../services/competency')
  const { graphService } = await import('../../services/competency/graph')
  const { CmTaxonomyOntology } = await import('../../components/domain/competency/cm-taxonomy-ontology')

  const calls: string[] = []
  mock.method(competencyLibrariesService, 'list', (async (_c: unknown, type: string, params?: { search?: string }) => { calls.push(`roles:${type}:${params?.search ?? ''}`); return { status: 1, data: ROLES } }) as never)
  mock.method(roleNeedsService, 'forRole', (async (_c: unknown, id: number) => { calls.push(`needs:${id}`); return needsFor(id) }) as never)
  mock.method(competencyStudioService, 'getProficiencyScale', (async () => ({ status: 1, data: { levels: [] } })) as never)
  mock.method(graphService, 'jobRole', (async () => { calls.push('GRAPH'); throw new Error('the graph must not be read') }) as never)
  await k.render(router.wrap(k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role: 'administrator' } } as never }, k.h(CmTaxonomyOntology, null))))
  await k.tick(120)
  return { k, router, calls }
}

async function typeInto(k: Awaited<ReturnType<typeof kit>>, el: HTMLElement, value: string) {
  await k.act(async () => {
    Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new k.w.Event('input', { bubbles: true }))
  })
}

describe('the Role Explorer', () => {
  it('is titled like its menu entry and lists the organisation job roles', async () => {
    const { k } = await mount()
    assert.equal(k.one('h1')?.textContent, 'Role Explorer')
    const text = k.all('button').map((b) => b.textContent ?? '').join('|')
    assert.ok(text.includes('Full Stack Developer') && text.includes('Sales Executive'))
  })

  it('shows what the picked role needs from the requirements the engine uses, with level words, and writes the pick to the address', async () => {
    const { k, router, calls } = await mount()
    await k.click(k.all('button').find((b) => b.textContent?.includes('Full Stack Developer'))!)
    await k.tick(120)
    assert.deepEqual(calls.filter((c) => c.startsWith('needs:')), ['needs:4342'])
    assert.deepEqual(router.written, ['/module/capability-intelligence/capability-explorer?role=4342'])
    const page = k.bodyText() ?? ''
    assert.ok(page.includes('Competencies required') && page.includes('Back-End Design'), 'the role requirement is listed')
    assert.ok(page.includes('Level 3 ·'), 'a level is shown with its word')
    assert.ok(page.includes('Mandatory'))
    assert.ok(page.includes('Designing an API') && page.includes('Server-side architecture patterns'), 'the five-kind breakdown is drawn')
    assert.ok(page.includes('None recorded'), 'a kind with nothing says so')
  })

  it('opens on the role named in the address', async () => {
    const { k, calls } = await mount('role=4342')
    assert.deepEqual(calls.filter((c) => c.startsWith('needs:')), ['needs:4342'])
    assert.ok((k.bodyText() ?? '').includes('Designing an API'))
    const pressed = k.all('button').find((b) => b.getAttribute('aria-pressed') === 'true')
    assert.ok(pressed?.textContent?.includes('Full Stack Developer'))
  })

  it('ignores an address that is not a role id', async () => {
    const { calls } = await mount('role=abc')
    assert.deepEqual(calls.filter((c) => c.startsWith('needs:')), [])
  })

  it('says a role without requirements has none, and does not tell a reader to add one here', async () => {
    const { k } = await mount('role=4381')
    const page = k.bodyText() ?? ''
    assert.ok(page.includes('This role has no requirements yet'))
    assert.ok(!page.includes('Add a competency above'), 'this screen is read only')
  })

  it('offers a retry when the read fails and reads again', async () => {
    let attempts = 0
    const { k } = await mount('role=4342', async () => {
      attempts += 1
      if (attempts === 1) throw new Error('Server unavailable')
      return { status: 1, data: developerNeeds() }
    })
    assert.ok((k.bodyText() ?? '').includes('Could not load what this role needs'))
    await k.click(k.all('button').find((b) => b.textContent?.trim() === 'Try again')!)
    await k.tick(120)
    assert.equal(attempts, 2)
    assert.ok((k.bodyText() ?? '').includes('Designing an API'))
  })

  it('searches roles through the roles list, not the graph', async () => {
    const { k, calls } = await mount()
    const input = k.one('input[type="search"]') as HTMLInputElement
    await typeInto(k, input, 'sales')
    await k.tick(400)
    assert.ok(calls.includes('roles:jobrole:sales'))
    assert.ok(!calls.includes('GRAPH'))
  })
})

describe('the Role Explorer source', () => {
  it('no longer reads the graph and keeps the database words off the screen', () => {
    const src = readFileSync(new URL('../../components/domain/competency/cm-taxonomy-ontology.tsx', import.meta.url), 'utf8')
    assert.ok(!/competency\/graph|graphService/.test(src), 'it must not import the graph service')
    const visible = src.split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n')
    for (const word of ['Neo4j', 'KASBA', 'ontology', 'taxonomy edges']) assert.ok(!visible.includes(word), `${word} is not shown`)
  })
})
