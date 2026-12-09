import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  assessmentChangedLine,
  bannerFor,
  cardMarker,
  completedOnLabel,
  completedPeopleLine,
  daysProblem,
  dismissKey,
  effectChoices,
  effectLabel,
  leftToDoLine,
  lessonRequired,
  needsDialog,
  noLessonHint,
  noteProblem,
  parseDays,
  publishButtonLabel,
  publishedSentence,
  refresherSentence,
  reopenedSentence,
  saveButtonLabel,
  savedMessage,
  shortDate,
  statusToSave,
  versionBadge,
  versionLine,
  type LearnerVersion,
} from './course-versions'

/**
 * COURSE VERSIONS (S2): the rules the Course Builder and My Learning share.
 *
 * "Now" is Wednesday 9 December 2026 in every date test.
 */

const now = new Date(2026, 11, 9, 11, 0)

function row(over: Partial<LearnerVersion> = {}): LearnerVersion {
  return {
    course_id: 100,
    content_version: 2,
    completed_version: 1,
    status: 'completed',
    new_version_available: false,
    reopened: false,
    version: null,
    change_note: null,
    published_at: null,
    after_completion: null,
    left_to_do: null,
    ...over,
  }
}

describe('saving never changes the status (LMS-198)', () => {
  it('keeps a published course published on a plain save, the old bug being that Continue wrote 0', () => {
    assert.equal(statusToSave(1, 'keep'), 1)
  })

  it('keeps a draft a draft, and starts a course that has never been saved as a draft', () => {
    assert.equal(statusToSave(0, 'keep'), 0)
    assert.equal(statusToSave(null, 'keep'), 0)
    assert.equal(statusToSave(undefined, 'keep'), 0)
  })

  it('changes it only for the explicit publish and unpublish actions', () => {
    assert.equal(statusToSave(0, 'publish'), 1)
    assert.equal(statusToSave(null, 'publish'), 1)
    assert.equal(statusToSave(1, 'unpublish'), 0)
    assert.equal(statusToSave(1, 'publish'), 1)
  })

  it('says "draft" on the save button only when the course is one', () => {
    assert.equal(saveButtonLabel(0), 'Save as draft')
    assert.equal(saveButtonLabel(null), 'Save as draft')
    assert.equal(saveButtonLabel(1), 'Save changes')
  })

  it('tells the author that a published course stayed published', () => {
    assert.equal(savedMessage(1, true), 'Progress saved. The course stays published.')
    assert.equal(savedMessage(1, false), 'Changes saved. The course stays published.')
    assert.equal(savedMessage(0, true), 'Progress saved.')
    assert.equal(savedMessage(null, false), 'Draft saved.')
  })

  it('labels the publish button for what it does', () => {
    assert.equal(publishButtonLabel(0), 'Publish course')
    assert.equal(publishButtonLabel(null), 'Publish course')
    assert.equal(publishButtonLabel(1), 'Publish changes')
  })
})

describe('the lesson rule (LMS-001), and the product cards that are exempt', () => {
  it('asks every ordinary course for a lesson', () => {
    assert.equal(lessonRequired('Technical'), true)
    assert.equal(lessonRequired(''), true)
    assert.equal(lessonRequired(null), true)
    assert.equal(lessonRequired(undefined), true)
  })

  it('does not ask a product card for one, however it is cased or spaced', () => {
    assert.equal(lessonRequired('Product Learning'), false)
    assert.equal(lessonRequired('  product learning '), false)
  })

  it('hints at a missing lesson on an ordinary course with none, and never on a card or a course that has one', () => {
    assert.match(noLessonHint(0, 'Technical') ?? '', /at least one lesson/)
    assert.equal(noLessonHint(3, 'Technical'), null)
    assert.equal(noLessonHint(0, 'Product Learning'), null, 'a card is never warned about having no content')
  })
})

describe('the dialog opens only for a material change', () => {
  it('opens when the server says the lessons or the assessment changed', () => {
    assert.equal(needsDialog({ changed: true, versioning: true }), true)
  })

  it('does not open for the first publish, an unchanged course, or a server without versions', () => {
    assert.equal(needsDialog({ changed: false, versioning: true }), false)
    assert.equal(needsDialog({ changed: true, versioning: false }), false)
  })
})

