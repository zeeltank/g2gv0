import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { disposeAll, w } from '../scaffolds/dom-test-kit'
import { h } from '../scaffolds/h'
import { candidateStage } from '../../hooks/use-recruitment'
import {
  DEFAULT_STAGE_LABELS,
  PIPELINE_STAGES,
  STAGE_KEY_OF,
  STAGE_OF_KEY,
  interviewingLine,
  newlyAppliedLine,
  pipelineStagesWith,
  stageLabelsOf,
  type CandidateStage,
} from '../../components/domain/talent/recruitment/recruitment-data'
import type { HiringStageKey } from '../../types/master-setup'
import { recruitmentService } from '../../services/talent/recruitment'
import { STAGE_KEYS, readStageList } from '../master-setup/hiring-stages'
import { fakeBulkBackend, type AppRow } from './recruitment-bulk-kit'
import { failure, myTalentScreen, type Call, type Responder } from './my-talent-kit'
import { ROWS, STATUSES, TODAY, kanbanOf, stagesAnswer } from './recruitment-hiring-stages-kit'

/**
 * The Recruitment screens and the organisation's hiring stages (Master setup > Hiring stages), without the board itself: where a card is, which word each stage has, and what the
 * screens do when the server does not answer. The server's list is shaped as the contract writes it (`GET /api/talent/hiring-stages` answers
 * `{status: 1, data: {stages: [{key, label, default_label, statuses, move_status}]}}`); the stored statuses are the nine the Talent controller lists.
 */

describe('the stage of a card, with no list from the server: what the screen always did', () => {
  it('puts each of the nine stored statuses where it has always put it', () => {
    for (const [status, stage] of TODAY) assert.equal(candidateStage(status), stage, status)
  })

  it('reads a status whatever its capitals and the spaces around it, and a part of a word as the rules always did', () => {
    assert.equal(candidateStage('  SHORTLISTED '), 'Screened')
    assert.equal(candidateStage('Interviewed'), 'Interview')
    assert.equal(candidateStage('Offer Sent'), 'Offer')
  })

  it('puts a status it does not know in Applied, and a finished screening in Screened', () => {
    assert.equal(candidateStage('Whatever'), 'Applied')
    assert.equal(candidateStage(''), 'Applied')
    assert.equal(candidateStage(undefined as unknown as string), 'Applied')
    assert.equal(candidateStage('Pending Review', true), 'Screened')
    assert.equal(candidateStage('Whatever', true), 'Screened')
    assert.equal(candidateStage('Rejected', true), 'Rejected', 'a rejection is not undone by a screening')
    assert.equal(candidateStage('Hired', true), 'Hired')
  })

  it('is the same with a list that is null as with no list', () => {
    for (const [status, stage] of TODAY) assert.equal(candidateStage(status, false, null), stage, status)
  })
})

