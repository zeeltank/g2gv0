import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * The question asked before a project is deleted for good, with the repo's fake browser and the real Radix alert dialog. Nothing is sent anywhere: `remove` is a function the test hands in, the way the
 * screen hands in the service. What is proved is the dialog's rules: the red button works only for the project's own name, the request is sent once, a refusal keeps the dialog open with the server's
 * sentence, and only a success closes it and tells the screen behind.
 */

const PROJECT = { id: '7', name: 'G2G' }
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function open(options: { remove?: (id: string) => Promise<{ message: string; data?: { id: string; deleted: Record<string, number>; tasks_kept: number } }>; workstreams?: number; tasks?: number } = {}) {
  const k = await kit()
  const { DeleteProjectDialog } = await import('../../components/domain/task/delete-project-dialog')
  const calls: string[] = []
  const closed: string[] = []
  const told: Array<{ message: string; kept: number | null }> = []
  const remove = options.remove ?? (async (id: string) => ({ message: 'Project deleted successfully.', data: { id, deleted: { workstreams: 4 }, tasks_kept: 104 } }))
  const element = () => k.h(DeleteProjectDialog, {
    open: true,
    project: PROJECT,
    workstreamCount: options.workstreams ?? 4,
    taskCount: options.tasks ?? 104,
    onClose: () => { closed.push('closed') },
    remove: async (id: string) => { calls.push(id); return remove(id) },
    onDeleted: (message: string, result: { tasks_kept: number } | null) => { told.push({ message, kept: result?.tasks_kept ?? null }) },
  })
  await k.render(element())
  await k.tick(5)

  const dialog = () => k.one('[role="alertdialog"]')
  const input = () => k.one('#delete-project-name') as HTMLInputElement
  const confirm = () => k.withText('Delete permanently') ?? k.withText('Deleting…')
  const type = (value: string) => k.act(async () => {
    const setter = Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')?.set
    setter?.call(input(), value)
    input().dispatchEvent(new k.w.Event('input', { bubbles: true }))
  })
  return { k, calls, closed, told, dialog, input, confirm, type }
}

describe('what the question says', () => {
  afterEach(disposeAll)

  it('names the project, says it cannot be undone, and says what goes and what stays', async () => {
    const d = await open()
    const text = d.dialog()?.textContent ?? ''
    assert.match(text, /Delete G2G permanently\?/)
    assert.match(text, /This cannot be undone\./)
    assert.match(text, /The project and its 4 workstreams are deleted\./)
    assert.match(text, /104 tasks stay in My Tasks without a project\./)
    assert.match(text, /Type the project name to confirm/)
    assert.equal(d.k.one('label[for="delete-project-name"]')?.textContent, 'Type the project name to confirm', 'the text box has its name')
  })

  it('says it in the singular, and says nothing about tasks when there are none', async () => {
    const one = await open({ workstreams: 1, tasks: 1 })
    assert.match(one.dialog()?.textContent ?? '', /its 1 workstream are deleted\. 1 task stays in My Tasks without a project\./)
    await disposeAll()
    const none = await open({ workstreams: 0, tasks: 0 })
    const text = none.dialog()?.textContent ?? ''
    assert.match(text, /its 0 workstreams are deleted\./)
    assert.doesNotMatch(text, /stay/)
  })
})

describe('the red button', () => {
  afterEach(disposeAll)

  it('does not work until the typed text is the project\'s name: spaces around it do not count, capitals do', async () => {
    const d = await open()
    assert.equal((d.confirm() as HTMLButtonElement).disabled, true, 'nothing typed')
    for (const wrong of ['G2', 'g2g', 'G2G project', 'G 2 G', '']) {
      await d.type(wrong)
      assert.equal((d.confirm() as HTMLButtonElement).disabled, true, JSON.stringify(wrong))
    }
    await d.type('  G2G  ')
    assert.equal((d.confirm() as HTMLButtonElement).disabled, false, 'the name, with spaces round it')
    await d.type('G2G')
    assert.equal((d.confirm() as HTMLButtonElement).disabled, false)
    await d.type('G2')
    assert.equal((d.confirm() as HTMLButtonElement).disabled, true, 'a letter taken off, and it is off again')
  })

  it('sends nothing when it is pressed while disabled, or when Enter is pressed in the box with the wrong text', async () => {
    const d = await open()
    await d.type('g2g')
    await d.k.click(d.confirm()!)
    await d.k.act(async () => { d.input().form?.dispatchEvent(new d.k.w.Event('submit', { bubbles: true, cancelable: true })) })
    await wait(10)
    assert.deepEqual(d.calls, [])
    assert.equal(d.dialog() !== null, true)
  })
})

