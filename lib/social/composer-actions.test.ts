import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import type { SocialStatus, SocialViewer } from '@/services/social'
import { mustHaveSecondApprover, openingNote, primaryAction, type ActionContext } from './composer-actions'

const admin: SocialViewer = { userId: 7, canDecide: true, requireSecondApprover: false }
const writer: SocialViewer = { userId: 9, canDecide: false, requireSecondApprover: false }
const strictAdmin: SocialViewer = { userId: 7, canDecide: true, requireSecondApprover: true }

const context = (patch: Partial<ActionContext> & { viewer: SocialViewer }): ActionContext => ({ status: null, createdBy: null, mode: 'schedule', contentChanged: false, ...patch })
const kindOf = (patch: Partial<ActionContext> & { viewer: SocialViewer }) => primaryAction(context(patch)).kind
const labelOf = (patch: Partial<ActionContext> & { viewer: SocialViewer }) => primaryAction(context(patch)).label

describe('the big button of an administrator', () => {
  it('schedules a new post, or publishes it when "now" is chosen', () => {
    assert.equal(labelOf({ viewer: admin }), 'Schedule post')
    assert.equal(kindOf({ viewer: admin }), 'schedule')
    assert.equal(labelOf({ viewer: admin, mode: 'now' }), 'Publish now')
    assert.equal(kindOf({ viewer: admin, mode: 'now' }), 'publish_now')
  })

  it('does the same for a draft, a waiting post and an approved one (one step: release)', () => {
    for (const status of ['draft', 'pending_approval', 'approved'] as SocialStatus[]) {
      assert.equal(kindOf({ viewer: admin, status, createdBy: 9 }), 'schedule', status)
      assert.equal(kindOf({ viewer: admin, status, createdBy: 9, mode: 'now' }), 'publish_now', status)
    }
  })

  it('updates the schedule of a scheduled post, or publishes it now', () => {
    assert.equal(labelOf({ viewer: admin, status: 'scheduled', createdBy: 9 }), 'Update schedule')
    assert.equal(kindOf({ viewer: admin, status: 'scheduled', createdBy: 9, mode: 'now' }), 'publish_now')
  })

  it('"Update schedule" has nothing to update until something changes (the time counts), but "Publish now" is always possible', () => {
    const idle = primaryAction(context({ viewer: admin, status: 'scheduled', createdBy: 9, changed: false }))
    assert.equal(idle.kind, 'update_schedule')
    assert.equal(idle.idle, true)
    assert.equal(idle.note, 'Change the time, or something in the post, to update the schedule.')
    assert.equal(primaryAction(context({ viewer: admin, status: 'scheduled', createdBy: 9, changed: true })).idle, false)
    assert.equal(primaryAction(context({ viewer: admin, status: 'scheduled', createdBy: 9 })).idle, false, 'when it is not known, it is not held back')
    assert.equal(primaryAction(context({ viewer: admin, status: 'scheduled', createdBy: 9, mode: 'now', changed: false })).idle, undefined)
    assert.equal(primaryAction(context({ viewer: admin, status: 'approved', createdBy: 9, changed: false })).idle, undefined, 'an approved post still has to be scheduled')
  })

  it('cannot send a failed post that has not been changed (that is Retry on the post), but can once it is', () => {
    assert.equal(kindOf({ viewer: admin, status: 'failed', createdBy: 9 }), 'none')
    assert.match(primaryAction(context({ viewer: admin, status: 'failed', createdBy: 9 })).note ?? '', /Retry it from the post/)
    assert.equal(kindOf({ viewer: admin, status: 'failed', createdBy: 9, contentChanged: true }), 'schedule')
  })

  it('has nothing to press once the post reached an account', () => {
    for (const status of ['publishing', 'published', 'needs_check'] as SocialStatus[]) {
      assert.equal(kindOf({ viewer: admin, status, createdBy: 9 }), 'none', status)
      assert.equal(kindOf({ viewer: writer, status, createdBy: 9 }), 'none', status)
    }
  })
})