describe('the stage of a card, with the server’s list', () => {
  const list = readStageList(stagesAnswer())!

  it('puts each of the nine stored statuses where the server puts it, which is where the screen has always put it', () => {
    for (const [status, stage] of TODAY) assert.equal(candidateStage(status, false, list), stage, status)
  })

  it('puts an application that is just applied but has a finished screening in Screened, and nothing else', () => {
    assert.equal(candidateStage('Pending Review', true, list), 'Screened')
    assert.equal(candidateStage('Assessment', true, list), 'Assessment')
    assert.equal(candidateStage('Rejected', true, list), 'Rejected')
    assert.equal(candidateStage('Hired', true, list), 'Hired')
  })

  it('goes by the server’s list when it puts a status somewhere else', () => {
    const moved = readStageList(stagesAnswer({}, { ...STATUSES, screened: ['Under Review'], assessment: ['Assessment', 'Shortlisted'] }))!
    assert.equal(candidateStage('Shortlisted', false, moved), 'Assessment')
    assert.equal(candidateStage('Shortlisted'), 'Screened', 'and without the list it is where it always was')
  })

  it('goes by the screen’s own rules for a status the server does not list, and for a step it lists none for', () => {
    assert.equal(candidateStage('Interviewed', false, list), 'Interview')
    assert.equal(candidateStage('Whatever', false, list), 'Applied')
    assert.equal(candidateStage('Whatever', true, list), 'Screened')

    const partial = readStageList(stagesAnswer({}, { ...STATUSES, interview: [], hired: [] }))!
    assert.equal(candidateStage('Interview Scheduled', false, partial), 'Interview', 'no status listed for the step: the rules decide')
    assert.equal(candidateStage('Completed', false, partial), 'Hired')

    const only = readStageList({ data: { stages: [{ key: 'offer', statuses: ['Pending Review'] }] } })!
    assert.equal(candidateStage('Pending Review', false, only), 'Offer', 'a list with one step is still the server’s word for that status')
    assert.equal(candidateStage('Hired', false, only), 'Hired')
  })

  it('knows the server’s key of each stage the screen names, and the stage of each key', () => {
    for (const [stage, key] of Object.entries(STAGE_KEY_OF) as Array<[CandidateStage, HiringStageKey]>) assert.equal(STAGE_OF_KEY[key], stage)
    assert.deepEqual(STAGE_KEYS.map((key) => STAGE_OF_KEY[key]), ['Applied', 'Screened', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected'])
  })
})

describe('the words of the stages', () => {
  it('start as the owner’s seven, and are the labels the board always had', () => {
    assert.deepEqual({ ...DEFAULT_STAGE_LABELS }, { Applied: 'Applied', Screened: 'Screened', Assessment: 'Assessment', Interview: 'Interview', Offer: 'Offer', Hired: 'Hired', Rejected: 'Rejected' })
    assert.deepEqual(PIPELINE_STAGES.map((stage) => [stage.id, stage.label]), [['Applied', 'Applied'], ['Screened', 'Screened'], ['Assessment', 'Assessment'], ['Interview', 'Interview'], ['Offer', 'Offer'], ['Hired', 'Hired']])
    assert.deepEqual(PIPELINE_STAGES.map((stage) => stage.color), ['bg-muted-foreground/20', 'bg-primary/20', 'bg-warning/20', 'bg-primary/30', 'bg-success/20', 'bg-success/30'], 'the board’s colours are not the server’s business')
  })

  it('come from the server’s list, and a stage it gives no word for keeps its own', () => {
    const labels = stageLabelsOf(readStageList(stagesAnswer({ screened: 'Reviewed', offer: 'Proposal', rejected: 'Declined' })))
    assert.deepEqual({ ...labels }, { Applied: 'Applied', Screened: 'Reviewed', Assessment: 'Assessment', Interview: 'Interview', Offer: 'Proposal', Hired: 'Hired', Rejected: 'Declined' })

    const some = stageLabelsOf(readStageList({ data: { stages: [{ key: 'hired', label: 'Joined' }] } }))
    assert.deepEqual({ ...some }, { ...DEFAULT_STAGE_LABELS, Hired: 'Joined' })
  })

  it('are the defaults, as the very same object, for no list and for a list that renames nothing', () => {
    assert.equal(stageLabelsOf(null), DEFAULT_STAGE_LABELS)
    assert.equal(stageLabelsOf(undefined), DEFAULT_STAGE_LABELS)
    assert.equal(stageLabelsOf(readStageList(stagesAnswer())), DEFAULT_STAGE_LABELS)
    assert.equal(stageLabelsOf(readStageList({ data: [] })), DEFAULT_STAGE_LABELS)
  })

  it('put the organisation’s words on the columns of the board, and nothing else', () => {
    const labels = stageLabelsOf(readStageList(stagesAnswer({ screened: 'Reviewed', hired: 'Joined' })))
    const columns = pipelineStagesWith(labels)
    assert.deepEqual(columns.map((stage) => stage.id), PIPELINE_STAGES.map((stage) => stage.id), 'the stages and their order are fixed')
    assert.deepEqual(columns.map((stage) => stage.label), ['Applied', 'Reviewed', 'Assessment', 'Interview', 'Offer', 'Joined'])
    assert.deepEqual(columns.map((stage) => stage.color), PIPELINE_STAGES.map((stage) => stage.color))
    assert.equal(PIPELINE_STAGES[1].label, 'Screened', 'the defaults are not changed under anyone')
  })

  it('leave the board as it was with the default words', () => {
    assert.equal(pipelineStagesWith(), PIPELINE_STAGES)
    assert.equal(pipelineStagesWith(DEFAULT_STAGE_LABELS), PIPELINE_STAGES)
  })

  it('say the two lines under the figures as they always did while the stage keeps its standard word, and by the organisation’s word when it does not', () => {
    assert.equal(newlyAppliedLine(5, DEFAULT_STAGE_LABELS), '5 newly applied')
    assert.equal(interviewingLine(2, DEFAULT_STAGE_LABELS), '2 interviewing')
    const renamed = stageLabelsOf(readStageList(stagesAnswer({ applied: 'New', interview: 'Meeting' })))
    assert.equal(newlyAppliedLine(5, renamed), '5 in New')
    assert.equal(interviewingLine(2, renamed), '2 in Meeting')
    assert.equal(newlyAppliedLine(1, stageLabelsOf(readStageList(stagesAnswer({ screened: 'Reviewed' })))), '1 newly applied', 'renaming another stage changes neither line')
  })
})

describe('asking the server for the stages', () => {
  interface Seen {
    method: string
    path: string
    search: string
    headers: Record<string, string>
  }

  let seen: Seen[] = []
  let answer: { status?: number; body: unknown } = { body: stagesAnswer() }
  const original = globalThis.fetch

  beforeEach(() => {
    seen = []
    w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 6, user_id: 28, user_profile_id: 4, syear: 2026 }))
    globalThis.fetch = (async (input: unknown, init?: { method?: string; headers?: Record<string, string> }) => {
      const url = new URL(String(input), 'http://test.local')
      seen.push({ method: init?.method ?? 'GET', path: url.pathname, search: url.search, headers: init?.headers ?? {} })

      return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'Content-Type': 'application/json' } })
    }) as typeof fetch
  })

  afterEach(() => {
    globalThis.fetch = original
    w.localStorage.clear()
    answer = { body: stagesAnswer() }
  })

  it('reads GET /talent/hiring-stages, sends nothing that names an organisation or a person, and gives back the seven stages in order', async () => {
    answer = { body: stagesAnswer({ screened: 'Reviewed' }) }
    const stages = await recruitmentService.getHiringStages()

    assert.equal(seen.length, 1)
    assert.equal(seen[0].method, 'GET')
    assert.ok(seen[0].path.endsWith('/talent/hiring-stages'), seen[0].path)
    assert.equal(seen[0].search, '', 'no query: no sub_institute_id, no user_id and no token in the address')
    assert.equal(seen[0].headers.Authorization, 'Bearer test-token', 'the token goes in the header')
    assert.deepEqual(stages?.map((stage) => stage.key), [...STAGE_KEYS])
    assert.deepEqual(stages?.[1], { key: 'screened', label: 'Reviewed', defaultLabel: 'Screened', statuses: ['Under Review', 'Shortlisted'], moveStatus: 'Shortlisted' })
  })

  it('gives null for an answer that holds no list, such as a server that has not been given the route', async () => {
    answer = { body: { status: true, message: 'ok', data: [] } }
    assert.equal(await recruitmentService.getHiringStages(), null)
    answer = { body: { status: 1, data: { stages: 'soon' } } }
    assert.equal(await recruitmentService.getHiringStages(), null)
  })

  it('fails as any other read does when the server refuses or breaks, so the screen can choose to carry on', async () => {
    answer = { status: 403, body: { message: 'You do not have permission to perform this action.' } }
    await assert.rejects(() => recruitmentService.getHiringStages(), (error: unknown) => (error as { status?: number }).status === 403)
    answer = { status: 500, body: { message: 'Server error' } }
    await assert.rejects(() => recruitmentService.getHiringStages(), (error: unknown) => (error as { status?: number }).status === 500)
  })
})

