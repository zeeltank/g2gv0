import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { failure } from './my-talent-kit'
import { PLACEHOLDER_KEYS, SINGLE, TEACHER, VISITING, helpers, letterOf, openPanel, type PanelScreen } from './offer-templates-kit'

/**
 * The side sheet where a letter is written: the form, the toolbar, "Insert a detail", the live preview, saving, archiving and closing. The REAL panel, sheet, selector,
 * confirm dialogs, hooks, service and API client in a fake browser; only `fetch` is a stand-in, answering in the contract's shapes.
 */

let active: PanelScreen | null = null
const releases: Array<() => void> = []

afterEach(async () => {
  for (const release of releases.splice(0)) release()
  active?.screen.restore()
  active = null
  await disposeAll()
})

function hold() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  releases.push(release)
  return { promise, release }
}

const LIST = '/talent/admin/offer-templates'
const PREVIEW_WAIT = 520 // the preview waits 400 ms for the text to sit still, then asks

type Opened = Awaited<ReturnType<typeof launch>>

async function launch(options: Parameters<typeof openPanel>[0] = {}) {
  active = await openPanel(options)
  return { ...active, ui: await helpers(active) }
}

/** Opens the sheet for a new template. */
async function openNew(options: Parameters<typeof openPanel>[0] = {}) {
  const opened = await launch(options)
  await opened.ui.press('New template', 80)
  return opened
}

/** Opens the sheet for an existing template, from its title in the list. */
async function openExisting(title: string, options: Parameters<typeof openPanel>[0] = {}) {
  const opened = await launch(options)
  const row = opened.k.all('tbody button').find((candidate) => opened.ui.textOf(candidate) === title)
  assert.ok(row, `"${title}" is in the list`)
  await opened.k.click(row)
  await opened.k.tick(100)
  return opened
}

const previews = (opened: Opened) => opened.ui.calls('POST', `${LIST}/preview`)
const writes = (opened: Opened) => opened.screen.calls.filter((call) => call.method !== 'GET' && !call.path.endsWith('/preview'))

async function chooseDetail(opened: Opened, label: string) {
  const { k, ui } = opened
  const trigger = k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === 'Insert a detail')
  assert.ok(trigger, 'the selector is drawn')
  await k.click(trigger)
  await k.tick(20)
  const option = k.all('[role="option"]').find((candidate) => ui.textOf(candidate) === label)
  assert.ok(option, `"${label}" is offered`)
  await k.act(async () => {
    option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true }))
  })
  await k.tick(220) // the closed list stays in the page for 150 ms (its exit animation)
}

const inDialog = (opened: Opened, label: string) => opened.k.all('[role="alertdialog"] button').find((candidate) => opened.ui.textOf(candidate) === label)
const describedBy = (opened: Opened, element: Element) =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => opened.k.one(`[id="${id}"]`))
    .filter((found): found is HTMLElement => found !== null)

describe('opening the sheet', () => {
  it('New template: an empty form with labelled fields, the one-line help, the six tools, and no letter to fetch', async () => {
    const opened = await openNew()
    const { ui, k, screen } = opened

    assert.ok(ui.sheet(), 'the side sheet is open')
    assert.match(ui.text(), /New template/)
    assert.match(
      ui.text(),
      /Write the letter as you would write an email\. A detail in curly brackets, like \{candidate_name\}, is filled in for each person\./,
    )

    for (const name of ['Title', 'Letter text', 'Insert a detail']) {
      const label = k.all('label').find((candidate) => ui.textOf(candidate) === name) as HTMLLabelElement | undefined
      assert.ok(label, `a visible label "${name}"`)
      assert.ok(k.one(`[id="${label.htmlFor}"]`), `"${name}" points at an element that exists`)
    }
    assert.equal(ui.title().value, '')
    assert.equal(ui.letter().value, '')
    assert.doesNotMatch(ui.letter().className, /font-mono/, 'a normal reading face, not code')

    const toolbar = k.one('[role="toolbar"]')
    assert.ok(toolbar)
    assert.equal(toolbar.getAttribute('aria-label'), 'Format the letter text')
    assert.deepEqual(Array.from(toolbar.querySelectorAll('button')).map((tool) => ui.textOf(tool)), ['Bold', 'Italic', 'Heading', 'Bullet list', 'Numbered list', 'Divider'])
    for (const tool of Array.from(toolbar.querySelectorAll('button'))) {
      assert.notEqual(tool.getAttribute('tabindex'), '-1', 'reachable by keyboard')
      assert.match(tool.className, /\bh-(?:7|8|9)\b/, 'a target of at least 28 px')
    }

    assert.ok(ui.button('Save template'))
    assert.equal(ui.button('Archive template'), undefined, 'nothing to archive yet')
    assert.match(ui.text(), /Start writing and the whole letter appears here, with sample details\./)

    assert.deepEqual(
      screen.calls.map((call) => `${call.method} ${call.path.slice(call.path.indexOf(LIST))}`),
      [`GET ${LIST}`, `GET ${LIST}/placeholders`],
      'the list, and the details to insert: no letter to fetch and nothing to preview',
    )
  })

  it('an existing template: fetches that one, shows its title and text, its status and when it last changed, and offers Archive', async () => {
    const opened = await openExisting('Teacher offer letter')
    const { ui } = opened

    assert.match(ui.text(), /Edit template/)
    assert.equal(ui.title().value, TEACHER.title)
    assert.equal(ui.letter().value, TEACHER.body)
    assert.match(ui.textOf(opened.k.one('[role="dialog"]')), /Active/)
    assert.match(ui.text(), /Last changed 12 Jan 2027/)
    assert.ok(ui.button('Archive template'))
    assert.equal(ui.button('Save template')?.hasAttribute('disabled'), true, 'nothing has changed, so nothing to save')
    assert.ok(!ui.textOf(ui.sheet()).includes(String(TEACHER.id)), 'no id on the sheet')
    assert.equal(ui.calls('GET', `${LIST}/${TEACHER.id}`).length, 1)
  })

  it('shows skeletons while the template is on its way, and an error with Retry when it cannot be loaded', async () => {
    let failing = true
    const gate = hold()
    const { ui, k } = await launch({
      respond: async (call) => {
        if (call.method === 'GET' && call.path.endsWith(`${LIST}/${TEACHER.id}`)) {
          await gate.promise
          return failing ? failure(500, 'The template store is not answering.') : undefined
        }
        return undefined
      },
    })
    const row = k.all('tbody button').find((candidate) => ui.textOf(candidate) === 'Teacher offer letter')!
    await k.click(row)
    await k.tick(40)
    assert.match(ui.textOf(k.one('[aria-busy="true"]')), /Loading the template…/)
    assert.equal(ui.labelled('Title'), null, 'no form until there is something to put in it')

    gate.release()
    await k.tick(80)
    const alert = k.one('[role="alert"]')
    assert.ok(alert)
    assert.match(ui.textOf(alert), /This template could not be loaded\./)
    assert.match(ui.textOf(alert), /The template store is not answering\./)

    failing = false
    await ui.press('Retry', 100)
    assert.equal(ui.title().value, TEACHER.title, 'the retry loaded it')
    assert.equal(ui.calls('GET', `${LIST}/${TEACHER.id}`).length, 2)
  })
})

