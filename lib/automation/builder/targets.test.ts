import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { changeTargetWord, composeTarget, describeTarget, parseTarget, personIdOf, restrictWords, roleKeyOf, targetChoices, targetChoicesWith } from './targets'

/** Hand-written expectations: the "Who" choices are the scope's words, in friendly names, minus the ones that would mean nothing for this workflow. */

const PERSONAL = ['owner', 'subject']
const DEPARTMENT = ['owner', 'subject', 'subject_manager', 'subject_department_head', 'department', 'user']
const TENANT = ['owner', 'subject', 'subject_manager', 'subject_department_head', 'user', 'role']
const ALL_LISTS = { canPickPerson: true, canPickRole: true }

const words = (choices: ReturnType<typeof targetChoices>) => choices.map((c) => c.word)
const labels = (choices: ReturnType<typeof targetChoices>) => choices.map((c) => c.label)

describe('targetChoices', () => {
  it('offers a personal workflow only Me and the person it is about, and never My team', () => {
    const choices = targetChoices({ allowed: PERSONAL, hasSubject: true, ...ALL_LISTS })
    assert.deepEqual(labels(choices), ['Me', 'The person it is about'])
    assert.ok(!words(choices).includes('team'))
  })

  it('offers a department workflow about people the whole ladder, with the department in place of the team', () => {
    assert.deepEqual(labels(targetChoices({ allowed: DEPARTMENT, hasSubject: true, ...ALL_LISTS })), [
      'Me', 'The person it is about', 'Their manager', 'Their department head', 'Everyone in the department', 'A specific person',
    ])
  })

  it('offers the whole organisation a specific person and everyone with a role', () => {
    assert.deepEqual(labels(targetChoices({ allowed: TENANT, hasSubject: true, ...ALL_LISTS })), [
      'Me', 'The person it is about', 'Their manager', 'Their department head', 'A specific person', 'Everyone with a role',
    ])
  })

  it('takes away the words that need a person it is about when the run is about nobody, so a schedule never offers "their manager"', () => {
    assert.deepEqual(labels(targetChoices({ allowed: DEPARTMENT, hasSubject: false, ...ALL_LISTS })), ['Me', 'Everyone in the department', 'A specific person'])
    assert.deepEqual(words(targetChoices({ allowed: TENANT, hasSubject: false, ...ALL_LISTS })), ['owner', 'user', 'role'])
  })

  it('takes away "a specific person" when the people could not be listed and "everyone with a role" when the roles could not', () => {
    assert.deepEqual(words(targetChoices({ allowed: TENANT, hasSubject: true, canPickPerson: false, canPickRole: true })), ['owner', 'subject', 'subject_manager', 'subject_department_head', 'role'])
    assert.deepEqual(words(targetChoices({ allowed: TENANT, hasSubject: true, canPickPerson: true, canPickRole: false })), ['owner', 'subject', 'subject_manager', 'subject_department_head', 'user'])
  })

  it('ignores a word the server sends that this screen has no name for', () => {
    assert.deepEqual(words(targetChoices({ allowed: ['owner', 'everyone_on_earth'], hasSubject: true, ...ALL_LISTS })), ['owner'])
  })

  it('gives every choice a sentence of help and uses no key in a label', () => {
    for (const choice of targetChoices({ allowed: TENANT, hasSubject: true, ...ALL_LISTS })) {
      assert.ok(choice.help.length > 10, choice.word)
      assert.ok(!choice.label.includes('_'), choice.label)
    }
  })

  it('offers nothing for a scope with no words', () => {
    assert.deepEqual(targetChoices({ allowed: [], hasSubject: true, ...ALL_LISTS }), [])
  })
})

