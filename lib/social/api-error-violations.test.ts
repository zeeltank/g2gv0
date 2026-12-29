import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { JSDOM } from 'jsdom'

// The API client keeps the server's own word for a refusal and the full list of rules a post broke, so a screen can say all of them instead of only the first.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
Object.assign(globalThis, { window: dom.window, document: dom.window.document })
Object.defineProperty(globalThis, 'localStorage', { value: dom.window.localStorage, configurable: true })

function answer(status: number, body: unknown) {
  globalThis.fetch = (async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })) as typeof fetch
}

async function refusal(status: number, body: unknown) {
  answer(status, body)
  const { apiClient, ApiError } = await import('@/services/core')
  try {
    await apiClient.post('/social/posts/1/submit', {})
  } catch (reason) {
    assert.ok(reason instanceof ApiError)
    return reason
  }
  assert.fail('the request should have been refused')
}

describe('ApiError and the server\'s list of broken rules', () => {
  it('keeps the refusal code and every violation that has a sentence', async () => {
    const error = await refusal(422, {
      status: 0, code: 'instagram_needs_media', message: 'Instagram needs an image or a video.',
      violations: [
        { code: 'instagram_needs_media', platform: 'instagram_business', message: 'Instagram needs an image or a video.' },
        { code: 'caption_too_long', platform: 'instagram_business', message: 'The text is 2,300 characters; Instagram allows 2,200.' },
        { code: 'junk', platform: 3, message: '   ' },
        'not an object',
        null,
      ],
    })
    assert.equal(error.status, 422)
    assert.equal(error.message, 'Instagram needs an image or a video.')
    assert.equal(error.refusalCode, 'instagram_needs_media')
    assert.deepEqual(error.violations, [
      { code: 'instagram_needs_media', platform: 'instagram_business', message: 'Instagram needs an image or a video.' },
      { code: 'caption_too_long', platform: 'instagram_business', message: 'The text is 2,300 characters; Instagram allows 2,200.' },
    ])
  })

  it('leaves both empty for an answer that has neither, and the older fields are untouched', async () => {
    const error = await refusal(422, { message: 'The given data was invalid.', errors: { message: ['The message field is required.'] }, detail: 'Fill it in.' })
    assert.equal(error.refusalCode, undefined)
    assert.equal(error.violations, undefined)
    assert.deepEqual(error.errors, { message: ['The message field is required.'] })
    assert.equal(error.detail, 'Fill it in.')
    assert.equal(error.twoFactorRequired, false)
    assert.equal(error.fullMessage, 'The given data was invalid. Fill it in.')
  })

  it('ignores a violations value that is not a list', async () => {
    const error = await refusal(409, { message: 'This post changed.', code: 'content_changed', violations: 'nope' })
    assert.equal(error.refusalCode, 'content_changed')
    assert.equal(error.violations, undefined)
  })
})
