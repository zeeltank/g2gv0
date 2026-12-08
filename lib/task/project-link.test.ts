import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  createdBanner,
  dependencyFailureSentence,
  linkFailureSentence,
  LINK_RETRY_HINT,
  linkIds,
  quickAddProjectFields,
  quickAddRefusal,
  reasonText,
} from './project-link'

/**
 * The project link of a task, as the calendar and the Assign Task form send and report it (Track F, 8 Dec 2026).
 *
 * Why these rules exist: the Calendar used to create the task and THEN try to link it in a second request that an Employee cannot make (403). The modal swallowed the 403 into the green
 * success banner, so the task looked saved to its project and was invisible there. The link is now one write with the task, or one write after it, and every refusal is a sentence a person
 * reads in the error colour. An id that is not a number must never be sent as `null`, because `null` means "take the task out of its project".
 */

/** A thrown ApiError, as far as these helpers read one: a message and a status. */
function apiError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status })
}

describe('linkIds: what the form holds becomes what the API wants', () => {
  it('turns a project and a workstream into numbers', () => {
    assert.deepEqual(linkIds('7', '12'), { project_id: 7, workstream_id: 12 })
    assert.deepEqual(linkIds(7, 12), { project_id: 7, workstream_id: 12 })
  })

  it('sends no workstream when none is chosen, and null for the project when none is chosen (the unlink)', () => {
    assert.deepEqual(linkIds('7', ''), { project_id: 7, workstream_id: null })
    assert.deepEqual(linkIds('7', null), { project_id: 7, workstream_id: null })
    assert.deepEqual(linkIds('', ''), { project_id: null, workstream_id: null })
    assert.deepEqual(linkIds(null, undefined), { project_id: null, workstream_id: null })
  })

  it('drops the workstream when the project is dropped: a workstream cannot outlive its project', () => {
    assert.deepEqual(linkIds('', '12'), { project_id: null, workstream_id: null })
  })

  it('refuses an id that is not a whole positive number, instead of sending null and silently unlinking', () => {
    for (const bad of ['abc', '0', '-3', '7.5', '1e3', '7 ', ' 7', '0x10', 'NaN', '7;DROP']) {
      assert.throws(() => linkIds(bad, ''), /could not be identified/, `project ${JSON.stringify(bad)}`)
    }
    assert.throws(() => linkIds('7', 'abc'), /workstream could not be identified/)
    assert.throws(() => linkIds(Number.NaN, ''), /could not be identified/)
  })
})

describe('quickAddProjectFields: the project that rides in the same request as the new task', () => {
  it('adds nothing when there is no project, so the request is exactly what it was', () => {
    assert.deepEqual(quickAddProjectFields('', ''), {})
    assert.deepEqual(quickAddProjectFields('', '12'), {})
  })

  it('adds both fields when there is one', () => {
    assert.deepEqual(quickAddProjectFields('7', ''), { project_id: 7, workstream_id: null })
    assert.deepEqual(quickAddProjectFields('7', '12'), { project_id: 7, workstream_id: 12 })
  })

  it('throws before anything is sent when the project id is garbage', () => {
    assert.throws(() => quickAddProjectFields('abc', ''), /could not be identified/)
  })
})

describe('reasonText', () => {
  it('reads an Error, a string and a plain object with a message', () => {
    assert.equal(reasonText(new Error('You are not part of that project.')), 'You are not part of that project')
    assert.equal(reasonText('That project is archived.'), 'That project is archived')
    assert.equal(reasonText({ message: 'Wrong workstream' }), 'Wrong workstream')
  })

  it('says so when there is nothing to read, never "undefined" or an empty sentence', () => {
    assert.equal(reasonText(undefined), 'the server did not say why')
    assert.equal(reasonText(null), 'the server did not say why')
    assert.equal(reasonText(new Error('   ')), 'the server did not say why')
    assert.equal(reasonText({}), 'the server did not say why')
  })

  it('does not pass the transport\'s stand-in for an unreadable body, or a failed fetch, off as advice', () => {
    assert.equal(reasonText(new Error('API Error: 500 Internal Server Error')), 'the server had a problem')
    assert.equal(reasonText(new TypeError('Failed to fetch')), 'the server could not be reached')
    assert.equal(reasonText(new Error('Failed to fetch')), 'Failed to fetch', 'only a TypeError is the browser saying the network failed')
  })
})

