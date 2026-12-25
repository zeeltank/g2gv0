import assert from 'node:assert/strict'
import test from 'node:test'
import { NOT_A_CENTER, NO_CENTERS_REASON, centerChoices, centerSelectOptions, withLegacyLocations } from './center-options'

test('the rows of /org-locations become choices: ids as text, blank names and switched-off centers left out', () => {
  assert.deepEqual(
    centerChoices([
      { id: 4, name: 'Adajan', status: 1 },
      { id: '5', name: '  Bopal  ', status: '1' },
      { id: 6, name: 'Switched off', status: 0 },
      { id: 7, name: '   ', status: 1 },
      { id: 8, name: null },
      { id: 9, name: 'No status column' },
    ]),
    [{ id: '4', name: 'Adajan' }, { id: '5', name: 'Bopal' }, { id: '9', name: 'No status column' }],
  )
  assert.deepEqual(centerChoices(null), [])
  assert.deepEqual(centerChoices(undefined), [])
})

test('a select gets the center id or its name as the value and always the name as the label', () => {
  const centers = [{ id: '4', name: 'Adajan' }, { id: '5', name: 'Bopal' }]
  assert.deepEqual(centerSelectOptions(centers), [{ value: '4', label: 'Adajan' }, { value: '5', label: 'Bopal' }])
  assert.deepEqual(centerSelectOptions(centers, 'name'), [{ value: 'Adajan', label: 'Adajan' }, { value: 'Bopal', label: 'Bopal' }])
})

test('Mobility keeps every different typed location as an extra choice marked as not a configured center', () => {
  const centers = [{ id: '4', name: 'Adajan' }, { id: '5', name: 'Bopal' }]
  const options = withLegacyLocations(centers, ['adajan', ' Surat Campus ', 'Surat campus', '', null, undefined, 'Pal'])

  assert.deepEqual(options, [
    { value: 'Adajan', label: 'Adajan' },
    { value: 'Bopal', label: 'Bopal' },
    { value: 'Surat Campus', label: `Surat Campus${NOT_A_CENTER}` },
    { value: 'Pal', label: `Pal${NOT_A_CENTER}` },
  ])
})

test('with no centers every typed location is still offered, and the reason sentence is the HR dashboard\'s', () => {
  assert.deepEqual(withLegacyLocations([], ['Surat']), [{ value: 'Surat', label: `Surat${NOT_A_CENTER}` }])
  assert.match(NO_CENTERS_REASON, /No centers are set up/)
})