describe('the preview', () => {
  it('asks once the text has sat still, with exactly the text, and shows the whole letter ONLY in a sandboxed frame', async () => {
    const opened = await openExisting('Teacher offer letter')
    const { ui } = opened
    await opened.k.tick(PREVIEW_WAIT)

    const asked = previews(opened)
    assert.equal(asked.length, 1)
    assert.deepEqual(asked[0].body, { body: TEACHER.body }, 'the text in `body`, and nothing else')
    assert.equal(asked[0].search, '')

    const frame = ui.frame()
    assert.ok(frame, 'the letter is shown')
    assert.equal(opened.k.all('iframe').length, 1)
    assert.ok(frame.hasAttribute('sandbox'))
    assert.equal(frame.getAttribute('sandbox'), '', 'an empty sandbox: no scripts, no forms, no navigation, no same-origin')
    assert.equal(frame.getAttribute('srcdoc'), letterOf(TEACHER.body), 'the document the server sent, as the frame\'s own document')
    assert.ok((frame.getAttribute('title') ?? '').trim().length > 0, 'the frame has a title')
    assert.equal(frame.getAttribute('src'), null, 'it is not pointed at an address')
  })

  it('never puts what the server sent into the page itself, whatever it contains', async () => {
    const hostile = '<!doctype html><html><body><script>window.__pwned = 1</script><img src="x" onerror="window.__pwned = 1"><b id="from-the-letter">Hello</b></body></html>'
    const opened = await openExisting('Teacher offer letter', {
      respond: (call) => (call.method === 'POST' && call.path.endsWith('/preview') ? { __status: 200, status: 1, message: 'ok', data: { html: hostile, unknown_placeholders: [] } } : undefined),
    })
    await opened.k.tick(PREVIEW_WAIT)

    assert.equal(opened.ui.frame()?.getAttribute('srcdoc'), hostile)
    assert.equal(opened.k.one('#from-the-letter'), null, 'its markup is not in this page')
    assert.equal(opened.k.all('img').length, 0)
    assert.equal(opened.k.all('script').length, 0)
    assert.equal((opened.k.w as unknown as { __pwned?: number }).__pwned, undefined)
  })

  it('waits for a pause in typing: three quick edits are one request, for the last text', async () => {
    const opened = await openExisting('Teacher offer letter')
    await opened.k.tick(PREVIEW_WAIT)
    const before = previews(opened).length

    await opened.ui.type(opened.ui.letter(), 'Dear')
    await opened.k.tick(100)
    await opened.ui.type(opened.ui.letter(), 'Dear Asha')
    await opened.k.tick(100)
    await opened.ui.type(opened.ui.letter(), 'Dear Asha,')
    assert.equal(previews(opened).length, before, 'nothing is asked while the text is still changing')
    await opened.k.tick(PREVIEW_WAIT)

    const asked = previews(opened)
    assert.equal(asked.length, before + 1)
    assert.deepEqual(asked[asked.length - 1].body, { body: 'Dear Asha,' })
    assert.equal(opened.ui.frame()?.getAttribute('srcdoc'), letterOf('Dear Asha,'))
  })

  it('keeps the last letter on show and says it is updating while a newer one is on its way', async () => {
    const gate = hold()
    let second = false
    const opened = await openExisting('Teacher offer letter', {
      respond: async (call) => {
        if (call.method === 'POST' && call.path.endsWith('/preview')) {
          if (second) await gate.promise
          second = true
        }
        return undefined
      },
    })
    await opened.k.tick(PREVIEW_WAIT)
    const first = opened.ui.frame()?.getAttribute('srcdoc')
    assert.equal(first, letterOf(TEACHER.body))

    await opened.ui.type(opened.ui.letter(), 'A new first line')
    await opened.k.tick(PREVIEW_WAIT)
    assert.match(opened.ui.text(), /Updating the preview…/)
    assert.equal(opened.ui.frame()?.getAttribute('srcdoc'), first, 'the earlier letter is still there, not a blank')

    gate.release()
    await opened.k.tick(60)
    assert.doesNotMatch(opened.ui.text(), /Updating the preview…/)
    assert.equal(opened.ui.frame()?.getAttribute('srcdoc'), letterOf('A new first line'))
  })

  it('lists the details it does not know, as plain text under the preview, and says to change or remove them', async () => {
    const opened = await openNew()
    await opened.ui.type(opened.ui.letter(), 'Dear {candidate_name}, {nope} and {foo_bar}')
    await opened.k.tick(PREVIEW_WAIT)

    const items = opened.k.all('ul li').map((item) => opened.ui.textOf(item))
    assert.deepEqual(items, ['{nope}', '{foo_bar}'])
    assert.match(opened.ui.text(), /These details are not ones the letter knows\. Change or remove them before you save:/)
    assert.equal(opened.ui.frame()?.contains(opened.k.one('ul')), false, 'the list is in the page, not inside the frame')
  })

  it('says it in the singular for one unknown detail, and shows no warning at all when every detail is known', async () => {
    const opened = await openNew()
    await opened.ui.type(opened.ui.letter(), 'Hello {one_only}')
    await opened.k.tick(PREVIEW_WAIT)
    assert.match(opened.ui.text(), /This detail is not one the letter knows\. Change it or remove it before you save:/)

    await opened.ui.type(opened.ui.letter(), 'Hello {candidate_name}')
    await opened.k.tick(PREVIEW_WAIT)
    assert.doesNotMatch(opened.ui.text(), /not one the letter knows|not ones the letter knows/)
    assert.equal(opened.k.all('ul li').length, 0)
  })

  it('accepts an unknown detail the server sent with its brackets as well as without', async () => {
    const opened = await openNew({
      respond: (call) => (call.method === 'POST' && call.path.endsWith('/preview') ? { __status: 200, status: 1, message: 'ok', data: { html: '<p>x</p>', unknown_placeholders: ['{a}', 'b'] } } : undefined),
    })
    await opened.ui.type(opened.ui.letter(), 'x')
    await opened.k.tick(PREVIEW_WAIT)
    assert.deepEqual(opened.k.all('ul li').map((item) => opened.ui.textOf(item)), ['{a}', '{b}'])
  })

  it('says when the preview cannot be made, offers Retry, and asks again when it is pressed', async () => {
    let failing = true
    const opened = await openNew({
      respond: (call) => (failing && call.method === 'POST' && call.path.endsWith('/preview') ? failure(500, 'The letter engine is down.') : undefined),
    })
    await opened.ui.type(opened.ui.letter(), 'Dear Asha')
    await opened.k.tick(PREVIEW_WAIT)
    const alert = opened.k.all('[role="alert"]').find((candidate) => /letter engine/.test(candidate.textContent ?? ''))
    assert.ok(alert, 'the failure is said in words')
    assert.equal(opened.ui.frame(), null)

    failing = false
    await opened.ui.press('Retry', 80)
    assert.equal(previews(opened).length, 2)
    assert.equal(opened.ui.frame()?.getAttribute('srcdoc'), letterOf('Dear Asha'))
  })

  it('for someone who may only read: says the preview is for an administrator or HR, and stops asking while they type', async () => {
    const opened = await openExisting('Teacher offer letter', { canWrite: false })
    await opened.k.tick(PREVIEW_WAIT)
    assert.match(opened.ui.text(), /The preview is only available to an administrator or HR\./)
    assert.equal(previews(opened).length, 1)
    assert.equal(opened.ui.letter().value, TEACHER.body, 'the letter text can still be read')

    await opened.ui.type(opened.ui.letter(), 'More words')
    await opened.k.tick(PREVIEW_WAIT)
    assert.equal(previews(opened).length, 1, 'it would only be refused again')
    assert.ok(opened.ui.button('Retry'))
  })

  it('asks for nothing while the text is empty', async () => {
    const opened = await openNew()
    await opened.ui.type(opened.ui.letter(), '   \n  ')
    await opened.k.tick(PREVIEW_WAIT)
    assert.equal(previews(opened).length, 0)
    assert.match(opened.ui.text(), /Start writing and the whole letter appears here/)
  })
})

