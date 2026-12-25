import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { fakeBulkBackend } from './recruitment-bulk-kit'
import { myTalentScreen } from './my-talent-kit'

/**
 * Recruitment opens on its FIRST tab, Requisitions (UI rework of 25 Dec 2026, track T1). It used to open on Candidates, which is the third tab in the row, so a person who had not
 * chosen anything saw a tab that was not the first. A link that names a tab (`?tab=candidates`, the dashboard's cards and shortcuts) still opens that tab.
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>
let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

async function openRecruitment(search: string, role = 'administrator') {
  const backend = fakeBulkBackend()
  const screen = await myTalentScreen({ role, pathname: '/module/talent-management/recruitment', search, respond: backend.respond })
  active = screen
  const { RecruitmentCenter } = await import('../../components/domain/talent/recruitment/recruitment-center')
  await screen.mount(screen.k.h(RecruitmentCenter, null), 150, role)
  return screen
}

const tabs = (screen: Screen) => screen.k.all('[role="tab"]')
const openTab = (screen: Screen) => tabs(screen).find((tab) => tab.getAttribute('aria-selected') === 'true')
const hasCandidateFilterBar = (screen: Screen) => screen.k.all('input').some((input) => input.getAttribute('placeholder') === 'Search candidates...')

describe('the tab Recruitment opens on', () => {
  it('is the first tab of the row, Requisitions, when the address names no tab', async () => {
    const screen = await openRecruitment('')

    assert.equal(textOf(tabs(screen)[0]), 'Requisitions', 'it is the first tab')
    assert.equal(textOf(openTab(screen)), 'Requisitions')
    assert.equal(hasCandidateFilterBar(screen), false, 'not the Candidates list')
  })

  it('is Requisitions for a tab it does not know (a stale or mistyped link)', async () => {
    const screen = await openRecruitment('tab=nonsense')

    assert.equal(textOf(openTab(screen)), 'Requisitions')
  })

  it('is still the tab a link names: ?tab=candidates opens Candidates, ?tab=interviews opens Interviews', async () => {
    const candidates = await openRecruitment('tab=candidates')
    assert.equal(textOf(openTab(candidates)), 'Candidates')
    assert.equal(hasCandidateFilterBar(candidates), true)
    candidates.restore()
    await disposeAll()

    const interviews = await openRecruitment('tab=interviews')
    assert.equal(textOf(openTab(interviews)), 'Interviews')
  })

  it('opens Candidates for a link to Candidate assessments the role may not use (the server would only refuse it)', async () => {
    const screen = await openRecruitment('tab=candidate-assessments', 'employee')

    assert.equal(textOf(openTab(screen)), 'Candidates')
    assert.equal(tabs(screen).some((tab) => textOf(tab) === 'Candidate assessments'), false, 'the tab is not drawn for that role')
  })
})
