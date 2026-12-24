import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * The project page's top band: the "Delete permanently…" item of the actions menu (who is offered it) and the slim summary line of the Timeline tab (what it says instead of the strip). Real Radix menu, the
 * repo's fake browser, no server: the band takes everything as props.
 */

const PROJECT = {
  id: '7', code: 'PRJ-00007', name: 'G2G', description: 'Human productivity improvement', priority: 'Medium', status: 'IN PROGRESS', archived_at: null,
  progress: 79, tasks_completed: 93, tasks_total: 104, members_count: 6,
  progress_basis: { source: 'MIXED', done: 93, total: 117, deliverables: { done: 0, total: 13 }, tasks: { done: 93, total: 104 } },
  regulatory_flags: [], departments: [],
}
const RISKS = { regulated: 0, high: 2, open: 5 }

async function bar(props: Record<string, unknown> = {}, project: Record<string, unknown> = {}) {
  const k = await kit()
  const { ProjectCommandBar } = await import('../../components/domain/task/project-command-bar')
  const calls: string[] = []
  await k.render(k.h(ProjectCommandBar, { project: { ...PROJECT, ...project }, workstreamCount: 4, riskLoad: RISKS, onBack: () => calls.push('back'), ...props }))
  await k.tick(5)
  const trigger = () => k.one('[aria-label="Project actions"]')
  const openMenu = async () => {
    const button = trigger()
    assert.ok(button, 'the actions menu is there')
    button.focus()
    await k.press('Enter', button)
    await k.tick(10)
  }
  return { k, calls, trigger, openMenu, menuText: () => k.one('[role="menu"]')?.textContent ?? '' }
}

describe('the actions menu next to Back', () => {
  afterEach(disposeAll)

  it('is not there at all when the page can neither edit nor delete: no empty menu', async () => {
    const b = await bar()
    assert.equal(b.trigger(), null)
  })

  it('offers "Delete permanently…" when the host can take the answer, in the destructive colour, and asks once when it is chosen', async () => {
    const asked: string[] = []
    const b = await bar({ onDelete: () => asked.push('delete') })
    await b.openMenu()
    const item = b.k.withText('Delete permanently…', '[role="menuitem"]')
    assert.ok(item, `the menu says: ${b.menuText()}`)
    assert.match(item.className, /text-destructive/)
    assert.equal(b.menuText().includes('Edit project'), false, 'nothing else is offered')
    await b.k.click(item)
    assert.deepEqual(asked, ['delete'])
  })

  it('offers Edit project beside it, with a line between them, when the page can do both', async () => {
    const b = await bar({ onEdit: () => {}, onDelete: () => {} })
    await b.openMenu()
    assert.match(b.menuText(), /Edit project/)
    assert.match(b.menuText(), /Delete permanently…/)
    assert.ok(b.k.one('[role="menu"] [role="separator"]'))
  })

  it('does not offer it when the page cannot take the answer: Edit alone is Edit alone', async () => {
    const b = await bar({ onEdit: () => {} })
    await b.openMenu()
    assert.match(b.menuText(), /Edit project/)
    assert.equal(b.menuText().includes('Delete'), false)
  })
})

describe('the summary of the Timeline tab', () => {
  afterEach(disposeAll)

  it('is one slim line of words instead of the bordered strip: percent, tasks, workstreams and open risks', async () => {
    const b = await bar({ compact: true })
    const line = b.k.one('[aria-label="Project summary"]')
    assert.ok(line)
    assert.deepEqual(Array.from(line.querySelectorAll('li')).map((item) => item.textContent?.trim()), ['79%', '93 of 104 tasks done', '4 workstreams', '5 open risks'])
    assert.equal(b.k.bodyText().includes('Progress'), false, 'the strip and its label are not drawn')
    assert.equal(b.k.bodyText().includes('Open risks'), false)
  })

  it('says a plural only where there is one, and says a project with nothing to measure has nothing to measure', async () => {
    const b = await bar({ compact: true, workstreamCount: 1, riskLoad: { regulated: 1, high: 1, open: 1 } }, { progress_basis: { source: 'NONE', done: 0, total: 0, deliverables: { done: 0, total: 0 }, tasks: { done: 0, total: 0 } } })
    const items = Array.from(b.k.one('[aria-label="Project summary"]')?.querySelectorAll('li') ?? []).map((item) => item.textContent?.trim())
    assert.deepEqual(items, ['Nothing to measure yet', '93 of 104 tasks done', '1 workstream', '1 open risk (1 regulated)'])
  })

  it('keeps the description to one line, and leaves the strip alone on every other tab', async () => {
    const compact = await bar({ compact: true })
    assert.match(compact.k.one('p')?.className ?? '', /truncate/)
    await disposeAll()
    const other = await bar()
    assert.equal(other.k.one('[aria-label="Project summary"]'), null)
    assert.match(other.k.bodyText(), /Progress/)
    assert.match(other.k.bodyText(), /Open risks/)
    assert.doesNotMatch(other.k.one('p')?.className ?? '', /truncate/)
  })
})
