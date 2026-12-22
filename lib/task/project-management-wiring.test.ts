import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, it } from 'node:test'
import { join, relative } from 'node:path'

/**
 * The wiring of the Project Management merge: the old Support Projects screens are gone and their addresses go to Projects & Workstreams (the content map and next.config.mjs), and the screens of
 * Task Management carry the new parts (the one Gantt in a project's Timeline tab and in the list's Projects | Timeline switch, the Customer implementations block, the Tickets tab, the form).
 * Read from the files, because what is being proved is that things are reachable and removed, not what any one of them draws (the other test files do that).
 */

const root = join(__dirname, '..', '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n')

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next') continue
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.(ts|tsx|mjs)$/.test(name)) out.push(full)
  }
  return out
}

describe('what was removed', () => {
  it('has no Support Projects page, screens or tests left: the folders are gone', () => {
    for (const path of ['app/module/crm/support/projects', 'components/domain/support-projects', 'lib/support-projects-ui']) {
      assert.equal(existsSync(join(root, path)), false, `${path} is gone`)
    }
  })

  it('has nothing that still imports the removed screens, or the removed folder of tests', () => {
    // An import, a dynamic import or a require of them: a comment may still say where something used to be.
    const stale = /(?:from|import\(|require\()\s*['"][^'"]*(?:domain\/support-projects|support-projects-ui)/
    const found = ['app', 'components', 'hooks', 'lib', 'services', 'types']
      .flatMap((folder) => walk(join(root, folder)))
      .filter((file) => !file.endsWith('wiring.test.ts') && !file.endsWith('project-management-wiring.test.ts'))
      .filter((file) => stale.test(readFileSync(file, 'utf8')))
      .map((file) => relative(root, file).replace(/\\/g, '/'))
    assert.deepEqual(found, [])
  })
})

describe('where the old addresses go', () => {
  it('maps the old menu row to a small redirect screen, lazily, once, in the Support block of the content map', () => {
    const map = read('hooks/content-map-crm.ts')
    assert.match(map, /const SupportProjectsRedirect = createLazyComponent\(\(\) => import\('@\/domain\/task\/support-projects-redirect'\)\.then\(\(m\) => \(\{ default: m\.SupportProjectsRedirect \}\)\)\)/)
    assert.match(map, /\{ accessLink: '\/module\/crm\/support\/projects', component: SupportProjectsRedirect \}/)
    assert.equal(map.split("'/module/crm/support/projects'").length - 1, 1, 'mapped once')
    assert.ok(!map.includes('SupportProjectsListView'), 'the old list is not mapped any more')
  })

  it('imports a module that exists and exports the screen by that name, and the screen needs no props (the content map mounts it with none)', async () => {
    const loaded = await import('../../components/domain/task/support-projects-redirect')
    assert.equal(typeof loaded.SupportProjectsRedirect, 'function')
    assert.equal(loaded.SupportProjectsRedirect.length, 0, 'no required props')
  })

  it('redirects the old list address, and the old project page of an id, to Projects & Workstreams (the project as ?project=)', async () => {
    const config = (await import('../../next.config.mjs')).default as { redirects: () => Promise<Array<{ source: string; destination: string; permanent: boolean }>> }
    const rules = await config.redirects()
    const list = rules.find((rule) => rule.source === '/module/crm/support/projects')
    const page = rules.find((rule) => rule.source.startsWith('/module/crm/support/projects/'))
    assert.ok(list, 'the list address is redirected')
    assert.equal(list.destination, '/module/task-management/projects-and-workstreams')
    assert.ok(page, 'the address of one project is redirected')
    assert.equal(page.source, '/module/crm/support/projects/:id(\\d+)', 'an id of whole digits only')
    assert.equal(page.destination, '/module/task-management/projects-and-workstreams?project=:id')
    assert.equal(list.permanent || page.permanent, false, 'temporary: a bookmark carries it')
    assert.ok(rules.some((rule) => rule.source === '/opportunities'), 'the redirects that were already there are still there')
  })

  it('keeps the destination of the redirects the address the Projects screen is mapped at', () => {
    assert.match(read('hooks/content-map-m6.ts'), /\{ accessLink: '\/module\/task-management\/projects-and-workstreams', menuId: '212', component: ProjectsListView \}/)
  })
})

describe('the edits to Task Management\'s own screens', () => {
  it('puts the one Gantt in every project\'s Timeline tab, the Customer implementations block under the command bar, and the Tickets tab for a project with a customer', () => {
    const view = read('components/domain/task/project-detail-view.tsx')
    assert.match(view, /import \{ ProjectTimeline \} from '@\/components\/domain\/gantt'/)
    assert.match(view, /import \{ CustomerImplementations \} from '\.\/customer-implementations'/)
    assert.match(view, /import \{ ProjectTicketsTab \} from '\.\/project-tickets-tab'/)
    assert.match(view, /<ProjectTimeline projectId=\{projectId\} onOpenTask=\{\(id\) => setOpenTaskId\(id\)\} \/>/)
    assert.match(view, /<CustomerImplementations\s+projectId=\{projectId\}/)
    assert.equal(view.split('<ProjectTimeline').length - 1, 1, 'one Timeline, in one tab')
    assert.ok(!view.includes('WorkstreamSchedule') && !view.includes('MainProjectTimeline'), 'the two charts it replaced are gone')
    assert.match(view, /\{ id: 'tickets', label: 'Tickets' \}/)
    assert.match(view, /TABS\.filter\(\(item\) => item\.id !== 'tickets' \|\| hasCustomer\)/, 'Tickets only for a project with a customer')
    assert.match(view, /\{tab === 'tickets' && hasCustomer && \(/)
    for (const tab of ["'workstreams'", "'team'", "'tasks'", "'backlog'"]) assert.ok(view.includes(`tab === ${tab}`), `${tab} is untouched`)
  })

  it('edits the project and starts a customer implementation from the same form that creates a project, and opens the project it is part of in the same screen', () => {
    const view = read('components/domain/task/project-detail-view.tsx')
    assert.match(view, /<CreateProjectModal\n\s+isOpen=\{projectForm !== null\}/)
    assert.match(view, /startAsImplementationOf=\{projectForm === 'implementation' \? \{ id: projectId, name: project\.name \} : null\}/)
    assert.match(view, /onOpenProject=\{onOpenProject\}/)
  })

  it('has the list switch between the Projects cards and the Timeline, reading ?view= on mount and writing it back, and opens a project in the same screen', () => {
    const view = read('components/domain/task/projects-list-view.tsx')
    assert.match(view, /import \{ PortfolioTimeline \} from '@\/components\/domain\/gantt'/)
    assert.match(view, /import \{ ProjectsViewSwitch \} from '\.\/projects-view-switch'/)
    assert.match(view, /<ProjectsViewSwitch value=\{view\} onChange=\{changeView\} \/>/)
    assert.match(view, /<PortfolioTimeline key=\{timelineVersion\} onOpenTask=\{setOpenTaskId\} \/>/)
    assert.match(view, /const wantedView = readViewParam\(window\.location\.search\)/)
    assert.match(view, /window\.history\.replaceState\(window\.history\.state, '', withViewParam\(window\.location\.href, next\)\)/)
    assert.match(view, /key=\{selectedId\}\n\s+projectId=\{selectedId\}\n\s+onOpenProject=\{openProject\}/)
    assert.equal(view.split('<PortfolioTimeline').length - 1, 1)
  })

  it('opens the project named by ?project= on the Projects screen once on mount, and takes the parameter off when the person goes back to the list', () => {
    const view = read('components/domain/task/projects-list-view.tsx')
    assert.match(view, /import \{ readProjectParam, readViewParam, withoutProjectParam, withProjectParam, withViewParam, type ProjectsView \} from '\.\/project-link'/)
    assert.match(view, /const wanted = readProjectParam\(window\.location\.search\)/)
    assert.match(view, /if \(wanted\) setSelectedId\(wanted\)/)
    assert.match(view, /onBack=\{\(\) => \{\n\s*const clean = withoutProjectParam\(window\.location\.href\)\n\s*if \(clean\) window\.history\.replaceState\(window\.history\.state, '', clean\)\n\s*setSelectedId\(null\)/)
    assert.equal(view.split('readProjectParam(').length - 1, 1, 'the address is read in one place')
  })

  it('shows a customer on a card only when there is one', () => {
    const view = read('components/domain/task/projects-list-view.tsx')
    assert.match(view, /\{customerOf\(project\) && <p /)
  })

  it('replaces nothing in the Dependencies screen but where its Timeline tab imports from, keeps the other tabs, and has one Timeline tab', () => {
    const view = read('components/domain/task/dependencies-view.tsx')
    assert.match(view, /import \{ DependenciesTimeline \} from '\.\/dependencies-timeline'/)
    assert.match(view, /\{activeTab === 'timeline' && \(\n\s*<DependenciesTimeline projectIds=\{filterProject \? \[filterProject\] : projectOptions\.map\(\(project\) => project\.id\)\} \/>\n\s*\)\}/)
    for (const tab of ["activeTab === 'map'", "activeTab === 'workstream'", "activeTab === 'milestone'"]) assert.ok(view.includes(tab), `${tab} is untouched`)
    assert.equal(view.split("activeTab === 'timeline'").length - 1, 1, 'one Timeline tab, no twin')
  })

  it('keeps the edited files in the line endings they had', () => {
    for (const path of [
      'hooks/content-map-crm.ts', 'hooks/content-map-m6.ts', 'next.config.mjs', 'types/task-management.ts',
      'components/domain/task/project-detail-view.tsx', 'components/domain/task/dependencies-view.tsx', 'components/domain/task/projects-list-view.tsx',
      'components/domain/task/create-project-modal.tsx', 'components/domain/task/project-command-bar.tsx', 'components/domain/crm/create-ticket-modal.tsx',
    ]) {
      const raw = readFileSync(join(root, path), 'utf8')
      assert.equal((raw.match(/(?<!\r)\n/g) ?? []).length, 0, `${path} has no bare LF among its CRLF`)
    }
  })
})
