import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

type Kit = Awaited<ReturnType<typeof kit>>

const ROLE = { id: 4342, name: 'Full Stack Developer', department: null, competency_count: 1 }
const SCOPE = {
  jobrole: 'Full Stack Developer',
  total_items: 2,
  competencies: [{
    id: 442,
    name: 'Back-End Design and Development',
    required_proficiency: 3,
    items: [
      { id: 704, label: 'Server-side architecture patterns and API design', kasba_type: 'knowledge' },
      { id: 705, label: 'Building scalable server-side systems and APIs', kasba_type: 'skill' },
    ],
  }],
}

async function setup(authorImpl?: (input: unknown) => Promise<unknown>, scopeImpl?: () => Promise<unknown>) {
  const k = await kit()
  const { aiAssessmentService } = await import('../../services/competency/ai-assessment')
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  const { CmAssessmentAuthor } = await import('../../components/domain/competency/cm-assessment-author')

  const sent: unknown[] = []
  mock.method(aiAssessmentService, 'jobroles', async () => ({ roles: [ROLE], total: 1, assessable: 1, empty_is_expected: false, empty_reason: null }))
  mock.method(aiAssessmentService, 'scopeOptions', async () => (scopeImpl ? scopeImpl() : { data: SCOPE, emptyReason: null }))
  mock.method(aiAssessmentService, 'author', async (input: unknown) => {
    sent.push(input)
    if (authorImpl) return authorImpl(input)
    return { test_id: 9, jobrole_id: 4342, model: 'human-authored', items_available: 2, questions_saved: 4, items_without_questions: [], status_is: 'draft', questions_requested: 4, questions_dropped: 0, message: 'saved' }
  })
  const published: unknown[] = []
  mock.method(aiAssessmentService, 'publish', async (input: unknown) => {
    published.push(input)
    return { test_id: 9, jobrole_id: 4342, status_is: 'published', questions: 4, superseded: 1, message: 'Published. 1 earlier assessment for this role was retired.' }
  })

  await k.render(k.h(
    AuthContext.Provider,
    { value: { user: { id: '28', email: 'admin@example.test', name: 'Admin', role: 'admin' } } as never },
    k.h(CmAssessmentAuthor, null),
  ))
  await k.tick(20)
  return { k, sent, published }
}

async function type(k: Kit, el: HTMLElement, value: string) {
  const proto = el.tagName === 'TEXTAREA' ? k.w.HTMLTextAreaElement.prototype : k.w.HTMLInputElement.prototype
  await k.act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    el.dispatchEvent(new k.w.Event('input', { bubbles: true }))
  })
}

const byLabel = (k: Kit, label: string) => k.one(`[aria-label="${label}"]`) as HTMLElement

/** Opens the card, picks the role, the one-competency scope and the competency. */
async function chooseScope(k: Kit) {
  await k.click(k.withText('Write by hand')!)
  await k.tick(20)
  await k.click(byLabel(k, 'Job role') as HTMLElement)
  await k.tick(10)
  await k.click(k.all('[role="option"]').find((o) => o.textContent?.includes('Full Stack Developer'))!)
  await k.tick(30)
  await k.click(k.withText('Back-End Design and Development', 'button') ?? k.all('button').find((b) => b.textContent?.includes('Back-End Design and Development'))!)
  await k.tick(10)
}

/** Writes one question under the item `itemIndex` (0-based among the items shown): text, two answers, the first one correct. */
async function writeQuestion(k: Kit, itemIndex: number, number: number, text: string, right: string, wrong: string) {
  const add = k.all('[data-testid="author-item"]')[itemIndex].querySelectorAll('button')
  const addButton = Array.from(add).find((b) => b.textContent?.includes('Add a question')) as HTMLElement
  await k.click(addButton)
  await k.tick(5)
  await type(k, byLabel(k, `Question ${number} text`), text)
  await type(k, byLabel(k, `Question ${number} answer 1`), right)
  await type(k, byLabel(k, `Question ${number} answer 2`), wrong)
  await k.click(byLabel(k, `Question ${number} answer 1 is the correct answer`))
  await k.tick(5)
}

const saveButton = (k: Kit) => k.withText('Save as draft') as HTMLButtonElement