describe('the toolbar', () => {
  async function typed(text: string) {
    const opened = await openNew()
    await opened.ui.type(opened.ui.letter(), text)
    return opened
  }
  const box = (opened: Opened) => opened.ui.letter()
  const caret = (opened: Opened) => [box(opened).selectionStart, box(opened).selectionEnd]

  it('Bold wraps the selected words and keeps them selected', async () => {
    const opened = await typed('Dear Asha, welcome')
    opened.ui.select(5, 9)
    await opened.ui.press('Bold', 10)
    assert.equal(box(opened).value, 'Dear **Asha**, welcome')
    assert.deepEqual(caret(opened), [7, 11])
    await opened.ui.press('Bold', 10)
    assert.equal(box(opened).value, 'Dear Asha, welcome', 'pressed again, it takes the marks off')
  })

  it('Bold with nothing selected writes the marks around a word to type over', async () => {
    const opened = await typed('Dear ')
    opened.ui.select(5)
    await opened.ui.press('Bold', 10)
    assert.equal(box(opened).value, 'Dear **bold text**')
    assert.deepEqual(caret(opened), [7, 16])
  })

  it('Italic wraps the selection in underscores', async () => {
    const opened = await typed('a word here')
    opened.ui.select(2, 6)
    await opened.ui.press('Italic', 10)
    assert.equal(box(opened).value, 'a _word_ here')
  })

  it('Heading marks the line, makes it smaller when pressed again, and takes the mark off the third time', async () => {
    const opened = await typed('Offer of employment')
    opened.ui.select(3)
    await opened.ui.press('Heading', 10)
    assert.equal(box(opened).value, '# Offer of employment')
    assert.deepEqual(caret(opened), [5, 5], 'the cursor stays where it was in the words')
    await opened.ui.press('Heading', 10)
    assert.equal(box(opened).value, '## Offer of employment')
    await opened.ui.press('Heading', 10)
    assert.equal(box(opened).value, 'Offer of employment')
  })

  it('Bullet list and Numbered list mark every selected line, and undo themselves when pressed again', async () => {
    const opened = await typed('tea\ncoffee')
    opened.ui.select(0, 10)
    await opened.ui.press('Bullet list', 10)
    assert.equal(box(opened).value, '- tea\n- coffee')
    assert.deepEqual(caret(opened), [0, 14], 'the whole list stays selected')
    await opened.ui.press('Bullet list', 10)
    assert.equal(box(opened).value, 'tea\ncoffee')
    await opened.ui.press('Numbered list', 10)
    assert.equal(box(opened).value, '1. tea\n2. coffee')
    await opened.ui.press('Numbered list', 10)
    assert.equal(box(opened).value, 'tea\ncoffee')
  })

  it('Divider adds a line of three dashes after the current line and leaves the cursor below it', async () => {
    const opened = await typed('Hello')
    opened.ui.select(5)
    await opened.ui.press('Divider', 10)
    assert.equal(box(opened).value, 'Hello\n\n---\n\n')
    assert.deepEqual(caret(opened), [12, 12])
  })

  it('works on what is in the box now, not on an earlier version of it', async () => {
    const opened = await typed('first')
    await opened.ui.type(box(opened), 'second words')
    opened.ui.select(0, 6)
    await opened.ui.press('Bold', 10)
    assert.equal(box(opened).value, '**second** words')
  })

  it('what the toolbar writes is what is sent: the saved text is the formatted text', async () => {
    const opened = await typed('Dear Asha')
    await opened.ui.type(opened.ui.title(), 'Greeting')
    opened.ui.select(0, 9)
    await opened.ui.press('Bold', 10)
    await opened.ui.press('Save template', 100)
    const sent = opened.ui.calls('POST', LIST)
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].body, { title: 'Greeting', body: '**Dear Asha**' })
  })

  it('feeds the preview: the formatted text is what is previewed', async () => {
    const opened = await typed('Dear Asha')
    opened.ui.select(0, 9)
    await opened.ui.press('Bold', 10)
    await opened.k.tick(PREVIEW_WAIT)
    const asked = previews(opened)
    assert.deepEqual(asked[asked.length - 1].body, { body: '**Dear Asha**' })
  })
})

