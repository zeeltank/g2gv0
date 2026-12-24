import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  GENERAL_TASKS,
  choiceOfLevel,
  cleanText,
  competencyLine,
  groupTasks,
  COUNT_HELP,
  levelCards,
  levelOfChoice,
  levelOptions,
  mappedPercent,
  meaningOf,
  partlyMeasured,
  responsibilityLines,
  roleOf,
  roleSummary,
  searchGroups,
  taskStats,
} from '../../components/domain/organization/edit-employee/job-role/role-model'
import {
  changeLine,
  changesOf,
  flaggedCompetencies,
  headlineOf,
  itemTitle,
  itemsByCompetency,
  noteToSend,
  provenanceText,
  rowStatusOf,
  typeWord,
} from '../../components/domain/organization/edit-employee/competencies/competency-model'
import { levelNumber, skillRows } from '../../components/domain/organization/edit-employee/competencies/skill-model'
import { ROW } from './employee-drawer-kit'
import type { CompetencyGap, CompetencyGapRow } from '../../services/competency/gap'
import type { CapabilityChange } from '../../services/competency/capability-progress'
import type { KasbaRatingItem } from '../../services/organization/employee-profile-service'
import type { ResponsibilityLevel as LibraryLevel } from '../../services/competency/libraries'

/** The rules the Job role and Skills and competencies tabs follow, each on its own with no screen: invented people and numbers only. */

describe('the job role of a person', () => {
  it('takes the name from the role record first, then the payload, the reference list, and the directory row', () => {
    assert.equal(roleOf(ROW, { usersJobroleComponent: { jobrole: 'Senior Teacher' }, data: { userJobrole: 'Teacher' } }, null).name, 'Senior Teacher')
    assert.equal(roleOf(ROW, { data: { userJobrole: 'Class Teacher' } }, null).name, 'Class Teacher')
    const referenced = { ...ROW, jobRole: '', jobrole_id: 5 }
    assert.equal(roleOf(referenced, null, { job_roles: [{ id: 5, name: 'Accountant', department_id: 2, category: null }] } as never).name, 'Accountant')
    assert.equal(roleOf(ROW, null, null).name, 'Teacher')
  })

  it('has no role when there is no name and no allocated role', () => {
    const none = { ...ROW, jobRole: '', jobrole_id: null }
    assert.equal(roleOf(none, null, null).hasRole, false)
    assert.equal(roleOf(none, { data: { allocated_standards: 0 } }, null).hasRole, false)
    assert.equal(roleOf(none, { data: { allocated_standards: 5 } }, null).hasRole, true)
    assert.equal(roleOf({ ...none, jobrole_id: 5 }, null, null).hasRole, true)
  })

  it('prints the department of the person beside the role', () => {
    assert.equal(roleOf(ROW, null, null).department, 'Science')
    assert.equal(roleOf({ ...ROW, department_name: '' }, { data: { userDepartment: 'Commerce' } }, null).department, 'Commerce')
  })
})

describe('the role’s own responsibilities', () => {
  it('splits lines and takes bullets and numbers off the front', () => {
    assert.deepEqual(responsibilityLines('Plan lessons\n- Mark work\n* Report to parents\n1. Keep records\n2) Join meetings\n\n'), ['Plan lessons', 'Mark work', 'Report to parents', 'Keep records', 'Join meetings'])
  })

  it('splits bullets written on one line, and strips the few tags an older editor left', () => {
    assert.deepEqual(responsibilityLines('• Plan lessons • Mark work'), ['Plan lessons', 'Mark work'])
    assert.deepEqual(responsibilityLines('<ul><li>Plan lessons</li><li>Mark &amp; return work</li></ul>'), ['Plan lessons', 'Mark & return work'])
  })

  it('keeps a comparison that only looks like a tag', () => {
    assert.deepEqual(responsibilityLines('Answer parents in <5 days and >3 times a term'), ['Answer parents in <5 days and >3 times a term'])
  })

  it('is empty for nothing', () => {
    assert.deepEqual(responsibilityLines(null), [])
    assert.deepEqual(responsibilityLines('  \n '), [])
  })
})

