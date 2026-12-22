import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  isPlainClick, MAIN_PROJECTS_PATH, projectHref, readProjectParam, readViewParam, ticketHref, TICKETS_PATH, withoutProjectParam, withProjectParam, withViewParam,
} from '../../components/domain/task/project-link'

/**
 * `?project=7` and `?view=timeline` on the Projects screen. The screen reads the address once on mount and takes `?project=` off again when the person goes Back to the list, so a reload does
 * not throw them into the project again; the Projects | Timeline switch writes `?view=` and leaves everything else in the address alone. (The task-to-project link of a task form is
 * lib/task/project-link.ts, a different thing.)
 */

describe('reading ?project=', () => {
  it('takes a plain number', () => {
    assert.equal(readProjectParam('?project=7'), '7')
    assert.equal(readProjectParam('project=412&tab=tasks'), '412')
  })

  it('takes nothing that is not plain digits: the list is shown instead', () => {
    for (const search of ['', '?', '?project=', '?project=abc', '?project=7abc', '?project=-3', '?project=1.5', '?project=%20', '?project=0x10', '?projects=7']) {
      assert.equal(readProjectParam(search), null, search)
    }
  })

  it('takes the first when the address names two, as URLSearchParams does everywhere else', () => {
    assert.equal(readProjectParam('?project=7&project=9'), '7')
    assert.equal(readProjectParam('?project=x&project=9'), null, 'the first one decides: it is not digits, so the list is shown')
  })

  it('does not read other parameters as the project', () => {
    assert.equal(readProjectParam('?tab=tasks&layout=board'), null)
  })
})

describe('taking ?project= off the address', () => {
  it('removes it and keeps the path, the other parameters and the hash', () => {
    assert.equal(withoutProjectParam('http://localhost:3050/module/task-management/projects-and-workstreams?project=7'), '/module/task-management/projects-and-workstreams')
    assert.equal(withoutProjectParam('http://localhost:3050/module/task-management/projects-and-workstreams?tab=x&project=7&b=1#top'), '/module/task-management/projects-and-workstreams?tab=x&b=1#top')
  })

  it('says null when there was nothing to take off, so the address is left alone', () => {
    assert.equal(withoutProjectParam('http://localhost:3050/module/task-management/projects-and-workstreams'), null)
    assert.equal(withoutProjectParam('http://localhost:3050/module/task-management/projects-and-workstreams?tab=x'), null)
  })
})

describe('putting ?project= on the address', () => {
  it('sets it and keeps the path, the other parameters and the hash', () => {
    assert.equal(withProjectParam('http://localhost:3050/module/task-management/projects-and-workstreams', 7), '/module/task-management/projects-and-workstreams?project=7')
    assert.equal(withProjectParam('http://localhost:3050/module/task-management/projects-and-workstreams?view=timeline&project=3#top', '9'), '/module/task-management/projects-and-workstreams?view=timeline&project=9#top')
  })

  it('refuses an id that is not whole digits, so nothing but a number is ever written into the address', () => {
    for (const id of ['', ' ', '../x', '7 or 1', '-1', '1.5', 'a']) assert.equal(withProjectParam('http://localhost:3050/x', id), null, JSON.stringify(id))
  })
})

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

describe('the addresses a project and a ticket are linked by', () => {
  it('opens a project on the Projects screen with ?project=, and a ticket on the Tickets screen', () => {
    assert.equal(MAIN_PROJECTS_PATH, '/module/task-management/projects-and-workstreams')
    assert.equal(projectHref(7), '/module/task-management/projects-and-workstreams?project=7')
    assert.equal(TICKETS_PATH, '/module/crm/support/tickets')
    assert.equal(ticketHref('41'), '/module/crm/support/tickets/41')
  })

  it('throws for an id that is not whole digits, so `../x` can never become part of an address', () => {
    assert.throws(() => projectHref('../x'), RangeError)
    assert.throws(() => projectHref('7?x=1'), RangeError)
    assert.throws(() => ticketHref('1 or 1'), RangeError)
  })
})

describe('which click opens a project in the same screen', () => {
  const click = (over: Partial<{ button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) =>
    ({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...over })

  it('is the plain primary click only; every other click is left to the browser, which opens the address in a new tab', () => {
    assert.equal(isPlainClick(click()), true)
    for (const over of [{ button: 1 }, { button: 2 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }]) assert.equal(isPlainClick(click(over)), false, JSON.stringify(over))
  })
})