describe('Insert a detail', () => {
  it('offers the details the server listed, by their names, and asks for them once', async () => {
    const opened = await openNew()
    const trigger = opened.k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === 'Insert a detail')!
    await opened.k.click(trigger)
    await opened.k.tick(20)
    const offered = opened.k.all('[role="option"]').map((option) => opened.ui.textOf(option))
    assert.deepEqual(offered, PLACEHOLDER_KEYS.map(([, label]) => label))
    assert.equal(opened.ui.calls('GET', `${LIST}/placeholders`).length, 1)
  })

  it('puts the {token} at the cursor, and leaves the cursor just after it', async () => {
    const opened = await openNew()
    await opened.ui.type(opened.ui.letter(), 'Dear , welcome')
    opened.ui.select(5)
    await chooseDetail(opened, 'Candidate name')
    assert.equal(opened.ui.letter().value, 'Dear {candidate_name}, welcome')
    assert.equal(opened.ui.letter().selectionStart, 5 + '{candidate_name}'.length)
    assert.equal(opened.ui.letter().selectionEnd, 5 + '{candidate_name}'.length)
  })

  it('writes over a selection, as typing would, and works at the start and the end', async () => {
    const opened = await openNew()
    await opened.ui.type(opened.ui.letter(), 'the role here')
    opened.ui.select(4, 8)
    await chooseDetail(opened, 'Position')
    assert.equal(opened.ui.letter().value, 'the {position} here')
    opened.ui.select(0)
    await chooseDetail(opened, 'Today')
    assert.equal(opened.ui.letter().value, '{today}the {position} here')
    const end = opened.ui.letter().value.length
    opened.ui.select(end)
    await chooseDetail(opened, 'Reference')
    assert.equal(opened.ui.letter().value, '{today}the {position} here{reference}')
  })

  it('the selector goes back to its prompt, so the same detail can be inserted twice', async () => {
    const opened = await openNew()
    await opened.ui.type(opened.ui.letter(), 'x')
    opened.ui.select(1)
    await chooseDetail(opened, 'Salary')
    await chooseDetail(opened, 'Salary')
    assert.equal(opened.ui.letter().value, 'x{salary}{salary}')
    const trigger = opened.k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === 'Insert a detail')!
    assert.match(opened.ui.textOf(trigger), /Choose a detail/)
  })

  it('what is inserted reaches the preview', async () => {
    const opened = await openNew()
    await opened.ui.type(opened.ui.letter(), 'Dear ')
    opened.ui.select(5)
    await chooseDetail(opened, 'Candidate name')
    await opened.k.tick(PREVIEW_WAIT)
    const asked = previews(opened)
    assert.deepEqual(asked[asked.length - 1].body, { body: 'Dear {candidate_name}' })
  })

  it('says when the list of details cannot be loaded, disables the selector, and Retry brings it back', async () => {
    let failing = true
    const opened = await openNew({
      respond: (call) => (failing && call.method === 'GET' && call.path.endsWith('/placeholders') ? failure(500, 'The details list is unavailable.') : undefined),
    })
    const alert = opened.k.all('[role="alert"]').find((candidate) => /details list is unavailable/.test(candidate.textContent ?? ''))
    assert.ok(alert)
    const trigger = opened.k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === 'Insert a detail')!
    assert.equal(trigger.hasAttribute('disabled'), true)

    failing = false
    await opened.ui.press('Retry', 80)
    assert.equal(opened.ui.calls('GET', `${LIST}/placeholders`).length, 2)
    assert.equal(trigger.hasAttribute('disabled'), false)
  })
})

