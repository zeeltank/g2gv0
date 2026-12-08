import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { Needs, NeedsGroup, NeedsItem, NeedsItemCompetency, NeedsKind } from '../../services/competency/role-needs'

/**
 * "What this role needs" / "What this task needs", rendered for real (FO6, owner point 7, decision DEC2).
 *
 * The data is the REAL shape of dev tenant 6 (SELECT on 5 Dec): role 4342 "Full Stack Developer" has three competencies the table lists (two more requirement rows name competencies this
 * organisation does not have), all level 3, holding 12 items - Knowledge 3, Ability 3, Skill 4, Behaviour 1, Attitude 1; role 4381 "Sales Executive" holds 4 items by their own wording
 * and nothing under Knowledge or Attitude. An item shared by two competencies does not exist in any real role yet, so that case is built here on purpose.
 */

afterEach(disposeAll)

const KINDS: [NeedsKind, string][] = [['knowledge', 'Knowledge'], ['ability', 'Ability'], ['skill', 'Skill'], ['behaviour', 'Behaviour'], ['attitude', 'Attitude']]

const SCM = { competency_id: 443, competency_name: 'Software Configuration Management' }
const BED = { competency_id: 444, competency_name: 'Back-End Design and Development' }
const SEC = { competency_id: 445, competency_name: 'Secure Software Engineering' }

const ref = (c: { competency_id: number; competency_name: string }, level: number | null = 3, mandatory: boolean | null = true): NeedsItemCompetency => ({ ...c, required_level: level, is_mandatory: mandatory })
const item = (kind: NeedsKind, id: number | null, name: string | null, competencies: NeedsItemCompetency[]): NeedsItem => ({
  key: id === null ? `${kind}:held:${name}` : `${kind}:${id}`, item_id: id, name, name_missing: name === null, competencies,
})
const groups = (by: Partial<Record<NeedsKind, NeedsItem[]>>): NeedsGroup[] => KINDS.map(([kind, label]) => ({ kind, label, items: by[kind] ?? [] }))
const tally = (g: NeedsGroup[]) => Object.fromEntries(g.map((x) => [x.kind, x.items.length])) as Record<NeedsKind, number>

function needs(over: Partial<Needs> & { groups: NeedsGroup[] }): Needs {
  const items = over.groups.flatMap((g) => g.items)
  return {
    scope: 'role',
    subject: { id: 4342, name: 'Full Stack Developer', context: 'Development' },
    state: 'ready',
    levels: true,
    requirements: [],
    not_counted: 0,
    counts: { competencies: over.requirements?.length ?? 0, items: items.length, shared_items: items.filter((i) => i.competencies.length > 1).length, by_kind: tally(over.groups) },
    ...over,
  }
}

const requirement = (c: { competency_id: number; competency_name: string }, itemCount: number, level: number | null = 3) => (
  { ...c, competency_code: null, required_level: level, is_mandatory: true as boolean | null, item_count: itemCount }
)

/** Role 4342 as dev returns it, items A-Z inside each kind. */
const role4342 = (): Needs => needs({
  requirements: [requirement(BED, 4), requirement(SEC, 4), requirement(SCM, 4)],
  not_counted: 2,
  groups: groups({
    knowledge: [
      item('knowledge', 6955, 'Common vulnerability classes and secure-coding standards', [ref(SEC)]),
      item('knowledge', 6954, 'Server-side architecture patterns and API design', [ref(BED)]),
      item('knowledge', 6953, 'Software configuration management principles and release control', [ref(SCM)]),
    ],
    ability: [
      item('ability', 6179, 'Identifying the attack surface a change introduces', [ref(SEC)]),
      item('ability', 6178, 'Judging when a prototype has answered the design question', [ref(BED)]),
      item('ability', 6177, 'Tracing a defect back through change history', [ref(SCM)]),
    ],
    skill: [
      item('skill', 5453, 'Building scalable server-side systems and APIs', [ref(BED)]),
      item('skill', 5452, 'Executing build, verification and implementation of software releases', [ref(SCM)]),
      item('skill', 5454, 'Refactoring code without changing its behaviour', [ref(BED)]),
      item('skill', 5455, 'Reviewing code to identify security vulnerabilities', [ref(SEC)]),
    ],
    behaviour: [item('behaviour', 695, 'Recording changes as they happen rather than reconstructing later', [ref(SCM)])],
    attitude: [item('attitude', 657, 'Treating security as part of the work, not a later gate', [ref(SEC)])],
  }),
})

