import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { says } from '../agent/assertions'
import { helpers, projectsServer, screenKit } from './project-links-kit'

/**
 * The old Support Projects address, sent on to Projects & Workstreams. The real component over the stand-in router: what matters is where it sends the person (the address it writes), that it
 * waits for the menu before it looks the destination up, keeps the project an old address named, and sends the person only once.
 */

const TENANT = 6
const PROFILE = 5
const PROJECTS = '/module/task-management/projects-and-workstreams'

/** A menu with Task Management and its Projects & Workstreams row, as the sidebar sends it. */
const menuWithProjects = [{
  id: 204, label: 'Task Management', icon: null, access_link: '/module/task-management', page_type: null, sort_order: 1, parent_id: null,
  children: [{ id: 212, label: 'Projects & Workstreams', icon: null, access_link: PROJECTS, page_type: 'page', sort_order: 3, parent_id: 204, children: [], can_view: 1, can_add: 1, can_edit: 1, can_delete: 0 }],
}]

/** A menu that holds no Task Management at all. */
const menuWithoutProjects = [{
  id: 300, label: 'Support', icon: null, access_link: '/module/crm/support', page_type: null, sort_order: 1, parent_id: null,
  children: [{ id: 310, label: 'Tickets', icon: null, access_link: '/module/crm/support/tickets', page_type: 'page', sort_order: 1, parent_id: 300, children: [], can_view: 1, can_add: 1, can_edit: 1, can_delete: 0 }],
}]

const opened: Array<Awaited<ReturnType<typeof screenKit>>> = []

async function openRedirect(pathname: string, menu: unknown[]) {
  await disposeAll()
  for (const earlier of opened.splice(0)) earlier.restore()
  const screen = await screenKit({ respond: projectsServer({}), pathname })
  opened.push(screen)
  // The sidebar hook reads its first answer from the tab's own storage when it mounts: this is the menu the person has.
  screen.k.w.sessionStorage.setItem(`gtg-sidebar-cache-v3:${TENANT}:${PROFILE}`, JSON.stringify({ status_code: 200, message: 'ok', data: menu }))
  const { SupportProjectsRedirect } = await import('../../components/domain/task/support-projects-redirect')
  await screen.mount(screen.k.h(SupportProjectsRedirect, {}), 100)
  return { ...screen, ...helpers(screen.k) }
}

afterEach(async () => {
  await disposeAll()
  for (const screen of opened.splice(0)) screen.restore()
})

describe('where an old Support Projects address goes', () => {
  it('sends the list address to Projects & Workstreams, as the person\'s own menu names it', async () => {
    const m = await openRedirect('/module/crm/support/projects', menuWithProjects)
    assert.deepEqual(m.router.written, [PROJECTS])
  })

  it('keeps the project an old project address named, so Projects & Workstreams opens it', async () => {
    const m = await openRedirect('/module/crm/support/projects/21', menuWithProjects)
    assert.deepEqual(m.router.written, [`${PROJECTS}?project=21`])
  })

  it('sends a person whose menu has no Projects & Workstreams to the dashboard, and names no project there', async () => {
    const m = await openRedirect('/module/crm/support/projects/21', menuWithoutProjects)
    assert.deepEqual(m.router.written, ['/dashboard'])
  })

  it('sends the person once, however often it draws again', async () => {
    const m = await openRedirect('/module/crm/support/projects', menuWithProjects)
    await m.k.render(m.wrap(m.k.h((await import('../../components/domain/task/support-projects-redirect')).SupportProjectsRedirect, {})))
    await m.k.tick(60)
    assert.equal(m.router.written.length, 1)
  })

  it('says what is happening, without the old name, and has a plain link for a person whose browser stays on it', async () => {
    const m = await openRedirect('/module/crm/support/projects', menuWithProjects)
    says(m.text(), 'This screen has moved: customer implementations are now part of Projects & Workstreams.')
    assert.ok(!/Support Project/.test(m.text()), 'the old name is not said')
    const link = m.k.one('a')!
    assert.equal(link.getAttribute('href'), PROJECTS)
    assert.equal(m.k.one('[role="status"]') !== null, true)
  })
})

describe('what an old address names', () => {
  it('is the project in the address, only when the address ends in whole digits', async () => {
    const { supportProjectsTarget } = await import('../../components/domain/task/support-projects-redirect')
    assert.equal(supportProjectsTarget('/module/crm/support/projects/21', PROJECTS), `${PROJECTS}?project=21`)
    assert.equal(supportProjectsTarget('/module/crm/support/projects/21/', PROJECTS), `${PROJECTS}?project=21`)
    for (const pathname of ['/module/crm/support/projects', '/module/crm/support/projects/', '/module/crm/support/projects/abc', '/module/crm/support/projects/21/tickets', '/module/crm/support/projects/2x', '', null, undefined]) {
      assert.equal(supportProjectsTarget(pathname, PROJECTS), PROJECTS, String(pathname))
    }
  })
})