describe('the tasks of a role', () => {
  const tasks = [
    { id: 1, critical_work_function: 'Teaching', task: 'Plan a lesson' },
    { id: 2, critical_work_function: 'Teaching', task: 'Mark a test' },
    { id: 3, critical_work_function: 'Records', task: 'Write a report' },
    { id: 4, critical_work_function: null, task: 'Attend assembly' },
    { id: 5, critical_work_function: 'Records', task: '' },
  ]

  it('groups by critical work function in the order they first appear, with a plain name for a task that has none, and drops a task with no name', () => {
    const groups = groupTasks(tasks)
    assert.deepEqual(groups.map((group) => [group.name, group.tasks.map((task) => task.id)]), [['Teaching', [1, 2]], ['Records', [3]], [GENERAL_TASKS, [4]]])
  })

  it('searches the task words, and keeps the whole group when its own name matches', () => {
    const groups = groupTasks(tasks)
    assert.deepEqual(searchGroups(groups, 'mark').map((group) => [group.name, group.tasks.length]), [['Teaching', 1]])
    assert.deepEqual(searchGroups(groups, 'RECORDS').map((group) => [group.name, group.tasks.length]), [['Records', 1]])
    assert.equal(searchGroups(groups, 'zzz').length, 0)
    assert.equal(searchGroups(groups, '  ').length, 3)
  })
})

describe('the numbers on the job role card', () => {
  const tasks = [
    { id: 1, critical_work_function: 'Teaching', task: 'Plan a lesson' },
    { id: 2, critical_work_function: 'Teaching', task: 'Mark a test' },
    { id: 3, critical_work_function: 'Records', task: 'Write a report' },
    { id: 4, critical_work_function: 'Records', task: 'File the register' },
    { id: 5, critical_work_function: null, task: 'Attend assembly' },
  ]
  const verdicts = new Map([[1, { state: 'cleared' as const }], [2, { state: 'not_cleared' as const }], [3, { state: 'unknown' as const }], [4, { state: 'unmapped' as const }], [99, { state: 'cleared' as const }]])

  it('counts the listed tasks only: mapped and not mapped add up to the tasks, and the states add up to the mapped ones', () => {
    const stats = taskStats(tasks, verdicts)
    assert.deepEqual(stats, { total: 5, mapped: 3, notMapped: 2, cleared: 1, notCleared: 1, notAssessed: 1 })
    assert.equal(stats!.mapped + stats!.notMapped, stats!.total)
    assert.equal(stats!.cleared + stats!.notCleared + stats!.notAssessed, stats!.mapped)
  })

  it('counts a task the server sent no row for as not mapped, and a row for a task that is not listed is not counted', () => {
    assert.deepEqual(taskStats(tasks.slice(0, 1), new Map()), { total: 1, mapped: 0, notMapped: 1, cleared: 0, notCleared: 0, notAssessed: 0 })
    assert.equal(taskStats(tasks, verdicts)!.cleared, 1, 'the row for task 99 is ignored')
  })

  it('has no counts while the server’s verdicts are not known, rather than counting everything as not mapped', () => {
    assert.equal(taskStats(tasks, null), null)
    assert.equal(taskStats(tasks, undefined), null)
  })

  it('gives the share of tasks mapped as a whole percentage, and 0 for no tasks', () => {
    assert.equal(mappedPercent({ total: 5, mapped: 3 }), 60)
    assert.equal(mappedPercent({ total: 3, mapped: 1 }), 33)
    assert.equal(mappedPercent({ total: 0, mapped: 0 }), 0)
  })

  it('summarises the role from the same groups: functions, tasks (the sum of the groups), responsibilities and the counts', () => {
    const groups = groupTasks(tasks)
    const summary = roleSummary(groups, ['a', 'b'], verdicts)
    assert.equal(summary.functions, 3)
    assert.equal(summary.tasks, groups.reduce((sum, group) => sum + group.tasks.length, 0))
    assert.equal(summary.tasks, summary.stats!.total)
    assert.equal(summary.responsibilities, 2)
    assert.equal(roleSummary(groups, [], null).stats, null)
  })

  it('explains each number in one short sentence, kept for the tooltip', () => {
    assert.deepEqual(Object.keys(COUNT_HELP), ['functions', 'tasks', 'responsibilities', 'mapped'])
    for (const sentence of Object.values(COUNT_HELP)) assert.ok(sentence.split(' ').length <= 20, sentence)
  })
})