const CCP = { competency_id: 434, competency_name: 'Client Communication and Presentation' }
const PRD = { competency_id: 435, competency_name: 'Pipeline and Record Discipline' }
/** Role 4381 "Sales Executive": four items held by their own wording; nothing under Knowledge or Attitude. */
const role4381 = (): Needs => needs({
  subject: { id: 4381, name: 'Sales Executive', context: 'Sales and Marketing' },
  requirements: [requirement(CCP, 2), requirement(PRD, 2)],
  groups: groups({
    ability: [item('ability', null, 'Reading a room and adjusting emphasis', [ref(CCP)])],
    skill: [
      item('skill', null, 'Maintaining accurate client records', [ref(PRD)]),
      item('skill', null, 'Preparing client-facing materials', [ref(CCP)]),
    ],
    behaviour: [item('behaviour', null, 'Updating the record at the time, not at month end', [ref(PRD)])],
  }),
})

async function mount(data: Needs | null, over: { scope?: 'role' | 'task'; loading?: boolean; error?: string | null; levelWords?: Record<number, string>; canEdit?: boolean } = {}) {
  const k = await kit()
  const { CmRoleNeedsView } = await import('../../components/domain/competency/cm-role-needs-view')
  const flags = { retried: 0 }
  await k.render(k.h(CmRoleNeedsView, {
    scope: over.scope ?? data?.scope ?? 'role',
    loading: over.loading ?? false,
    error: over.error ?? null,
    onRetry: () => { flags.retried++ },
    data,
    levelWords: over.levelWords,
    canEdit: over.canEdit,
  }))
  return { k, flags }
}

type Kit = Awaited<ReturnType<typeof kit>>
const squash = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()
const text = (k: Kit, id: string) => squash(k.one(`[data-testid="${id}"]`)?.textContent)
const headings = (k: Kit) => k.all('[data-testid="role-needs"] h4').map((h) => squash(h.textContent))
const itemRows = (k: Kit, kind: NeedsKind) => k.all(`[data-testid="needs-group-${kind}"] [data-testid="needs-item"]`)

describe('role needs - the real tenant 6 role 4342', () => {
  it('shows the five kinds in the owner\'s order, each with its count', async () => {
    const { k } = await mount(role4342())
    assert.equal(k.one('[data-testid="role-needs"] h3')?.textContent, 'What this role needs')
    assert.deepEqual(headings(k), ['Knowledge3', 'Ability3', 'Skill4', 'Behaviour1', 'Attitude1'])
    assert.equal(k.all('[data-testid="needs-item"]').length, 12)
    assert.equal(text(k, 'role-needs-summary'), '12 items from 3 competencies')
    assert.doesNotMatch(k.bodyText(), /None recorded/)
  })

  it('each item names its competency and the level the role needs of it', async () => {
    const { k } = await mount(role4342())
    const attitude = itemRows(k, 'attitude')
    assert.equal(attitude.length, 1)
    const row = squash(attitude[0].textContent)
    assert.match(row, /Treating security as part of the work, not a later gate/)
    assert.match(row, /Secure Software Engineering/)
    assert.match(row, /Level 3/)
    assert.deepEqual(itemRows(k, 'skill').map((r) => squash(r.querySelector('span')?.textContent)), [
      'Building scalable server-side systems and APIs',
      'Executing build, verification and implementation of software releases',
      'Refactoring code without changing its behaviour',
      'Reviewing code to identify security vulnerabilities',
    ], 'the server\'s order is kept')
  })

  it('says aloud that two requirement rows were not counted (they name competencies this organisation does not have)', async () => {
    const { k } = await mount(role4342())
    assert.equal(text(k, 'role-needs-note-not-counted'), '2 requirement rows name a competency this organisation does not have, so they are not counted.')
  })

  it('uses the organisation\'s own level words when it has them, and plain "Level 3" when it has not', async () => {
    const words = await mount(role4342(), { levelWords: { 3: 'Applied Expertise' } })
    assert.match(words.k.bodyText(), /Level 3 · Applied Expertise/)
    await disposeAll()
    const bare = await mount(role4342())
    assert.doesNotMatch(bare.k.bodyText(), /Applied Expertise/)
    assert.match(bare.k.bodyText(), /Level 3/)
  })
})

