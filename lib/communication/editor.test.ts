import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { buildCreateBody, buildUpdateBody, EMPTY_ACCOUNT_FORM, hasChanges, hasTypedText, initialAccountForm } from './accounts'
import { applyPreset, EMAIL_PRESETS } from './presets'
import { createDebouncer, describeSms, insertAtCursor, variableToken, type Timers } from './variables'

/** A clock the test turns by hand: nothing here waits for real time. */
function fakeTimers() {
  let next = 1
  const pending = new Map<number, () => void>()
  const timers: Timers = {
    set: (run) => {
      const id = next++
      pending.set(id, run)
      return id
    },
    clear: (handle) => {
      pending.delete(handle as number)
    },
  }

  return { timers, fire: () => [...pending.entries()].forEach(([id, run]) => { pending.delete(id); run() }), count: () => pending.size }
}

describe('putting a variable at the cursor', () => {
  it('writes variables the way the server reads them', () => {
    assert.equal(variableToken('employee_name'), '{payload.employee_name}')
  })

  it('inserts at the cursor and puts the cursor after the inserted text', () => {
    const result = insertAtCursor('Dear , welcome', 5, 5, variableToken('name'))

    assert.equal(result.value, 'Dear {payload.name}, welcome')
    assert.equal(result.cursor, 5 + '{payload.name}'.length)
  })

  it('replaces what is selected', () => {
    assert.equal(insertAtCursor('Hello NAME!', 6, 10, '{payload.name}').value, 'Hello {payload.name}!')
  })

  it('appends when the box never had focus, and never throws on an out-of-range selection', () => {
    assert.equal(insertAtCursor('Hi ', null, null, '{payload.name}').value, 'Hi {payload.name}')
    assert.equal(insertAtCursor('Hi', 99, 120, 'X').value, 'HiX')
    assert.equal(insertAtCursor('Hi', -4, 1, 'X').value, 'Xi')
  })
})

describe('holding the preview back until typing pauses', () => {
  it('runs only the last of a burst of calls', () => {
    const clock = fakeTimers()
    const debouncer = createDebouncer(500, clock.timers)
    const ran: string[] = []

    debouncer.call(() => ran.push('first'))
    debouncer.call(() => ran.push('second'))
    debouncer.call(() => ran.push('third'))

    assert.equal(clock.count(), 1)
    clock.fire()
    assert.deepEqual(ran, ['third'])
  })

  it('runs nothing after cancel, so a closed editor makes no request', () => {
    const clock = fakeTimers()
    const debouncer = createDebouncer(500, clock.timers)
    let ran = 0

    debouncer.call(() => { ran++ })
    debouncer.cancel()
    clock.fire()

    assert.equal(ran, 0)
  })

  it('can be used again after it ran', () => {
    const clock = fakeTimers()
    const debouncer = createDebouncer(500, clock.timers)
    let ran = 0

    debouncer.call(() => { ran++ })
    clock.fire()
    debouncer.call(() => { ran++ })
    clock.fire()

    assert.equal(ran, 2)
  })
})

