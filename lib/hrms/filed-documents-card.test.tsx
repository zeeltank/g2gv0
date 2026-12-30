import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { disposeAll, kit, w } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { CONTEXT, FILED, FORMER, NOTHING, bytes, deferred, refusal } from './filed-documents-kit'
import type { FiledDocumentsService } from '../../components/domain/hrms/hrit/my-hr/components/FiledDocuments'

/**
 * "Documents filed for you" on My HR (exit closes the doors), the real card in a fake browser with a fake service that answers from a script and writes down what it was asked. Pinned here:
 * its four states (loading, nothing filed, failed with the server's own sentence and "Try again", no permission in one plain sentence), one row per document with its title, its kind in plain
 * words and its date, a Download button per row that asks for that document's id and nothing else, and that there is no way to change anything: only the list and the download are ever asked
 * of the server. Nothing here reaches a network.
 */

type Call = [method: string, ...args: unknown[]]
type Kit = Awaited<ReturnType<typeof kit>>

interface Script {
  /** Answers the nth time the list is asked for (1 for the first). */
  documents?: (nth: number) => unknown
  /** Answers one download, by the id asked for. */
  fetchDocument?: (id: number, nth: number) => unknown
}

function fake(script: Script = {}) {
  const calls: Call[] = []
  const saved: Array<[fileName: string, bytes: Blob]> = []
  let listed = 0
  let fetched = 0

  const service = {
    documents: async (...args: unknown[]) => {
      calls.push(['documents', ...args])
      listed += 1
      return script.documents ? script.documents(listed) : FILED
    },
    fetchDocument: async (...args: unknown[]) => {
      calls.push(['fetchDocument', ...args])
      fetched += 1
      return script.fetchDocument ? script.fetchDocument(args[0] as number, fetched) : bytes()
    },
  }

  return {
    service: service as unknown as FiledDocumentsService,
    calls,
    saved,
    save: (fileName: string, blob: Blob) => {
      saved.push([fileName, blob])
    },
    asked: (method: string) => calls.filter((call) => call[0] === method),
  }
}

type Fake = ReturnType<typeof fake>

async function open(f: Fake) {
  const k = await kit()
  const { FiledDocuments } = await import('../../components/domain/hrms/hrit/my-hr/components/FiledDocuments')
  await k.render(k.h(FiledDocuments, { context: CONTEXT, service: f.service, save: f.save }))
  await settle(k, 6, 8)

  return k
}

const body = (k: Kit) => textOf(k.w.document.body)
const rows = (k: Kit) => k.all('li')
const downloads = (k: Kit) => k.all('li button')
const H11 = /(^|\s)h-11(\s|$)/

beforeEach(() => {
  w.localStorage.clear()
  w.sessionStorage.clear()
})

afterEach(disposeAll)

describe('the card', () => {
  it('has the heading "Documents filed for you" and one sentence that says what can be done', async () => {
    const k = await open(fake())

    assert.equal(textOf(k.one('h2')), 'Documents filed for you')
    assert.match(body(k), /Letters and certificates filed on your record\. You can download them here\./)
  })
})

describe('loading', () => {
  it('is a busy status, labelled for a screen reader, with the heading above it and nothing else', async () => {
    const held = deferred<unknown>()
    const k = await open(fake({ documents: () => held.promise }))
    const status = k.one('[role="status"]')

    assert.ok(status, 'a status')
    assert.equal(status.getAttribute('aria-busy'), 'true')
    assert.equal(status.getAttribute('aria-label'), 'Loading your filed documents')
    assert.match(body(k), /Documents filed for you/)
    assert.equal(rows(k).length, 0)
    assert.doesNotMatch(body(k), /No documents are filed/)
    assert.equal(k.all('button').length, 0, 'nothing to press while it loads')

    await k.act(async () => held.resolve(FILED))
    await settle(k, 4, 5)

    assert.equal(rows(k).length, 3, 'and the list takes its place when it arrives')
    assert.equal(k.all('[role="status"]').length, 0)
  })

  it('asks for the list once, and with nothing but the person’s own context', async () => {
    const f = fake()
    await open(f)

    assert.deepEqual(f.asked('documents'), [['documents', CONTEXT]])
  })
})