describe('role needs - a kind with nothing says so (real tenant 6 role 4381 holds nothing under Knowledge or Attitude)', () => {
  it('prints "None recorded" under exactly the two empty kinds, with a count of 0', async () => {
    const { k } = await mount(role4381())
    assert.deepEqual(headings(k), ['Knowledge0', 'Ability1', 'Skill2', 'Behaviour1', 'Attitude0'])
    assert.equal(text(k, 'needs-group-knowledge-none'), 'None recorded')
    assert.equal(text(k, 'needs-group-attitude-none'), 'None recorded')
    assert.equal(k.all('[data-testid$="-none"]').length, 2)
    assert.equal(k.one('[data-testid="needs-group-skill-none"]'), null)
    assert.equal(text(k, 'role-needs-summary'), '4 items from 2 competencies')
  })
})

describe('role needs - one item, one line', () => {
  it('an item shared by two competencies is ONE line naming both, each with its own level', async () => {
    const A = { competency_id: 501, competency_name: 'Shared A' }
    const B = { competency_id: 502, competency_name: 'Shared B' }
    const data = needs({
      requirements: [requirement(A, 1, 4), requirement(B, 1, 2)],
      groups: groups({ knowledge: [item('knowledge', 9001, 'Shared knowledge', [ref(A, 4), ref(B, 2)])] }),
    })
    const { k } = await mount(data)
    const rows = itemRows(k, 'knowledge')
    assert.equal(rows.length, 1, 'one line, not two')
    const row = squash(rows[0].textContent)
    assert.match(row, /Shared knowledge/)
    assert.match(row, /Shared A.*Level 4/)
    assert.match(row, /Shared B.*Level 2/)
    assert.equal(text(k, 'role-needs-summary'), '1 item from 2 competencies, 1 of them shared by more than one competency')
  })

  it('a requirement with no level says "No level set" instead of a number', async () => {
    const A = { competency_id: 511, competency_name: 'No level set competency' }
    const { k } = await mount(needs({ requirements: [requirement(A, 1, null)], groups: groups({ skill: [item('skill', null, 'Writing a clear brief', [ref(A, null)])] }) }))
    assert.match(squash(itemRows(k, 'skill')[0].textContent), /No level set/)
  })

  it('an item with no name is kept and said to be unnamed, never dropped', async () => {
    const { k } = await mount(needs({ requirements: [requirement(SCM, 1)], groups: groups({ ability: [item('ability', 8999, null, [ref(SCM)])] }) }))
    assert.equal(itemRows(k, 'ability').length, 1)
    assert.match(squash(itemRows(k, 'ability')[0].textContent), /Unnamed item \(no longer in the library\)/)
  })

  it('names a competency that has no items yet', async () => {
    const { k } = await mount(needs({
      requirements: [requirement(SCM, 1), requirement({ competency_id: 512, competency_name: 'No items yet' }, 0)],
      groups: groups({ skill: [item('skill', 5452, 'Executing build', [ref(SCM)])] }),
    }))
    assert.equal(text(k, 'role-needs-note-no-items'), 'No items yet has no items recorded yet.')
  })
})

