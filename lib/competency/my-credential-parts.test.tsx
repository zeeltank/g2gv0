import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { MyCertificationItem } from '../../services/competency/my-certifications'

/**
 * "Add a credential" on My Certifications, rendered for real and clicked (PL4a, 7 Dec 2026).
 *
 * The status chip and the sentence under it for each state a credential can be in (own submission waiting, verified, rejected with a reason, rejected with none, an entry HR recorded),
 * the edit / attach / withdraw buttons that appear only while the person may still change it, and the add / edit dialog: what it refuses before sending and exactly what it sends.
 */

afterEach(disposeAll)

const item = (over: Partial<MyCertificationItem> = {}): MyCertificationItem => ({
  id: 7, name: 'PMP - Project Management Professional', issuing_body: 'PMI', certification_type: 'Industry Certification', credential_id: 'PMP-7845123', competency_id: 501,
  status: 'valid', status_label: 'Active', compliance: 'Compliant', compliance_key: 'compliant', compliance_reason: 'Credential is valid', verification_status: 'pending',
  issued_date: '2026-01-15', expiry_date: '2028-01-15', issued_date_label: '15 Jan 2026', expiry_date_label: '15 Jan 2028', days_to_expiry: 400, notes: null, documents: [],
  can_edit: true, submitted_by_me: true, rejection_reason: null, verified_on: null, ...over,
})

const flat = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

describe('the status chip and its sentence', () => {
  async function standing(over: Partial<MyCertificationItem>) {
    const k = await kit()
    const { MyCredentialStatus } = await import('../../components/domain/competency/my-credential-parts')
    await k.render(k.h(MyCredentialStatus, { item: item(over) }))
    const el = k.one('[data-testid="credential-standing"]')
    return { key: el?.getAttribute('data-standing'), text: flat(el?.textContent) }
  }

  it('waiting: the chip says Waiting for HR to verify and the sentence says the person can still change it', async () => {
    const s = await standing({})
    assert.equal(s.key, 'waiting')
    assert.match(s.text, /Waiting for HR to verify/)
    assert.match(s.text, /You submitted this\. HR will check it\. Until then you can change or withdraw it\./)
  })

  it('verified: the chip and the day', async () => {
    const s = await standing({ verification_status: 'verified', can_edit: false, verified_on: '2026-12-07' })
    assert.equal(s.key, 'verified')
    assert.match(s.text, /Verified/)
    assert.match(s.text, /Verified by HR on 7 Dec 2026\./)
  })

  it('rejected with HR\'s reason: the reason is on the page', async () => {
    const s = await standing({ verification_status: 'rejected', can_edit: false, rejection_reason: 'The certificate belongs to a different person.' })
    assert.equal(s.key, 'rejected')
    assert.match(s.text, /Rejected: The certificate belongs to a different person\./)
  })

  it('rejected with no reason (the 22 dev rows): says HR did not say why - nothing is invented', async () => {
    const s = await standing({ verification_status: 'rejected', can_edit: false, rejection_reason: null })
    assert.match(s.text, /did not say why/)
    assert.doesNotMatch(s.text, /Rejected:/)
  })

  it('an entry HR recorded: waiting, and the page says only HR can change it', async () => {
    const s = await standing({ submitted_by_me: false, can_edit: false })
    assert.equal(s.key, 'waiting')
    assert.match(s.text, /HR recorded this credential and has not verified it yet\./)
    assert.match(s.text, /Only HR can change a credential HR recorded for you/)
  })
})

describe('edit, attach and withdraw', () => {
  async function actions(over: Partial<MyCertificationItem>) {
    const k = await kit()
    const { MyCredentialActions } = await import('../../components/domain/competency/my-credential-parts')
    const calls: string[] = []
    await k.render(k.h(MyCredentialActions, {
      item: item(over),
      onEdit: (i: MyCertificationItem) => calls.push(`edit ${i.id}`),
      onAttach: (i: MyCertificationItem) => calls.push(`attach ${i.id}`),
      onWithdraw: (i: MyCertificationItem) => calls.push(`withdraw ${i.id}`),
    }))
    return { k, calls, buttons: () => k.all('[data-testid="my-credential-actions"] button').map((b) => flat(b.textContent)) }
  }

  it('a waiting credential of mine offers all three, and each asks for THAT credential', async () => {
    const { k, calls, buttons } = await actions({})
    assert.deepEqual(buttons(), ['Edit', 'Attach a file', 'Withdraw'])
    for (const b of k.all('[data-testid="my-credential-actions"] button')) await k.click(b)
    assert.deepEqual(calls, ['edit 7', 'attach 7', 'withdraw 7'])
  })

  it('a verified or rejected credential, an HR entry, and a row from an older server offer nothing', async () => {
    for (const over of [
      { verification_status: 'verified', can_edit: false },
      { verification_status: 'rejected', can_edit: false },
      { submitted_by_me: false, can_edit: false },
      { can_edit: undefined },
    ] as Partial<MyCertificationItem>[]) {
      const { buttons } = await actions(over)
      assert.deepEqual(buttons(), [], JSON.stringify(over))
      await disposeAll()
    }
  })
})