describe('targetChoicesWith: a value already chosen is never silently dropped', () => {
  const options = { allowed: PERSONAL, hasSubject: true, ...ALL_LISTS }

  it('adds a chosen word the workflow can no longer use, marked as not available', () => {
    const choices = targetChoicesWith(options, 'team')
    assert.deepEqual(labels(choices), ['Me', 'The person it is about', 'My team (not available here)'])
    assert.equal(choices[2].unavailable, true)
  })

  it('adds nothing when the chosen word is offered, or when nothing is chosen', () => {
    assert.equal(targetChoicesWith(options, 'owner').length, 2)
    assert.equal(targetChoicesWith(options, '').length, 2)
    assert.equal(targetChoicesWith(options, 'nonsense').length, 2)
  })
})

describe('the words for the server', () => {
  it('reads a plain word, a person and a role', () => {
    assert.deepEqual(parseTarget('owner'), { word: 'owner', param: '' })
    assert.deepEqual(parseTarget('user:12'), { word: 'user', param: '12' })
    assert.deepEqual(parseTarget('role:hr_manager'), { word: 'role', param: 'hr_manager' })
  })

  it('reads an empty or unknown value as no word', () => {
    assert.deepEqual(parseTarget(''), { word: null, param: '' })
    assert.deepEqual(parseTarget(undefined), { word: null, param: '' })
    assert.deepEqual(parseTarget('somebody'), { word: null, param: 'somebody' })
  })

  it('writes a plain word as it is and a person or a role with its value', () => {
    assert.equal(composeTarget('subject_manager'), 'subject_manager')
    assert.equal(composeTarget('user', '12'), 'user:12')
    assert.equal(composeTarget('role', 'hr_manager'), 'role:hr_manager')
    assert.equal(composeTarget('user'), 'user:', 'nobody picked yet: the server asks who')
  })

  it('keeps the person or role picked when the same word is chosen again, and clears it for another word', () => {
    assert.equal(changeTargetWord('user:12', 'user'), 'user:12')
    assert.equal(changeTargetWord('user:12', 'role'), 'role:')
    assert.equal(changeTargetWord('role:hr_manager', 'owner'), 'owner')
    assert.equal(changeTargetWord('', 'user'), 'user:')
  })

  it('reads the number out of a person and the key out of a role', () => {
    assert.equal(personIdOf('user:12'), 12)
    assert.equal(personIdOf('user:'), null)
    assert.equal(personIdOf('user:abc'), null)
    assert.equal(personIdOf('owner'), null)
    assert.equal(roleKeyOf('role:hr_manager'), 'hr_manager')
    assert.equal(roleKeyOf('user:12'), '')
  })

  it('describes a choice in words', () => {
    assert.equal(describeTarget('owner'), 'Me')
    assert.equal(describeTarget('user:12', { person: 'Asha Rao' }), 'A specific person: Asha Rao')
    assert.equal(describeTarget('user:12'), 'A specific person')
    assert.equal(describeTarget('role:hr_manager'), 'Everyone with a role: HR manager')
    assert.equal(describeTarget(''), 'Nobody chosen yet')
  })
})

describe('restrictWords', () => {
  const tenant = ['owner', 'subject', 'subject_manager', 'subject_department_head', 'user', 'role']

  it('keeps every word the scope has when the field names none of its own (a notice, a task)', () => {
    assert.deepEqual(restrictWords(tenant, []), tenant)
    assert.deepEqual(restrictWords(tenant, null), tenant)
    assert.deepEqual(restrictWords(tenant, undefined), tenant)
  })

  it('narrows to the words the field allows, in the order the scope lists them, so an approval never offers "Me" or "the person it is about"', () => {
    assert.deepEqual(restrictWords(tenant, ['user', 'role', 'subject_manager', 'subject_department_head']), ['subject_manager', 'subject_department_head', 'user', 'role'])
  })

  it('never ADDS a word the scope does not have: a personal workflow, which can only reach its owner, is offered nothing to approve with', () => {
    assert.deepEqual(restrictWords(['owner', 'subject'], ['user', 'role', 'subject_manager', 'subject_department_head']), [])
  })

  it('does not change the list it is given', () => {
    const given = [...tenant]
    restrictWords(given, ['role'])
    assert.deepEqual(given, tenant)
  })
})
