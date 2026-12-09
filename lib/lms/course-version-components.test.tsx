import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { axeViolations } from '../agent/a11y'
import { absent, says } from '../agent/assertions'
import type { CoursePublishFacts, VersionBanner } from './course-versions'

/**
 * COURSE VERSIONS (S2): the three components a person actually meets, rendered for real in the fake DOM, in every state that matters: the publish dialog, the version panel of
 * the Course Builder, and the My Learning banner. The page around them (the Builder wizard, My Learning) needs a session and the network; the lead's browser check covers those.
 */

afterEach(disposeAll)

const facts = (over: Partial<CoursePublishFacts> = {}): CoursePublishFacts => ({
  changed: true,
  first_publish: false,
  completed_learners: 12,
  lesson_count: 5,
  lesson_required: true,
  product_card: false,
  version_current: 3,
  version_next: 4,
  needs_note: true,
  assessment_changed: false,
  status: 1,
  versioning: true,
  ...over,
})

async function dialog(props: Record<string, unknown> = {}) {
  const k = await kit()
  const { PublishVersionDialog } = await import('../../components/domain/lms/course-builder/publish-version-dialog')
  const calls: { confirmed: unknown[]; cancelled: number } = { confirmed: [], cancelled: 0 }
  const render = (over: Record<string, unknown> = {}) =>
    k.render(
      k.h(PublishVersionDialog, {
        facts: facts(),
        busy: false,
        error: null,
        onConfirm: (input: unknown) => calls.confirmed.push(input),
        onCancel: () => { calls.cancelled += 1 },
        ...props,
        ...over,
      }),
    )
  await render()
  await k.tick(20)

  const setValue = async (el: HTMLElement, value: string) => {
    const proto = el.tagName === 'TEXTAREA' ? k.w.HTMLTextAreaElement.prototype : k.w.HTMLInputElement.prototype
    await k.act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
      el.dispatchEvent(new k.w.Event('input', { bubbles: true }))
    })
  }
  const submit = () => k.act(async () => { (k.one('form') as HTMLFormElement).dispatchEvent(new k.w.Event('submit', { bubbles: true, cancelable: true })) })

  return { k, calls, render, setValue, submit, note: () => k.one('#publish-note') as HTMLTextAreaElement, days: () => k.one('#publish-days') as HTMLInputElement | null }
}