describe('saving a new template', () => {
  it('says what is missing beside the field it is about, and sends nothing', async () => {
    const opened = await openNew()
    await opened.ui.press('Save template')
    assert.equal(writes(opened).length, 0)

    const title = opened.ui.title()
    const letter = opened.ui.letter()
    assert.equal(title.getAttribute('aria-invalid'), 'true')
    assert.equal(letter.getAttribute('aria-invalid'), 'true')
    assert.match(describedBy(opened, title).map((element) => opened.ui.textOf(element)).join(' '), /Give the template a title\./)
    assert.match(describedBy(opened, letter).map((element) => opened.ui.textOf(element)).join(' '), /Write the letter text\./)

    await opened.ui.type(title, 'Probation letter')
    assert.equal(title.getAttribute('aria-invalid'), null, 'typing in a field clears what was said about it')
    assert.doesNotMatch(opened.ui.text(), /Give the template a title\./)
    assert.match(opened.ui.text(), /Write the letter text\./)
  })

  it('sends the trimmed title in `title` and the text in `body`, then says Saved., shows it in the list, and keeps the sheet', async () => {
    const opened = await openNew()
    await opened.ui.type(opened.ui.title(), '  Probation letter  ')
    await opened.ui.type(opened.ui.letter(), 'Dear {candidate_name},\n\nWelcome.')
    await opened.ui.press('Save template', 120)

    const sent = opened.ui.calls('POST', LIST)
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].body, { title: 'Probation letter', body: 'Dear {candidate_name},\n\nWelcome.' })
    assert.equal(sent[0].search, '')
    assert.equal(opened.ui.calls('PUT', '').length, 0)

    assert.ok(opened.ui.sheet(), 'the sheet stays open')
    assert.ok(opened.k.one('[role="status"]'))
    assert.match(opened.ui.textOf(opened.ui.sheet()), /Saved\./)
    assert.equal(opened.ui.title().value, 'Probation letter')
    assert.ok(opened.ui.button('Archive template'), 'it exists now, so it can be archived')
    assert.equal(opened.ui.calls('GET', LIST).length, 2, 'the list behind it was asked for again')
    assert.match(opened.ui.text(), /Saved “Probation letter”\./)
    assert.ok(opened.k.all('tbody button').some((row) => opened.ui.textOf(row) === 'Probation letter'), 'and the new template is in it')
  })

  it('a second Save is an update of the one just made, never a second template', async () => {
    const opened = await openNew()
    await opened.ui.type(opened.ui.title(), 'Probation letter')
    await opened.ui.type(opened.ui.letter(), 'First version')
    await opened.ui.press('Save template', 100)
    assert.equal(opened.ui.button('Save template')?.hasAttribute('disabled'), true, 'nothing changed since')

    await opened.ui.type(opened.ui.letter(), 'Second version')
    assert.doesNotMatch(opened.ui.textOf(opened.ui.sheet()), /Saved\./, 'the note goes once there is something new to save')
    await opened.ui.press('Save template', 100)

    assert.equal(opened.ui.calls('POST', LIST).length, 1, 'one create')
    const updates = opened.screen.calls.filter((call) => call.method === 'PUT')
    assert.equal(updates.length, 1)
    assert.ok(updates[0].path.endsWith(`${LIST}/${opened.backend.state.records[opened.backend.state.records.length - 1].id}`))
    assert.deepEqual(updates[0].body, { title: 'Probation letter', body: 'Second version' })
  })

  it('shows a title that is taken beside Title, keeps the sheet and what was typed, and says nothing was saved', async () => {
    const opened = await openNew()
    await opened.ui.type(opened.ui.title(), 'teacher OFFER letter')
    await opened.ui.type(opened.ui.letter(), 'Dear {candidate_name}')
    await opened.ui.press('Save template', 100)

    const title = opened.ui.title()
    assert.equal(title.getAttribute('aria-invalid'), 'true')
    const beside = describedBy(opened, title)
    assert.match(beside.map((element) => opened.ui.textOf(element)).join(' '), /Another template already has that title\./)
    assert.ok(beside.every((element) => element.parentElement === title.parentElement), 'in the same field as the title')
    assert.equal(opened.ui.letter().getAttribute('aria-invalid'), null, 'the letter text is not blamed')
    assert.ok(opened.ui.sheet())
    assert.equal(title.value, 'teacher OFFER letter')
    assert.equal(opened.ui.letter().value, 'Dear {candidate_name}')
    assert.doesNotMatch(opened.ui.textOf(opened.ui.sheet()), /Saved\./)
    assert.equal(opened.ui.calls('GET', LIST).length, 1, 'no refresh of a list that did not change')

    await opened.ui.type(title, 'Teacher letter, probation')
    await opened.ui.press('Save template', 100)
    assert.match(opened.ui.textOf(opened.ui.sheet()), /Saved\./, 'a new title goes through')
  })

  it('shows an unknown detail beside Letter text, with the words the server used', async () => {
    const opened = await openNew()
    await opened.ui.type(opened.ui.title(), 'Fresh title')
    await opened.ui.type(opened.ui.letter(), 'Dear {candidate_name} {nope}')
    await opened.ui.press('Save template', 100)

    const letter = opened.ui.letter()
    assert.equal(letter.getAttribute('aria-invalid'), 'true')
    const beside = describedBy(opened, letter).map((element) => opened.ui.textOf(element)).join(' ')
    assert.match(beside, /These details are not known: \{nope\}\./)
    assert.equal(opened.ui.title().getAttribute('aria-invalid'), null)
    assert.ok(opened.ui.sheet())
    assert.equal(letter.value, 'Dear {candidate_name} {nope}')
  })

  it('a server fault is said in the sheet, keeps everything typed, and Save can be pressed again', async () => {
    let failing = true
    const opened = await openNew({
      respond: (call) => (failing && call.method === 'POST' && call.path.endsWith(LIST) ? failure(500, 'The database is busy.') : undefined),
    })
    await opened.ui.type(opened.ui.title(), 'Probation letter')
    await opened.ui.type(opened.ui.letter(), 'Welcome')
    await opened.ui.press('Save template', 100)

    const alert = opened.ui.sheet()?.querySelector('[role="alert"]')
    assert.ok(alert)
    assert.match(opened.ui.textOf(alert), /The database is busy\./)
    assert.equal(opened.ui.title().value, 'Probation letter')
    assert.doesNotMatch(opened.ui.textOf(opened.ui.sheet()), /Saved\./)

    failing = false
    await opened.ui.press('Save template', 100)
    assert.equal(opened.ui.calls('POST', LIST).length, 2)
    assert.match(opened.ui.textOf(opened.ui.sheet()), /Saved\./)
    assert.equal(opened.ui.sheet()?.querySelector('[role="alert"]'), null, 'the old failure is gone')
  })

  it('cannot be pressed twice while it is being saved, and the boxes cannot be typed into until it is done', async () => {
    const gate = hold()
    const opened = await openNew({
      respond: async (call) => {
        if (call.method === 'POST' && call.path.endsWith(LIST)) await gate.promise
        return undefined
      },
    })
    await opened.ui.type(opened.ui.title(), 'Probation letter')
    await opened.ui.type(opened.ui.letter(), 'Welcome')
    await opened.k.click(opened.ui.button('Save template')!)
    await opened.k.tick(20)

    const saving = opened.ui.button('Saving…')
    assert.ok(saving, 'the button says so')
    assert.equal(saving.hasAttribute('disabled'), true)
    assert.equal(opened.ui.letter().hasAttribute('readonly'), true)
    assert.equal(opened.ui.title().hasAttribute('readonly'), true)
    await opened.k.click(saving)
    gate.release()
    await opened.k.tick(100)
    assert.equal(opened.ui.calls('POST', LIST).length, 1)
  })
})

