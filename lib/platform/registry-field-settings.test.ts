import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { PLATFORM_SERVICES } from '../../packages/platform-services-core/src/registry'

describe('Field settings registry copy', () => {
  it('describes the conversion surfaces now covered by organisation fields', () => {
    const service = PLATFORM_SERVICES.find((entry) => entry.id === 'platform.fields-configuration')

    assert.ok(service)
    assert.doesNotMatch(service.todayInG2g, /two today/i)
    assert.match(service.todayInG2g, /sales-order.*invoice/i)
  })
})
