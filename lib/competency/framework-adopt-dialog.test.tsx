import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { AdoptionPreview, AdoptionProposal, AdoptionResult } from './framework-adoption'

/**
 * The "Use for a role" dialog, rendered for real and clicked (FO9). The data is the shape the preview route answers for a framework with two addable members, one with no default level,
 * one waiting for approval and one the role already requires.
 */

afterEach(disposeAll)

const row = (id: number, name: string, status: AdoptionProposal['status'], level: number | null, reason: string | null = null): AdoptionProposal => ({ competency_id: id, name, proposed_level: level, status, reason })

const PREVIEW: AdoptionPreview = {
  framework: { id: 7, name: 'Analytics model', status: 'active', jobrole_id: 10 },
  role: { id: 10, name: 'Analyst' },
  people_in_role: 12,
  adoptable: true,
  message: null,
  members: 5,
  proposals: [
    row(1, 'Data literacy', 'ready', 3),
    row(2, 'Storytelling', 'ready', 4),
    row(3, 'Modelling', 'no_default', null, 'The framework gives no default level. Choose one in Role requirements.'),
    row(4, 'Governance', 'blocked', 2, 'Not approved: waiting for approval.'),
  ],
  already_required: [{ competency_id: 5, name: 'Experimentation', required_level: 5, framework_default: 2, differs: true }],
  archived_skipped: 1,
  counts: { ready: 2, no_default: 1, blocked: 1, already_required: 1 },
}

const RESULT: AdoptionResult = {
  framework: { id: 7, name: 'Analytics model' },
  role: { id: 10, name: 'Analyst' },
  added: [{ id: 91, competency_id: 1, name: 'Data literacy', level: 3 }, { id: 92, competency_id: 2, name: 'Storytelling', level: 4 }],
  already_there: [{ competency_id: 5, name: 'Experimentation' }],
  people_in_role: 12,
}

const LEVELS: Record<number, string> = { 1: 'Awareness', 2: 'Working Knowledge', 3: 'Applied Expertise', 4: 'Advanced Practice', 5: 'Strategic Leadership' }

interface Over { preview?: AdoptionPreview | null; roleId?: number | null; loading?: boolean; error?: string | null; result?: AdoptionResult | null; applyError?: string | null; applying?: boolean; onCloseAutoFocus?: (event: Event) => void; controlled?: boolean }

