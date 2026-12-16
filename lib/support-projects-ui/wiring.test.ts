import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { join } from 'node:path'

/**
 * The wiring: the two route stubs, the content-map entry, the menu paths, and the three edits to Task Management's own screens. Read from the files, because what is being proved is that the screens are
 * reachable at the addresses the menu rows name, and that the old chart is gone, not what any one of them draws (the other test files do that).
 */

const root = join(__dirname, '..', '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n')

describe('the routes', () => {
  it('has a stub for the list exactly like the sibling Support stubs: the protected layout around the app shell, which finds the screen in the content map', () => {
    const stub = read('app/module/crm/support/projects/page.tsx')
    const sibling = read('app/module/crm/support/tickets/page.tsx')
    assert.match(stub, /<ProtectedLayout>\s*<GtgAppShell \/>\s*<\/ProtectedLayout>/)
    assert.equal(stub.replace(/CrmSupportProjectsPage/g, 'X'), sibling.replace(/CrmTicketsPage/g, 'X'), 'the same file as the Tickets stub, apart from its name')
  })

  it('has a route for one project\'s page, like Tickets\' [id], that renders the Support Project route', () => {
    const page = read('app/module/crm/support/projects/[id]/page.tsx')
    assert.match(page, /^'use client'/)
    assert.match(page, /import \{ SupportProjectDetailRoute \} from '@\/components\/domain\/support-projects\/support-project-detail-route'/)
    assert.match(page, /export default function \w+\(\) \{\s*return <SupportProjectDetailRoute \/>\s*\}/)
  })

  it('has the detail route use the shell, the breadcrumb and the sidebar row resolved from the address, as the Tickets page does, and never a written-down module id for the open row', () => {
    const route = read('components/domain/support-projects/support-project-detail-route.tsx')
    assert.match(route, /<ProtectedLayout>/)
    assert.match(route, /<GtgPageShell initialActive=\{activeNav\}>/)
    assert.match(route, /parseRoutePath\(PROJECTS_PATH\)/)
    assert.match(route, /BreadcrumbItemsProvider/)
    assert.ok(!/menuId: '\d/.test(route) && !/submenuId: '\d/.test(route), 'no menu row id is written down: the only literal is the module fallback the sibling pages carry')
  })
})

describe('the content map', () => {
  it('maps the menu row\'s access link to the list screen, lazily, in the Support block', () => {
    const map = read('hooks/content-map-crm.ts')
    assert.match(map, /const SupportProjectsListView = createLazyComponent\(\(\) => import\('@\/domain\/support-projects\/support-projects-list-view'\)\.then\(\(m\) => \(\{ default: m\.SupportProjectsListView \}\)\)\)/)
    assert.match(map, /\{ accessLink: '\/module\/crm\/support\/projects', component: SupportProjectsListView \}/)
    assert.equal(map.split("'/module/crm/support/projects'").length - 1, 1, 'mapped once')
  })

  it('imports a module that exists and exports the screen by that name, and the screen needs no props (the content map mounts it with none)', async () => {
    const loaded = await import('../../components/domain/support-projects/support-projects-list-view')
    assert.equal(typeof loaded.SupportProjectsListView, 'function')
    assert.equal(loaded.SupportProjectsListView.length, 0, 'no required props')
  })

  it('uses the same address everywhere: the menu row, the stub, the links and the back button', async () => {
    const routes = await import('../../components/domain/support-projects/routes')
    assert.equal(routes.PROJECTS_PATH, '/module/crm/support/projects')
    assert.equal(routes.projectHref(21), '/module/crm/support/projects/21')
    assert.equal(routes.TICKETS_PATH, '/module/crm/support/tickets', 'the Tickets menu row, whose view right "Link ticket" needs')
    assert.throws(() => routes.projectHref('../x'))
    assert.throws(() => routes.organisationHref('1 or 1'))
    assert.equal(routes.mainProjectHref(7), '/module/task-management/projects-and-workstreams?project=7')
  })
})

