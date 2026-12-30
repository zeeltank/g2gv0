import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { SocialStatus } from '@/services/social'
import { QUEUED_SENTENCE, deliveryCaption, drawerOffer, failureAdvice, isQueued, nextStepSentence, postSignature, sentMessage, shouldWatch, trackSteps } from './workspace-actions'
import { makePost, makeTarget, makeViewer } from './workspace-test-kit'

const NOW = new Date(2027, 0, 12, 10, 0)
const minutesFromNow = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString()

const admin = makeViewer({ userId: 1, canDecide: true })
const writer = makeViewer({ userId: 9, canDecide: false })
const offer = (status: SocialStatus, viewer = admin, extra: Parameters<typeof makePost>[0] = {}) => drawerOffer(makePost({ status, ...extra }), viewer)

describe('what the drawer offers a writer', () => {
  it('lets a writer send a draft for approval and nothing that decides', () => {
    const draft = offer('draft', writer)
    assert.equal(draft.submit, true)
    assert.equal(draft.edit, true)
    assert.equal(draft.plan, true)
    assert.deepEqual([draft.approve, draft.reject, draft.schedule, draft.publishNow, draft.reschedule, draft.unschedule], [false, false, null, null, false, false])
  })

  it('offers a writer no decision on a post that is waiting, approved or scheduled', () => {
    for (const status of ['pending_approval', 'approved', 'scheduled'] as const) {
      const o = offer(status, writer)
      assert.deepEqual([o.approve, o.reject, o.schedule, o.publishNow, o.reschedule, o.unschedule, o.submit], [false, false, null, null, false, false, false], status)
    }
  })
})

describe('what the drawer offers an administrator', () => {
  it('offers approve and reject on a waiting post, and the one-step schedule and publish', () => {
    const o = offer('pending_approval')
    assert.deepEqual([o.approve, o.reject, o.schedule, o.publishNow], [true, true, 'release', 'release'])
  })

  it('offers the one-step release on a draft instead of a submit', () => {
    const o = offer('draft')
    assert.deepEqual([o.schedule, o.publishNow, o.submit], ['release', 'release', false])
  })

  it('offers the plain schedule and publish calls on an approved post', () => {
    const o = offer('approved')
    assert.deepEqual([o.schedule, o.publishNow, o.reschedule], ['schedule', 'publish', false])
  })

  it('offers reschedule, cancel and publish now on a scheduled post, and warns that an edit withdraws the approval', () => {
    const o = offer('scheduled')
    assert.deepEqual([o.reschedule, o.unschedule, o.publishNow, o.schedule, o.editWithdrawsApproval], [true, true, 'publish', null, true])
  })

  it('offers nothing but a copy once a post is being published or live', () => {
    for (const status of ['publishing', 'published'] as const) {
      const o = offer(status, admin, { locked: true })
      assert.deepEqual([o.edit, o.remove, o.approve, o.schedule, o.publishNow, o.reschedule, o.unschedule, o.duplicate], [false, false, false, null, null, false, false, true], status)
    }
  })

  it('offers a removed post a copy and nothing else, and a live post "Edit published text" only to an administrator and only where an account can take it', () => {
    const gone = offer('removed', admin, { locked: true })
    assert.deepEqual([gone.edit, gone.remove, gone.editLive, gone.plan, gone.duplicate], [false, false, false, false, true])
    const live = (viewer: typeof admin, can_edit: boolean) => offer('published', viewer, { locked: true, targets: [makeTarget({ status: 'published', remote: { can_remove: can_edit, can_edit, why_not: null } })] }).editLive
    assert.deepEqual([live(admin, true), live(admin, false), live(writer, true)], [true, false, false])
  })

  it('says what a removed post is, and what a live one can still do', () => {
    const none = { blocker: null, needsAnotherApprover: false }
    assert.match(nextStepSentence({ status: 'removed', scheduled_for: null }, none, admin, NOW), /deleted from its accounts.*use Duplicate/)
    assert.match(nextStepSentence({ status: 'published', scheduled_for: null }, { ...none, editLive: true }, admin, NOW), /change its words.*delete it from an account/)
    assert.match(nextStepSentence({ status: 'published', scheduled_for: null }, none, writer, NOW), /cannot be changed: copy it/)
  })

  it('lets a failed post be edited, but not a post that needs checking (it has reached an account)', () => {
    assert.equal(offer('failed').edit, true)
    assert.equal(offer('needs_check', admin, { locked: true }).edit, false)
  })
})