describe('saving an existing template', () => {
  it('is a PUT to that template with the title in `title` and the text in `body`, and only once something has changed', async () => {
    const opened = await openExisting('Teacher offer letter')
    assert.equal(opened.ui.button('Save template')?.hasAttribute('disabled'), true)

    await opened.ui.type(opened.ui.title(), 'Teacher letter 2027')
    assert.equal(opened.ui.button('Save template')?.hasAttribute('disabled'), false)
    await opened.ui.press('Save template', 120)

    const puts = opened.screen.calls.filter((call) => call.method === 'PUT')
    assert.equal(puts.length, 1)
    assert.ok(puts[0].path.endsWith(`${LIST}/${TEACHER.id}`))
    assert.deepEqual(puts[0].body, { title: 'Teacher letter 2027', body: TEACHER.body })
    assert.equal(puts[0].search, '')
    assert.equal(opened.ui.calls('POST', LIST).length, 0, 'no second template')
    assert.match(opened.ui.textOf(opened.ui.sheet()), /Saved\./)
    assert.ok(opened.k.all('tbody button').some((row) => opened.ui.textOf(row) === 'Teacher letter 2027'))
  })

  it('renaming it to another template\'s title is refused beside Title', async () => {
    const opened = await openExisting('Teacher offer letter')
    await opened.ui.type(opened.ui.title(), 'Support staff')
    await opened.ui.press('Save template', 100)
    assert.match(describedBy(opened, opened.ui.title()).map((element) => opened.ui.textOf(element)).join(' '), /Another template already has that title\./)
  })

  it('on a 403 says who may change templates, keeps the sheet and everything typed, and does not claim it saved', async () => {
    const opened = await openExisting('Teacher offer letter', { canWrite: false })
    await opened.ui.type(opened.ui.letter(), 'My careful edit')
    await opened.ui.press('Save template', 100)

    const alert = opened.ui.sheet()?.querySelector('[role="alert"]')
    assert.ok(alert, 'said inside the sheet')
    assert.equal(opened.ui.textOf(alert), 'Only an administrator or HR can change letter templates.')
    assert.ok(opened.ui.sheet(), 'the sheet is still there')
    assert.equal(opened.ui.letter().value, 'My careful edit', 'nothing typed is lost')
    assert.doesNotMatch(opened.ui.textOf(opened.ui.sheet()), /Saved\./)
    assert.equal(opened.ui.calls('GET', LIST).length, 1, 'and nothing is refreshed as if it had changed')
    assert.equal(opened.ui.button('Save template')?.hasAttribute('disabled'), false, 'it can be tried again')
  })

  it('says the same on a 403 whatever words the server used for it', async () => {
    const opened = await openExisting('Teacher offer letter', {
      respond: (call) => (call.method === 'PUT' ? failure(403, 'This action is unauthorized.') : undefined),
    })
    await opened.ui.type(opened.ui.letter(), 'Another edit')
    await opened.ui.press('Save template', 100)
    assert.equal(opened.ui.textOf(opened.ui.sheet()?.querySelector('[role="alert"]')), 'Only an administrator or HR can change letter templates.')
  })
})

