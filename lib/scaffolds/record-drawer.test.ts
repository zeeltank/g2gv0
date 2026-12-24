import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from './dom-test-kit'

/** RecordDrawer on the real Sheet and ConfirmDialog (Radix) in a fake browser. */
async function setup(props: { dirty?: boolean; busy?: boolean; description?: string | null; open?: boolean } = {}) {
  const k = await kit()
  const { RecordDrawer } = await import('../../components/shared/scaffolds/record-drawer')
  let closed = 0

  const element = (over: Record<string, unknown> = {}) => k.h(
    RecordDrawer,
    {
      open: props.open ?? true,
      onClose: () => { closed += 1 },
      title: 'Scholar Core',
      description: props.description === null ? undefined : (props.description ?? 'Edit this sub-product'),
      dirty: props.dirty ?? false,
      busy: props.busy ?? false,
      footer: (requestClose: () => void) => k.h('button', { type: 'button', onClick: requestClose }, 'Cancel form'),
      ...over,
    },
    k.h('input', { id: 'name', defaultValue: 'Scholar Core' }),
  )

  await k.render(element())
  await k.tick()

  const askedToDiscard = () => k.bodyText().includes('Discard your changes?')
  // The three ways in: Escape, the X in the corner, and the Cancel button in the footer.
  const ways: Array<[string, () => Promise<unknown>]> = [
    ['Escape', () => k.press('Escape')],
    ['the X button', () => k.click(k.withText('Close')!)],
    ['the Cancel button in the footer', () => k.click(k.withText('Cancel form')!)],
  ]

  return { k, element, closes: () => closed, askedToDiscard, ways }
}