describe('the preview line for text messages', () => {
  it('says how many text messages the text costs, in plain words', () => {
    assert.equal(describeSms({ encoding: 'GSM-7', characters: 187, segments: 2 }), 'Counts as 2 text messages (187 characters; standard characters).')
    assert.match(describeSms({ encoding: 'UCS-2', characters: 40, segments: 1 }) ?? '', /1 text message \(40 characters; it has special characters/)
    assert.equal(describeSms(undefined), null)
  })
})

describe('the mail provider presets', () => {
  it('fill only the server and the port', () => {
    assert.deepEqual(applyPreset('gmail', { server: '', port: '' }), { server: 'smtp.gmail.com', port: '587' })
    assert.deepEqual(applyPreset('microsoft365', { server: 'x', port: '25' }), { server: 'smtp.office365.com', port: '587' })
  })

  it('leave what was typed alone for Other', () => {
    assert.deepEqual(applyPreset('other', { server: 'mail.example.test', port: '2525' }), { server: 'mail.example.test', port: '2525' })
  })

  it('tell the person that Gmail needs an app password', () => {
    assert.match(EMAIL_PRESETS.find((preset) => preset.id === 'gmail')?.note ?? '', /app password/i)
  })
})

describe('the account forms', () => {
  const email = { ...EMPTY_ACCOUNT_FORM, label: 'HR mailbox', module_key: 'hrit_management', from_address: 'hr@example.test', server: 'mail.example.test', port: '587', password: 'FAKE-KEY-123' }

  it('send every filled box on create, with the port as a number', () => {
    assert.deepEqual(buildCreateBody('email', email), {
      channel: 'email',
      label: 'HR mailbox',
      fields: { module_key: 'hrit_management', from_address: 'hr@example.test', server: 'mail.example.test', port: 587, password: 'FAKE-KEY-123' },
    })
  })

  it('send only what was typed on edit: an untouched box is left out, so the server keeps what it has', () => {
    const body = buildUpdateBody('email', { ...EMPTY_ACCOUNT_FORM, server: 'mail.example.test' })

    assert.deepEqual(body, { fields: { server: 'mail.example.test' } })
  })

  it('never send the module of a mailbox on edit, and never an empty secret', () => {
    const body = buildUpdateBody('email', { ...email, password: '' })

    assert.equal('module_key' in body.fields, false)
    assert.equal('password' in body.fields, false)
  })

  it('build the SMS and WhatsApp bodies from their own field names', () => {
    const sms = buildCreateBody('sms', { ...EMPTY_ACCOUNT_FORM, url: 'https://sms.example.test/send?', pram: 'FAKE-KEY-123', mobile_var: '&To=', text_var: '&Text=' })
    const wa = buildCreateBody('whatsapp', { ...EMPTY_ACCOUNT_FORM, user_whatsapp_no: '+15550100', phone_number_id: '1234567890', access_token: 'FAKE-KEY-123' })

    assert.deepEqual(Object.keys(sms.fields).sort(), ['mobile_var', 'pram', 'text_var', 'url'])
    assert.deepEqual(Object.keys(wa.fields).sort(), ['access_token', 'phone_number_id', 'user_whatsapp_no'])
  })

  it('open an edit with what the list returned, never with a secret, and send only what changed', () => {
    const initial = initialAccountForm({
      label: 'HR mailbox',
      fields: { module_key: 'hrit_management', from_address: 'hr@example.test', from_name: 'HR', server: 'mail.example.test', port: 587, password: 'SHOULD-NOT-APPEAR' },
    })

    assert.equal(initial.label, 'HR mailbox')
    assert.equal(initial.server, 'mail.example.test')
    assert.equal(initial.port, '587')
    assert.equal(initial.password, '', 'a secret box is never filled')
    assert.equal(hasChanges(initial, initial), false)

    const changed = { ...initial, server: 'smtp.other.test' }

    assert.equal(hasChanges(changed, initial), true)
    assert.deepEqual(buildUpdateBody('email', changed, initial), { fields: { server: 'smtp.other.test' } })
    assert.deepEqual(buildUpdateBody('email', initial, initial), { fields: {} })
  })

  it('send a new name and a replaced secret on an edit, and nothing else', () => {
    const initial = initialAccountForm({ label: 'HR mailbox', fields: { from_address: 'hr@example.test', server: 'mail.example.test', port: 587 } })

    assert.deepEqual(
      buildUpdateBody('email', { ...initial, label: 'People mailbox', password: 'FAKE-KEY-123' }, initial),
      { label: 'People mailbox', fields: { password: 'FAKE-KEY-123' } },
    )
  })

  it('know whether anything was typed', () => {
    assert.equal(hasTypedText(EMPTY_ACCOUNT_FORM), false)
    assert.equal(hasTypedText({ ...EMPTY_ACCOUNT_FORM, server: ' x ' }), true)
  })
})