describe('the add / edit dialog', () => {
  const COMPETENCIES = [{ id: 501, name: 'Secure Software Engineering', code: 'SSE' }, { id: 502, name: 'Cloud Operations', code: null }]

  async function dialog(initial: MyCertificationItem | null, competencies = COMPETENCIES) {
    const k = await kit()
    const { MyCredentialDialog } = await import('../../components/domain/competency/my-credential-parts')
    const sent: Array<{ payload: unknown; attachment: unknown }> = []
    const flags = { closed: 0, refuse: null as string | null }
    await k.render(k.h(MyCredentialDialog, {
      open: true,
      onOpenChange: (open: boolean) => { if (!open) flags.closed++ },
      initial,
      competencies,
      saving: false,
      onSubmit: async (payload: unknown, attachment: unknown) => {
        sent.push({ payload, attachment })
        return flags.refuse ? { ok: false, message: flags.refuse } : { ok: true, message: 'ok' }
      },
    }))
    const text = () => flat(k.bodyText())
    const type = async (selector: string, value: string) => {
      const input = k.one(selector) as HTMLInputElement
      await k.act(async () => {
        const setter = Object.getOwnPropertyDescriptor(input.constructor.prototype, 'value')?.set
        setter?.call(input, value)
        input.dispatchEvent(new k.w.Event('input', { bubbles: true }))
      })
    }
    return { k, sent, flags, text, type }
  }

  it('adding: uses HR\'s words, says an empty valid-until means it never expires, and a competency is optional', async () => {
    const { text } = await dialog(null)
    assert.match(text(), /Add a credential/)
    for (const word of ['Credential name \\*', 'Credential type', 'Issuing authority', 'Credential ID', 'Valid from', 'Valid until', 'Competency it supports \\(optional\\)', 'Notes for HR', 'Certificate file']) {
      assert.match(text(), new RegExp(word), word)
    }
    assert.match(text(), /Leave empty if it never expires\./)
    assert.match(text(), /HR will verify it/)
    assert.equal(text().includes('!'), false, 'no exclamation marks')
  })

  it('submitting with no name is refused on the page and nothing is sent', async () => {
    const { k, sent, text } = await dialog(null)
    await k.click(k.withText('Submit for verification') as Element)
    assert.match(text(), /Credential name is required\./)
    assert.equal(sent.length, 0)
  })

  it('valid until earlier than valid from is refused on the page and nothing is sent', async () => {
    const { k, sent, text, type } = await dialog(null)
    await type('#credential-name', 'PMP')
    await type('#credential-from', '2026-06-01')
    await type('#credential-until', '2026-05-01')
    await k.click(k.withText('Submit for verification') as Element)
    assert.match(text(), /Valid until cannot be earlier than valid from\./)
    assert.equal(sent.length, 0)
  })

  it('a name alone is enough: it sends {name} and no valid-until, and closes on success', async () => {
    const { k, sent, flags, type } = await dialog(null)
    await type('#credential-name', '  PMP - Project Management Professional ')
    await type('#credential-issuer', 'PMI')
    await k.click(k.withText('Submit for verification') as Element)
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].payload, { name: 'PMP - Project Management Professional', issuing_body: 'PMI' })
    assert.equal(sent[0].attachment, null)
    assert.equal(flags.closed, 1)
  })

  it('a link is sent as the attachment, titled with the credential\'s name', async () => {
    const { k, sent, type } = await dialog(null)
    await type('#credential-name', 'PMP')
    await type('#credential-link', 'https://www.pmi.org/registry/123')
    await k.click(k.withText('Submit for verification') as Element)
    assert.deepEqual(sent[0].attachment, { title: 'PMP', file: null, link: 'https://www.pmi.org/registry/123' })
  })

  it('a refusal from the server stays in the dialog, in the server\'s words, and the dialog does not close', async () => {
    const { k, flags, text, type } = await dialog(null)
    flags.refuse = 'That competency was not found in your organisation.'
    await type('#credential-name', 'PMP')
    await k.click(k.withText('Submit for verification') as Element)
    assert.match(text(), /That competency was not found in your organisation\./)
    assert.equal(flags.closed, 0)
  })

  it('editing: the form holds what was saved, and only what changed is sent - an emptied valid-until goes as null', async () => {
    const { k, sent, text, type } = await dialog(item())
    assert.match(text(), /Edit credential/)
    assert.equal((k.one('#credential-name') as HTMLInputElement).value, 'PMP - Project Management Professional')
    assert.equal((k.one('#credential-until') as HTMLInputElement).value, '2028-01-15')
    await type('#credential-number', 'PMP-9999')
    await type('#credential-until', '')
    await k.click(k.withText('Save changes') as Element)
    assert.deepEqual(sent[0].payload, { credential_id: 'PMP-9999', expiry_date: null })
  })

  it('editing and changing nothing sends nothing and just closes', async () => {
    const { k, sent, flags } = await dialog(item())
    await k.click(k.withText('Save changes') as Element)
    assert.equal(sent.length, 0)
    assert.equal(flags.closed, 1)
  })

  it('with no competencies to choose from the field says so instead of showing an empty list', async () => {
    const { text } = await dialog(null, [])
    assert.match(text(), /There are no competencies to choose from yet\./)
  })
})