describe('the second-approver rule', () => {
  const strict = makeViewer({ userId: 9, canDecide: true, requireSecondApprover: true })

  it('holds back approval and release of an administrator\'s own post, and lets them submit it instead', () => {
    const own = drawerOffer(makePost({ status: 'pending_approval', created_by: 9 }), strict)
    assert.equal(own.needsAnotherApprover, true)
    assert.deepEqual([own.approve, own.schedule, own.publishNow], [false, null, null])
    const draft = drawerOffer(makePost({ status: 'draft', created_by: 9 }), strict)
    assert.deepEqual([draft.submit, draft.schedule, draft.publishNow], [true, null, null])
  })

  it('does not hold back someone else\'s post, or the scheduling of a post that is already approved', () => {
    assert.equal(drawerOffer(makePost({ status: 'pending_approval', created_by: 2 }), strict).approve, true)
    assert.equal(drawerOffer(makePost({ status: 'approved', created_by: 9 }), strict).schedule, 'schedule')
  })
})

describe('what stops a post before it starts', () => {
  it('asks for an account first when a draft has none, and offers no step that would be refused', () => {
    const o = offer('draft', admin, { targets: [] })
    assert.match(o.blocker ?? '', /Choose at least one account/)
    assert.deepEqual([o.schedule, o.publishNow, o.submit], [null, null, false])
    assert.equal(o.edit, true)
  })
})

describe('deleting', () => {
  it('offers delete unless the server said no or the post is locked; an unknown answer is offered and the server decides', () => {
    assert.equal(offer('draft', admin, { deletable: true }).remove, true)
    assert.equal(offer('draft', admin, { deletable: null }).remove, true)
    assert.equal(offer('draft', admin, { deletable: false }).remove, false)
    assert.equal(offer('draft', admin, { deletable: true, locked: true }).remove, false)
  })
})

describe('one account\'s delivery track', () => {
  it('reads Waiting, Publishing, Live in order for an account that is going through', () => {
    assert.deepEqual(trackSteps('pending').map((s) => [s.label, s.state]), [['Waiting', 'current'], ['Publishing', 'upcoming'], ['Live', 'upcoming']])
    assert.deepEqual(trackSteps('publishing').map((s) => s.state), ['done', 'current', 'upcoming'])
    assert.deepEqual(trackSteps('published').map((s) => s.state), ['done', 'done', 'done'])
  })

  it('turns the last step into Failed or Needs checking, in words as well as colour', () => {
    const failed = trackSteps('failed')
    assert.deepEqual([failed[2].key, failed[2].label, failed[2].state], ['failed', 'Failed', 'failed'])
    const doubt = trackSteps('needs_check')
    assert.deepEqual([doubt[2].key, doubt[2].label, doubt[2].state], ['check', 'Needs checking', 'check'])
  })

  it('ends in Removed, in words as well as colour, for an account the post was deleted from', () => {
    const gone = trackSteps('removed')
    assert.deepEqual(gone.map((s) => [s.label, s.state]), [['Waiting', 'done'], ['Publishing', 'done'], ['Removed', 'removed']])
    assert.match(deliveryCaption({ status: 'removed', scheduled_for: null }, makeTarget({ status: 'removed' }), NOW), /history below keeps a record/)
  })
})

describe('the plain next step for an account that did not publish', () => {
  const advice = (code: Parameters<typeof makeTarget>[0] extends infer T ? (T extends { error_code?: infer C } ? C : never) : never) => failureAdvice(makeTarget({ status: 'failed', error_code: code }))

  it('sends an expired, refused or never-enabled permission to the Connectors screen', () => {
    for (const code of ['token_expired', 'permission', 'not_enabled'] as const) {
      const a = advice(code)
      assert.equal(a.fix, 'renew', code)
      assert.match(a.sentence, /administrator must renew publishing/)
    }
  })

  it('asks for a new file or new words when the network refused them', () => {
    assert.deepEqual([advice('media_rejected').fix, advice('media_rejected').sentence], ['edit', 'Replace the image or video, then try again.'])
    assert.equal(advice('content_rejected').fix, 'edit')
  })

  it('offers a retry when the network was only busy or gave no reason', () => {
    assert.deepEqual([advice('rate_limited').fix, advice('rate_limited').sentence], ['retry', 'The network was busy. Try again.'])
    assert.equal(advice('other').fix, 'retry')
    assert.equal(advice(null).fix, 'retry')
  })

  it('asks a person to look at the account when the outcome is unknown, never to retry', () => {
    assert.equal(advice('interrupted').fix, 'check')
    assert.equal(failureAdvice(makeTarget({ status: 'needs_check', error_code: null })).fix, 'check')
  })
})

