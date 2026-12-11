import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

afterEach(() => mock.restoreAll())

describe('Laravel login transport', () => {
  it('sends credentials in a POST body and never a query string', async () => {
    const { webClient } = await import('../services/core')
    const { authService } = await import('../services/auth')
    let call: { endpoint: string; body: unknown; options: unknown } | null = null

    mock.method(webClient, 'post', async (endpoint: string, body: unknown, options: unknown) => {
      call = { endpoint, body, options }
      return { status: 1, sessionData: { token: 'test-token' } }
    })

    await authService.login({
      email: 'milan@example.test',
      password: 'secret-value',
      twoFactorCode: '123456',
    })

    assert.deepEqual(call, {
      endpoint: '/login',
      body: {
        email: 'milan@example.test',
        password: 'secret-value',
        type: 'API',
        two_factor_code: '123456',
      },
      options: { credentials: 'include' },
    })
    const captured = call as { endpoint: string; body: unknown; options: unknown }
    assert.ok(captured)
    assert.equal(captured.endpoint.includes('?'), false)
  })
})
