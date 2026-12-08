import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { CertificateSubject } from './credential-certificate'

/**
 * "Download certificate" on a credential, rendered for real and clicked (PL4c, 7 Dec 2026).
 *
 * The one component both screens use (HR's register detail and the person's My Certifications): it is on a verified credential only, it disappears when the server has no such endpoint,
 * it says it is working, and a refusal is read on the row it is about.
 */

afterEach(disposeAll)

const credential = (over: Partial<CertificateSubject> = {}): CertificateSubject => ({
  id: 7, name: 'PMP - Project Management Professional', verification_status: 'verified', status: 'valid', ...over,
})

const flat = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

async function render(props: { item: CertificateSubject; busy?: boolean; unavailable?: boolean; failure?: { id: number; message: string } | null }) {
  const k = await kit()
  const { CredentialCertificateAction } = await import('../../components/domain/competency/my-credential-parts')
  const calls: number[] = []
  await k.render(k.h(CredentialCertificateAction, {
    item: props.item,
    busy: props.busy ?? false,
    unavailable: props.unavailable ?? false,
    failure: props.failure ?? null,
    onDownload: (item: CertificateSubject) => calls.push(item.id),
  }))
  return { k, calls, root: () => k.one('[data-testid="credential-certificate"]') }
}

describe('the button', () => {
  it('a verified credential offers it, named for the credential, and a click asks for that credential', async () => {
    const { k, calls, root } = await render({ item: credential() })
    assert.ok(root(), 'the action is on the page')
    const button = k.one('[data-testid="credential-certificate"] button')
    assert.equal(flat(button?.textContent), 'Download certificate')
    assert.equal(button?.getAttribute('aria-label'), 'Download certificate for PMP - Project Management Professional')
    await k.click(button as Element)
    assert.deepEqual(calls, [7])
  })

  it('a waiting, rejected or revoked credential shows nothing - the server would refuse, so there is no button that always fails', async () => {
    for (const over of [{ verification_status: 'pending' }, { verification_status: 'rejected' }, { verification_status: null }, { status: 'revoked' }]) {
      const { root } = await render({ item: credential(over) })
      assert.equal(root(), null, JSON.stringify(over))
      await disposeAll()
    }
  })

  it('an expired credential still has its certificate (the page itself says Expired)', async () => {
    const { root } = await render({ item: credential({ status: 'expired' }) })
    assert.ok(root())
  })

  it('an older server (the endpoint answered 404): the button is gone, whatever the credential', async () => {
    const { root } = await render({ item: credential(), unavailable: true })
    assert.equal(root(), null)
  })

  it('an older server: the row that was clicked says once that certificates are not available yet, and still has no button', async () => {
    const { k, root } = await render({ item: credential(), unavailable: true, failure: { id: 7, message: 'Certificates are not available on this server yet.' } })
    assert.match(flat(root()?.textContent), /Certificates are not available on this server yet\./)
    assert.equal(k.one('[data-testid="credential-certificate"] button'), null)
  })

  it('while the file is being made the button says so and cannot be pressed twice', async () => {
    const { k, calls } = await render({ item: credential(), busy: true })
    const button = k.one('[data-testid="credential-certificate"] button') as HTMLButtonElement
    assert.match(flat(button.textContent), /Preparing certificate/)
    assert.equal(button.disabled, true)
    await k.click(button)
    assert.deepEqual(calls, [])
  })
})

describe('a refusal', () => {
  it('is read under the button of the credential it is about', async () => {
    const { k } = await render({ item: credential(), failure: { id: 7, message: 'HR has not verified this credential yet, so no certificate can be issued for it.' } })
    const alert = k.one('[data-testid="credential-certificate"] [role="alert"]')
    assert.match(flat(alert?.textContent), /HR has not verified this credential yet/)
  })

  it('is not shown on another credential\'s row', async () => {
    const { k } = await render({ item: credential(), failure: { id: 99, message: 'Not yours.' } })
    assert.equal(k.one('[data-testid="credential-certificate"] [role="alert"]'), null)
  })
})
