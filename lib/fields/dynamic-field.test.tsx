import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { axeViolations } from '../agent/a11y'
import { choose, settle, textOf, typeInto } from './dom-helpers'
import { FIELD_TYPES, type AnswerField } from './types'

/**
 * ONE field, drawn by its type. Every type: the control it becomes, its label, its help and its error wired to it, the required marker, the size of what is
 * clicked, the read-only variant, and the accessibility rules a fake page can decide. And the two things the old section got wrong: a file cannot be filled, and
 * "tick any that apply" holds more than one answer.
 */

const apple = [
  { value: 'a', label: 'Apple', active: true },
  { value: 'b', label: 'Banana', active: true },
  { value: 'c', label: 'Cherry', active: true },
  { value: 'old', label: 'Old variety', active: false },
]

const field = (over: Partial<AnswerField> = {}): AnswerField => ({
  id: 1,
  label: 'Emergency contact number',
  type: 'text',
  required: false,
  help_text: null,
  options: [],
  number_min: null,
  number_max: null,
  preset: null,
  ...over,
})

interface Extra {
  value?: string | null
  error?: string | null
  readOnly?: boolean
  disabled?: boolean
  autoComplete?: string
}

/** The component in a small page that keeps the value, so a typed answer comes back down as it would in a form, and records what was sent up. */
async function mount(spec: AnswerField, extra: Extra = {}) {
  const k = await kit()
  const { DynamicField } = await import('../../components/domain/fields/dynamic-field')
  const sent: Array<string | null> = []

  function Page() {
    const [value, setValue] = k.React.useState<string | null>(extra.value ?? null)
    return k.h(DynamicField, {
      field: spec,
      value,
      error: extra.error,
      readOnly: extra.readOnly,
      disabled: extra.disabled,
      autoComplete: extra.autoComplete,
      onChange: (next: string | null) => {
        sent.push(next)
        setValue(next)
      },
    })
  }

  await k.render(k.h('div', { 'data-test-root': true }, k.h(Page)))
  await settle(k, 2)
  const root = k.one('[data-test-root]') as HTMLElement

  return { k, root, sent }
}

/** The control a visible label is tied to. */
function labelled(root: Element, text: string): HTMLElement | null {
  const label = Array.from(root.querySelectorAll('label')).find((candidate) => textOf(candidate).startsWith(text))
  const id = label?.getAttribute('for')
  return id ? (root.querySelector(`[id="${id}"]`) as HTMLElement | null) : null
}

const described = (root: Element, control: Element) =>
  (control.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => textOf(root.querySelector(`[id="${id}"]`)))

