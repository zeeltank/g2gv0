import '../../../lib/scaffolds/dom-test-kit'
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

import { disposeAll } from '../../../lib/scaffolds/dom-test-kit'
import { mountHelp, text, type Mounted, type World } from './help-test-kit'

/**
 * The Document Library's REAL upload dropzone with the Help section: who is offered it, for which files, and what `onUpload` is handed. The dropzone is shared by the
 * Library and two department screens, so what these pin first is that nothing changes for a person who cannot place guides.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

type Upload = [files: Array<{ file: File }>, type: string, folders: string[], help?: unknown]

async function mountDropzone(world: World) {
  const uploads: Upload[] = []
  const m = await mountHelp(world, {}, async (k) => {
    const { DocumentUploadDropzone } = await import('../documents/document-upload-dropzone')

    return k.h(DocumentUploadDropzone, {
      types: { personnel: { resume: 'Resume' }, organization: {} },
      uploading: false,
      onUpload: async (...args: unknown[]) => { uploads.push(args as Upload) },
    })
  })

  return { m, uploads }
}

async function pick(m: Mounted, ...files: Array<{ name: string; type: string }>) {
  const input = m.k.one('input[aria-label="Choose files to upload"]') as HTMLInputElement
  const list = files.map((f) => new m.k.w.File(['x'], f.name, { type: f.type }))
  Object.defineProperty(input, 'files', { value: list, configurable: true })
  await m.k.act(async () => { input.dispatchEvent(new m.k.w.Event('change', { bubbles: true })) })
  for (let i = 0; i < 4; i += 1) await m.k.tick(50)
}

const PDF = { name: 'Apply for leave.pdf', type: 'application/pdf' }
const DOCX = { name: 'Apply for leave.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }
const helpSection = (m: Mounted) => m.k.all('section').find((s) => text(s).includes('Also publish as a Help guide'))
const uploadButton = (m: Mounted) => m.k.all('button').find((b) => /^Upload( \d+ files)?$/.test(text(b)))!

describe('the upload dropzone with the Help guide section', () => {
  it('shows a person without Help add no Help section, and sends no Help placement', async () => {
    const { m, uploads } = await mountDropzone({ author: false })
    await pick(m, PDF)

    assert.equal(helpSection(m), undefined)
    await m.k.click(uploadButton(m))
    await m.k.tick(60)
    assert.equal(uploads.length, 1)
    assert.equal(uploads[0][3], null)
  })

  it('offers a person who can place guides the section for one PDF, and not for a Word file or a batch', async () => {
    const pdf = await mountDropzone({ author: true })
    await pick(pdf.m, PDF)
    assert.ok(helpSection(pdf.m), 'one PDF')
    await disposeAll()

    const word = await mountDropzone({ author: true })
    await pick(word.m, DOCX)
    assert.equal(helpSection(word.m), undefined, 'a Word file cannot be a guide')
    await disposeAll()

    const batch = await mountDropzone({ author: true })
    await pick(batch.m, PDF, { name: 'Second.pdf', type: 'application/pdf' })
    assert.equal(helpSection(batch.m), undefined, 'guides are placed one at a time')
  })

  it('does not ask the Help service anything until a file is picked, and never asks the insights endpoint to learn what the person may do', async () => {
    const { m } = await mountDropzone({ author: true })
    assert.equal(m.calls.length, 0)

    await pick(m, PDF)
    assert.equal(m.calls.filter((c) => c.path === '/insights').length, 0, 'the list answer says what the person may do')
    assert.equal(m.calls.filter((c) => c.method === 'GET' && c.path === '/').length, 1)
  })

  it('offers the section on Help add alone, and not on Help edit alone', async () => {
    const adder = await mountDropzone({ canAdd: true, canEdit: false })
    await pick(adder.m, PDF)
    assert.ok(helpSection(adder.m))
    await disposeAll()

    const editor = await mountDropzone({ canAdd: false, canEdit: true })
    await pick(editor.m, PDF)
    assert.equal(helpSection(editor.m), undefined, 'placing a new document is Help add')
  })

  it('gives up the reminders of the drop area while the Help section is open, so the whole dialog is shorter, and gets them back when it is unticked', async () => {
    const { m } = await mountDropzone({ author: true })
    await pick(m, PDF)
    const reminders = () => ['Word', 'Up to 50 MB per file.', 'Each file keeps its own name'].filter((line) => m.k.bodyText().includes(line)).length
    assert.equal(reminders(), 3, 'before: the badges, the size limit and the explanation')

    const tick = helpSection(m)!.querySelector('input[type="checkbox"]')!
    await m.k.click(tick)
    await m.k.tick(60)
    assert.equal(reminders(), 0, 'open: only the file, the type and the form')
    assert.ok(m.k.bodyText().includes('1 file selected'))

    await m.k.click(helpSection(m)!.querySelector('input[type="checkbox"]')!)
    await m.k.tick(60)
    assert.equal(reminders(), 3, 'unticked: back as it was')
  })

  it('blocks Upload while the section is ticked and no module is chosen, and says why', async () => {
    const { m } = await mountDropzone({ author: true })
    await pick(m, PDF)
    await m.k.click(helpSection(m)!.querySelector('input[type="checkbox"]')!)
    await m.k.tick(60)

    assert.equal(uploadButton(m).hasAttribute('disabled'), true)
    assert.match(text(m.k.one('form') ?? m.k.one('body')), /Choose a module for the Help guide, or untick it\./)
  })

  it('hands the placement to the upload once a module is chosen, and then forgets it', async () => {
    const { m, uploads } = await mountDropzone({ author: true })
    await pick(m, PDF)
    await m.k.click(helpSection(m)!.querySelector('input[type="checkbox"]')!)
    await m.k.tick(60)
    const moduleSelect = helpSection(m)!.querySelector('select') as HTMLSelectElement
    Object.getOwnPropertyDescriptor(m.k.w.HTMLSelectElement.prototype, 'value')!.set!.call(moduleSelect, '/module/hrit-solutions')
    await m.k.act(async () => { moduleSelect.dispatchEvent(new m.k.w.Event('change', { bubbles: true })) })
    await m.k.tick(40)

    assert.equal(uploadButton(m).hasAttribute('disabled'), false)
    await m.k.click(uploadButton(m))
    await m.k.tick(80)

    assert.equal(uploads.length, 1)
    assert.deepEqual(uploads[0][3], { moduleLink: '/module/hrit-solutions', placeLink: '', contentType: 'task', summary: '', publishNow: true })
    assert.equal(helpSection(m), undefined, 'the form is empty again after an upload')
  })
})