describe('the request', () => {
  afterEach(disposeAll)

  it('is sent once, with the project\'s id, however many times the button is pressed while it is on its way; the button shows progress and is disabled, and so is Cancel', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => { release = resolve })
    const d = await open({ remove: async (id) => { await gate; return { message: 'ok', data: { id, deleted: {}, tasks_kept: 3 } } } })
    await d.type('G2G')
    await d.k.click(d.confirm()!)
    await d.k.click(d.confirm()!)
    await d.k.act(async () => { d.input().form?.dispatchEvent(new d.k.w.Event('submit', { bubbles: true, cancelable: true })) })
    assert.deepEqual(d.calls, ['7'], 'once')
    const running = d.k.withText('Deleting…') as HTMLButtonElement
    assert.ok(running, 'the button says what is happening')
    assert.equal(running.disabled, true)
    assert.equal(running.getAttribute('aria-busy'), 'true')
    assert.equal((d.k.withText('Cancel') as HTMLButtonElement).disabled, true)
    assert.equal(d.input().disabled, true, 'the name cannot be changed under the request')
    await d.k.press('Escape', d.dialog() as Element)
    await d.k.tick(5)
    assert.deepEqual(d.closed, [], 'Escape does not close it while the request runs')
    release()
    await d.k.tick(30)
    assert.deepEqual(d.calls, ['7'])
  })

  it('on success closes the dialog and tells the screen one frame later, with our own sentence and the number of tasks the server kept', async () => {
    const d = await open()
    await d.type('G2G')
    await d.k.click(d.confirm()!)
    await d.k.tick(40)
    assert.deepEqual(d.closed, ['closed'])
    assert.deepEqual(d.told, [{ message: 'Project deleted. 104 tasks stay in My Tasks without a project.', kept: 104 }])
  })

  it('says only "Project deleted." when no task was kept, or when the server did not say', async () => {
    const d = await open({ remove: async () => ({ message: 'whatever the server wrote' }) })
    await d.type('G2G')
    await d.k.click(d.confirm()!)
    await d.k.tick(40)
    assert.deepEqual(d.told, [{ message: 'Project deleted.', kept: null }])
  })

  it('on a refusal keeps the dialog open, writes the server\'s own sentence inside it, tells nobody, and lets the person try again', async () => {
    let attempt = 0
    const d = await open({
      remove: async (id) => {
        attempt += 1
        if (attempt === 1) throw new Error('You are not allowed to delete this project.')
        return { message: 'ok', data: { id, deleted: {}, tasks_kept: 0 } }
      },
    })
    await d.type('G2G')
    await d.k.click(d.confirm()!)
    await d.k.tick(20)
    const alert = d.k.one('[role="alert"]')
    assert.equal(alert?.textContent, 'You are not allowed to delete this project.')
    assert.equal(d.dialog() !== null, true, 'still open')
    assert.deepEqual(d.closed, [])
    assert.deepEqual(d.told, [])
    assert.equal(d.input().value, 'G2G', 'what was typed is still there')
    const again = d.confirm() as HTMLButtonElement
    assert.equal(again.textContent, 'Delete permanently')
    assert.equal(again.disabled, false)
    await d.k.click(again)
    await d.k.tick(40)
    assert.deepEqual(d.calls, ['7', '7'], 'a second try is a second request')
    assert.deepEqual(d.closed, ['closed'])
    assert.deepEqual(d.told, [{ message: 'Project deleted.', kept: 0 }])
  })

  it('writes a plain sentence when the failure has none of its own', async () => {
    const d = await open({ remove: async () => { throw new Error('  ') } })
    await d.type('G2G')
    await d.k.click(d.confirm()!)
    await d.k.tick(20)
    assert.equal(d.k.one('[role="alert"]')?.textContent, 'The project could not be deleted. Nothing was changed.')
  })
})