describe('the edits to Task Management\'s own screens', () => {
  it('puts the Customer implementations section under the project\'s command bar and the Timeline with its Support Projects after the workstream timeline, and nothing else', () => {
    const view = read('components/domain/task/project-detail-view.tsx')
    assert.match(view, /import \{ CustomerImplementations \} from '@\/components\/domain\/support-projects\/customer-implementations'/)
    assert.match(view, /import \{ MainProjectTimeline \} from '@\/components\/domain\/support-projects\/main-project-timeline'/)
    assert.match(view, /riskLoad=\{riskLoad\}\n\s*onBack=\{onBack\}\n\s*\/>\n\n\s*\{\/\*[^\n]*\*\/\}\n\s*<CustomerImplementations projectId=\{projectId\} \/>/)
    assert.match(view, /<\/CardContent><\/Card>\n\s*\{\/\*[^\n]*\*\/\}\n\s*<MainProjectTimeline projectId=\{projectId\} onOpenTask=\{\(id\) => setOpenTaskId\(id\)\} \/>/)
    assert.equal(view.split('<WorkstreamSchedule').length - 1, 1, 'the workstream timeline is still there')
  })

  it('replaces the read-only chart of the Dependencies Timeline tab with the shared Gantt host, keeps the other tabs, and fixes the projects it draws to what the screen holds', () => {
    const view = read('components/domain/task/dependencies-view.tsx')
    assert.match(view, /import \{ DependenciesTimeline \} from '@\/components\/domain\/support-projects\/dependencies-timeline'/)
    assert.match(view, /\{activeTab === 'timeline' && \(\n\s*<DependenciesTimeline projectIds=\{filterProject \? \[filterProject\] : projectOptions\.map\(\(project\) => project\.id\)\} \/>\n\s*\)\}/)
    assert.ok(!view.includes('Project Timeline (Gantt)'), 'the old chart\'s heading is gone')
    assert.ok(!view.includes('No task in this view has a due date, so there is nothing to place on a timeline.'), 'and its empty state')
    assert.ok(!view.includes('const TICKS = 6'), 'and its tick arithmetic')
    for (const tab of ["activeTab === 'map'", "activeTab === 'workstream'", "activeTab === 'milestone'"]) assert.ok(view.includes(tab), `${tab} is untouched`)
    assert.equal(view.split("activeTab === 'timeline'").length - 1, 1, 'one Timeline tab, no twin')
  })

  it('opens the project named by ?project= on the Projects screen (R2: the "Main project" link), once on mount, and takes the parameter off when the person goes back to the list', () => {
    const view = read('components/domain/task/projects-list-view.tsx')
    assert.match(view, /import \{ readProjectParam, withoutProjectParam \} from '\.\/project-link'/)
    assert.match(view, /const wanted = readProjectParam\(window\.location\.search\)\n\s*if \(wanted\) queueMicrotask\(\(\) => setSelectedId\(wanted\)\)\n\s*\}, \[\]\)/)
    assert.match(view, /onBack=\{\(\) => \{\n\s*const clean = withoutProjectParam\(window\.location\.href\)\n\s*if \(clean\) window\.history\.replaceState\(window\.history\.state, '', clean\)\n\s*setSelectedId\(null\)/)
    assert.equal(view.split('readProjectParam(').length - 1, 1, 'the address is read in one place')
  })

  it('keeps the edited files in the line endings they had', () => {
    for (const path of ['hooks/content-map-crm.ts', 'components/domain/task/project-detail-view.tsx', 'components/domain/task/dependencies-view.tsx', 'components/domain/task/projects-list-view.tsx', 'components/domain/crm/create-ticket-modal.tsx']) {
      const raw = readFileSync(join(root, path), 'utf8')
      assert.equal((raw.match(/(?<!\r)\n/g) ?? []).length, 0, `${path} has no bare LF among its CRLF`)
    }
  })
})
