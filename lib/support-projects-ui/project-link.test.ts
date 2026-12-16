import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readProjectParam, withoutProjectParam } from '../../components/domain/task/project-link'

/**
 * `?project=7` on the Projects screen (R2): the "Main project" link on a Support Project opens that project's page instead of the list. The screen reads the address once on mount and takes the
 * parameter off again when the person goes Back to the list, so a reload does not throw them into the project again.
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