describe('readiness in words', () => {
  it('writes a level that is not measured as "Not assessed", never as 0, and keeps the decimal of a level between two', () => {
    assert.equal(competencyLine({ level: null, required: 3 }), 'Not assessed, target 3')
    assert.equal(competencyLine({ level: 2.8, required: 3 }), 'Level 2.8, target 3')
    assert.equal(competencyLine({ level: 3, required: null }), 'Level 3, no target set')
    assert.equal(competencyLine({ level: 4.96, required: 5 }), 'Level 4.9, target 5', 'never rounded up into a level not reached')
  })

  it('says when a level speaks for only part of a competency', () => {
    assert.equal(partlyMeasured({ level: 2, coverage: 0.4 }), '40% measured')
    assert.equal(partlyMeasured({ level: 2, coverage: 1 }), '')
    assert.equal(partlyMeasured({ level: null, coverage: 0.4 }), '')
  })
})

describe('the level of responsibility picker', () => {
  const LEVELS = [{ number: 1, name: 'Follow' }, { number: 2, name: 'Assist' }, { number: 3, name: 'Apply' }]

  it('offers "Not set" and each level with its name, and the numbers alone when the server sent no names', () => {
    assert.deepEqual(levelOptions(LEVELS), [{ value: '', label: 'Not set' }, { value: '1', label: 'Level 1 · Follow' }, { value: '2', label: 'Level 2 · Assist' }, { value: '3', label: 'Level 3 · Apply' }])
    assert.deepEqual(levelOptions([]).map((option) => option.value), ['', '1', '2', '3', '4', '5', '6', '7'])
  })

  it('offers the cards the server’s own levels, or 1 to 7 when it sent none', () => {
    assert.deepEqual(levelCards(LEVELS), [{ number: 1, name: 'Follow' }, { number: 2, name: 'Assist' }, { number: 3, name: 'Apply' }])
    assert.deepEqual(levelCards([]).map((card) => card.number), [1, 2, 3, 4, 5, 6, 7])
    assert.deepEqual(levelCards(null).map((card) => card.name), ['', '', '', '', '', '', ''])
  })

  it('turns a choice into the number the server takes: 1 to 7, or null to clear, never a row id', () => {
    assert.equal(levelOfChoice('3'), 3)
    assert.equal(levelOfChoice(''), null)
    assert.equal(levelOfChoice('8'), null)
    assert.equal(levelOfChoice('0'), null)
    assert.equal(levelOfChoice('2.5'), null)
    assert.equal(choiceOfLevel(4), '4')
    assert.equal(choiceOfLevel(null), '')
  })
})

describe('what a level means', () => {
  const ladder: LibraryLevel[] = [
    { level: '3', guiding_phrase: 'Apply in SFIA terms', essence: 'Works on their own', guidance_notes: null, groups: [
      { name: 'Attributes', attributes: [
        { code: 'AUT', name: 'Autonomy', overall_description: 'Works under general direction in SFIA', guidance_notes: null, description: null },
        { code: 'INF', name: 'Influence', overall_description: '  ', guidance_notes: null, description: 'not used' },
      ] },
      { name: 'Business skills', attributes: [{ code: 'X', name: 'Empty', overall_description: null, guidance_notes: null, description: null }] },
    ] },
  ]

  it('takes the standard’s name out of the wording and leaves out what has no description', () => {
    assert.equal(cleanText('Apply in SFIA terms'), 'Apply terms')
    const meaning = meaningOf(ladder, 3)
    assert.equal(meaning?.phrase, 'Apply terms')
    assert.deepEqual(meaning?.groups, [{ name: 'Attributes', attributes: [{ name: 'Autonomy', description: 'Works under general direction' }] }])
  })

  it('is null for a level the ladder does not have', () => {
    assert.equal(meaningOf(ladder, 5), null)
    assert.equal(meaningOf(null, 3), null)
  })
})

/* ── competencies ───────────────────────────────────────────────────────────────────────────────────────────────────────── */

const row = (id: number, over: Partial<CompetencyGapRow> = {}): CompetencyGapRow => ({
  competency_id: id, competency_name: `Competency ${id}`, competency_code: null, required_proficiency: 3, is_mandatory: false, measured_level: 3, state: 'met', gap: null, coverage: 1, ...over,
})
const gapOf = (competencies: CompetencyGapRow[], below: Array<{ competency_id: number; kasba_item_id: number }> = [], coverage?: CompetencyGap['coverage']): CompetencyGap => ({
  user_id: 7, jobrole_id: 5, competencies, mandatory_below_required: below.map((entry) => ({ ...entry, competency_name: '', kasba_type: 'skill', item_label: null, rating: 1, required: 3 })), coverage: coverage as CompetencyGap['coverage'],
})