describe('role needs - a role with no requirements says so honestly', () => {
  it('a sentence, no five empty boxes, and the add hint only for someone who can add', async () => {
    const empty = needs({ state: 'empty', subject: { id: 7077, name: 'Pre Sale Education AI Solution Consultant', context: 'Sales and Marketing' }, groups: groups({}) })
    const { k } = await mount(empty)
    assert.match(text(k, 'role-needs-empty'), /This role has no requirements yet, so there is nothing to break down\. Add a competency above/)
    assert.equal(k.all('[data-testid="role-needs"] h4').length, 0, 'no group headings')
    assert.doesNotMatch(k.bodyText(), /None recorded/)
    await disposeAll()

    const readOnly = await mount(empty, { canEdit: false })
    assert.equal(text(readOnly.k, 'role-needs-empty'), 'This role has no requirements yet, so there is nothing to break down.')
  })

  it('says how many requirement rows could not be counted even when none could', async () => {
    const { k } = await mount(needs({ state: 'empty', not_counted: 1, groups: groups({}) }))
    assert.match(text(k, 'role-needs-empty'), /1 requirement row names a competency this organisation does not have, so it is not counted\./)
  })
})

describe('task needs - the same view without a level', () => {
  const task = (): Needs => needs({
    scope: 'task',
    levels: false,
    subject: { id: 20294, name: 'Participate in discussions with stakeholders to understand user requirements', context: 'Full Stack Developer' },
    requirements: [{ ...requirement(SEC, 4, null), is_mandatory: null }],
    groups: groups({
      knowledge: [item('knowledge', 6955, 'Common vulnerability classes and secure-coding standards', [ref(SEC, null, null)])],
      ability: [item('ability', 6179, 'Identifying the attack surface a change introduces', [ref(SEC, null, null)])],
      skill: [item('skill', 5455, 'Reviewing code to identify security vulnerabilities', [ref(SEC, null, null)])],
      attitude: [item('attitude', 657, 'Treating security as part of the work, not a later gate', [ref(SEC, null, null)])],
    }),
  })

  it('is titled for the task, shows the competency but no level chip, and says a task has no level', async () => {
    const { k } = await mount(task())
    assert.equal(k.one('[data-testid="role-needs"] h3')?.textContent, 'What this task needs')
    assert.match(k.bodyText(), /A task has no level of its own: the level comes from the job role\./)
    assert.doesNotMatch(k.bodyText(), /Level \d|No level set/)
    assert.match(squash(itemRows(k, 'attitude')[0].textContent), /Secure Software Engineering/)
    assert.deepEqual(headings(k), ['Knowledge1', 'Ability1', 'Skill1', 'Behaviour0', 'Attitude1'])
    assert.equal(text(k, 'needs-group-behaviour-none'), 'None recorded')
  })

  it('a task nothing is mapped to says so', async () => {
    const { k } = await mount(needs({ scope: 'task', levels: false, state: 'empty', groups: groups({}) }))
    assert.match(text(k, 'role-needs-empty'), /No competency is mapped to this task yet, so there is nothing to break down\./)
  })
})

describe('role needs - the other states', () => {
  it('loading shows placeholders and no kinds', async () => {
    const { k } = await mount(null, { loading: true })
    assert.ok(k.one('[data-testid="role-needs-loading"]'))
    assert.equal(k.all('[data-testid="role-needs"] h4').length, 0)
  })

  it('an error says what failed and Try again calls back once', async () => {
    const { k, flags } = await mount(null, { error: 'Job role not found.' })
    assert.match(text(k, 'role-needs-error'), /Could not load what this role needs\. Try again/)
    assert.match(text(k, 'role-needs-error'), /Job role not found\./)
    await k.click(k.withText('Try again')!)
    assert.equal(flags.retried, 1)
  })

  it('nothing chosen, nothing shown', async () => {
    const { k } = await mount(null)
    assert.equal(k.one('[data-testid="role-needs"]'), null)
  })
})