describe('the publish dialog', () => {
  it('is not on the page while there is nothing to publish', async () => {
    const { k } = await dialog({ facts: null })
    absent(k.one('[role="dialog"]'), 'a closed dialog draws nothing')
  })

  it('asks for the note, names the version and counts the people, with "leave them as they are" chosen', async () => {
    const { k, note } = await dialog()

    says(k.one('[role="dialog"]')?.textContent, 'Publish version 4')
    assert.ok(note(), 'the change note box')
    assert.equal((k.one('label[for="publish-note"]')?.textContent ?? '').trim(), 'What changed')
    says(k.bodyText(), '12 people have completed this course.')

    const radios = k.all('input[type="radio"]') as HTMLInputElement[]
    assert.deepEqual(radios.map((r) => r.value), ['none', 'refresher', 'require'])
    assert.deepEqual(radios.map((r) => r.checked), [true, false, false])
    absent(k.one('#publish-days'), 'days to finish only exist for "Require"')
  })

  it('says it reaches no one when nobody has completed the course', async () => {
    const { k } = await dialog({ facts: facts({ completed_learners: 0 }) })
    says(k.bodyText(), 'Nobody has completed this course yet')
  })

  it('says the assessment paper was replaced, only when it was', async () => {
    const replaced = await dialog({ facts: facts({ assessment_changed: true }) })
    says(replaced.k.bodyText(), 'The assessment paper was replaced')
    await disposeAll()
    const same = await dialog()
    assert.ok(!same.k.bodyText().includes('assessment paper was replaced'))
  })

  it('refuses an empty or short note, marks the box, puts focus on it and sends nothing', async () => {
    const { k, calls, submit, setValue, note } = await dialog()

    await submit()
    assert.deepEqual(calls.confirmed, [])
    assert.equal(note().getAttribute('aria-invalid'), 'true')
    says(k.bodyText(), 'Say what changed.')
    assert.ok(k.w.document.activeElement === note(), 'focus goes to the box that needs fixing')

    await setValue(note(), 'abcd')
    await submit()
    assert.deepEqual(calls.confirmed, [])
    says(k.bodyText(), 'Use at least 5 characters.')
  })

  it('sends the note and "none" by default, trimmed', async () => {
    const { calls, submit, setValue, note } = await dialog()

    await setValue(note(), '  Added a lesson on the new refund policy  ')
    await submit()

    assert.deepEqual(calls.confirmed, [{ change_note: 'Added a lesson on the new refund policy', after_completion: 'none' }])
  })

  it('shows the days box for "Require", sends the days, and refuses a bad number', async () => {
    const { k, calls, submit, setValue, note, days } = await dialog()
    const require = (k.all('input[type="radio"]') as HTMLInputElement[])[2]

    await k.click(require)
    assert.ok(days(), 'the days box appears')
    says(k.bodyText(), 'due in 30 days')

    await setValue(note(), 'A new module on data handling')
    await setValue(days()!, '0')
    await submit()
    assert.deepEqual(calls.confirmed, [])
    says(k.bodyText(), 'whole number from 1 to 365')
    assert.ok(k.w.document.activeElement === days(), 'focus goes to the days box')

    await setValue(days()!, '14')
    says(k.bodyText(), 'due in 14 days')
    await submit()
    assert.deepEqual(calls.confirmed, [{ change_note: 'A new module on data handling', after_completion: 'require', due_in_days: 14 }])
  })

  it('sends no days at all when "Require" is chosen with the box empty (the server default applies)', async () => {
    const { k, calls, submit, setValue, note } = await dialog()
    await k.click((k.all('input[type="radio"]') as HTMLInputElement[])[2])
    await setValue(note(), 'A new module on data handling')
    await submit()
    assert.deepEqual(calls.confirmed, [{ change_note: 'A new module on data handling', after_completion: 'require' }])
  })

  it('does not send the days of a choice that is no longer "Require"', async () => {
    const { k, calls, submit, setValue, note, days } = await dialog()
    const radios = k.all('input[type="radio"]') as HTMLInputElement[]
    await k.click(radios[2])
    await setValue(days()!, '10')
    await k.click(radios[1])
    await setValue(note(), 'A new module on data handling')
    await submit()
    assert.deepEqual(calls.confirmed, [{ change_note: 'A new module on data handling', after_completion: 'refresher' }])
  })

  it('announces the server\'s refusal inside the dialog and keeps what the author typed', async () => {
    const { k, render, setValue, note } = await dialog()
    await setValue(note(), 'Added a lesson on the new refund policy')

    await render({ error: 'Someone else published this course a moment ago. Reload the page and look at the version history before publishing again.' })

    const alert = k.one('[role="alert"]')
    assert.ok(alert, 'announced')
    says(alert?.textContent, 'Someone else published this course a moment ago')
    assert.equal(note().value, 'Added a lesson on the new refund policy')
  })

  it('holds every control and says "Publishing" while the request is out, and Escape does not close it then', async () => {
    const { k, calls, render } = await dialog()
    await render({ busy: true })

    const buttons = k.all('button').filter((b) => ['Cancel', 'Publishing'].includes(b.textContent?.trim() ?? '')) as HTMLButtonElement[]
    assert.equal(buttons.length, 2)
    assert.ok(buttons.every((b) => b.disabled), 'Cancel and Publish are held')
    assert.ok((k.all('input[type="radio"]') as HTMLInputElement[]).every((r) => r.disabled || r.closest('fieldset')?.disabled))
    assert.equal((k.one('button[type="submit"]') as HTMLElement).getAttribute('aria-busy'), 'true')

    await k.press('Escape')
    assert.equal(calls.cancelled, 0)
  })

  it('closes on Cancel and on Escape', async () => {
    const { k, calls } = await dialog()
    await k.click(k.withText('Cancel')!)
    assert.equal(calls.cancelled, 1)
    await k.press('Escape')
    assert.ok(calls.cancelled >= 2)
  })

  it('has no accessibility violations the markup can show, with and without the days box and the alert', async () => {
    const { k, render } = await dialog()
    assert.deepEqual(await axeViolations(k.one('[role="dialog"]')!), [])

    await k.click((k.all('input[type="radio"]') as HTMLInputElement[])[2])
    await render({ error: 'No.', facts: facts({ assessment_changed: true }) })
    assert.deepEqual(await axeViolations(k.one('[role="dialog"]')!), [])
  })
})