describe('the change note and the days to finish', () => {
  it('asks for a note and counts characters, not bytes, between 5 and 500', () => {
    assert.match(noteProblem('') ?? '', /Say what changed/)
    assert.match(noteProblem('   ') ?? '', /Say what changed/)
    assert.match(noteProblem('abcd') ?? '', /at least 5/)
    assert.equal(noteProblem('abcde'), null)
    assert.equal(noteProblem('é'.repeat(500)), null)
    assert.match(noteProblem('x'.repeat(501)) ?? '', /under 500/)
  })

  it('trims the note before it counts', () => {
    assert.match(noteProblem('  ab  ') ?? '', /at least 5/)
    assert.equal(noteProblem('  abcde  '), null)
  })

  it('accepts an empty days box (the server default) and whole numbers from 1 to 365', () => {
    assert.equal(daysProblem(''), null)
    assert.equal(daysProblem('  '), null)
    assert.equal(daysProblem('1'), null)
    assert.equal(daysProblem('365'), null)
    for (const bad of ['0', '366', '-3', '2.5', 'soon', '1e2']) {
      assert.match(daysProblem(bad) ?? '', /whole number from 1 to 365/, bad)
    }
  })

  it('reads whole numbers only', () => {
    assert.equal(parseDays(' 30 '), 30)
    assert.equal(parseDays('30.5'), null)
    assert.equal(parseDays(''), null)
  })
})

describe('the words of the publish dialog', () => {
  it('counts the completed people in plain words', () => {
    assert.equal(completedPeopleLine(0), 'Nobody has completed this course yet, so this choice reaches no one.')
    assert.equal(completedPeopleLine(1), '1 person has completed this course.')
    assert.equal(completedPeopleLine(1204), '1,204 people have completed this course.')
  })

  it('offers three choices, none then refresher then require, in that order', () => {
    assert.deepEqual(effectChoices(12).map((choice) => choice.value), ['none', 'refresher', 'require'])
  })

  it('says what "require" does to how many people, and for how long', () => {
    const require = effectChoices(12, 14)[2]
    assert.match(require.hint, /12 completed people/)
    assert.match(require.hint, /due in 14 days/)
    assert.match(require.hint, /certificate are kept/)
    assert.match(effectChoices(1)[2].hint, /1 completed person\./)
  })

  it('does not promise people that do not exist', () => {
    assert.doesNotMatch(effectChoices(0)[2].hint, /0 completed/)
  })

  it('writes no trailing period on a short label', () => {
    for (const choice of effectChoices(3)) assert.doesNotMatch(choice.label, /\.$/)
  })

  it('mentions a replaced assessment paper only when it was replaced', () => {
    assert.match(assessmentChangedLine(true) ?? '', /must pass the new one/)
    assert.equal(assessmentChangedLine(false), null)
  })
})

describe('the version badge and the date line', () => {
  it('draws the short badge for a real version only', () => {
    assert.equal(versionBadge(3), 'v3')
    assert.equal(versionBadge(0), null)
    assert.equal(versionBadge(null), null)
  })

  it('writes the date without the year while it is this year, with it otherwise', () => {
    assert.equal(shortDate('2026-12-09 10:30:00', now), '9 Dec')
    assert.equal(shortDate('2026-12-09T10:30:00', now), '9 Dec')
    assert.equal(shortDate('2025-03-01 08:00:00', now), '1 Mar 2025')
    assert.equal(shortDate(null, now), null)
    assert.equal(shortDate('not a date', now), null)
  })

  it('writes "Version 3, published 9 Dec", and degrades without a date or a version', () => {
    assert.equal(versionLine(3, '2026-12-09 10:30:00', now), 'Version 3, published 9 Dec')
    assert.equal(versionLine(3, null, now), 'Version 3')
    assert.equal(versionLine(null, '2026-12-09 10:30:00', now), 'Not published yet')
    assert.equal(versionLine(0, null, now), 'Not published yet')
  })

  it('names each effect for the history list', () => {
    assert.equal(effectLabel('require'), 'Required for completed learners')
    assert.equal(effectLabel('refresher'), 'Refresher offered')
    assert.equal(effectLabel('none'), 'No effect on completed learners')
    assert.equal(effectLabel(null), 'No effect on completed learners')
  })
})