describe('the status of a competency, from the server’s answer alone', () => {
  it('follows the row’s own state, and never draws what the server could not confirm as a pass or a gap', () => {
    const none = new Set<number>()
    assert.equal(rowStatusOf(row(1), none), 'met')
    assert.equal(rowStatusOf(row(1, { state: 'gap', measured_level: 2, gap: 1 }), none), 'gap')
    assert.equal(rowStatusOf(row(1, { state: 'unmeasured', measured_level: null }), none), 'not_assessed')
    assert.equal(rowStatusOf(row(1, { state: 'unverified' }), none), 'unverified')
    assert.equal(rowStatusOf(row(1, { state: 'stale' }), none), 'stale')
    assert.equal(rowStatusOf(row(1, { state: 'no_target' }), none), 'no_target')
    assert.equal(rowStatusOf(row(1, { state: 'something-new' as never }), none), 'unconfirmed')
  })

  it('says a competency is mandatory below target when the server lists a mandatory item below the target, even when the level as a whole reaches it', () => {
    const flagged = flaggedCompetencies(gapOf([row(1)], [{ competency_id: 1, kasba_item_id: 10 }]))
    assert.equal(rowStatusOf(row(1), flagged), 'mandatory_below')
    assert.equal(rowStatusOf(row(1, { state: 'unmeasured', measured_level: null }), flagged), 'not_assessed', 'a reading the server has not made is not made into a shortfall')
  })

  it('makes the headline from the rows and the server’s list, and falls back to the rows when the answer carries no coverage block', () => {
    const rows = [row(1), row(2, { state: 'gap', measured_level: 2, gap: 1 }), row(3, { state: 'unmeasured', measured_level: null }), row(4, { state: 'gap', measured_level: 1, gap: 2, is_mandatory: true })]
    const gap = gapOf(rows, [{ competency_id: 4, kasba_item_id: 40 }], { competencies_required: 4, competencies_unmeasured: 1 })
    assert.deepEqual(headlineOf(gap), { met: 1, required: 4, mandatoryBelow: 1 })
    assert.deepEqual(headlineOf(gapOf(rows)), { met: 1, required: 4, mandatoryBelow: 0 })
  })
})

describe('items and their ratings', () => {
  const item = (over: Partial<KasbaRatingItem> = {}): KasbaRatingItem => ({
    kasba_item_id: 1, kasba_type: 'knowledge', item_id: 9, item_label: 'Fractions', title: 'Fractions', title_missing: false, competency_id: 1, competency_name: 'Number', required_proficiency: 3,
    is_mandatory: false, weight: '2.00', rating: null, note: null, rated_at: null, assessor_name: null, source: null, ...over,
  })

  it('writes the kind of an item in sentence case, in words', () => {
    assert.deepEqual(['knowledge', 'ability', 'skill', 'behaviour', 'attitude'].map(typeWord), ['Knowledge', 'Ability', 'Skill', 'Behaviour', 'Attitude'])
    assert.equal(typeWord(null), 'Item')
  })

  it('names an item, and says so when its library row has gone', () => {
    assert.equal(itemTitle(item()), 'Fractions')
    assert.equal(itemTitle(item({ title: null, item_label: 'Held label' })), 'Held label')
    assert.equal(itemTitle(item({ title_missing: true })), 'Library item missing')
  })

  it('orders items Knowledge, Ability, Skill, Behaviour, Attitude, then by name, under their competency', () => {
    const map = itemsByCompetency([item({ kasba_item_id: 1, kasba_type: 'attitude', title: 'B' }), item({ kasba_item_id: 2, kasba_type: 'knowledge', title: 'Z' }), item({ kasba_item_id: 3, kasba_type: 'knowledge', title: 'A' }), item({ kasba_item_id: 4, competency_id: 2 })])
    assert.deepEqual(map.get(1)?.map((entry) => entry.kasba_item_id), [3, 2, 1])
    assert.equal(map.get(2)?.length, 1)
  })

  it('sends the note again with every rating, because a rating sent without one stores none', () => {
    assert.deepEqual(noteToSend(item({ note: 'Saw it on 3 Dec' })), { note: 'Saw it on 3 Dec' }, 'a click on a number keeps the note')
    assert.deepEqual(noteToSend(item({ note: 'Old' }), 'New'), { note: 'New' }, 'a note the person wrote is sent')
    assert.deepEqual(noteToSend(item({ note: 'Old' }), ''), {}, 'a note they cleared is sent as nothing')
    assert.deepEqual(noteToSend(item()), {})
  })

  it('says who rated an item and when, and when it was self-assessed', () => {
    assert.equal(provenanceText({ assessor_name: 'Asha Patel', rated_at: '2026-12-23 10:00:00', source: 'self' }), 'Rated by Asha Patel · 23 Dec 2026 · self-assessed')
    assert.equal(provenanceText({ assessor_name: null, rated_at: null, source: null }), '')
  })
})