/* ------------------------------------------------------------------ *
 * The screen's own data: what the hook hands the board
 * ------------------------------------------------------------------ */

interface Options {
  /** What `GET /talent/hiring-stages` answers. Left out, the stand-in does not know the route (a 200 with an empty list). */
  stages?: unknown
  /** The rows the board is made of: the default is all nine statuses. An empty list leaves only the application list to make cards from. */
  kanban?: AppRow[]
  extra?: Record<string, unknown>
}

async function mountData(options: Options = {}) {
  const backend = fakeBulkBackend({ applications: ROWS })
  const respond: Responder = (call: Call) => {
    if (call.method === 'GET' && call.path.endsWith('/talent/hiring-stages')) return options.stages
    if (call.method === 'GET' && call.path.endsWith('/candidate')) return kanbanOf(options.kanban ?? ROWS, options.extra)

    return backend.respond(call)
  }
  const screen = await myTalentScreen({ role: 'administrator', pathname: '/module/talent-management/recruitment', respond })
  const { useRecruitment } = await import('../../hooks/use-recruitment')

  function Probe() {
    const data = useRecruitment()

    return h('div', { 'data-probe': true }, JSON.stringify({ loading: data.loading, labels: data.stageLabels, same: data.stageLabels === DEFAULT_STAGE_LABELS, cards: data.candidates.map((card) => [card.name, card.stage]), counts: data.stageCounts }))
  }

  await screen.mount(h(Probe, null), 200, 'administrator')

  const read = () => JSON.parse(screen.k.one('[data-probe]')?.textContent ?? '{}') as { loading: boolean; labels: Record<string, string>; same: boolean; cards: Array<[string, string]>; counts: Record<string, number> }

  return { screen, read, asked: () => screen.to('/talent/hiring-stages') }
}