describe('the big button of a writer', () => {
  it('submits a new post or a draft for approval', () => {
    assert.equal(labelOf({ viewer: writer }), 'Submit for approval')
    assert.equal(kindOf({ viewer: writer, status: 'draft', createdBy: 9 }), 'submit')
    assert.equal(kindOf({ viewer: writer, status: 'draft', createdBy: 9, mode: 'now' }), 'submit', 'a writer never publishes, whatever the mode says')
    assert.equal(primaryAction(context({ viewer: writer })).note, 'An administrator approves it before it goes out.')
  })

  it('saves and resubmits a waiting, approved, scheduled or failed post, but only once something changed', () => {
    for (const status of ['pending_approval', 'approved', 'scheduled', 'failed'] as SocialStatus[]) {
      assert.equal(kindOf({ viewer: writer, status, createdBy: 9, contentChanged: true }), 'resubmit', status)
      assert.equal(labelOf({ viewer: writer, status, createdBy: 9, contentChanged: true }), 'Save and resubmit', status)
      assert.equal(kindOf({ viewer: writer, status, createdBy: 9, contentChanged: false }), 'none', `${status} unchanged`)
    }
  })
})

describe('a second approver is required', () => {
  it('an administrator who wrote the post can only submit it', () => {
    assert.equal(mustHaveSecondApprover({ viewer: strictAdmin, createdBy: null, contentChanged: false }), true, 'a new post is the viewer\'s own')
    assert.equal(mustHaveSecondApprover({ viewer: strictAdmin, createdBy: 7, contentChanged: false }), true)
    assert.equal(kindOf({ viewer: strictAdmin }), 'submit')
    assert.equal(primaryAction(context({ viewer: strictAdmin })).note, 'Another administrator must approve this.')
    assert.equal(kindOf({ viewer: strictAdmin, status: 'draft', createdBy: 7, mode: 'now' }), 'submit')
  })

  it('an administrator may still send somebody else\'s post that they did not change', () => {
    assert.equal(mustHaveSecondApprover({ viewer: strictAdmin, createdBy: 9, contentChanged: false }), false)
    assert.equal(kindOf({ viewer: strictAdmin, status: 'pending_approval', createdBy: 9 }), 'schedule')
  })

  it('changing somebody else\'s post makes the administrator one of its authors', () => {
    assert.equal(mustHaveSecondApprover({ viewer: strictAdmin, createdBy: 9, contentChanged: true }), true)
    assert.equal(kindOf({ viewer: strictAdmin, status: 'draft', createdBy: 9, contentChanged: true }), 'submit')
  })

  it('a post of their own that somebody else already approved can still be moved to another time (the server checks "did you write this" only for a draft or a waiting post)', () => {
    assert.equal(mustHaveSecondApprover({ viewer: strictAdmin, createdBy: 7, contentChanged: false, status: 'scheduled' }), false)
    assert.equal(mustHaveSecondApprover({ viewer: strictAdmin, createdBy: 7, contentChanged: false, status: 'approved' }), false)
    assert.equal(kindOf({ viewer: strictAdmin, status: 'scheduled', createdBy: 7 }), 'update_schedule')
    assert.equal(mustHaveSecondApprover({ viewer: strictAdmin, createdBy: 7, contentChanged: true, status: 'scheduled' }), true, 'changing it makes them an author again')
    assert.equal(mustHaveSecondApprover({ viewer: strictAdmin, createdBy: 7, contentChanged: false, status: 'draft' }), true)
    assert.equal(mustHaveSecondApprover({ viewer: strictAdmin, createdBy: 7, contentChanged: false, status: 'pending_approval' }), true)
  })

  it('their own post that is already waiting has to wait for someone else', () => {
    const action = primaryAction(context({ viewer: strictAdmin, status: 'pending_approval', createdBy: 7 }))
    assert.equal(action.kind, 'none')
    assert.equal(action.note, 'Waiting for another administrator to approve it.')
  })

  it('does not matter when the setting is off', () => {
    assert.equal(mustHaveSecondApprover({ viewer: admin, createdBy: 7, contentChanged: true }), false)
    assert.equal(mustHaveSecondApprover({ viewer: writer, createdBy: 9, contentChanged: true }), false)
  })
})

describe('the words above the form', () => {
  it('say plainly that changing a scheduled post needs approval again', () => {
    assert.match(openingNote('scheduled', false) ?? '', /^Changing a scheduled post needs approval again/)
    assert.match(openingNote('scheduled', true) ?? '', /Update schedule does that for you/)
    assert.match(openingNote('approved', false) ?? '', /^Changing an approved post needs approval again/)
    assert.match(openingNote('pending_approval', false) ?? '', /waiting for approval/)
    assert.equal(openingNote('draft', true), null)
    assert.equal(openingNote(null, true), null)
  })
})