describe('My Learning: the banner', () => {
  it('shows a refresher banner with the note until the learner says "Not now"', () => {
    const available = row({ new_version_available: true, change_note: 'A lesson on the new refund policy', after_completion: 'refresher' })

    const banner = bannerFor(available, false)
    assert.equal(banner?.kind, 'refresher')
    assert.equal(banner?.note, 'A lesson on the new refund policy')
    assert.equal(refresherSentence(banner?.note ?? null), 'A new version of this course is available: A lesson on the new refund policy')

    assert.equal(bannerFor(available, true), null, '"Not now" hides it')
  })

  it('shows "Updated course" for a re-opened course even after a "Not now", with what is left', () => {
    const reopened = row({ reopened: true, status: 'in-progress', change_note: 'New module on data handling', left_to_do: { lessons: 2, sessions: 1 } })

    const banner = bannerFor(reopened, true)
    assert.equal(banner?.kind, 'reopened')
    assert.equal(reopenedSentence(banner?.note ?? null), 'Updated course: New module on data handling')
    assert.equal(banner && banner.kind === 'reopened' ? banner.left : null, '2 lessons and 1 session left')
  })

  it('shows nothing for a learner who is up to date, for no row at all, or for a version that asks nothing of them', () => {
    assert.equal(bannerFor(row(), false), null)
    assert.equal(bannerFor(null, false), null)
    assert.equal(bannerFor(undefined, false), null)
  })

  it('falls back to the title alone when the version has no note', () => {
    assert.equal(refresherSentence(null), 'A new version of this course is available')
    assert.equal(reopenedSentence(null), 'Updated course')
    const blank = bannerFor(row({ new_version_available: true, change_note: '   ' }), false)
    assert.equal(blank?.kind, 'refresher')
    assert.equal(blank?.note, null)
  })

  it('words what is left to do, with the right plural, and says nothing when nothing is', () => {
    assert.equal(leftToDoLine({ lessons: 1, sessions: 0 }), '1 lesson left')
    assert.equal(leftToDoLine({ lessons: 0, sessions: 3 }), '3 sessions left')
    assert.equal(leftToDoLine({ lessons: 2, sessions: 0 }), '2 lessons left')
    assert.equal(leftToDoLine({ lessons: 0, sessions: 0 }), null)
    assert.equal(leftToDoLine(null), null)
  })

  it('says "Completed on version N" only for a completed course that knows its version', () => {
    assert.equal(completedOnLabel(row({ completed_version: 2 })), 'Completed on version 2')
    assert.equal(completedOnLabel(row({ status: 'in-progress', completed_version: 1 })), null, 're-opened: not completed now')
    assert.equal(completedOnLabel(row({ completed_version: null })), null)
    assert.equal(completedOnLabel(null), null)
  })

  it('marks a card in the picker for an update, and not otherwise', () => {
    assert.equal(cardMarker(row({ new_version_available: true })), 'New version available')
    assert.equal(cardMarker(row({ reopened: true })), 'Updated, finish what is new')
    assert.equal(cardMarker(row()), null)
    assert.equal(cardMarker(undefined), null)
  })

  it('remembers "Not now" per course and per version, so the next version asks again', () => {
    assert.notEqual(dismissKey(100, 2), dismissKey(100, 3))
    assert.notEqual(dismissKey(100, 2), dismissKey(101, 2))
    assert.equal(dismissKey(100, null), dismissKey(100, 0))
  })
})

describe('what publishing just did, in one sentence', () => {
  const base = { content_version: 3, version_created: true, first_publish: false, after_completion: 'none' as const, versioning: true }

  it('says plain "published" when no version was made, or the server has no versions', () => {
    assert.equal(publishedSentence({ ...base, version_created: false }), 'Course published.')
    assert.equal(publishedSentence({ ...base, versioning: false }), 'Course published.')
  })

  it('names the first version', () => {
    assert.equal(publishedSentence({ ...base, content_version: 1, first_publish: true }), 'Course published as version 1.')
  })

  it('says only the version for "none", and the refresher for "refresher"', () => {
    assert.equal(publishedSentence(base), 'Version 3 published.')
    assert.equal(publishedSentence({ ...base, after_completion: 'refresher' }), 'Version 3 published. People who completed the course can take a refresher.')
  })

  it('counts what "require" did, in numbers that add up', () => {
    const sentence = publishedSentence({ ...base, after_completion: 'require', reopened: 12, recompleted: 9, assigned: 3, failed: 0 })
    assert.equal(sentence, 'Version 3 published. 12 people re-opened: 9 up to date at once, 3 given an assignment.')
  })

  it('says so when nobody had completed it, and when some people could not be re-opened', () => {
    assert.match(publishedSentence({ ...base, after_completion: 'require', reopened: 0 }), /Nobody had completed the course/)
    const partial = publishedSentence({ ...base, after_completion: 'require', reopened: 1, recompleted: 0, assigned: 1, failed: 2 })
    assert.match(partial, /1 person re-opened: 1 given an assignment\./)
    assert.match(partial, /2 people could not be re-opened and will be offered the refresher instead/)
  })
})