let active: Awaited<ReturnType<typeof mountData>> | null = null

afterEach(async () => {
  active?.screen.restore()
  active = null
  await disposeAll()
})

const open = async (options: Options = {}) => {
  active = await mountData(options)

  return active
}

/** What each of the nine rows is called and where the board puts it. */
const TODAYS_CARDS = TODAY.map(([status, stage]) => [`${status} Row`, stage])

describe('the board’s data, with the server’s list', () => {
  it('asks once for the stages, with no organisation and no person in the address', async () => {
    const opened = await open({ stages: stagesAnswer() })
    assert.equal(opened.asked().length, 1)
    assert.equal(opened.asked()[0].method, 'GET')
    assert.equal(opened.asked()[0].search, '')
    assert.equal(opened.asked()[0].headers.Authorization, 'Bearer test-token')
  })

  it('hands the screen the organisation’s words, with the default word for a stage it did not rename', async () => {
    const opened = await open({ stages: stagesAnswer({ screened: 'Reviewed', offer: 'Proposal' }) })
    assert.deepEqual(opened.read().labels, { Applied: 'Applied', Screened: 'Reviewed', Assessment: 'Assessment', Interview: 'Interview', Offer: 'Proposal', Hired: 'Hired', Rejected: 'Rejected' })
    assert.equal(opened.read().same, false)
  })

  it('puts every card where the server’s list puts it, and counts them the same', async () => {
    const opened = await open({ stages: stagesAnswer({ screened: 'Reviewed' }) })
    assert.deepEqual(opened.read().cards, TODAYS_CARDS)
    assert.deepEqual(opened.read().counts, { Applied: 1, Screened: 2, Assessment: 1, Interview: 1, Offer: 1, Hired: 2 }, 'the rejected one is not counted')
  })

  it('follows the server’s list when it puts a status somewhere else', async () => {
    const opened = await open({ stages: stagesAnswer({}, { ...STATUSES, screened: ['Under Review'], assessment: ['Assessment', 'Shortlisted'] }) })
    const cards = new Map(opened.read().cards)
    assert.equal(cards.get('Shortlisted Row'), 'Assessment')
    assert.equal(cards.get('Under Review Row'), 'Screened')
  })

  it('puts a card made from the application list alone where the server’s list puts it', async () => {
    const opened = await open({ stages: stagesAnswer({}, { ...STATUSES, screened: ['Under Review'], assessment: ['Assessment', 'Shortlisted'] }), kanban: [] })
    const cards = new Map(opened.read().cards)
    assert.equal(opened.read().cards.length, 9)
    assert.equal(cards.get('Shortlisted Row'), 'Assessment')
    assert.equal(cards.get('Completed Row'), 'Hired')
  })

  it('puts a card that is just applied but has a finished screening in Screened', async () => {
    const opened = await open({ stages: stagesAnswer(), kanban: [ROWS[0]], extra: { screening_completed: true } })
    const cards = new Map(opened.read().cards)
    assert.equal(cards.get('Pending Review Row'), 'Screened', 'the board’s own row says its screening is finished')
    assert.equal(cards.get('Assessment Row'), 'Assessment', 'a card made from the application list alone has no such flag and is where its status puts it')
  })
})

describe('the board’s data, when the server does not give the stages', () => {
  const kinds: Array<[string, unknown]> = [
    ['it does not know the route', undefined],
    ['it answers with an empty list', { status: true, message: 'ok', data: [] }],
    ['it answers in a shape that is not a list', { status: 1, data: { stages: 'soon' } }],
    ['it refuses', failure(403, 'You do not have permission to perform this action.')],
    ['it breaks', failure(500, 'Server error')],
    ['it says the route is not there', failure(404, 'Not found')],
  ]

  for (const [what, stages] of kinds) {
    it(`keeps today’s words and today’s rules when ${what}`, async () => {
      const opened = await open({ stages })
      const data = opened.read()
      assert.equal(data.loading, false, 'the screen still loads')
      assert.deepEqual({ ...data.labels }, { ...DEFAULT_STAGE_LABELS })
      assert.equal(data.same, true, 'the words are the defaults themselves')
      assert.deepEqual(data.cards, TODAYS_CARDS)
    })
  }

  it('keeps today’s rule for a finished screening too', async () => {
    const opened = await open({ kanban: [ROWS[0]], extra: { screening_completed: true } })
    assert.equal(new Map(opened.read().cards).get('Pending Review Row'), 'Screened')
  })
})
