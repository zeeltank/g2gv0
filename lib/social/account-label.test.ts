import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { accountLabel, isAddress } from './account-label'

const PROFILE = 'https://www.linkedin.com/in/kalpesh-sheth-3882234/'

describe('which names are addresses', () => {
  it('knows an address pasted from the browser, with or without its https://', () => {
    assert.equal(isAddress(PROFILE), true)
    assert.equal(isAddress('http://example.com'), true)
    assert.equal(isAddress('www.example.com'), true)
    assert.equal(isAddress('linkedin.com/in/kalpesh-sheth-3882234'), true)
  })

  it('leaves a name alone even when it has a dot or an @ in it', () => {
    for (const name of ['ScholarClone', 'Scholar clone', 'YouTube Channel Stream', 'acme.insta', 'my.brand.page', '@scholarclone', 'Triz Academy', 'example.com', '']) {
      assert.equal(isAddress(name), false, name)
    }
  })

  it('is not fooled by a sentence that mentions a site', () => {
    assert.equal(isAddress('see linkedin.com/in/someone'), false)
  })
})

describe('the label printed on a tile or a card', () => {
  it('shows an address without its https://, www., query and trailing slash', () => {
    assert.equal(accountLabel(PROFILE), 'linkedin.com/in/kalpesh-sheth-3882234')
    assert.equal(accountLabel('HTTP://WWW.Example.com/Page/?ref=share#top'), 'Example.com/Page')
    assert.equal(accountLabel('www.facebook.com/scholarclone//'), 'facebook.com/scholarclone')
    assert.equal(accountLabel('  https://youtube.com/@scholarclone  '), 'youtube.com/@scholarclone')
  })

  it('reads a percent-encoded address, and keeps one it cannot decode as it was written', () => {
    assert.equal(accountLabel('https://www.linkedin.com/in/jos%C3%A9-rao/'), 'linkedin.com/in/josé-rao')
    assert.equal(accountLabel('https://example.com/100%'), 'example.com/100%')
  })

  it('returns every other name exactly as it was written', () => {
    for (const name of ['ScholarClone', 'scholarclone', 'Scholar clone', 'YouTube Channel Stream', 'acme.insta', ' padded name ']) assert.equal(accountLabel(name), name)
    assert.equal(accountLabel(''), '')
  })

  it('cuts a long address in the middle when asked, keeping the start and the end that tells two accounts apart', () => {
    const label = accountLabel(PROFILE, 24)
    assert.equal(label.length, 24)
    assert.ok(label.startsWith('linkedin.com'), label)
    assert.ok(label.endsWith('3882234'), label)
    assert.equal(label.split('…').length, 2, 'one ellipsis, in the middle')
    assert.equal(accountLabel(PROFILE, 60), 'linkedin.com/in/kalpesh-sheth-3882234', 'room enough: nothing is cut')
    assert.equal(accountLabel('ScholarClone', 4), 'ScholarClone', 'a name is never cut')
    assert.equal(accountLabel(PROFILE, 3), 'linkedin.com/in/kalpesh-sheth-3882234', 'a limit too small to cut into is ignored')
  })

  it('falls back to the text it was given when nothing is left of the address', () => {
    assert.equal(accountLabel('https://'), 'https://')
    assert.equal(accountLabel('https://www./'), 'https://www./')
  })
})
