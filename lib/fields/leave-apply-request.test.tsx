import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import type { LeaveApplyPayload } from '../../services/hrms'

/**
 * The route of an Apply Leave form to the server: the page's hook (`useLeaveRequests().applyLeave`) and the service under it. The drawer hands over a payload; what has to be proved
 * here is that the organisation's own answers leave in the SAME request as `custom_fields`, that nothing extra leaves when there are none, that what the server says about a question
 * comes back to the drawer per field, and that a request made without its answers stored is not reported as a plain success.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const PAYLOAD: LeaveApplyPayload = { leaveTypeId: '5', dayType: 'full', fromDate: '2026-12-21', toDate: '2026-12-22', comment: 'Family function' }

async function probe(onPost: (call: Call) => unknown) {
  const screen = await screenKit({
    pathname: '/module/hrms/hrit/leave-management/leave-requests',
    respond: (call: Call) => {
      if (call.method === 'POST' && call.path.endsWith('/leave/requests')) return onPost(call)
      if (call.method === 'GET' && call.path.endsWith('/leave/requests')) return { status: 1, message: 'ok', data: [], meta: { total: 0, last_page: 1 } }
      return undefined
    },
  })
  active = screen

  const { useLeaveRequests } = await import('../../hooks/use-leave')
  const captured: { apply?: (payload: LeaveApplyPayload) => Promise<{ ok: boolean; message: string; errors?: Record<string, readonly string[] | string> }> } = {}
  function Probe() {
    captured.apply = useLeaveRequests({} as never).applyLeave
    return null
  }
  await screen.mount(screen.k.h(Probe, null), 80)

  const posts = () => screen.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/leave/requests'))
  const apply = async (payload: LeaveApplyPayload) => {
    let result: Awaited<ReturnType<NonNullable<typeof captured.apply>>> | undefined
    await screen.k.act(async () => {
      result = await captured.apply!(payload)
    })
    return result!
  }

  return { ...screen, posts, apply }
}

describe('Apply Leave: the request the page sends', () => {
  it('sends the answers as custom_fields in the one request that makes the leave request', async () => {
    const s = await probe(() => ({ status: 1, message: 'Leave request submitted.', data: { id: 77 } }))

    const result = await s.apply({ ...PAYLOAD, customFields: { '31': '+91 98200 11111' } })

    assert.equal(s.posts().length, 1, 'one request')
    const body = s.posts()[0].body as Record<string, unknown>
    assert.deepEqual(body.custom_fields, { '31': '+91 98200 11111' })
    assert.equal(body.leave_type_id, '5')
    assert.equal(body.comment, 'Family function')
    assert.deepEqual(result, { ok: true, message: 'Leave request submitted.' })
  })

  it('sends nothing about custom fields when there are none', async () => {
    const s = await probe(() => ({ status: 1, message: 'Leave request submitted.', data: { id: 77 } }))

    await s.apply(PAYLOAD)
    await s.apply({ ...PAYLOAD, customFields: {} })

    assert.equal(s.posts().length, 2)
    for (const post of s.posts()) assert.equal('custom_fields' in (post.body as object), false)
  })

  it('hands the server’s sentence for a question back per field, with the message, when the server refuses an answer', async () => {
    const s = await probe(() => ({ status: 0, message: 'The given data was invalid.', errors: { 'custom_fields.31': ['This number is already used by another employee.'] }, __status: 422 }))

    const result = await s.apply({ ...PAYLOAD, customFields: { '31': '+91 98200 11111' } })

    assert.equal(result.ok, false)
    assert.equal(result.message, 'The given data was invalid.')
    assert.deepEqual(result.errors, { 'custom_fields.31': ['This number is already used by another employee.'] })
  })

  it('does not call a request a plain success when it was made but its answers were not stored', async () => {
    const sentence = 'The save worked, but the custom fields could not be saved. Send them again from the record’s page.'
    const s = await probe(() => ({ status: 1, message: 'Leave request submitted.', data: { id: 77 }, custom_fields: { error: sentence } }))

    const result = await s.apply({ ...PAYLOAD, customFields: { '31': '+91 98200 11111' } })

    assert.equal(result.ok, true, 'the request exists')
    assert.equal(result.message, `Leave request submitted. Its custom fields were NOT saved: ${sentence}`)
  })
})
