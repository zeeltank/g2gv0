import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { settle, textOf } from './dom-helpers'
import { createFakeFieldsClient, EMPLOYEE } from './fake-client'
import { EmployeeAdditionalDetails } from '../../components/domain/fields/employee-additional-details'

async function mount(client: ReturnType<typeof createFakeFieldsClient>, recordId = 7) {
  const k = await kit()
  await k.render(
    k.h('div', { 'data-test-root': true }, k.h(EmployeeAdditionalDetails, { recordId, client })),
  )
  await settle(k)

  return { k, root: k.one('[data-test-root]') as HTMLElement }
}

describe('Employee Profile and My Profile additional details', () => {
  afterEach(disposeAll)

  it('uses the detail surface, shows answers without edit controls, and keeps a sensitive answer hidden', async () => {
    const client = createFakeFieldsClient({
      answers: { [EMPLOYEE]: { 7: { 11: '+91 98765 43210', 14: 'secret' } } },
    })
    client.maskField(14)

    const { root } = await mount(client)

    assert.equal(client.callsTo('resolveFields')[0].args.join('|'), `${EMPLOYEE}|detail|7`)
    assert.match(textOf(root), /Additional details/)
    assert.match(textOf(root), /Emergency contact number \+91 98765 43210/)
    assert.match(textOf(root), /Union member since Hidden/)
    assert.doesNotMatch(textOf(root), /secret/)
    assert.equal(root.querySelectorAll('input, select, textarea, button').length, 0)
  })

  it('renders no block when the organisation has no detail fields', async () => {
    const client = createFakeFieldsClient({ rows: [] })
    const { root } = await mount(client)

    assert.equal(root.innerHTML, '')
  })
})
