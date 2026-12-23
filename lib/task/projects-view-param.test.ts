import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readViewParam, withViewParam } from '../../components/domain/task/project-link'

/**
 * `?view=timeline` on the Projects screen: the Projects | Timeline switch writes it and leaves everything else in the address alone. (The task-to-project link of a task form is
 * lib/task/project-link.ts, a different thing.)
 */

describe('?view= on the Projects screen', () => {
  it('is the Timeline only for "timeline"; anything else is the Projects cards', () => {
    assert.equal(readViewParam('?view=timeline'), 'timeline')
    for (const search of ['', '?view=projects', '?view=', '?view=Timeline', '?view=gantt', '?views=timeline', '?project=7']) assert.equal(readViewParam(search), 'projects', search)
  })

  it('writes the Timeline into the address and leaves the Projects cards out of it, keeping everything else', () => {
    const base = 'http://localhost:3050/module/task-management/projects-and-workstreams'
    assert.equal(withViewParam(base, 'timeline'), '/module/task-management/projects-and-workstreams?view=timeline')
    assert.equal(withViewParam(`${base}?view=timeline`, 'projects'), '/module/task-management/projects-and-workstreams', 'the plain page has a plain address')
    assert.equal(withViewParam(`${base}?scale=month&from=2026-12-01#top`, 'timeline'), '/module/task-management/projects-and-workstreams?scale=month&from=2026-12-01&view=timeline#top')
    assert.equal(withViewParam(`${base}?scale=month&view=timeline`, 'projects'), '/module/task-management/projects-and-workstreams?scale=month')
  })
})
