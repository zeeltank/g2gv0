import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ApiError } from '@/services/core'
import { errorSentence, isAccessDenied } from './workspace-errors'

const FALLBACK = 'The post could not be saved.'

describe('the sentence shown for a failed request', () => {
  it('shows the server\'s own sentence whenever it gave one', () => {
    assert.equal(errorSentence(new ApiError('A different administrator must approve a post you wrote.', 403), FALLBACK), 'A different administrator must approve a post you wrote.')
  })

  it('adds the server\'s detail, where it says what to do about it', () => {
    assert.equal(errorSentence(new ApiError('The post is not ready.', 422, undefined, 'Choose an account first.'), FALLBACK), 'The post is not ready. Choose an account first.')
  })

  it('never shows a status line the API client made up', () => {
    assert.equal(errorSentence(new ApiError('API Error: 500 Internal Server Error', 500), FALLBACK), 'The server had a problem. Please try again in a moment.')
    assert.equal(errorSentence(new ApiError('API Error: 404 Not Found', 404), FALLBACK), FALLBACK)
    assert.equal(errorSentence(new ApiError('API Error: 401 Unauthorized', 401), FALLBACK), 'Your session has ended. Please sign in again.')
  })

  it('says a lost connection in plain words', () => {
    assert.equal(errorSentence(new TypeError('Failed to fetch'), FALLBACK), 'Could not reach the server. Check your connection and try again.')
    assert.equal(errorSentence(new TypeError('NetworkError when attempting to fetch resource.'), FALLBACK), 'Could not reach the server. Check your connection and try again.')
  })

  it('falls back to the screen\'s own sentence for something it does not know', () => {
    assert.equal(errorSentence('boom', FALLBACK), FALLBACK)
    assert.equal(errorSentence(null, FALLBACK), FALLBACK)
    assert.equal(errorSentence(new Error('A plain error'), FALLBACK), 'A plain error')
  })

  it('tells the person every rule a post breaks, not just the first, when the server lists them', () => {
    const refused = Object.assign(new ApiError('Instagram needs an image or a video.', 422), {
      violations: [
        { code: 'instagram_needs_media', platform: 'instagram_business', message: 'Instagram needs an image or a video.' },
        { code: 'caption_too_long', platform: 'instagram_business', message: 'The text is 2,317 characters; Instagram allows 2,200.' },
        { code: 'instagram_needs_media', platform: 'instagram_business', message: 'Instagram needs an image or a video.' },
      ],
    })
    assert.equal(errorSentence(refused, FALLBACK), 'Instagram needs an image or a video. The text is 2,317 characters; Instagram allows 2,200.')
  })

  it('keeps the server\'s sentence when the list holds only that one reason', () => {
    const refused = Object.assign(new ApiError('Choose at least one account.', 422), { violations: [{ code: 'no_account', platform: '', message: 'Choose at least one account.' }] })
    assert.equal(errorSentence(refused, FALLBACK), 'Choose at least one account.')
  })

  it('knows a screen the role may not open from one action that was refused', () => {
    assert.equal(isAccessDenied(new ApiError('This action is unauthorized.', 403)), true)
    assert.equal(isAccessDenied(new ApiError('Not found', 404)), false)
    assert.equal(isAccessDenied(new Error('x')), false)
  })
})
