import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { availabilityAfter, isRefusal, organizationFields, organizationOf, type OrganizationAvailability, type OrganizationChoice } from './project-organization'

/**
 * The organization a project form sends. The server reads an ABSENT `crm_organization_id` as "leave the connection as it is", a number as "connect it" and an explicit null as "remove it",
 * so what the form puts in the body (and what it leaves out) is the whole contract. The rules, one by one.
 */

const HILLCREST: OrganizationChoice = { id: '135', name: 'Hillcrest Academy' }
const has = (fields: object) => Object.prototype.hasOwnProperty.call(fields, 'crm_organization_id')

describe('a new project', () => {
  it('sends the organization it was given, as a number', () => {
    assert.deepEqual(organizationFields({ editing: false, availability: 'ready', choice: HILLCREST }), { crm_organization_id: 135 })
  })

  it('sends no key at all when no organization was chosen (there is nothing to remove, so not even a null)', () => {
    const fields = organizationFields({ editing: false, availability: 'ready', choice: null })
    assert.deepEqual(fields, {})
    assert.equal(has(fields), false)
  })
})

describe('an edited project', () => {
  it('sends the organization it holds now, so keeping it changes nothing', () => {
    assert.deepEqual(organizationFields({ editing: true, availability: 'ready', choice: HILLCREST }), { crm_organization_id: 135 })
  })

  it('sends an explicit null once the person removed the organization, so clearing really removes the connection', () => {
    const fields = organizationFields({ editing: true, availability: 'ready', choice: null })
    assert.equal(has(fields), true, 'the key is present')
    assert.equal(fields.crm_organization_id, null, 'and it is null, not undefined')
  })

  it('sends the new organization when the person changed it', () => {
    assert.deepEqual(organizationFields({ editing: true, availability: 'ready', choice: { id: '200', name: 'Sunrise Academy' } }), { crm_organization_id: 200 })
  })

  it('says nothing when the record did not say which organization it held: "none" and "not told" cannot be told apart', () => {
    assert.deepEqual(organizationFields({ editing: true, availability: 'ready', choice: null, recordKnows: false }), {})
  })
})

describe('when the organizations list did not answer', () => {
  const NOT_READY: OrganizationAvailability[] = ['checking', 'unavailable', 'error']

  it('sends no key at all, in a new project and in an edit, whatever the form holds: a person without CRM rights can never change the connection', () => {
    for (const availability of NOT_READY) {
      for (const editing of [false, true]) {
        for (const choice of [null, HILLCREST]) {
          const fields = organizationFields({ editing, availability, choice })
          assert.equal(has(fields), false, `${availability} / editing ${editing} / ${choice ? 'held' : 'none'}`)
        }
      }
    }
  })
})

describe('an id that is not a whole number', () => {
  it('is never sent: a bad key would be read as "remove the connection"', () => {
    for (const id of ['', 'abc', '0', '-5', '1.5', '7 ', '1e3']) {
      assert.deepEqual(organizationFields({ editing: true, availability: 'ready', choice: { id, name: 'X' } }), {}, JSON.stringify(id))
    }
  })
})

describe('what a refusal means', () => {
  it('counts 403 and 404 as "this person cannot use the list" and anything else as a failure', () => {
    assert.equal(isRefusal({ status: 403 }), true)
    assert.equal(isRefusal({ status: 404 }), true)
    for (const reason of [{ status: 500 }, { status: 401 }, { status: 422 }, new Error('network'), null, undefined, 'x']) assert.equal(isRefusal(reason), false)
    assert.equal(availabilityAfter({ status: 403 }), 'unavailable')
    assert.equal(availabilityAfter({ status: 404 }), 'unavailable')
    assert.equal(availabilityAfter({ status: 500 }), 'error')
    assert.equal(availabilityAfter(new Error('Failed to fetch')), 'error')
  })
})

describe('what an edit starts from', () => {
  it('is the organization the project holds, named as the server names it', () => {
    assert.deepEqual(organizationOf({ crm_organization_id: '135', crm_organization_name: 'Hillcrest Academy' }), HILLCREST)
  })

  it('is a plain name when the server sent none (the organization may have been renamed away), and none for a project with no organization', () => {
    assert.deepEqual(organizationOf({ crm_organization_id: '135', crm_organization_name: null }), { id: '135', name: 'This organization' })
    assert.equal(organizationOf({ crm_organization_id: null, crm_organization_name: null }), null)
    assert.equal(organizationOf(null), null)
    assert.equal(organizationOf(undefined), null)
  })
})
