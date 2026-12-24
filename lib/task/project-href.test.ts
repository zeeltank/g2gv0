import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { PROJECTS_ACCESS_LINK, projectHref, readProjectParam, readViewParam, withoutProjectParam, withViewParam } from '../../components/domain/task/project-link'

/**
 * `?project=<id>` on the Projects & Workstreams screen: the way IN to one project (the screen keeps the open project in memory). The CRM organization's Projects tab builds the address with
 * `projectHref`; the screen reads it once with `readProjectParam` and takes it out of the address with `withoutProjectParam`.
 */

describe('projectHref', () => {
  it('is the Projects screen with the project in the address', () => {
    assert.equal(projectHref('7'), `${PROJECTS_ACCESS_LINK}?project=7`)
    assert.equal(projectHref(12), `${PROJECTS_ACCESS_LINK}?project=12`)
  })

  it('goes after the screen\'s own route when the caller resolved it from the menu', () => {
    assert.equal(projectHref('7', '/module/task-management/projects-and-workstreams'), '/module/task-management/projects-and-workstreams?project=7')
    assert.equal(projectHref('7', '/dashboard'), '/dashboard?project=7')
  })

  it('names no project for an id that is not a whole number, instead of sending the person somewhere odd', () => {
    for (const bad of ['', 'abc', '7;DROP', '7 8', '-3', '7.5', '../7']) assert.equal(projectHref(bad), PROJECTS_ACCESS_LINK, JSON.stringify(bad))
  })
})

describe('readProjectParam', () => {
  it('reads a whole-number id and nothing else', () => {
    assert.equal(readProjectParam('?project=7'), '7')
    assert.equal(readProjectParam('?view=timeline&project=12'), '12')
    for (const search of ['', '?project=', '?project=abc', '?project=7x', '?project=-1', '?project=1.5', '?projects=7', '?view=timeline']) assert.equal(readProjectParam(search), null, search)
  })
})

describe('withoutProjectParam', () => {
  const base = 'http://localhost:3050/module/task-management/projects-and-workstreams'

  it('takes the project out and keeps everything else in the address', () => {
    assert.equal(withoutProjectParam(`${base}?project=7`), '/module/task-management/projects-and-workstreams')
    assert.equal(withoutProjectParam(`${base}?project=7&view=timeline#top`), '/module/task-management/projects-and-workstreams?view=timeline#top')
    assert.equal(withoutProjectParam(`${base}?view=timeline`), '/module/task-management/projects-and-workstreams?view=timeline')
  })

  it('leaves ?view= alone in both directions', () => {
    assert.equal(readViewParam('?view=timeline&project=7'), 'timeline')
    assert.equal(withViewParam(`${base}?project=7`, 'timeline'), '/module/task-management/projects-and-workstreams?project=7&view=timeline')
  })
})