describe('linkFailureSentence: the failed link after the task was saved', () => {
  it('names what happened: saved, not in the project, and why', () => {
    assert.equal(
      linkFailureSentence({ projectName: 'Admissions 2027', reason: apiError('You are not part of that project.', 403) }),
      'The task was saved but could not be put in Admissions 2027: You are not part of that project.',
    )
  })

  it('does not double the full stop the server already put on its message', () => {
    const sentence = linkFailureSentence({ projectName: 'P', reason: new Error('That project is archived.') })
    assert.ok(!sentence.includes('..'), sentence)
    assert.ok(sentence.endsWith('archived.'), sentence)
  })

  it('says it is the removal that failed when the task was being taken out of a project', () => {
    assert.equal(
      linkFailureSentence({ projectName: 'Old project', reason: new Error('Only your own task.'), removing: true }),
      'The task was saved but could not be taken out of Old project: Only your own task.',
    )
  })

  it('counts when a recurring series made several tasks and only some failed', () => {
    assert.equal(
      linkFailureSentence({ projectName: 'P', reason: new Error('Archived.'), failed: 2, total: 5 }),
      '2 of the 5 tasks were saved but could not be put in P: Archived.',
    )
    assert.equal(
      linkFailureSentence({ projectName: 'P', reason: new Error('Archived.'), failed: 3, total: 3 }),
      'The 3 tasks were saved but could not be put in P: Archived.',
    )
  })

  it('falls back to "the project" when the name is unknown', () => {
    assert.match(linkFailureSentence({ projectName: '  ', reason: new Error('x') }), /put in the project: x\./)
    assert.match(linkFailureSentence({ projectName: null, reason: new Error('x') }), /put in the project: x\./)
  })

  it('has a hint for the window that stays open, and the sentence itself never carries it (the screen behind the window gets the sentence alone)', () => {
    assert.match(LINK_RETRY_HINT, /Press Save to try the project again/)
    assert.ok(!linkFailureSentence({ projectName: 'P', reason: new Error('x') }).includes('Press Save'))
  })
})

describe('dependencyFailureSentence', () => {
  it('says the task is in the project and only the dependencies failed', () => {
    assert.equal(
      dependencyFailureSentence({ projectName: 'P', reason: new Error('A task cannot depend on itself.') }),
      "The task was saved and put in P, but its dependencies could not be set: A task cannot depend on itself. Add them from the task's Edit screen.",
    )
  })
})

describe('quickAddRefusal: the sentence for a quick add that did not go through', () => {
  it('keeps the server sentence for a 403 or 422 and says nothing was created, once', () => {
    assert.equal(quickAddRefusal(apiError('You are not part of that project.', 403)), 'You are not part of that project. The task was not created.')
    assert.equal(quickAddRefusal(apiError('That project is archived.', 422)), 'That project is archived. The task was not created.')
    // The server's own message already ends the way we would end it: do not say it twice.
    assert.equal(
      quickAddRefusal(apiError('You are not part of that project. The task was not created.', 403)),
      'You are not part of that project. The task was not created.',
    )
  })

  it('does not claim the task was not created when the answer was a server failure or no answer at all', () => {
    const fiveHundred = quickAddRefusal(apiError('API Error: 500 Internal Server Error', 500))
    assert.ok(!fiveHundred.includes('was not created'), fiveHundred)
    assert.match(fiveHundred, /check My Tasks before adding it again/)
    const offline = quickAddRefusal(new TypeError('Failed to fetch'))
    assert.ok(!offline.includes('was not created'), offline)
    assert.match(offline, /check My Tasks before adding it again/)
  })

  it('says something even when the reason is empty', () => {
    assert.match(quickAddRefusal(undefined), /check My Tasks before adding it again/)
  })
})

describe('createdBanner: green only for a success', () => {
  it('is a success by default, and for an outcome that says nothing went wrong', () => {
    assert.deepEqual(createdBanner('Task added.'), { tone: 'success', text: 'Task added.' })
    assert.deepEqual(createdBanner('Task added.', {}), { tone: 'success', text: 'Task added.' })
    assert.deepEqual(createdBanner('Task added.', null), { tone: 'success', text: 'Task added.' })
  })

  it('is an error when the link failed, with the sentence unchanged', () => {
    assert.deepEqual(
      createdBanner('The task was saved but could not be put in P: x.', { linkFailed: true }),
      { tone: 'error', text: 'The task was saved but could not be put in P: x.' },
    )
  })
})