describe('RecordDrawer', () => {
  afterEach(disposeAll)

  it('shows its title, description, body and footer, and nothing while closed', async () => {
    const { k, element } = await setup()
    assert.ok(k.bodyText().includes('Scholar Core'))
    assert.ok(k.bodyText().includes('Edit this sub-product'))
    assert.ok(k.one('#name'))
    assert.ok(k.withText('Cancel form'))

    await k.render(element({ open: false })); await k.tick()
    assert.ok(!k.bodyText().includes('Scholar Core'))
    assert.equal(k.one('#name'), null)
  })

  it('closes at once, with no question, when nothing was changed', async () => {
    for (const index of [0, 1, 2]) {
      const { k, closes, askedToDiscard, ways } = await setup()
      await ways[index][1](); await k.tick()
      assert.equal(closes(), 1, ways[index][0])
      assert.equal(askedToDiscard(), false, ways[index][0])
      await disposeAll()
    }
  })

  it('asks before closing when there are unsaved changes, whichever way it is closed', async () => {
    for (const index of [0, 1, 2]) {
      const { k, closes, askedToDiscard, ways } = await setup({ dirty: true })
      await ways[index][1](); await k.tick()
      assert.equal(askedToDiscard(), true, ways[index][0])
      assert.equal(closes(), 0, `${ways[index][0]}: nothing is closed until the person answers`)
      await disposeAll()
    }
  })

  it('keeps the drawer open and the form as it was when the person decides to keep editing', async () => {
    const { k, closes, askedToDiscard } = await setup({ dirty: true })
    await k.press('Escape'); await k.tick()
    assert.equal(askedToDiscard(), true)

    await k.click(k.withText('Cancel')!); await k.tick()   // the question's own Cancel: do not discard
    assert.equal(closes(), 0)
    assert.equal(askedToDiscard(), false, 'the question is gone')
    assert.ok(k.one('#name'), 'the form is still there')
  })

  it('closes when the person chooses to discard, exactly once', async () => {
    const { k, closes } = await setup({ dirty: true })
    await k.press('Escape'); await k.tick()
    await k.click(k.withText('Discard changes')!); await k.tick()
    assert.equal(closes(), 1)
  })

  it('cannot be closed at all while a save is running', async () => {
    for (const index of [0, 1, 2]) {
      const { k, closes, askedToDiscard, ways } = await setup({ busy: true, dirty: true })
      await ways[index][1](); await k.tick()
      assert.equal(closes(), 0, ways[index][0])
      assert.equal(askedToDiscard(), false, `${ways[index][0]}: no question either, it simply stays`)
      await disposeAll()
    }
  })

  // The drawer and its "discard?" question are two modal layers that close at the same moment. Overlapping teardowns of Radix modals once left <body> at
  // pointer-events:none (see lib/ui-regression/menu-dialog-pointer-events.test.ts), which makes the whole page ignore clicks until it is refreshed.
  for (const animated of [false, true]) {
    it(`leaves the page clickable after the drawer and its question close together (${animated ? 'with' : 'without'} exit animations)`, async () => {
      const k = await kit()
      const { setAnimateClosed } = await import('../ui-regression/dom-env')
      const { RecordDrawer } = await import('../../components/shared/scaffolds/record-drawer')
      setAnimateClosed(animated)
      try {
        const Host = () => {
          const [open, setOpen] = k.React.useState(true)
          return k.h(RecordDrawer, { open, onClose: () => setOpen(false), title: 'Scholar Core', dirty: true }, k.h('input', { id: 'name' }))
        }
        k.w.document.body.style.pointerEvents = ''
        await k.render(k.h(Host)); await k.tick()

        await k.press('Escape'); await k.tick(5)
        await k.click(k.withText('Discard changes')!); await k.tick(5)
        const finishExitAnimations = () => k.act(async () => {
          for (const el of k.all('[data-state="closed"]')) {
            const event = new k.w.Event('animationend', { bubbles: true }) as Event & { animationName?: string }
            event.animationName = 'fade-out'
            el.dispatchEvent(event)
          }
          await new Promise((resolve) => setTimeout(resolve, 0))
        })
        await finishExitAnimations(); await finishExitAnimations(); await k.tick(30)

        assert.equal(k.all('[role="dialog"],[role="alertdialog"]').length, 0, 'a layer is still open')
        assert.notEqual(k.w.document.body.style.pointerEvents, 'none', '<body> was left at pointer-events:none: the page would ignore every click')
      } finally {
        setAnimateClosed(false)
      }
    })
  }

  it('is as wide as its width says, and size="full" makes it the large drawer without touching the others', async () => {
    const { k, element } = await setup()
    const dialog = () => k.one('[role="dialog"]')!
    assert.ok(dialog().className.includes('sm:max-w-xl'), 'the default width is unchanged')
    assert.ok(dialog().className.includes('w-full'), 'the whole width of a phone')

    await k.render(element({ width: 'md' })); await k.tick()
    assert.ok(dialog().className.includes('sm:max-w-md'))

    await k.render(element({ size: 'full' })); await k.tick()
    assert.ok(dialog().className.includes('sm:max-w-[1200px]'), 'about 1200 px on a wide screen')
    assert.ok(dialog().className.includes('w-full'), 'the whole width below 640 px')
    assert.ok(!dialog().className.includes('sm:max-w-xl'), 'and no second width fighting it')
    assert.ok(!dialog().className.includes('sm:max-w-md'))
  })

  it('shows its own header in place of the title row, keeps the title for a screen reader, and scrolls only the body', async () => {
    const { k, element } = await setup({ dirty: true })
    const identity = k.h('div', { id: 'identity' }, 'Asha Mehta, Teacher')
    await k.render(element({ size: 'full', header: identity, description: 'Edit this person' })); await k.tick()

    const dialog = k.one('[role="dialog"]')!
    const body = k.all('[role="dialog"] div').find((el) => el.className.includes('overflow-y-auto'))!
    assert.ok(k.one('#identity'), 'the header is drawn')
    assert.equal(body.contains(k.one('#identity')), false, 'the header is outside the scrolling body, so it stays in place')
    assert.equal(body.contains(k.one('#name')), true, 'the form is inside it')

    const title = k.all('[role="dialog"] h2').find((el) => el.textContent === 'Scholar Core')
    assert.ok(title, 'the title is still there for a screen reader')
    assert.ok(title.className.includes('sr-only'), 'and is not drawn a second time')
    assert.equal(dialog.getAttribute('aria-labelledby'), title.id, 'the dialog is named by it')
    assert.ok(k.withText('Cancel form'), 'the footer is unchanged')
  })

  it('still guards closing when it has its own header', async () => {
    const { k, element, closes, askedToDiscard } = await setup({ dirty: true })
    await k.render(element({ size: 'full', header: k.h('div', null, 'Asha Mehta') })); await k.tick()
    await k.press('Escape'); await k.tick()
    assert.equal(askedToDiscard(), true)
    assert.equal(closes(), 0, 'nothing is closed until the person answers')
    await k.click(k.withText('Discard changes')!); await k.tick()
    assert.equal(closes(), 1)
  })

  it('links the description to the dialog only when there is one', async () => {
    const withText = await setup()
    assert.ok(withText.k.one('[role="dialog"]')?.getAttribute('aria-describedby'))
    await disposeAll()

    const without = await setup({ description: null })
    assert.equal(without.k.one('[role="dialog"]')?.hasAttribute('aria-describedby'), false)
  })
})
