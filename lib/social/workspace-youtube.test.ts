import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { toCalendarEvent, type SocialEventProps } from './calendar-model'
import { goesToYouTube, madeForKidsLine, postHeadline, postTitle, postUnderHeadline, viewLinkLabel, YOUTUBE_PUBLIC_NOTE } from './workspace-youtube'
import { makeItem, makePost, makeTarget, makeViewer } from './workspace-test-kit'

const youtube = (overrides: Parameters<typeof makePost>[0] = {}) => makePost({
  title: 'Meet our faculty: Dr. Rao', message: 'A short film about teaching with projects instead of tests.', made_for_kids: false,
  targets: [makeTarget({ id: 9, platform: 'youtube', account_name: 'Acme Channel' })], ...overrides,
})

describe('a post that goes to YouTube starts with its title', () => {
  it('uses the title as the first words, and the description only after it', () => {
    const post = youtube()
    assert.equal(postHeadline(post), 'Meet our faculty: Dr. Rao')
    assert.equal(postUnderHeadline(post), 'A short film about teaching with projects instead of tests.')
  })

  it('keeps the words of a post that has no title, and says nothing under them', () => {
    const post = makePost({ title: null, message: 'Admissions are open.' })
    assert.equal(postHeadline(post), 'Admissions are open.')
    assert.equal(postUnderHeadline(post), '')
  })

  it('treats a blank title, or a server that does not send one yet, as no title', () => {
    assert.equal(postTitle({ title: '   ' }), null)
    assert.equal(postTitle({ title: null }), null)
    assert.equal(postTitle({} as { title: string | null }), null)
    assert.equal(postHeadline({ title: undefined as unknown as null, message: 'Words only.' }), 'Words only.')
  })

  it('cuts a long title the way it cuts any first words', () => {
    assert.equal(postHeadline(youtube({ title: 'A'.repeat(100) }), 20), `${'A'.repeat(19)}…`)
  })
})

describe('what the drawer says about a YouTube post', () => {
  it('knows a post goes to YouTube from its accounts, and says the kids answer only then', () => {
    assert.equal(goesToYouTube(youtube()), true)
    assert.equal(goesToYouTube(makePost()), false)
    assert.equal(madeForKidsLine(youtube({ made_for_kids: true })), 'Made for kids: Yes')
    assert.equal(madeForKidsLine(youtube({ made_for_kids: false })), 'Made for kids: No')
    assert.equal(madeForKidsLine(makePost({ made_for_kids: true })), null, 'a post for another network has no such answer to show')
  })

  it('reads the kids answer the same whether it comes as true, 1 or "1"', () => {
    for (const yes of [true, 1, '1']) assert.equal(madeForKidsLine(youtube({ made_for_kids: yes as unknown as boolean })), 'Made for kids: Yes')
    for (const no of [false, 0, '0', null, undefined]) assert.equal(madeForKidsLine(youtube({ made_for_kids: no as unknown as boolean })), 'Made for kids: No')
  })

  it('names the link to a live post by where it goes', () => {
    assert.equal(viewLinkLabel('youtube'), 'View on YouTube')
    for (const platform of ['facebook_page', 'instagram_business', 'linkedin'] as const) assert.equal(viewLinkLabel(platform), 'View post')
  })

  it('says once that the video is uploaded as public, and that the channel can keep it private', () => {
    assert.match(YOUTUBE_PUBLIC_NOTE, /uploaded as public/)
    assert.match(YOUTUBE_PUBLIC_NOTE, /can keep it private/)
  })
})

describe('the calendar chip of a YouTube post', () => {
  const context = { viewer: makeViewer(), filters: { platforms: [], connectorIds: [] }, movingId: null }

  it('starts with the title and carries the description in its tooltip', () => {
    const item = makeItem({ ...youtube(), at: new Date(2027, 0, 12, 10, 30).toISOString(), at_kind: 'scheduled', status: 'scheduled' })
    const props = toCalendarEvent(item, context)?.extendedProps as SocialEventProps
    assert.equal(props.excerpt, 'Meet our faculty: Dr. Rao')
    assert.match(props.tooltip, /Meet our faculty: Dr\. Rao\nA short film about teaching/)
    assert.deepEqual(props.platforms, ['youtube'])
  })

  it('shows the YouTube logo among the others when the post goes to several networks', () => {
    const item = makeItem({
      ...youtube({ targets: [makeTarget({ id: 1, platform: 'facebook_page' }), makeTarget({ id: 2, connector_id: 2, platform: 'youtube' })] }),
      at: new Date(2027, 0, 12, 10, 30).toISOString(), at_kind: 'planned',
    })
    assert.deepEqual((toCalendarEvent(item, context)?.extendedProps as SocialEventProps).platforms, ['facebook_page', 'youtube'])
    const onlyYouTube = toCalendarEvent(item, { ...context, filters: { platforms: ['youtube'], connectorIds: [] } })
    assert.deepEqual((onlyYouTube?.extendedProps as SocialEventProps).platforms, ['youtube'])
  })
})