/* ─── The version panel ────────────────────────────────────────────────────── */

const row = (version: number, over: Record<string, unknown> = {}) => ({
  version,
  change_note: `Note of version ${version}`,
  after_completion: 'none' as const,
  lesson_count: 4 + version,
  published_by: 7,
  published_by_name: 'Ada Admin',
  published_at: '2025-03-0' + Math.min(version, 9) + ' 10:00:00',
  ...over,
})

async function panel(props: Record<string, unknown> = {}) {
  const k = await kit()
  const { CourseVersionPanel } = await import('../../components/domain/lms/course-builder/course-version-panel')
  let retried = 0
  await k.render(k.h(CourseVersionPanel, { courseSaved: true, published: true, history: null, loading: false, error: null, onRetry: () => { retried += 1 }, ...props }))
  return { k, retried: () => retried }
}

describe('the version panel', () => {
  it('waits for the first save with one plain sentence', async () => {
    const { k } = await panel({ courseSaved: false })
    says(k.bodyText(), 'starts when the course is published')
  })

  it('shows placeholders while the log loads, and says it is busy', async () => {
    const { k } = await panel({ loading: true })
    assert.ok(k.one('[aria-busy="true"]'))
    assert.ok(k.all('[class*="animate-pulse"], [data-slot="skeleton"], [class*="skeleton"]').length > 0 || k.one('[aria-label="Loading the version history"]'))
  })

  it('announces a failure to load, keeps a retry, and calls it', async () => {
    const { k, retried } = await panel({ error: 'The version history could not be loaded.' })
    says(k.one('[role="alert"]')?.textContent, 'could not be loaded')
    await k.click(k.withText('Try again')!)
    assert.equal(retried(), 1)
  })

  it('says a course that was never published makes version 1 when it is', async () => {
    const { k } = await panel({ history: { course_id: 1, status: 0, content_version: 1, versions: [] }, published: false })
    says(k.bodyText().replace(/\s+/g, ' '), 'Not published yet. Version 1 is made the first time you publish.')
  })

  it('draws the newest version as a badge and a line, then the history with notes, effects and lesson counts', async () => {
    const { k } = await panel({ history: { course_id: 1, status: 1, content_version: 3, versions: [row(3, { after_completion: 'require' }), row(2, { after_completion: 'refresher' }), row(1)] } })
    const text = k.bodyText().replace(/\s+/g, ' ')

    says(text, 'v3')
    says(text, 'Version 3, published 3 Mar 2025')
    says(text, 'Note of version 3')
    says(text, 'Version history')
    says(text, 'Required for completed learners')
    says(text, 'Refresher offered')
    says(text, 'No effect on completed learners')
    says(text, '7 lessons')
    says(text, 'Ada Admin')
    assert.equal(k.all('ol > li').length, 3)
  })

  it('shows the newest three and expands to all, then folds again', async () => {
    const { k } = await panel({ history: { course_id: 1, status: 1, content_version: 5, versions: [row(5), row(4), row(3), row(2), row(1)] } })
    assert.equal(k.all('ol > li').length, 3)

    const more = k.withText('Show all 5')!
    assert.equal(more.getAttribute('aria-expanded'), 'false')
    await k.click(more)
    assert.equal(k.all('ol > li').length, 5)
    const fewer = k.withText('Show fewer')!
    assert.equal(fewer.getAttribute('aria-expanded'), 'true')
    await k.click(fewer)
    assert.equal(k.all('ol > li').length, 3)
  })

  it('wraps a very long note instead of letting it push the rail wide', async () => {
    const long = 'x'.repeat(500)
    const { k } = await panel({ history: { course_id: 1, status: 1, content_version: 1, versions: [row(1, { change_note: long })] } })
    const paragraphs = k.all('ol > li p').filter((p) => p.textContent === long)
    assert.equal(paragraphs.length, 1)
    assert.match(paragraphs[0].className, /break-words/)
  })

  it('says a course taken down is unpublished and that its version stays on record', async () => {
    const { k } = await panel({ published: false, history: { course_id: 1, status: 0, content_version: 2, versions: [row(2), row(1)] } })
    says(k.bodyText(), 'Unpublished now')
    says(k.bodyText(), 'version 2 stays on record')
  })

  it('keeps the last good history on screen when a refresh fails, with the failure announced above it', async () => {
    const { k } = await panel({ error: 'The version history could not be loaded.', history: { course_id: 1, status: 1, content_version: 1, versions: [row(1)] } })
    says(k.bodyText(), 'Version 1, published')
    says(k.one('[role="alert"]')?.textContent, 'could not be loaded')
  })

  it('has no accessibility violations the markup can show', async () => {
    const { k } = await panel({ history: { course_id: 1, status: 1, content_version: 4, versions: [row(4), row(3), row(2), row(1)] } })
    assert.deepEqual(await axeViolations(k.one('section')!), [])
  })
})