describe('archiving and restoring', () => {
  it('asks first, in words that say archived templates stay usable by the offers already using them, and sends nothing until it is confirmed', async () => {
    const opened = await openExisting('Teacher offer letter')
    await opened.ui.press('Archive template')

    const asking = opened.ui.dialog()
    assert.ok(asking, 'a confirm opens')
    const words = opened.ui.textOf(asking)
    assert.match(words, /Archive “Teacher offer letter”\?/)
    assert.match(words, /Offers that already use this template keep using it\./)
    assert.match(words, /It stops being offered for new offers, and you can restore it at any time\./)
    assert.equal(writes(opened).length, 0, 'nothing is sent until it is confirmed')

    await opened.k.click(inDialog(opened, 'Cancel')!)
    await opened.k.tick(40)
    assert.equal(opened.ui.dialog(), null)
    assert.equal(writes(opened).length, 0, 'Cancel sends nothing')
    assert.ok(opened.ui.sheet(), 'and the sheet is still open')
  })

  it('on confirm, POSTs to that template\'s archive route with an empty body, then shows it archived and refreshes the list', async () => {
    const opened = await openExisting('Teacher offer letter')
    await opened.ui.press('Archive template')
    await opened.k.click(inDialog(opened, 'Archive template')!)
    await opened.k.tick(120)

    const sent = opened.ui.calls('POST', `${LIST}/${TEACHER.id}/archive`)
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].body, {})
    assert.equal(sent[0].search, '')
    assert.equal(opened.ui.dialog(), null, 'the question is closed')
    assert.ok(opened.ui.sheet(), 'the sheet stays')
    assert.match(opened.ui.textOf(opened.ui.sheet()), /Archived/)
    assert.ok(opened.ui.button('Restore template'))
    assert.equal(opened.ui.button('Archive template'), undefined)
    assert.match(opened.ui.text(), /“Teacher offer letter” was archived\. Offers already using it can still use it\./)
    assert.equal(opened.ui.calls('GET', LIST).length, 2)
    const statuses = opened.k.all('tbody tr').map((row) => Array.from(row.querySelectorAll('td')).map((cell) => opened.ui.textOf(cell))[1])
    assert.deepEqual(statuses.slice().sort(), ['Active', 'Archived', 'Archived'])
  })

  it('Restore asks too, and then POSTs to the restore route', async () => {
    const opened = await openExisting('Visiting faculty')
    assert.match(opened.ui.textOf(opened.ui.sheet()), /Archived/)
    await opened.ui.press('Restore template')
    assert.match(opened.ui.textOf(opened.ui.dialog()), /Restore “Visiting faculty”\?/)
    assert.equal(writes(opened).length, 0)

    await opened.k.click(inDialog(opened, 'Restore template')!)
    await opened.k.tick(120)
    const sent = opened.ui.calls('POST', `${LIST}/${VISITING.id}/restore`)
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].body, {})
    assert.ok(opened.ui.button('Archive template'))
    assert.match(opened.ui.text(), /“Visiting faculty” was restored\./)
  })

  it('on a 403 says who may change templates, closes the question, and leaves the template as it was', async () => {
    const opened = await openExisting('Teacher offer letter', { canWrite: false })
    await opened.ui.press('Archive template')
    await opened.k.click(inDialog(opened, 'Archive template')!)
    await opened.k.tick(120)

    assert.equal(opened.ui.dialog(), null)
    assert.equal(opened.ui.textOf(opened.ui.sheet()?.querySelector('[role="alert"]')), 'Only an administrator or HR can change letter templates.')
    assert.ok(opened.ui.button('Archive template'), 'still offered: it was not archived')
    assert.equal(opened.ui.calls('GET', LIST).length, 1)
  })

  it('does not lose what was typed', async () => {
    const opened = await openExisting('Teacher offer letter')
    await opened.ui.type(opened.ui.letter(), 'Unsaved words')
    await opened.ui.press('Archive template')
    await opened.k.click(inDialog(opened, 'Archive template')!)
    await opened.k.tick(120)
    assert.equal(opened.ui.letter().value, 'Unsaved words')
    assert.equal(opened.ui.button('Save template')?.hasAttribute('disabled'), false, 'it is still unsaved, and can be saved')
  })

  it('shows the used-in count of a template that offers use, and archiving does not change it', async () => {
    const opened = await openExisting('Teacher offer letter')
    await opened.ui.press('Archive template')
    await opened.k.click(inDialog(opened, 'Archive template')!)
    await opened.k.tick(120)
    const row = opened.k.all('tbody tr').find((candidate) => /Teacher offer letter/.test(candidate.textContent ?? ''))!
    assert.match(opened.ui.textOf(row), /3 offers/)
  })
})