describe('nothing filed', () => {
  it('says "No documents are filed on your record." and has nothing to press', async () => {
    const k = await open(fake({ documents: () => NOTHING }))

    assert.match(body(k), /No documents are filed on your record\./)
    assert.equal(k.all('button').length, 0)
    assert.equal(rows(k).length, 0)
  })

  it('says it for a list the server sent as nothing at all', async () => {
    const k = await open(fake({ documents: () => ({ status: 200 }) }))

    assert.match(body(k), /No documents are filed on your record\./)
  })
})

describe('failed', () => {
  it('says the server’s own sentence in an alert, with "Try again" 44 pixels high, and no list', async () => {
    const k = await open(fake({ documents: () => Promise.reject(refusal('The documents could not be read just now.', 500)) }))
    const alert = k.one('[role="alert"]')

    assert.ok(alert, 'an alert')
    assert.match(textOf(alert), /The documents could not be read just now\./)
    const retry = k.withText('Try again')
    assert.ok(retry, 'a "Try again" button')
    assert.match(retry.className, H11)
    assert.ok(alert.contains(retry), 'in the alert')
    assert.equal(rows(k).length, 0)
    assert.doesNotMatch(body(k), /No documents are filed/, 'a failed read is not "nothing filed"')
  })

  it('asks again when "Try again" is pressed, and shows the list when it works', async () => {
    const f = fake({ documents: (nth) => (nth === 1 ? Promise.reject(refusal('The documents could not be read just now.', 500)) : FILED) })
    const k = await open(f)

    await k.click(k.withText('Try again')!)
    await settle(k, 6, 8)

    assert.equal(f.asked('documents').length, 2)
    assert.equal(rows(k).length, 3)
    assert.equal(k.withText('Try again'), null)
    assert.equal(k.all('[role="alert"]').length, 0)
  })

  it('says the card’s own sentence when the server gave none (its status line is not a sentence for a person)', async () => {
    const k = await open(fake({ documents: () => Promise.reject(refusal('API Error: 500 Internal Server Error', 500)) }))

    assert.match(textOf(k.one('[role="alert"]')), /Your filed documents could not be loaded\./)
    assert.doesNotMatch(body(k), /API Error|500/)
  })

  it('says the server could not be reached when there was no answer, with "Try again"', async () => {
    const k = await open(fake({ documents: () => Promise.reject(new TypeError('Failed to fetch')) }))

    assert.match(textOf(k.one('[role="alert"]')), /The server could not be reached\. Check the connection and try again\./)
    assert.ok(k.withText('Try again'), 'a "Try again" button')
    assert.doesNotMatch(body(k), /Failed to fetch/)
  })
})

describe('no permission', () => {
  it('says one plain sentence, not the server’s generic one, and has nothing to press', async () => {
    const k = await open(fake({ documents: () => Promise.reject(refusal('This action is unauthorized.', 403)) }))

    assert.match(body(k), /You do not have permission to see the documents filed on your record\./)
    assert.doesNotMatch(body(k), /unauthorized/i)
    assert.equal(k.all('[role="alert"]').length, 0, 'it is not an error to try again')
    assert.equal(k.all('button').length, 0)
  })

  it('says the server’s own sentence, and has nothing to press, when the server refused with a word of its own', async () => {
    const error = Object.assign(refusal(FORMER, 403), { refusalCode: 'former_employee' })
    const k = await open(fake({ documents: () => Promise.reject(error) }))

    assert.ok(body(k).includes(FORMER), 'the server’s own sentence')
    assert.equal(k.all('button').length, 0)
    assert.doesNotMatch(body(k), /You do not have permission/)
  })
})