describe('writing an assessment by hand', () => {
  it('stays closed until asked, and reads nothing from the server before then', async () => {
    const { k } = await setup()
    assert.ok(k.withText('Write by hand'))
    assert.equal(k.one('[data-testid="author-item"]'), null)
    assert.equal(k.withText('Save as draft'), null)
  })

  it('saves a draft once every tested item has two questions, sending exactly what was written', async () => {
    const { k, sent } = await setup()
    await chooseScope(k)

    assert.equal(k.all('[data-testid="author-item"]').length, 2, 'one block per KASBA item of the competency')
    assert.equal(saveButton(k).disabled, true, 'nothing written yet')

    await writeQuestion(k, 0, 1, 'Which HTTP verb is idempotent?', 'PUT', 'POST')
    await writeQuestion(k, 0, 2, 'What does REST stand for?', 'Representational State Transfer', 'Remote State Transfer')
    assert.equal(saveButton(k).disabled, false, 'one item tested by two questions is enough; the other is simply not tested')

    await writeQuestion(k, 1, 3, 'Which helps a service scale out?', 'Stateless handlers', 'Sticky sessions only')
    assert.equal(saveButton(k).disabled, true, 'a second item with one question can never move a level, so it blocks saving')
    assert.match(k.one('[data-testid="author-problems"]')?.textContent ?? '', /Building scalable server-side systems and APIs[\s\S]*only 1 question/)

    await writeQuestion(k, 1, 4, 'What does a queue between services give you?', 'Buffering under load', 'Faster disk')
    assert.equal(saveButton(k).disabled, false)

    await k.click(saveButton(k))
    await k.tick(20)

    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0], {
      jobrole_id: 4342,
      title: 'Capability assessment — Back-End Design and Development',
      scope_type: 'competency',
      competency_id: 442,
      time_limit_minutes: null,
      pass_percent: null,
      is_open: false,
      questions: [
        { kasba_item_id: 704, format: 'mcq', question_text: 'Which HTTP verb is idempotent?', options: ['PUT', 'POST'], correct_option: 'PUT' },
        { kasba_item_id: 704, format: 'mcq', question_text: 'What does REST stand for?', options: ['Representational State Transfer', 'Remote State Transfer'], correct_option: 'Representational State Transfer' },
        { kasba_item_id: 705, format: 'mcq', question_text: 'Which helps a service scale out?', options: ['Stateless handlers', 'Sticky sessions only'], correct_option: 'Stateless handlers' },
        { kasba_item_id: 705, format: 'mcq', question_text: 'What does a queue between services give you?', options: ['Buffering under load', 'Faster disk'], correct_option: 'Buffering under load' },
      ],
    })
    assert.match(k.one('[data-testid="author-saved"]')?.textContent ?? '', /Draft saved[\s\S]*test #9[\s\S]*4 questions/)
  })

  it('shows the server refusal as it was said, saves nothing, and keeps what was typed', async () => {
    const { k } = await setup(async () => { throw new Error('Question 3: the correct answer must be one of its answer options.') })
    await chooseScope(k)
    await writeQuestion(k, 0, 1, 'First?', 'A', 'B')
    await writeQuestion(k, 0, 2, 'Second?', 'C', 'D')

    await k.click(saveButton(k))
    await k.tick(20)

    assert.match(k.one('[role="alert"]')?.textContent ?? '', /Question 3: the correct answer must be one of its answer options\./)
    assert.equal(k.one('[data-testid="author-saved"]'), null)
    assert.equal((byLabel(k, 'Question 1 text') as HTMLTextAreaElement).value, 'First?', 'the person does not have to type it all again')
  })

  it('does not let a question be saved without a marked correct answer, and says which question', async () => {
    const { k } = await setup()
    await chooseScope(k)
    await writeQuestion(k, 0, 1, 'First?', 'A', 'B')
    // A second question written but with no answer marked.
    await k.click(Array.from(k.all('[data-testid="author-item"]')[0].querySelectorAll('button')).find((b) => b.textContent?.includes('Add a question')) as HTMLElement)
    await k.tick(5)
    await type(k, byLabel(k, 'Question 2 text'), 'Second?')
    await type(k, byLabel(k, 'Question 2 answer 1'), 'C')
    await type(k, byLabel(k, 'Question 2 answer 2'), 'D')

    assert.equal(saveButton(k).disabled, true)
    assert.match(k.one('[data-testid="author-problems"]')?.textContent ?? '', /Question 2: mark one answer option as the correct answer/)
  })

  it('publishes the saved draft on request and says how many earlier tests that retired', async () => {
    const { k, published } = await setup()
    await chooseScope(k)
    await writeQuestion(k, 0, 1, 'First?', 'A', 'B')
    await writeQuestion(k, 0, 2, 'Second?', 'C', 'D')
    await k.click(saveButton(k))
    await k.tick(20)

    await k.click(k.withText('Publish to employees')!)
    await k.tick(20)

    assert.deepEqual(published, [{ test_id: 9 }])
    assert.match(k.bodyText(), /1 earlier assessment for this role was retired/)
  })

  it('keeps what was typed when the same scope, competency or role is clicked again', async () => {
    const { k } = await setup()
    await chooseScope(k)
    await writeQuestion(k, 0, 1, 'First?', 'A', 'B')

    await k.click(k.withText('One competency')!)
    await k.click(k.all('button').find((b) => b.textContent?.includes('Back-End Design and Development'))!)
    await k.click(byLabel(k, 'Job role') as HTMLElement)
    await k.tick(10)
    await k.click(k.all('[role="option"]').find((o) => o.textContent?.includes('Full Stack Developer'))!)
    await k.tick(20)

    assert.equal((byLabel(k, 'Question 1 text') as HTMLTextAreaElement).value, 'First?', 'clicking what is already chosen changes nothing')
  })

  it('does not save the same draft twice, and offers a clean start for the next one', async () => {
    const { k, sent } = await setup()
    await chooseScope(k)
    await writeQuestion(k, 0, 1, 'First?', 'A', 'B')
    await writeQuestion(k, 0, 2, 'Second?', 'C', 'D')
    await k.click(saveButton(k))
    await k.tick(20)

    assert.equal(sent.length, 1)
    assert.equal(saveButton(k).disabled, true, 'a saved draft cannot be saved again as a copy')

    await k.click(k.withText('Write another')!)
    await k.tick(10)
    assert.equal(k.one('[data-testid="author-saved"]'), null)
    assert.equal(k.one('[data-testid="author-question"]'), null, 'the next test starts empty')
  })

  it('says a failed lookup is a connection problem, also when the whole job role is chosen', async () => {
    const { k } = await setup(undefined, async () => { throw new Error('offline') })
    await k.click(k.withText('Write by hand')!)
    await k.tick(20)
    await k.click(byLabel(k, 'Job role') as HTMLElement)
    await k.tick(10)
    await k.click(k.all('[role="option"]').find((o) => o.textContent?.includes('Full Stack Developer'))!)
    await k.tick(30)
    await k.click(k.withText('The whole job role')!)
    await k.tick(10)

    assert.match(k.bodyText(), /connection problem, not an empty role/i)
    assert.doesNotMatch(k.bodyText(), /There are no items to write questions about/)
  })
})