describe('how a competency changed', () => {
  const change = (over: Partial<CapabilityChange> = {}): CapabilityChange => ({
    id: 1, kasba_item_id: 1, kasba_type: 'skill', item_label: 'Fractions', competency_id: 1, competency_name: 'Number', course_id: null, course_title: null, old_rating: 2, new_rating: 3,
    source: 'manual', source_ref_id: null, assessor_name: 'Asha Patel', note: null, changed_at: '2026-12-23 09:30:00', ...over,
  })

  it('keeps only the lines of the competency asked for', () => {
    assert.deepEqual(changesOf([change({ id: 1 }), change({ id: 2, competency_id: 2 }), change({ id: 3, competency_id: null })], 1).map((entry) => entry.id), [1])
  })

  it('writes the day, the item, the level before and after and what caused it', () => {
    assert.deepEqual(changeLine(change()), { when: '23 Dec 2026', item: 'Fractions', from: 'Level 2', to: 'Level 3', source: 'Assessor rating · by Asha Patel' })
  })

  it('says "Date not recorded" and "First rating" rather than inventing a day or a rise from nothing', () => {
    const line = changeLine(change({ changed_at: '', old_rating: null, item_label: null, assessor_name: null, source: 'lms_quiz', course_title: 'Fractions course' }))
    assert.equal(line.when, 'Date not recorded')
    assert.equal(line.from, 'First rating')
    assert.equal(line.item, 'Whole competency')
    assert.equal(line.source, 'Course quiz · Fractions course')
  })
})

describe('the skills list', () => {
  it('reads a level as a whole number from 1 to 5, whether the server wrote a number or a text', () => {
    assert.equal(levelNumber('3'), 3)
    assert.equal(levelNumber(5), 5)
    assert.equal(levelNumber(0), null)
    assert.equal(levelNumber(6), null)
    assert.equal(levelNumber(2.5), null)
    assert.equal(levelNumber(null), null)
    assert.equal(levelNumber(''), null)
  })

  const role = (skill_id: number | null, title: string, level: number | string | null) => ({
    jobrole_skill_id: skill_id ?? 99, jobrole: 'Teacher', skill: title, skill_id, title: skill_id === null ? null : title, category: 'Teaching', sub_category: null, description: null, proficiency_level: level,
  })
  const rated = (skill_id: number, level: number | null, title = `Skill ${skill_id}`) => ({ id: skill_id * 10, user_id: 7, skill_id, skill_level: level, title, category: 'Other', sub_category: null, description: null })

  it('lists the role’s skills with what the role needs and what the person has, then the other skills the person was rated in', () => {
    const rows = skillRows({ jobroleSkills: [role(1, 'Classroom management', '3'), role(2, 'Assessment', 4), role(1, 'Classroom management', 3)], userRatedSkills: [rated(1, 2), rated(8, 4, 'Public speaking'), rated(9, null)] })
    assert.deepEqual(rows.map((entry) => [entry.skillId, entry.title, entry.needed, entry.own, entry.listed]), [
      [1, 'Classroom management', 3, 2, true],
      [2, 'Assessment', 4, null, true],
      [8, 'Public speaking', null, 4, false],
    ])
  })

  it('keeps a role skill that is not in the library, with no skill id to save under', () => {
    const rows = skillRows({ jobroleSkills: [role(null, 'Old text skill', 2)], userRatedSkills: [] })
    assert.equal(rows.length, 1)
    assert.equal(rows[0].skillId, null)
    assert.equal(rows[0].title, 'Old text skill')
  })

  it('is empty for no payload', () => {
    assert.deepEqual(skillRows(null), [])
  })
})