describe('the line under an account\'s track', () => {
  it('says why an account is waiting, by what the post is', () => {
    const waiting = makeTarget({ status: 'pending' })
    assert.match(deliveryCaption({ status: 'draft', scheduled_for: null }, waiting, NOW), /still a draft/)
    assert.match(deliveryCaption({ status: 'pending_approval', scheduled_for: null }, waiting, NOW), /approve/)
    assert.match(deliveryCaption({ status: 'scheduled', scheduled_for: minutesFromNow(60 * 24) }, waiting, NOW), /scheduled time/)
  })

  it('says a backing-off account will try again by itself', () => {
    assert.match(deliveryCaption({ status: 'scheduled', scheduled_for: null }, makeTarget({ status: 'pending', next_attempt_at: '2027-01-12T05:05:00Z' }), NOW), /try again by itself/)
  })
})

describe("a post that waits for the server's clock", () => {
  it('is queued when it is still scheduled and due now or within the minute', () => {
    assert.equal(isQueued({ status: 'scheduled', scheduled_for: minutesFromNow(0.5) }, NOW), true)
    assert.equal(isQueued({ status: 'scheduled', scheduled_for: minutesFromNow(-3) }, NOW), true, 'overdue and not yet picked up is still queued')
    assert.equal(isQueued({ status: 'scheduled', scheduled_for: minutesFromNow(5) }, NOW), false)
    assert.equal(isQueued({ status: 'scheduled', scheduled_for: null }, NOW), false)
    assert.equal(isQueued({ status: 'draft', scheduled_for: minutesFromNow(0) }, NOW), false)
  })

  it('says so under the account, and at the top of the next-step panel', () => {
    const queued = { status: 'scheduled' as const, scheduled_for: minutesFromNow(0.2) }
    assert.equal(deliveryCaption(queued, makeTarget({ status: 'pending' }), NOW), QUEUED_SENTENCE)
    assert.equal(deliveryCaption({ status: 'publishing', scheduled_for: null }, makeTarget({ status: 'pending' }), NOW), QUEUED_SENTENCE, 'an account behind the one being sent')
    assert.match(nextStepSentence(queued, { blocker: null, needsAnotherApprover: false }, admin, NOW), /queued and goes out within a minute/)
    assert.match(nextStepSentence({ status: 'scheduled', scheduled_for: minutesFromNow(600) }, { blocker: null, needsAnotherApprover: false }, admin, NOW), /goes out by itself at its time/)
  })

  it('treats a video that comes back scheduled or publishing as a success, in plain words', () => {
    const video = { kind: 'video' as const, url: 'https://x/v.mp4', mime: 'video/mp4', size: 1, width: 1, height: 1, duration_ms: 1000 }
    assert.equal(sentMessage({ status: 'scheduled', media: video }, 'Publishing started.'), 'Queued: it goes out within a minute.')
    assert.equal(sentMessage({ status: 'publishing', media: video }, 'Trying again.'), 'Queued: it goes out within a minute.', 'a retry of a video')
  })

  it('says Published for what came back published, and keeps the usual words for anything else', () => {
    assert.equal(sentMessage({ status: 'published', media: null }, 'Publishing started.'), 'Published.')
    assert.equal(sentMessage({ status: 'publishing', media: null }, 'Publishing started.'), 'Publishing started.')
    assert.equal(sentMessage({ status: 'published', media: { kind: 'video', url: 'u', mime: null, size: null, width: null, height: null, duration_ms: null } }, 'x'), 'Published.')
  })

  it('keeps asking about a post while it is being sent and around the minute it is due, and not about one that is days away', () => {
    assert.equal(shouldWatch({ status: 'publishing', scheduled_for: null }, NOW), true)
    assert.equal(shouldWatch({ status: 'scheduled', scheduled_for: minutesFromNow(1) }, NOW), true)
    assert.equal(shouldWatch({ status: 'scheduled', scheduled_for: minutesFromNow(-5) }, NOW), true)
    assert.equal(shouldWatch({ status: 'scheduled', scheduled_for: minutesFromNow(10) }, NOW), false)
    assert.equal(shouldWatch({ status: 'scheduled', scheduled_for: minutesFromNow(-60) }, NOW), false, 'long overdue: the minute-by-minute refresh is enough')
    assert.equal(shouldWatch({ status: 'published', scheduled_for: minutesFromNow(0) }, NOW), false)
  })

  it('tells a read that changed something from one that did not', () => {
    const before = makePost({ status: 'scheduled', targets: [makeTarget({ id: 1, status: 'pending' }), makeTarget({ id: 2, status: 'pending' })] })
    const same = makePost({ status: 'scheduled', targets: [makeTarget({ id: 1, status: 'pending' }), makeTarget({ id: 2, status: 'pending' })] })
    const moved = makePost({ status: 'publishing', targets: [makeTarget({ id: 1, status: 'publishing' }), makeTarget({ id: 2, status: 'pending' })] })
    assert.equal(postSignature(before), postSignature(same))
    assert.notEqual(postSignature(before), postSignature(moved))
  })
})