describe('the list', () => {
  it('has one row per document in the server’s order: its title, its kind in plain words and its date as a person reads it', async () => {
    const k = await open(fake())

    assert.deepEqual(rows(k).map(textOf), [
      'Relieving letter Dated 18 Dec 2026 Download',
      'Experience letter for Asha Patel Experience letter · Filed on 19 Dec 2026 Download',
      'Form 16 2026 Form 16 · Dated 1 Apr 2026 Download',
    ])
    assert.doesNotMatch(body(k), /\d{4}-\d{2}-\d{2}/, 'no date the way a machine writes it')
  })

  it('is a list when it holds one document: one row, and not "nothing filed"', async () => {
    const k = await open(fake({ documents: () => ({ ...FILED, data: [FILED.data[0]] }) }))

    assert.equal(rows(k).length, 1)
    assert.equal(downloads(k).length, 1)
    assert.doesNotMatch(body(k), /No documents are filed/)
  })

  it('has a Download button in each row, 44 pixels high, named for its document for a screen reader', async () => {
    const k = await open(fake())

    assert.equal(downloads(k).length, 3)
    for (const button of downloads(k)) {
      assert.equal(textOf(button), 'Download')
      assert.match(button.className, H11)
      assert.equal(button.getAttribute('type'), 'button')
    }
    assert.deepEqual(downloads(k).map((button) => button.getAttribute('aria-label')), ['Download Relieving letter', 'Download Experience letter for Asha Patel', 'Download Form 16 2026'])
  })

  it('is one column on a phone: each row stacks, and the button takes the width, until the screen is wider', async () => {
    const k = await open(fake())

    for (const row of rows(k)) assert.match(row.className, /(^|\s)flex-col(\s|$)/)
    for (const row of rows(k)) assert.match(row.className, /sm:flex-row/)
    for (const button of downloads(k)) assert.match(button.className, /(^|\s)w-full(\s|$)/)
    assert.equal(k.all('ul').length, 1)
    assert.doesNotMatch(k.one('h2')!.closest('.rounded-2xl')!.outerHTML, /grid-cols|columns-/)
  })

  it('is in the one accent of the product, and in no other colour', async () => {
    const k = await open(fake())
    const html = k.one('h2')!.closest('.rounded-2xl')!.outerHTML

    assert.match(html, /bg-primary\/10 text-primary/)
    assert.doesNotMatch(html, /(?:bg|text|border|ring|from|to|via)-(?:purple|violet|indigo|fuchsia|pink|rose|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|slate|gray|zinc|neutral|stone)-\d/)
    assert.doesNotMatch(html, /#[0-9a-f]{3,8}\b/i)
  })

  it('offers nothing but the Download buttons: no way to add, remove, share, rename or move anything', async () => {
    const k = await open(fake())

    assert.deepEqual(k.all('button').map(textOf), ['Download', 'Download', 'Download'])
    assert.equal(k.all('input, select, textarea, a, [type="file"], [contenteditable]').length, 0)
    assert.doesNotMatch(body(k), /upload|remove|delete|share|rename|folder|duplicate|restore|trash|\bstar/i)
  })
})

describe('a download', () => {
  it('asks for the document of the row pressed, by its id and nothing else, and saves what comes back under its own file name', async () => {
    const sent = bytes('experience letter')
    const f = fake({ fetchDocument: () => sent })
    const k = await open(f)

    await k.click(downloads(k)[1])
    await settle(k, 4, 5)

    assert.deepEqual(f.asked('fetchDocument'), [['fetchDocument', 22]])
    assert.equal(f.saved.length, 1)
    assert.equal(f.saved[0][0], 'experience.pdf')
    assert.ok(f.saved[0][1] === sent, 'the very bytes the server sent')
  })

  it('asks for each document by its own id', async () => {
    const f = fake()
    const k = await open(f)

    await k.click(downloads(k)[0])
    await settle(k, 4, 5)
    await k.click(downloads(k)[2])
    await settle(k, 4, 5)

    assert.deepEqual(f.asked('fetchDocument'), [['fetchDocument', 21], ['fetchDocument', 23]])
    assert.deepEqual(f.saved.map((entry) => entry[0]), ['relieving-letter.pdf', 'Form 16 2026'], 'a document with no file name is saved under its title')
  })

  it('does not ask for anything when nothing is pressed', async () => {
    const f = fake()
    await open(f)

    assert.equal(f.asked('fetchDocument').length, 0)
    assert.equal(f.saved.length, 0)
  })

  it('says "Preparing…" on the row while the bytes are on the way, holds every Download until they are, and gives them back after', async () => {
    const held = deferred<Blob>()
    const f = fake({ fetchDocument: () => held.promise })
    const k = await open(f)

    await k.click(downloads(k)[0])
    await k.tick(5)

    assert.equal(textOf(downloads(k)[0]), 'Preparing…')
    assert.deepEqual(downloads(k).slice(1).map(textOf), ['Download', 'Download'])
    assert.ok(downloads(k).every((button) => (button as HTMLButtonElement).disabled), 'all held, so a second press cannot start a second download')

    held.resolve(bytes())
    await settle(k, 4, 5)

    assert.deepEqual(downloads(k).map(textOf), ['Download', 'Download', 'Download'])
    assert.ok(downloads(k).every((button) => !(button as HTMLButtonElement).disabled), 'every button can be pressed again')
    assert.equal(f.saved.length, 1)
  })

  it('says the server’s own sentence above the list when it refuses, keeps the list, saves nothing, and clears the sentence on the next try', async () => {
    const f = fake({ fetchDocument: (_id, nth) => (nth === 1 ? Promise.reject(refusal('That document is no longer filed.', 404)) : bytes()) })
    const k = await open(f)

    await k.click(downloads(k)[0])
    await settle(k, 4, 5)

    const alert = k.one('[role="alert"]')
    assert.ok(alert, 'a sentence about the download')
    assert.equal(textOf(alert), 'That document is no longer filed.')
    assert.ok(alert.compareDocumentPosition(k.one('ul')!) & 4, 'above the list')
    assert.equal(rows(k).length, 3, 'the list stays')
    assert.equal(f.saved.length, 0)
    assert.ok(downloads(k).every((button) => !(button as HTMLButtonElement).disabled), 'and can be tried again')

    await k.click(downloads(k)[0])
    await settle(k, 4, 5)

    assert.equal(k.all('[role="alert"]').length, 0)
    assert.equal(f.saved.length, 1)
  })

  it('says its own sentence when the server gave none', async () => {
    const k = await open(fake({ fetchDocument: () => Promise.reject(refusal('API Error: 500 Internal Server Error', 500)) }))

    await k.click(downloads(k)[0])
    await settle(k, 4, 5)

    assert.equal(textOf(k.one('[role="alert"]')), 'That document could not be downloaded.')
  })
})

describe('nothing is ever changed', () => {
  it('asks the service for the list and for one document’s bytes, and for nothing else', async () => {
    const f = fake({ documents: (nth) => (nth === 1 ? Promise.reject(refusal('Try later.', 500)) : FILED) })
    const touched = new Set<string>()
    const watched = new Proxy(f.service, {
      get(target, property, receiver) {
        touched.add(String(property))

        return Reflect.get(target, property, receiver)
      },
    })
    const k = await kit()
    const { FiledDocuments } = await import('../../components/domain/hrms/hrit/my-hr/components/FiledDocuments')
    await k.render(k.h(FiledDocuments, { context: CONTEXT, service: watched, save: f.save }))
    await settle(k, 6, 8)
    await k.click(k.withText('Try again')!)
    await settle(k, 6, 8)
    await k.click(downloads(k)[0])
    await settle(k, 4, 5)

    assert.deepEqual([...touched].sort(), ['documents', 'fetchDocument'])
    assert.deepEqual(f.calls.map((call) => call[0]), ['documents', 'documents', 'fetchDocument'])
  })

  it('asks the server for two things only, both reads: the person’s own list, and one document, with the credential in the header and not in the address of the download', async () => {
    w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 6, user_id: 7, syear: 2026 }))
    const asked: Array<{ method: string; path: string; search: string; headers: Record<string, string>; body: unknown }> = []
    const saved: Array<[string, Blob]> = []
    const original = globalThis.fetch
    globalThis.fetch = (async (input: unknown, init?: { method?: string; headers?: Record<string, string>; body?: unknown }) => {
      const url = new URL(String(input), 'http://test.local')
      asked.push({ method: init?.method ?? 'GET', path: url.pathname, search: url.search, headers: init?.headers ?? {}, body: init?.body })

      if (/\/account\/documents$/.test(url.pathname)) return new Response(JSON.stringify(FILED), { status: 200, headers: { 'Content-Type': 'application/json' } })
      if (/\/account\/documents\/\d+\/download$/.test(url.pathname)) return new Response(bytes(), { status: 200, headers: { 'Content-Type': 'application/pdf' } })

      return new Response(JSON.stringify({ message: 'There is no such page.' }), { status: 404, headers: { 'Content-Type': 'application/json' } })
    }) as typeof fetch

    try {
      const k = await kit()
      const { FiledDocuments } = await import('../../components/domain/hrms/hrit/my-hr/components/FiledDocuments')
      // No service given: the real account service and the real API client, as My HR mounts the card.
      await k.render(k.h(FiledDocuments, { context: CONTEXT, save: (name: string, blob: Blob) => { saved.push([name, blob]) } }))
      await settle(k, 8, 8)
      assert.equal(rows(k).length, 3, 'the list from the network')
      await k.click(downloads(k)[0])
      await settle(k, 8, 8)
    } finally {
      globalThis.fetch = original
    }

    assert.deepEqual(asked.map((call) => call.method), ['GET', 'GET'], 'two reads and no write')
    assert.match(asked[0].path, /\/account\/documents$/)
    assert.match(asked[1].path, /\/account\/documents\/21\/download$/)
    assert.equal(asked[1].search, '', 'no credential (and nothing else) in the address of the download')
    assert.equal(asked[1].headers.Authorization, 'Bearer test-token', 'it is in the header')
    assert.ok(asked.every((call) => call.body === undefined), 'nothing is sent in a body')
    assert.equal(saved.length, 1)
    assert.equal(saved[0][0], 'relieving-letter.pdf')
    assert.equal(await saved[0][1].text(), '%PDF-1.4 relieving letter', 'the bytes the server sent')
  })
})