/* ─── The My Learning banner ───────────────────────────────────────────────── */

const refresherBanner = (note: string | null = 'A lesson on the new refund policy'): VersionBanner => ({ kind: 'refresher', title: 'A new version of this course is available', note })
const reopenedBanner = (note: string | null = 'New module on data handling', left: string | null = '2 lessons left'): VersionBanner => ({ kind: 'reopened', title: 'Updated course', note, left })

async function banner(props: Record<string, unknown> = {}) {
  const k = await kit()
  const { CourseVersionBanner } = await import('../../components/domain/lms/delivery/course-version-banner')
  const calls = { take: 0, dismiss: 0 }
  const render = (over: Record<string, unknown> = {}) =>
    k.render(k.h(CourseVersionBanner, { banner: refresherBanner(), busy: false, onTake: () => { calls.take += 1 }, onDismiss: () => { calls.dismiss += 1 }, ...props, ...over }))
  await render()
  return { k, calls, render }
}

describe('the My Learning banner', () => {
  it('draws nothing for a learner who is up to date', async () => {
    const { k } = await banner({ banner: null })
    absent(k.one('[role="status"]'), 'no banner')
  })

  it('offers the refresher with the note, a primary and a secondary action, in a status region', async () => {
    const { k, calls } = await banner()

    says(k.one('[role="status"]')?.textContent, 'A new version of this course is available: A lesson on the new refund policy')
    const labels = k.all('button').map((b) => b.textContent?.trim())
    assert.deepEqual(labels, ['Not now', 'Take the refresher'])

    await k.click(k.withText('Take the refresher')!)
    await k.click(k.withText('Not now')!)
    assert.deepEqual(calls, { take: 1, dismiss: 1 })
  })

  it('holds both buttons and says it is busy while the refresher starts', async () => {
    const { k, render } = await banner()
    await render({ busy: true })
    assert.ok((k.all('button') as HTMLButtonElement[]).every((b) => b.disabled))
    assert.equal(k.one('[role="status"]')?.getAttribute('aria-busy'), 'true')
  })

  it('shows "Updated course" with what is left and no buttons for a course that was re-opened', async () => {
    const { k } = await banner({ banner: reopenedBanner() })
    const text = k.one('[role="status"]')?.textContent ?? ''

    says(text, 'Updated course: New module on data handling')
    says(text, '2 lessons left. Your earlier completion is kept.')
    assert.equal(k.all('button').length, 0)
  })

  it('moves focus to the banner when a refresher has just re-opened the course', async () => {
    const { k, render } = await banner()
    await render({ banner: reopenedBanner() })
    assert.ok(k.w.document.activeElement === k.one('[role="status"]'), 'the button that was pressed is gone; focus lands on what replaced it')
  })

  it('does not steal focus when a re-opened banner is simply there', async () => {
    const { k } = await banner({ banner: reopenedBanner() })
    assert.ok(k.w.document.activeElement !== k.one('[role="status"]'))
  })

  it('degrades to the title alone when the version has no note, and wraps a long one', async () => {
    const plain = await banner({ banner: refresherBanner(null) })
    assert.equal((plain.k.one('[role="status"] p')?.textContent ?? '').trim(), 'A new version of this course is available')
    await disposeAll()

    const long = await banner({ banner: refresherBanner('y'.repeat(600)) })
    assert.match(long.k.one('[role="status"] p')?.className ?? '', /break-words/)
  })

  it('has no accessibility violations the markup can show', async () => {
    const refresher = await banner()
    assert.deepEqual(await axeViolations(refresher.k.one('[role="status"]')!), [])
    await refresher.render({ banner: reopenedBanner() })
    assert.deepEqual(await axeViolations(refresher.k.one('[role="status"]')!), [])
  })
})