async function mount(over: Over = {}) {
  const k = await kit()
  const { FrameworkAdoptDialog } = await import('../../components/domain/competency/framework-adopt-dialog')
  const calls = { applied: [] as number[][], requirements: [] as number[], closed: 0, startedOver: 0, picked: [] as number[] }
  // `controlled`: the host keeps `open` in state, so Cancel really closes the dialog (needed to see what Radix does with the focus on closing).
  function Host({ props }: { props: Record<string, unknown> }) {
    const [open, setOpen] = k.React.useState(true)
    return k.h(FrameworkAdoptDialog, { ...props, open, onOpenChange: (o: boolean) => { if (!o) calls.closed++; setOpen(o) } } as never)
  }
  const Dialog = over.controlled ? (props: Record<string, unknown>) => k.h(Host, { props }) : FrameworkAdoptDialog
  await k.render(k.h(Dialog as never, {
    open: true,
    onOpenChange: (o: boolean) => { if (!o) calls.closed++ },
    onCloseAutoFocus: over.onCloseAutoFocus,
    framework: { id: 7, name: 'Analytics model', jobrole_id: 10 },
    roles: [{ id: 11, jobrole: 'Designer', department: 'Design' }, { id: 10, jobrole: 'Analyst', department: 'Data' }],
    roleId: over.roleId === undefined ? 10 : over.roleId,
    onRoleChange: (id: number) => { calls.picked.push(id) },
    loading: over.loading ?? false,
    preview: over.preview === undefined ? PREVIEW : over.preview,
    error: over.error ?? null,
    applying: over.applying ?? false,
    applyError: over.applyError ?? null,
    result: over.result ?? null,
    levelName: (n: number) => LEVELS[n] ?? `Level ${n}`,
    onApply: (ids: number[]) => { calls.applied.push(ids) },
    onOpenRoleRequirements: (id: number) => { calls.requirements.push(id) },
    onStartOver: () => { calls.startedOver++ },
  }))
  const t = (id: string) => (k.one(`[data-testid="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()
  const check = (id: number) => k.one(`[data-testid="adopt-check-${id}"]`) as HTMLInputElement | null
  return { k, calls, t, check }
}

describe('adoption dialog - the table', () => {
  it('shows each member with the framework\'s own level in words; the addable rows start ticked, the others cannot be', async () => {
    const { k, t, check } = await mount()
    assert.match(t('adopt-people'), /12 people hold Analyst\. Their gap will include what you add\./)
    assert.match(t('adopt-row-1'), /Data literacy.*3 · Applied Expertise/)
    assert.match(t('adopt-row-2'), /Storytelling.*4 · Advanced Practice/)
    assert.equal(check(1)?.checked, true)
    assert.equal(check(2)?.checked, true)
    // no default level: shown, flagged, disabled, with the reason, and no level invented
    assert.match(t('adopt-row-3'), /Modelling.*Choose a level/)
    assert.equal(check(3)?.disabled, true)
    assert.equal(check(3)?.checked, false)
    assert.match(t('adopt-why-3'), /No default level: choose one in Role requirements\./)
    // blocked by approval
    assert.equal(check(4)?.disabled, true)
    assert.match(t('adopt-why-4'), /Not approved: waiting for approval\./)
    // what is left alone, and the archived note
    assert.match(t('adopt-already'), /Experimentation \(the role asks for 5, the framework for 2\)/)
    assert.match(t('adopt-archived'), /1 archived competency is not offered\./)
    assert.equal(k.one('[data-testid="adopt-confirm-text"]'), null, 'nothing is confirmed yet')
    assert.equal(t('adopt-review'), 'Review 2 additions')
  })

  it('a row that cannot be added cannot be sent even if somebody clicks it', async () => {
    const { k, calls, check } = await mount()
    await k.click(check(3)!)
    await k.click(check(4)!)
    await k.click(k.one('[data-testid="adopt-review"]')!)
    await k.click(k.one('[data-testid="adopt-apply"]')!)
    assert.deepEqual(calls.applied, [[1, 2]])
  })

  it('unticking one row changes the count and what is sent', async () => {
    const { k, calls, t, check } = await mount()
    await k.click(check(2)!)
    assert.equal(check(2)?.checked, false)
    assert.equal(t('adopt-review'), 'Review 1 addition')
    await k.click(k.one('[data-testid="adopt-review"]')!)
    await k.click(k.one('[data-testid="adopt-apply"]')!)
    assert.deepEqual(calls.applied, [[1]])
  })
})

describe('adoption dialog - the confirm step', () => {
  it('names how many requirements will be added, to which role, and how many people hold it; Back returns without writing', async () => {
    const { k, calls, t } = await mount()
    await k.click(k.one('[data-testid="adopt-review"]')!)
    assert.equal(
      t('adopt-confirm-text'),
      'Add 2 requirements to Analyst at the levels shown. 12 people hold this role and will be measured against them from now on. Requirements the role already has are not changed.',
    )
    assert.equal(t('adopt-apply'), 'Add 2 requirements')
    assert.equal(calls.applied.length, 0, 'nothing is sent by reaching the confirm step')
    await k.click(k.one('[data-testid="adopt-back"]')!)
    assert.equal(k.one('[data-testid="adopt-confirm-text"]'), null)
    assert.equal(calls.applied.length, 0)
  })

  it('Cancel closes the dialog and sends nothing', async () => {
    const { k, calls } = await mount()
    await k.click(k.one('[data-testid="adopt-cancel"]')!)
    assert.equal(calls.closed, 1)
    assert.equal(calls.applied.length, 0)
  })

  it('an error from the apply is shown on the confirm step', async () => {
    const { k, t } = await mount({ applyError: 'The framework gives no default level for: Modelling. Nothing was added.' })
    await k.click(k.one('[data-testid="adopt-review"]')!)
    assert.match(t('adopt-apply-error'), /Nothing was added\./)
  })
})

describe('adoption dialog - nothing to add, loading, error, result', () => {
  it('a framework with nothing addable shows the server\'s sentence and a disabled button', async () => {
    const p: AdoptionPreview = { ...PREVIEW, adoptable: false, message: 'This framework is archived, so no role can adopt it. Set it back to draft or active first.', proposals: [], already_required: [], counts: { ready: 0, no_default: 0, blocked: 0, already_required: 0 } }
    const { k, t } = await mount({ preview: p })
    assert.match(t('adopt-message'), /archived/)
    assert.equal(t('adopt-review'), 'Nothing to add')
    assert.equal((k.one('[data-testid="adopt-review"]') as HTMLButtonElement).disabled, true)
  })

  it('no role chosen yet, loading, and a failed read', async () => {
    const none = await mount({ preview: null, roleId: null })
    assert.match(none.t('adopt-pick'), /Choose a role to see what the framework would add\./)
    assert.equal((none.k.one('[data-testid="adopt-review"]') as HTMLButtonElement).disabled, true)
    await disposeAll()

    const loading = await mount({ preview: null, loading: true })
    assert.ok(loading.k.one('[data-testid="adopt-loading"]'))
    await disposeAll()

    const failed = await mount({ preview: null, error: 'Your role does not have add rights on Competency Framework. An administrator can grant them in Role & Permissions.' })
    assert.match(failed.t('adopt-error'), /add rights on Competency Framework/)
  })

  it('a draft framework is not described a second time: the sentence from the server says why it cannot be used, and the dialog adds no "still a draft" line (P1, request R2c)', async () => {
    const sentence = 'This framework is still a draft, so no role can use it yet. Set its status to active first.'
    const { k, t } = await mount({ preview: { ...PREVIEW, framework: { ...PREVIEW.framework, status: 'draft' }, adoptable: false, message: sentence, proposals: [] } })
    assert.equal(t('adopt-message'), sentence, 'the sentence from the server is shown once')
    assert.ok(!k.one('[data-testid="adopt-draft"]'), 'and nothing repeats it')
    assert.equal((k.one('[data-testid="adopt-review"]') as HTMLButtonElement).disabled, true, 'there is nothing to add')
  })

  it('gives the focus back to the button that opened it when it closes (TE4 d): the host passes its handler to the dialog content', async () => {
    const seen: Event[] = []
    const { k } = await mount({ controlled: true, onCloseAutoFocus: (event: Event) => { event.preventDefault(); seen.push(event) } })
    await k.click(k.one('[data-testid="adopt-cancel"]')!)
    await k.tick(80)
    assert.equal(seen.length, 1, 'Radix asked the host what to focus once, on closing')
  })

  it('the result lists what was added in words, what was left, and leads to Role requirements on that role', async () => {
    const { k, calls, t } = await mount({ result: RESULT })
    assert.equal(t('adopt-result-text'), 'Added 2 requirements to Analyst from "Analytics model".')
    assert.match(t('adopt-added-1'), /Data literacy.*3 · Applied Expertise/)
    assert.match(t('adopt-added-2'), /Storytelling.*4 · Advanced Practice/)
    assert.match(k.bodyText(), /1 already required, left as they were: Experimentation\./)
    assert.equal(k.one('[data-testid="adopt-table"]'), null, 'the table is gone once it has been applied')
    await k.click(k.one('[data-testid="adopt-open-requirements"]')!)
    assert.deepEqual(calls.requirements, [10])
    await k.click(k.one('[data-testid="adopt-another"]')!)
    assert.equal(calls.startedOver, 1)
  })
})