describe('the words', () => {
  it('never say he, she, his, her or him, use no word of the system, and write no machine date, in any state', async () => {
    const states: Array<[string, Script]> = [
      ['loading', { documents: () => new Promise(() => undefined) }],
      ['the list', {}],
      ['nothing filed', { documents: () => NOTHING }],
      ['failed', { documents: () => Promise.reject(refusal('API Error: 500 Internal Server Error', 500)) }],
      ['unreachable', { documents: () => Promise.reject(new TypeError('Failed to fetch')) }],
      ['no permission', { documents: () => Promise.reject(refusal('This action is unauthorized.', 403)) }],
      ['a download that failed', { fetchDocument: () => Promise.reject(refusal('API Error: 404 Not Found', 404)) }],
    ]

    for (const [name, script] of states) {
      const k = await open(fake(script))
      if (name === 'a download that failed') {
        await k.click(downloads(k)[0])
        await settle(k, 4, 5)
      }
      const text = body(k)

      assert.ok(text.length > 20, name)
      assert.doesNotMatch(text, /\b(he|she|his|her|hers|him|himself|herself)\b/i, name)
      assert.doesNotMatch(text, /\b(api|token|endpoint|tenant|scheduler|sanctum|json|null|undefined)\b/i, name)
      assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}/, name)
      await disposeAll()
    }
  })
})