describe('DynamicField: each type becomes the right control', () => {
  afterEach(disposeAll)

  it('Short text is a one-line box tied to its label, limited to what the server keeps, and reports what is typed (nothing as null)', async () => {
    const { k, root, sent } = await mount(field())
    const box = labelled(root, 'Emergency contact number') as HTMLInputElement
    assert.equal(box.tagName, 'INPUT')
    assert.equal(box.type, 'text')
    assert.equal(box.maxLength, 191)
    assert.equal(box.getAttribute('autocomplete'), 'off')

    await typeInto(k, box, 'Ravi')
    await typeInto(k, box, '')
    assert.deepEqual(sent, ['Ravi', null])
  })

  it('Short text with a ready-made format sets the keyboard and the length', async () => {
    const pin = await mount(field({ preset: 'pincode', label: 'PIN code' }))
    const pinBox = labelled(pin.root, 'PIN code') as HTMLInputElement
    assert.equal(pinBox.inputMode, 'numeric')
    assert.equal(pinBox.maxLength, 6)
    await disposeAll()

    const pan = await mount(field({ preset: 'pan', label: 'PAN' }))
    const panBox = labelled(pan.root, 'PAN') as HTMLInputElement
    assert.equal(panBox.maxLength, 10)
    assert.equal(panBox.getAttribute('autocapitalize'), 'characters')
  })

  it('Long text is several lines, limited to what the server keeps, and spans the whole row of a form', async () => {
    const { k, root, sent } = await mount(field({ type: 'textarea', label: 'Notes' }))
    const box = labelled(root, 'Notes') as HTMLTextAreaElement
    assert.equal(box.tagName, 'TEXTAREA')
    assert.equal(box.rows, 3)
    assert.equal(box.maxLength, 4000)
    assert.ok(root.firstElementChild?.className.includes('sm:col-span-2'), 'wide')
    await typeInto(k, box, 'Line one\nLine two')
    assert.deepEqual(sent, ['Line one\nLine two'])
  })

  it('Number is a number box with the decimal keyboard and the allowed range', async () => {
    const { k, root, sent } = await mount(field({ type: 'number', label: 'Shoe size', number_min: '3', number_max: '14.5' }))
    const box = labelled(root, 'Shoe size') as HTMLInputElement
    assert.equal(box.type, 'number')
    assert.equal(box.inputMode, 'decimal')
    assert.equal(box.getAttribute('step'), 'any')
    assert.equal(box.getAttribute('min'), '3')
    assert.equal(box.getAttribute('max'), '14.5')
    await typeInto(k, box, '9.5')
    assert.deepEqual(sent, ['9.5'])
  })

  it('Number with no range has no min or max', async () => {
    const { root } = await mount(field({ type: 'number', label: 'Count' }))
    const box = labelled(root, 'Count') as HTMLInputElement
    assert.equal(box.hasAttribute('min'), false)
    assert.equal(box.hasAttribute('max'), false)
  })

  it('Phone number is a tel box that offers the phone keyboard but not the browser’s autofill, because the number is somebody else’s, unless the screen says otherwise', async () => {
    // "Emergency contact number" is a third person's number: the browser must not offer the signed-in operator's own number for it.
    const { root } = await mount(field({ type: 'phone', label: 'Mobile' }))
    const box = labelled(root, 'Mobile') as HTMLInputElement
    assert.equal(box.type, 'tel')
    assert.equal(box.inputMode, 'tel')
    assert.equal(box.getAttribute('autocomplete'), 'off')
    await disposeAll()

    const own = await mount(field({ type: 'phone', label: 'Mobile' }), { autoComplete: 'tel' })
    assert.equal((labelled(own.root, 'Mobile') as HTMLInputElement).getAttribute('autocomplete'), 'tel', 'a screen that really asks for the person’s own number can still say so')
  })

  it('Email address is an email box that offers the email keyboard but not the browser’s autofill, unless the screen says otherwise', async () => {
    const { root } = await mount(field({ type: 'email', label: 'Personal email' }))
    const box = labelled(root, 'Personal email') as HTMLInputElement
    assert.equal(box.type, 'email')
    assert.equal(box.inputMode, 'email')
    assert.equal(box.getAttribute('autocomplete'), 'off')
    assert.equal(box.getAttribute('spellcheck'), 'false')
    await disposeAll()

    const own = await mount(field({ type: 'email', label: 'Personal email' }), { autoComplete: 'email' })
    assert.equal((labelled(own.root, 'Personal email') as HTMLInputElement).getAttribute('autocomplete'), 'email')
  })

  it('Date is the house date picker, its button tied to the label, with the day written in words once chosen', async () => {
    const { root } = await mount(field({ type: 'date', label: 'Joined on' }), { value: '2026-04-01' })
    const button = labelled(root, 'Joined on') as HTMLButtonElement
    assert.equal(button.tagName, 'BUTTON')
    assert.equal(button.type, 'button', 'it must not submit the form it is in')
    assert.match(textOf(button), /April 1st, 2026/)
    await disposeAll()

    const empty = await mount(field({ type: 'date', label: 'Joined on' }))
    assert.equal(textOf(labelled(empty.root, 'Joined on')), 'Pick a day')
  })

  it('Date reports the day as the server stores it, never shifted by the time zone', async () => {
    const { k, root, sent } = await mount(field({ type: 'date', label: 'Joined on' }), { value: '2026-04-01' })
    await k.click(labelled(root, 'Joined on') as HTMLElement)
    await settle(k)
    const day = k.all('button').find((candidate) => candidate.closest('[role="grid"]') && textOf(candidate) === '15')
    assert.ok(day, 'the calendar is open')
    await k.click(day)
    await settle(k)
    assert.deepEqual(sent, ['2026-04-15'])
  })

  it('Pick one is a native list of the choices still offered, with a first line that is not an answer', async () => {
    const { k, root, sent } = await mount(field({ type: 'dropdown', label: 'Blood group', options: apple }))
    const list = labelled(root, 'Blood group') as HTMLSelectElement
    assert.equal(list.tagName, 'SELECT')
    assert.deepEqual(Array.from(list.options).map((option) => option.text), ['Choose one', 'Apple', 'Banana', 'Cherry'], 'a removed choice is not offered')
    assert.equal(list.value, '')

    await choose(k, list, 'b')
    await choose(k, list, '')
    assert.deepEqual(sent, ['b', null])
  })

  it('Pick one still shows a saved answer whose choice has since been removed, and says so', async () => {
    const { root } = await mount(field({ type: 'dropdown', label: 'Blood group', options: apple }), { value: 'old' })
    const list = labelled(root, 'Blood group') as HTMLSelectElement
    assert.equal(list.value, 'old')
    assert.equal(list.options[list.selectedIndex].text, 'Old variety (no longer offered)')
  })

  it('an old single-value checkbox field is drawn as Pick one, because that is what it holds', async () => {
    const { k, root, sent } = await mount(field({ type: 'checkbox', label: 'Shift', options: apple }))
    const list = labelled(root, 'Shift') as HTMLSelectElement
    assert.equal(list.tagName, 'SELECT')
    await choose(k, list, 'a')
    assert.deepEqual(sent, ['a'])
  })

  it('Yes / No is two radio buttons with neither chosen, so not answered is not the same as No', async () => {
    const { k, root, sent } = await mount(field({ type: 'yesno', label: 'Has a licence' }))
    const group = root.querySelector('[role="radiogroup"]') as HTMLElement
    assert.equal(group.getAttribute('aria-labelledby') !== null, true)
    assert.equal(textOf(root.querySelector(`[id="${group.getAttribute('aria-labelledby')}"]`)), 'Has a licence')
    const radios = Array.from(group.querySelectorAll('input[type="radio"]')) as HTMLInputElement[]
    assert.deepEqual(radios.map((radio) => radio.value), ['yes', 'no'])
    assert.deepEqual(radios.map((radio) => radio.checked), [false, false])
    assert.equal(new Set(radios.map((radio) => radio.name)).size, 1, 'one group, so the arrow keys move between them')
    assert.deepEqual(Array.from(group.querySelectorAll('label')).map(textOf), ['Yes', 'No'])

    await k.click(radios[0])
    await k.click(radios[1])
    assert.deepEqual(sent, ['yes', 'no'])
    assert.deepEqual((Array.from(root.querySelectorAll('input[type="radio"]')) as HTMLInputElement[]).map((radio) => radio.checked), [false, true])
  })

  it('Yes / No can be taken back to no answer when it is not required, and not when it is', async () => {
    const optional = await mount(field({ type: 'yesno', label: 'Has a licence' }), { value: 'yes' })
    const clear = optional.k.withText('Clear')
    assert.ok(clear, 'an answer can be taken back')
    await optional.k.click(clear)
    assert.deepEqual(optional.sent, [null])
    assert.equal(optional.k.withText('Clear'), null, 'nothing to clear now')
    await disposeAll()

    const needed = await mount(field({ type: 'yesno', label: 'Has a licence', required: true }), { value: 'yes' })
    assert.equal(needed.k.withText('Clear'), null)
  })

  it('Pick several is a group of tick boxes that can hold more than one answer, stored as |a|b|', async () => {
    const { k, root, sent } = await mount(field({ type: 'pickmany', label: 'Languages', options: apple }))
    const group = root.querySelector('[role="group"]') as HTMLElement
    assert.equal(textOf(root.querySelector(`[id="${group.getAttribute('aria-labelledby')}"]`)), 'Languages')
    const boxes = () => Array.from(group.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[]
    assert.equal(boxes().length, 3, 'a removed choice is not offered')
    assert.deepEqual(Array.from(group.querySelectorAll('label')).map(textOf), ['Apple', 'Banana', 'Cherry'])

    await k.click(boxes()[2])
    await k.click(boxes()[0])
    assert.deepEqual(sent, ['|c|', '|a|c|'], 'two answers, written in the order of the choices')
    assert.deepEqual(boxes().map((box) => box.checked), [true, false, true], 'both stay ticked')

    await k.click(boxes()[2])
    await k.click(boxes()[0])
    assert.deepEqual(sent.slice(2), ['|a|', null], 'unticking the last one is no answer, not an empty one')
  })

  it('Pick several starts from what is saved', async () => {
    const { root } = await mount(field({ type: 'pickmany', label: 'Languages', options: apple }), { value: '|b|c|' })
    const boxes = Array.from(root.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[]
    assert.deepEqual(boxes.map((box) => box.checked), [false, true, true])
  })

  it('an old file field is shown and never filled: there is no upload to put the file on', async () => {
    const { root } = await mount(field({ type: 'file', label: 'Photo ID' }))
    assert.equal(root.querySelectorAll('input, select, textarea, button').length, 0, 'nothing to type into or click')
    assert.equal(textOf(root), 'Photo ID Files cannot be added here yet.')
    await disposeAll()

    const kept = await mount(field({ type: 'file', label: 'Photo ID' }), { value: 'scan-0042.pdf' })
    assert.equal(textOf(kept.root), 'Photo ID scan-0042.pdf')
  })

  it('a type this version does not know is shown, not guessed at', async () => {
    const { root } = await mount(field({ type: 'hologram', label: 'Projection' }), { value: 'on' })
    assert.equal(root.querySelectorAll('input, select, textarea').length, 0)
    assert.equal(textOf(root), 'Projection on')
  })

  it('draws every type the editor can add, and nothing else is on that list', async () => {
    const drawn: string[] = []
    for (const type of FIELD_TYPES) {
      const { root } = await mount(field({ type, label: `A ${type} field`, options: apple }))
      assert.ok(root.querySelector('input, select, textarea, button'), `${type} draws a control`)
      drawn.push(type)
      await disposeAll()
    }
    assert.equal(drawn.length, 9)
    assert.ok(!drawn.includes('file') && !drawn.includes('checkbox'))
  })
})

describe('DynamicField: what every type has', () => {
  afterEach(disposeAll)

  const ALL: Array<[string, Partial<AnswerField>]> = [
    ['Short text', { type: 'text' }],
    ['Long text', { type: 'textarea' }],
    ['Number', { type: 'number' }],
    ['Phone number', { type: 'phone' }],
    ['Email address', { type: 'email' }],
    ['Pick one', { type: 'dropdown', options: apple }],
    ['Date', { type: 'date' }],
    ['Yes / No', { type: 'yesno' }],
    ['Pick several', { type: 'pickmany', options: apple }],
  ]

  /** The element that carries the description: the control itself, or the group that names it. */
  const carrier = (root: Element) => root.querySelector('[aria-describedby]') as HTMLElement | null

  for (const [name, over] of ALL) {
    it(`${name}: the help text is read with the control`, async () => {
      const { root } = await mount(field({ ...over, label: 'The label', help_text: 'Say it in one line.' }))
      const holder = carrier(root)
      assert.ok(holder, 'something carries aria-describedby')
      assert.ok(described(root, holder).includes('Say it in one line.'))
    })

    it(`${name}: the error is read with the control, and the control is marked invalid`, async () => {
      const { root } = await mount(field({ ...over, label: 'The label', help_text: 'A hint.' }), { error: 'That is not right.' })
      const holder = carrier(root) as HTMLElement
      assert.deepEqual(described(root, holder), ['A hint.', 'That is not right.'], 'the hint first, then the error')
      const invalid = Array.from(root.querySelectorAll('[aria-invalid="true"]'))
      // The date picker is a button, and ARIA has no invalid state for a button: its error is in the description (checked above) and the red text.
      if (name !== 'Date') assert.ok(invalid.length > 0, 'something is marked invalid')
      else assert.equal(invalid.length, 0)
      for (const control of Array.from(root.querySelectorAll('input, select, textarea'))) {
        // A radio button is invalid through the group that holds it; every other control says so itself.
        const own = control.getAttribute('type') === 'radio' ? control.closest('[role="radiogroup"]') : control
        assert.equal(own?.getAttribute('aria-invalid'), 'true', `${control.tagName} ${control.getAttribute('type')}`)
      }
    })

    it(`${name}: nothing is marked invalid or described when there is nothing to say`, async () => {
      const { root } = await mount(field({ ...over, label: 'The label' }))
      assert.equal(root.querySelector('[aria-invalid]'), null)
      assert.equal(root.querySelector('[aria-describedby]'), null)
    })

    it(`${name}: a required field says so to a screen reader and the star is only for the eyes`, async () => {
      const { root } = await mount(field({ ...over, label: 'The label', required: true }))
      const star = Array.from(root.querySelectorAll('[aria-hidden="true"]')).find((candidate) => textOf(candidate) === '*')
      assert.ok(star, 'a star')
      const group = root.querySelector('[role="radiogroup"]')
      const control = root.querySelector('input[aria-required="true"], select[aria-required="true"], textarea[aria-required="true"], [role="radiogroup"][aria-required="true"]')
      const pickMany = name === 'Pick several' && /\(required\)/.test(textOf(root))
      const date = name === 'Date' && root.querySelector('[role="group"]')?.getAttribute('aria-label') === 'The label, required'
      assert.ok(control || pickMany || date || group?.getAttribute('aria-required') === 'true', 'aria-required, or the words for a group')
    })

    it(`${name}: is switched off when told to`, async () => {
      const { root } = await mount(field({ ...over, label: 'The label' }), { disabled: true })
      const controls = Array.from(root.querySelectorAll('input, select, textarea, button')) as HTMLInputElement[]
      assert.ok(controls.length > 0)
      for (const control of controls) assert.equal(control.disabled, true, `${control.tagName} ${control.type}`)
    })
  }

  it('every control a person clicks or taps is at least 24 pixels: the house sizes, not the small ones', async () => {
    const yes = await mount(field({ type: 'yesno' }))
    for (const radio of Array.from(yes.root.querySelectorAll('input[type="radio"]'))) assert.ok(radio.className.includes('size-6'), radio.className)
    await disposeAll()

    const many = await mount(field({ type: 'pickmany', options: apple }))
    for (const box of Array.from(many.root.querySelectorAll('input[type="checkbox"]'))) assert.ok(box.className.includes('size-6'), box.className)
    for (const label of Array.from(many.root.querySelectorAll('label'))) assert.ok(label.className.includes('min-h-8'), 'the whole row is the target')
    await disposeAll()

    for (const type of ['text', 'number', 'phone', 'email'] as const) {
      const one = await mount(field({ type }))
      assert.ok((one.root.querySelector('input') as HTMLInputElement).className.includes('h-8'), type)
      await disposeAll()
    }
    const list = await mount(field({ type: 'dropdown', options: apple }))
    assert.ok((list.root.querySelector('select') as HTMLSelectElement).className.includes('h-8'))
  })

  it('has no uppercase tracked label, no gradient, no emoji and no transition on everything', async () => {
    for (const [, over] of ALL) {
      const { root } = await mount(field({ ...over, label: 'The label', help_text: 'Help.' }), { error: 'Wrong.' })
      const html = root.innerHTML
      assert.ok(!/uppercase|tracking-/.test(html), 'uppercase or tracking')
      assert.ok(!/gradient/.test(html), 'gradient')
      assert.ok(!/\p{Extended_Pictographic}/u.test(textOf(root)), 'emoji')
      await disposeAll()
    }
  })
})

describe('DynamicField: the read-only variant', () => {
  afterEach(disposeAll)

  const SHOWN: Array<[string, Partial<AnswerField>, string | null, string]> = [
    ['text', { type: 'text' }, 'Ravi', 'Ravi'],
    ['long text', { type: 'textarea' }, 'Line one\nLine two', 'Line one Line two'],
    ['number', { type: 'number' }, '42', '42'],
    ['date', { type: 'date' }, '2026-04-01', '1 Apr 2026'],
    ['yes', { type: 'yesno' }, 'yes', 'Yes'],
    ['no', { type: 'yesno' }, 'no', 'No'],
    ['pick one', { type: 'dropdown', options: apple }, 'b', 'Banana'],
    ['pick several', { type: 'pickmany', options: apple }, '|c|a|', 'Cherry, Apple'],
    ['phone', { type: 'phone' }, '+91 98765 43210', '+91 98765 43210'],
    ['email', { type: 'email' }, 'a@b.co', 'a@b.co'],
    ['nothing answered', { type: 'text' }, null, 'Not set'],
  ]

  for (const [name, over, value, expected] of SHOWN) {
    it(`shows ${name} as text with its label, and no control`, async () => {
      const { root } = await mount(field({ ...over, label: 'The label' }), { value, readOnly: true })
      assert.equal(root.querySelectorAll('input, select, textarea, button').length, 0)
      assert.equal(textOf(root), `The label ${expected}`)
    })
  }

  it('shows an answer hidden from this person as Hidden, and never the answer', async () => {
    const { root } = await mount(field({ type: 'text', label: 'Salary band', masked: true }), { value: 'SECRET-9' })
    assert.equal(textOf(root), 'Salary band Hidden')
    assert.ok(!root.innerHTML.includes('SECRET-9'))
    assert.equal(root.querySelectorAll('input, select, textarea, button').length, 0)
  })

  it('is what a field this person may not change turns into, even when the screen did not ask', async () => {
    const { root } = await mount(field({ type: 'phone', label: 'Mobile', editable: false }), { value: '12345678' })
    assert.equal(textOf(root), 'Mobile 12345678')
  })

  it('keeps the help text under the answer', async () => {
    const { root } = await mount(field({ type: 'text', label: 'The label', help_text: 'Some help.' }), { value: 'x', readOnly: true })
    assert.equal(textOf(root), 'The label x Some help.')
  })

  it('names its group by the label, so a screen reader reads the label before the answer', async () => {
    const { root } = await mount(field({ type: 'text', label: 'The label' }), { value: 'x', readOnly: true })
    const group = root.querySelector('[role="group"]') as HTMLElement
    assert.equal(textOf(root.querySelector(`[id="${group.getAttribute('aria-labelledby')}"]`)), 'The label')
  })
})

describe('DynamicField: accessibility', () => {
  afterEach(disposeAll)

  const ALL: Array<[string, Partial<AnswerField>]> = [
    ['Short text', { type: 'text' }],
    ['Short text, PIN code', { type: 'text', preset: 'pincode' }],
    ['Long text', { type: 'textarea' }],
    ['Number', { type: 'number', number_min: '1', number_max: '9' }],
    ['Phone number', { type: 'phone' }],
    ['Email address', { type: 'email' }],
    ['Pick one', { type: 'dropdown', options: apple }],
    ['old checkbox', { type: 'checkbox', options: apple }],
    ['Date', { type: 'date' }],
    ['Yes / No', { type: 'yesno' }],
    ['Pick several', { type: 'pickmany', options: apple }],
    ['file', { type: 'file' }],
  ]

  for (const [name, over] of ALL) {
    for (const state of ['plain', 'required with help', 'with an error'] as const) {
      it(`has no accessibility violations: ${name}, ${state}`, async () => {
        const spec = field({ ...over, label: 'The label', ...(state === 'required with help' ? { required: true, help_text: 'Some help.' } : {}) })
        const { root } = await mount(spec, state === 'with an error' ? { error: 'That is not right.' } : {})
        assert.deepEqual(await axeViolations(root), [])
      })
    }
  }

  it('has no accessibility violations when read-only or hidden from the person', async () => {
    const shown = await mount(field({ type: 'pickmany', options: apple, help_text: 'Help.' }), { value: '|a|', readOnly: true })
    assert.deepEqual(await axeViolations(shown.root), [])
    await disposeAll()
    const hidden = await mount(field({ type: 'text', masked: true }), {})
    assert.deepEqual(await axeViolations(hidden.root), [])
  })

  it('has no accessibility violations with several fields on one page', async () => {
    const k = await kit()
    const { DynamicField } = await import('../../components/domain/fields/dynamic-field')
    await k.render(
      k.h('div', { 'data-test-root': true }, ...ALL.map(([name, over], index) => k.h(DynamicField, { key: name, field: field({ ...over, id: index + 1, label: `Field ${name}` }), value: null, onChange: () => {} }))),
    )
    await settle(k, 2)
    assert.deepEqual(await axeViolations(k.one('[data-test-root]') as HTMLElement), [])
    const ids = Array.from((k.one('[data-test-root]') as HTMLElement).querySelectorAll('[id]')).map((element) => element.id)
    assert.equal(new Set(ids).size, ids.length, 'no two controls share an id')
  })
})
