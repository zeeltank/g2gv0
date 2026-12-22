import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, it } from 'node:test'
import { join, relative } from 'node:path'

/**
 * The wiring of Project Management after the Customer implementation feature was taken out again: Project Management is what it was before the Support Projects work, plus the Gantt (every project's
 * Timeline tab, the list's Projects | Timeline switch, the Dependencies tab) and a permanent delete of a project.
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

const SOURCE_FOLDERS = ['app', 'components', 'hooks', 'lib', 'services', 'types']
const isThisTest = (file: string) => file.endsWith('project-management-wiring.test.ts')

describe('what was removed', () => {
  it('has no Support Projects page, screens or tests left: the folders are gone', () => {
    for (const path of ['app/module/crm/support/projects', 'components/domain/support-projects', 'lib/support-projects-ui', 'services/support-projects']) {
      assert.equal(existsSync(join(root, path)), false, `${path} is gone`)
    }
  })

  it('has none of the files of the Customer implementation feature: no block, no picker, no fields, no Tickets tab, no links service, no redirect screen', () => {
    for (const path of [
      'components/domain/task/customer-implementations.tsx', 'components/domain/task/customer-picker.tsx', 'components/domain/task/implementation-fields.tsx',
      'components/domain/task/link-ticket-popover.tsx', 'components/domain/task/project-tickets-tab.tsx', 'components/domain/task/project-form-model.ts',
      'components/domain/task/project-words.ts', 'components/domain/task/project-look.ts', 'components/domain/task/project-marks.tsx', 'components/domain/task/project-notices.tsx',
      'components/domain/task/project-parts.tsx', 'components/domain/task/project-menu-rights.ts', 'components/domain/task/support-projects-redirect.tsx',
      'services/task/project-links.ts', 'types/project-links.ts',
    ]) {
      assert.equal(existsSync(join(root, path)), false, `${path} is gone`)
    }
  })

  it('has nothing that still names the removed feature: no import of it, no word of it in a request, a route or a menu entry', () => {
    // Imports, dynamic imports and requires of the removed modules and folders, and the request words of the removed feature. A comment may still say where something used to be, so only code is read.
    const stale = /(?:from|import\(|require\()\s*['"][^'"]*(?:domain\/support-projects|support-projects-ui|services\/support-projects|customer-implementations|customer-picker|implementation-fields|link-ticket-popover|project-tickets-tab|project-form-model|project-words|project-links|support-projects-redirect)['"]|include_children|includeChildren|implementation-options|\/api\/support-projects/
    const found = SOURCE_FOLDERS
      .flatMap((folder) => walk(join(root, folder)))
      .filter((file) => !isThisTest(file))
      .filter((file) => stale.test(readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')))
      .map((file) => relative(root, file).replace(/\\/g, '/'))
    // The one test that asserts the Gantt no longer SENDS include_children names it on purpose.
    assert.deepEqual(found.filter((file) => file !== 'lib/gantt/client.test.ts'), [])
  })

  it('has no content-map entry and no redirect for the old Support Projects address', async () => {
    const map = read('hooks/content-map-crm.ts')
    assert.equal(map.includes('/module/crm/support/projects'), false, 'not in the content map')
    assert.equal(map.includes('SupportProjects'), false)
    const config = (await import('../../next.config.mjs')).default as { redirects: () => Promise<Array<{ source: string; destination: string; permanent: boolean }>> }
    const rules = await config.redirects()
    assert.equal(rules.some((rule) => rule.source.startsWith('/module/crm/support/projects') || rule.destination.includes('?project=')), false, 'no redirect of it')
    assert.ok(rules.some((rule) => rule.source === '/opportunities'), 'the redirects that were already there are still there')
  })

  it('keeps the destination the Projects screen is mapped at', () => {
    assert.match(read('hooks/content-map-m6.ts'), /\{ accessLink: '\/module\/task-management\/projects-and-workstreams', menuId: '212', component: ProjectsListView \}/)
  })
})

describe('the edits to Task Management\'s own screens', () => {
  it('puts the one Gantt in every project\'s Timeline tab, and nothing of the removed feature in the page: five tabs, no Tickets', () => {
    const view = read('components/domain/task/project-detail-view.tsx')
    assert.match(view, /import \{ ProjectTimeline \} from '@\/components\/domain\/gantt'/)
    assert.match(view, /<ProjectTimeline projectId=\{projectId\} onOpenTask=\{\(id\) => setOpenTaskId\(id\)\} \/>/)
    assert.equal(view.split('<ProjectTimeline').length - 1, 1, 'one Timeline, in one tab')
    assert.ok(!view.includes('WorkstreamSchedule') && !view.includes('MainProjectTimeline'), 'the two read-only charts it replaced are gone')
    assert.ok(!/CustomerImplementations|ProjectTicketsTab|CreateProjectModal|onOpenProject|hasCustomer|isImplementation/.test(view), 'nothing of the Customer implementation feature')
    assert.match(view, /const TABS: Array<\{ id: Tab; label: string \}> = \[\n  \{ id: 'workstreams', label: 'Workstreams' \},\n  \{ id: 'team', label: 'Team' \},\n  \{ id: 'tasks', label: 'Tasks' \},\n  \{ id: 'timeline', label: 'Timeline' \},\n  \{ id: 'backlog', label: 'Backlog' \},\n\]/)
    for (const tab of ["'workstreams'", "'team'", "'tasks'", "'backlog'"]) assert.ok(view.includes(`tab === ${tab}`), `${tab} is untouched`)
  })

  it('gives the Timeline tab the room the page has: measured from the shell, a slim summary, no second breadcrumb where the shell has one, and the other tabs as they were', () => {
    const view = read('components/domain/task/project-detail-view.tsx')
    assert.match(view, /const timelineTab = tab === 'timeline'/)
    assert.match(view, /const \{ attach: attachFit, style: fitStyle \} = useFillHeight\(timelineTab\)/)
    assert.match(view, /ref=\{attachFit\}\n\s+style=\{fitStyle\}/)
    assert.match(view, /timelineTab \? 'h-\[calc\(100dvh-8\.25rem\)\] min-h-\[28rem\]' : 'h-\[calc\(100vh-6rem\)\] min-h-\[34rem\]'/, 'the other tabs keep the height they had')
    assert.match(view, /\{!\(timelineTab && shellBreadcrumb\) && \(\n\s+<GtgBreadcrumb/)
    assert.match(view, /compact=\{timelineTab\}/)
    assert.match(view, /<div id="panel-timeline" role="tabpanel" aria-labelledby="tab-timeline" className="flex min-h-0 min-w-0 flex-1 flex-col">/)
  })

  it('has the list switch between the Projects cards and the Timeline, reading ?view= on mount and writing it back, and a Timeline view that has the room the page has', () => {
    const view = read('components/domain/task/projects-list-view.tsx')
    assert.match(view, /import \{ PortfolioTimeline \} from '@\/components\/domain\/gantt'/)
    assert.match(view, /import \{ ProjectsViewSwitch \} from '\.\/projects-view-switch'/)
    assert.match(view, /<ProjectsViewSwitch value=\{view\} onChange=\{changeView\} \/>/)
    assert.match(view, /<PortfolioTimeline key=\{timelineVersion\} onOpenTask=\{setOpenTaskId\} \/>/)
    assert.match(view, /const wantedView = readViewParam\(window\.location\.search\)/)
    assert.match(view, /window\.history\.replaceState\(window\.history\.state, '', withViewParam\(window\.location\.href, next\)\)/)
    assert.equal(view.split('<PortfolioTimeline').length - 1, 1)
    assert.match(view, /const \{ attach: attachFit, style: fitStyle \} = useFillHeight\(view === 'timeline'\)/)
    assert.ok(!/withProjectParam|customerOf|onOpenProject/.test(view), 'no customer on a card, and the address never gets a project written into it: the list is as it was')
    // The one way IN to a project (phase 3): the Projects tab of a CRM organization links to ?project=<id>; the list reads it once on mount and takes it out of the address (lib/task/projects-list-deep-link.test.tsx).
    assert.match(view, /const wanted = readProjectParam\(window\.location\.search\)/)
    assert.match(view, /window\.history\.replaceState\(window\.history\.state, '', withoutProjectParam\(window\.location\.href\)\)/)
  })

  it('replaces nothing in the Dependencies screen but where its Timeline tab imports from, keeps the other tabs, and has one Timeline tab', () => {
    const view = read('components/domain/task/dependencies-view.tsx')
    assert.match(view, /import \{ DependenciesTimeline \} from '\.\/dependencies-timeline'/)
    assert.match(view, /\{activeTab === 'timeline' && \(\n\s*<DependenciesTimeline projectIds=\{filterProject \? \[filterProject\] : projectOptions\.map\(\(project\) => project\.id\)\} \/>\n\s*\)\}/)
    for (const tab of ["activeTab === 'map'", "activeTab === 'workstream'", "activeTab === 'milestone'"]) assert.ok(view.includes(tab), `${tab} is untouched`)
    assert.equal(view.split("activeTab === 'timeline'").length - 1, 1, 'one Timeline tab, no twin')
  })

  it('asks the Gantt for nothing of the removed feature: no children of a project, no ticket rows of a project', async () => {
    const { timelineParams } = await import('../../components/domain/gantt/timeline-body')
    assert.deepEqual(timelineParams('project', '7'), { projectId: '7', include: ['milestones', 'dependencies', 'events'] })
    assert.deepEqual(timelineParams('portfolio', null), { allVisible: true, include: ['milestones', 'dependencies', 'unfiled', 'events'] })
  })
})

describe('deleting a project for good', () => {
  it('is offered by the project page only to a host that can take the answer, and the dialog is the repo\'s alert dialog, mounted once with the project\'s own counts', () => {
    const view = read('components/domain/task/project-detail-view.tsx')
    assert.match(view, /onDelete=\{onDeleted \? \(\) => setDeleteOpen\(true\) : undefined\}/)
    assert.match(view, /\{onDeleted && \(\n\s+<DeleteProjectDialog/)
    assert.equal(view.split('<DeleteProjectDialog').length - 1, 1)
    assert.match(view, /project=\{\{ id: projectId, name: project\.name \}\}/)
    assert.match(view, /workstreamCount=\{workstreams\.length\}/)
    assert.match(view, /taskCount=\{project\.tasks\?\.length \?\? project\.tasks_total\}/)
    assert.match(view, /remove=\{\(id\) => taskService\.deleteProjectRecord\(getLaravelContext\(\), id\)\}/)
    assert.match(read('components/domain/task/delete-project-dialog.tsx'), /from '@\/components\/ui\/alert-dialog'/)
  })

  it('returns to the list, says it, and reads the list again (and the Timeline) when the project is gone', () => {
    const list = read('components/domain/task/projects-list-view.tsx')
    assert.match(list, /onDeleted=\{\(text\) => \{ setSelectedId\(null\); setMessage\(text\); setReload\(\(v\) => v \+ 1\); setTimelineVersion\(\(v\) => v \+ 1\) \}\}/)
  })

  it('sends the delete to the Task Management route with the three keys that say who is asking, and keeps the older generic deleteProject apart from it', async () => {
    const source = read('services/task/index.ts')
    assert.match(source, /deleteProjectRecord: \(context: LaravelContext, id: string\) =>\n\s+apiClient\.delete<\{ status: 1; message: string; data: ProjectDeleted \}>\(`\/task-management\/projects\/\$\{id\}`, \{\n\s+token: context\.token, sub_institute_id: context\.subInstituteId, syear: context\.syear,\n\s+\}\),/)
    assert.match(source, /deleteProject: \(id: string\) => apiClient\.delete<void>\(`\/projects\/\$\{id\}`\),/, 'the older route is untouched')
    const { taskService } = await import('../../services/task')
    assert.equal(typeof taskService.deleteProjectRecord, 'function')
  })

  it('has the actions menu in the command bar: Delete permanently… only when the page passes onDelete', () => {
    const bar = read('components/domain/task/project-command-bar.tsx')
    assert.match(bar, /\{\(onEdit \|\| onDelete\) && \(/)
    assert.match(bar, /\{onDelete && \(\n\s+<DropdownMenuItem className="text-destructive focus:text-destructive" onClick=\{onDelete\}>/)
    assert.match(bar, /<DropdownMenu modal=\{false\}>/, 'the menu opens a dialog: two modal layers at once freeze the page (see the note in projects-list-view.tsx)')
  })
})

describe('the Gantt\'s place in the page', () => {
  it('is mounted by both timelines through one frame that holds the Expand button, and both fill the room by default', () => {
    for (const file of ['project-timeline.tsx', 'portfolio-timeline.tsx']) {
      const source = read(`components/domain/gantt/${file}`)
      assert.match(source, /import \{ TimelineFrame \} from '\.\/timeline-frame'/, file)
      assert.match(source, /fill = true/, file)
      assert.match(source, /fill=\{fill\}/, file)
    }
    assert.match(read('components/domain/gantt/timeline-frame.tsx'), /<ExpandButton api=\{api\} \/>/)
    assert.match(read('components/domain/gantt/expand-frame.tsx'), /aria-pressed=\{expanded\}/)
    assert.match(read('components/domain/gantt/gantt-chart.tsx'), /maxHeight: fill \? undefined : 'min\(72dvh, 760px\)'/, 'the chart takes the room it is given, and the old cap is for the hosts that give none')
  })
})

describe('line endings', () => {
  it('keeps the edited files in the line endings they had', () => {
    for (const path of [
      'hooks/content-map-crm.ts', 'hooks/content-map-m6.ts', 'next.config.mjs', 'types/task-management.ts', 'services/task/index.ts',
      'components/domain/task/project-detail-view.tsx', 'components/domain/task/dependencies-view.tsx', 'components/domain/task/projects-list-view.tsx',
      'components/domain/task/create-project-modal.tsx', 'components/domain/task/project-command-bar.tsx', 'components/domain/crm/create-ticket-modal.tsx',
    ]) {
      const raw = readFileSync(join(root, path), 'utf8')
      assert.equal((raw.match(/(?<!\r)\n/g) ?? []).length, 0, `${path} has no bare LF among its CRLF`)
    }
  })
})