describe('closing the sheet', () => {
  it('with nothing changed, Cancel closes it straight away', async () => {
    const opened = await openExisting('Teacher offer letter')
    await opened.ui.press('Cancel', 60)
    assert.equal(opened.ui.sheet(), null)
    assert.equal(opened.ui.dialog(), null)
  })

  it('with something unsaved, asks first; keeping on keeps the text, discarding closes the sheet and sends nothing', async () => {
    const opened = await openExisting('Teacher offer letter')
    await opened.ui.type(opened.ui.letter(), 'Words I have not saved')
    await opened.ui.press('Cancel', 60)

    const asking = opened.ui.dialog()
    assert.ok(asking)
    assert.match(opened.ui.textOf(asking), /Discard your changes\?/)
    assert.match(opened.ui.textOf(asking), /What you changed in this letter has not been saved\./)

    await opened.k.click(inDialog(opened, 'Cancel')!)
    await opened.k.tick(60)
    assert.equal(opened.ui.dialog(), null)
    assert.ok(opened.ui.sheet(), 'the sheet is still open')
    assert.equal(opened.ui.letter().value, 'Words I have not saved')

    await opened.ui.press('Cancel', 60)
    await opened.k.click(inDialog(opened, 'Discard changes')!)
    await opened.k.tick(80)
    assert.equal(opened.ui.sheet(), null, 'the sheet is gone')
    assert.equal(writes(opened).length, 0, 'and nothing was sent')
  })

  it('after a save there is nothing unsaved, so closing does not ask', async () => {
    const opened = await openNew()
    await opened.ui.type(opened.ui.title(), 'Probation letter')
    await opened.ui.type(opened.ui.letter(), 'Welcome')
    await opened.ui.press('Save template', 100)
    await opened.ui.press('Cancel', 60)
    assert.equal(opened.ui.dialog(), null)
    assert.equal(opened.ui.sheet(), null)
  })

  it('a new template with nothing typed closes without asking', async () => {
    const empty = await openNew()
    await empty.ui.press('Cancel', 60)
    assert.equal(empty.ui.sheet(), null)
  })

  it('the Escape key goes the same way as Cancel', async () => {
    const opened = await openExisting('Teacher offer letter')
    await opened.ui.type(opened.ui.letter(), 'Unsaved')
    await opened.k.press('Escape', opened.ui.letter())
    await opened.k.tick(60)
    assert.ok(opened.ui.dialog(), 'unsaved text is asked about, not thrown away')
  })
})

describe('what the sheet looks like to a person using a keyboard or a screen reader', () => {
  it('has no uppercase, tracked, monospace, bold-black or gradient text, and no id on screen', async () => {
    const opened = await openExisting('Teacher offer letter')
    const markup = opened.k.all('[class]').map((element) => element.getAttribute('class') ?? '').join(' ')
    assert.doesNotMatch(markup, /\buppercase\b|tracking-(?:wide|wider|widest)|font-mono|font-bold|font-extrabold|font-black|bg-gradient|gradient-to/)
    assert.ok(!opened.ui.text().includes(String(TEACHER.id)))
    assert.ok(!opened.ui.text().includes(String(SINGLE.id)))
  })

  it('names every control: labelled fields, a titled frame, a named toolbar and a named selector', async () => {
    const opened = await openExisting('Teacher offer letter')
    await opened.k.tick(PREVIEW_WAIT)
    const { ui, k } = opened
    assert.ok(ui.title() && ui.letter())
    assert.ok(ui.frame()?.getAttribute('title'))
    assert.ok(k.one('[role="toolbar"][aria-label]'))
    assert.ok(k.all('button[role="combobox"]').every((trigger) => (trigger.getAttribute('aria-label') ?? '').length > 0))
    for (const control of k.all('input, textarea')) {
      const id = control.getAttribute('id')
      assert.ok(id && k.all('label').some((label) => (label as HTMLLabelElement).htmlFor === id), `a ${control.tagName.toLowerCase()} without a label`)
    }
  })

  it('uses the letter text box at a readable size', async () => {
    const opened = await openNew()
    assert.match(opened.ui.letter().className, /text-base/)
    assert.doesNotMatch(opened.ui.letter().className, /text-\[?(?:9|10|11)px|text-xs/)
  })
})

describe('what it does not say', () => {
  it('does not say the module is unfinished', async () => {
    const opened = await launch()
    assert.doesNotMatch(opened.ui.text(), /not available yet|coming soon/i)
  })
})
