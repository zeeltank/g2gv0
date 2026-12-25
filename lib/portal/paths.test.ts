import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { NextRequest } from 'next/server'
import { proxy } from '../../proxy'
import { isPortalPath, loginHref, safeNextPath } from './paths'

describe('portal addresses', () => {
  it('knows which paths are the portal', () => {
    assert.equal(isPortalPath('/portal'), true)
    assert.equal(isPortalPath('/portal/support/4'), true)
    assert.equal(isPortalPath('/portals'), false)
    assert.equal(isPortalPath('/dashboard'), false)
  })

  it('never sends a signed-in customer outside the portal', () => {
    for (const crafted of [
      'https://evil.test/portal', '//evil.test/portal', '/\\evil.test', '/dashboard', '/portal/../dashboard',
      'javascript:alert(1)', '/portal/login', '/portal/activate?token=x', '', null, undefined,
    ]) {
      assert.equal(safeNextPath(crafted), '/portal', String(crafted))
    }
    assert.equal(safeNextPath('/portal/support/4?sent=1'), '/portal/support/4?sent=1')
  })

  it('carries the page and the reason to the sign-in screen', () => {
    assert.equal(loginHref(), '/portal/login')
    assert.equal(loginHref('/portal', 'signed-out'), '/portal/login?reason=signed-out')
    assert.equal(loginHref('/portal/billing', 'ended'), '/portal/login?next=%2Fportal%2Fbilling&reason=ended')
  })
})

/* proxy.ts: the portal has its own door, and the employee app's rule is as it was. */
const visit = (path: string, cookie?: string) =>
  proxy(new NextRequest(`https://app.test${path}`, cookie ? { headers: { cookie } } : undefined))
const sentTo = (response: Response) => response.headers.get('location')?.replace('https://app.test', '') ?? null

describe('proxy rule', () => {
  it('sends a visitor without a portal session to the portal sign-in, remembering the page', () => {
    assert.equal(sentTo(visit('/portal')), '/portal/login')
    assert.equal(sentTo(visit('/portal/support/4?sent=1')), '/portal/login?next=%2Fportal%2Fsupport%2F4%3Fsent%3D1')
  })

  it('opens sign-in and activation to anyone', () => {
    assert.equal(sentTo(visit('/portal/login')), null)
    assert.equal(sentTo(visit('/portal/activate?token=abc')), null)
  })

  it('lets a portal session through, kept out of search engines and other sites’ frames', () => {
    const response = visit('/portal/billing', 'portal_session=abc')
    assert.equal(sentTo(response), null)
    assert.match(response.headers.get('x-robots-tag') ?? '', /noindex/)
    assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN')
  })

  it('keeps the two sessions apart and leaves employee routes as they were', () => {
    assert.equal(sentTo(visit('/portal', 'gtg-session=1')), '/portal/login')
    assert.equal(sentTo(visit('/dashboard', 'portal_session=abc')), '/login?redirect=%2Fdashboard')
    assert.equal(sentTo(visit('/dashboard', 'gtg-session=1')), null)
    assert.equal(sentTo(visit('/login')), null)
    assert.equal(visit('/dashboard', 'gtg-session=1').headers.get('x-frame-options'), null)
  })
})
