import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import ts from 'typescript'
import { SEND_SWITCHED_OFF, refuseWhenSwitchedOff, sendingSwitchIsOn } from './send-switch'

/**
 * COM-002 (owner decision D8 of the Communication work, Dec 2026): `/api/crm/bulk-message` and its two proxies send e-mail, SMS and WhatsApp straight from Next, with none of the
 * gates the Laravel side applies, so they refuse to send until the server's own switch (`COMM_NEXT_SEND_ENABLED=true`) is on. Proved here, with nothing sent and no connection made:
 *
 *  1. the switch itself: what counts as on, and the refusal a dialog will show;
 *  2. in each of the three route files the refusal is the FIRST statement of every exported handler, ahead of the sign-in check, the database, the mail transport and every call out,
 *     so a refused request reads and sends nothing;
 *  3. the e-mail path reads the caller's own organisation's mailbox and never another organisation's default one.
 *
 * The routes are read as source and never imported: `bulk-message` imports the database module, which loads the project's `.env` files the moment it is imported.
 * They are read through the TypeScript parser, not as text, so a refusal that exists only in a comment, or a `dbQuery(` that is only a word in a string, cannot fool a check.
 * A scan that matches nothing proves nothing, so the checker is also run on source it must flag (the last tests).
 */

const ENV = 'COMM_NEXT_SEND_ENABLED'
/** The sentence a person reads in the send dialogs. Changing it is a decision, so it is pinned here word for word. */
const SENTENCE = 'Sending from this screen is switched off. Messages go out from the Communication screen once your organisation is switched on for sending.'

describe('the sending switch', () => {
  it('is on only when COMM_NEXT_SEND_ENABLED is the word true, in any case, with spaces around it ignored', () => {
    for (const value of ['true', 'TRUE', ' true ', ' True', 'True', 'tRuE', '\ttrue\r\n', 'true\r']) {
      assert.equal(sendingSwitchIsOn({ [ENV]: value }), true, JSON.stringify(value))
    }
  })

  it('is off for everything else, so a typo can never turn sending on', () => {
    for (const value of ['false', 'FALSE', '1', '0', 'yes', 'on', 'y', 'enabled', '', '   ', 'tru', 'truee', 't rue', '"true"', 'true;', 'null', 'undefined']) {
      assert.equal(sendingSwitchIsOn({ [ENV]: value }), false, JSON.stringify(value))
    }
    assert.equal(sendingSwitchIsOn({}), false, 'absent')
    assert.equal(sendingSwitchIsOn({ [ENV]: undefined }), false, 'present but undefined')
    assert.equal(sendingSwitchIsOn({ COMM_SEND_ENABLED: 'true' }), false, 'only the exact name counts')
  })

  it('reads the live environment when it is handed none (the routes call it with no argument)', () => {
    const before = process.env[ENV]
    try {
      delete process.env[ENV]
      assert.equal(sendingSwitchIsOn(), false, 'absent')
      assert.equal(refuseWhenSwitchedOff()?.status, 503, 'absent: refused')
      process.env[ENV] = 'true'
      assert.equal(sendingSwitchIsOn(), true, 'set to true')
      assert.equal(refuseWhenSwitchedOff(), null, 'set to true: not refused')
      process.env[ENV] = 'false'
      assert.equal(sendingSwitchIsOn(), false, 'set to false')
      assert.equal(refuseWhenSwitchedOff()?.status, 503, 'set to false: refused')
    } finally {
      if (before === undefined) delete process.env[ENV]
      else process.env[ENV] = before
    }
  })
})

describe('the refusal', () => {
  function refusal(): Response {
    const response = refuseWhenSwitchedOff({})
    assert.ok(response !== null, 'a switched-off environment is refused')
    return response
  }

  it('is HTTP 503 with the plain sentence and a stable code, as JSON', async () => {
    const response = refusal()
    assert.equal(response.status, 503)
    assert.equal(response.ok, false)
    assert.match(response.headers.get('content-type') ?? '', /^application\/json/)
    assert.deepEqual(await response.json(), { success: false, code: 'send_switched_off', message: SENTENCE })
    assert.deepEqual(SEND_SWITCHED_OFF, { success: false, code: 'send_switched_off', message: SENTENCE })
  })

  it('is a fresh answer every time (one shared answer could only ever be read once)', async () => {
    const first = refusal()
    const second = refusal()
    assert.ok(first !== second)
    assert.equal((await first.json()).message, SENTENCE)
    assert.equal((await second.json()).message, SENTENCE)
  })

  it('is null when the switch is on, and a refusal for every other value', () => {
    assert.equal(refuseWhenSwitchedOff({ [ENV]: 'true' }), null)
    assert.equal(refuseWhenSwitchedOff({ [ENV]: ' TRUE ' }), null)
    for (const env of [{}, { [ENV]: '' }, { [ENV]: 'false' }, { [ENV]: '1' }, { [ENV]: 'yes' }, { [ENV]: 'on' }]) {
      assert.equal(refuseWhenSwitchedOff(env)?.status, 503, JSON.stringify(env))
    }
  })

  it('reaches the dialogs as readable text: both callers\' failure handling ends in `message`', async () => {
    const response = refusal()
    // services/crm/index.ts (bulkSendSms, bulkSendWhatsapp, bulkSendEmail): `const json = await res.json(); if (!res.ok) throw new Error(json.message || '...')`.
    const json = await response.clone().json()
    assert.equal(response.ok, false)
    assert.equal(new Error(json.message || 'Failed to dispatch SMS messages.').message, SENTENCE)
    // lib/communication/dispatch-store.ts: `const data = await res.json().catch(() => null); if (res.ok && data?.success) {...} else { errMsg = data?.message || data?.data?.results?.[0]?.error || '...' }`.
    const data = await response.json().catch(() => null)
    assert.ok(!(response.ok && data?.success), 'the caller sees a failure')
    assert.equal(data?.message || data?.data?.results?.[0]?.error || 'the callers\' own generic text', SENTENCE)
  })

  it('is in plain words: no jargon and no variable name for a person to meet', () => {
    assert.doesNotMatch(SEND_SWITCHED_OFF.message, /\b(?:cron|tick|idempotent|payload|endpoint|json|ssrf|api|env|route|server|switch(?:ed)? on the server)\b|COMM_/i)
  })
})

// ---------------------------------------------------------------- the three routes, read as source

const BULK = 'app/api/crm/bulk-message/route.ts'
const SMS = 'app/api/communication/send-sms/route.ts'
const WHATSAPP = 'app/api/communication/send-whatsapp/route.ts'

/**
 * Per route: the names that must not appear anywhere ahead of the refusal. Every one must also be IN the file, or the order check would pass on a route that no longer does
 * what this list guards (the PHP mailer-order test was found vacuous that way: a search that finds nothing is "before" everything).
 */
const ROUTES: Record<string, readonly string[]> = {
  [BULK]: ['resolveAuthenticatedTenant', 'dbQuery', 'fetch', 'nodemailer', 'createTransport', 'sendMail', 'request.json'],
  [SMS]: ['request.json', 'fetch'],
  [WHATSAPP]: ['request.json', 'fetch'],
}

const GUARD = 'refuseWhenSwitchedOff'
const GUARD_MODULE = '@/lib/crm/send-switch'
const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

const parse = (source: string) => ts.createSourceFile('route.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)

const isExported = (node: ts.Node) => ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)

/** Where each use of this name starts, in the code. An import is not a use (loading a library sends nothing), and a comment or a string is not code. `a.b` finds that property access. */
function usesOf(file: ts.SourceFile, name: string): number[] {
  const found: number[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return
    if (name.includes('.') ? ts.isPropertyAccessExpression(node) && node.getText(file) === name : ts.isIdentifier(node) && node.text === name) found.push(node.getStart(file))
    ts.forEachChild(node, visit)
  }
  visit(file)

  return found
}

/** Where each call of this function starts, in the code (an import, a comment or a string is not a call). */
function callsOf(file: ts.SourceFile, name: string): number[] {
  const found: number[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name) found.push(node.getStart(file))
    ts.forEachChild(node, visit)
  }
  visit(file)

  return found
}

const returnsRefused = (statement: ts.Statement): boolean =>
  ts.isReturnStatement(statement)
    ? statement.expression !== undefined && ts.isIdentifier(statement.expression) && statement.expression.text === 'refused'
    : ts.isBlock(statement) && statement.statements.length === 1 && returnsRefused(statement.statements[0])

interface Findings {
  /** The refusal is not imported from the switch's own module, under its own name. */
  imported: string[]
  /** An exported handler does not begin with `const refused = refuseWhenSwitchedOff()` then `if (refused) return refused`, or one this check cannot read is exported. */
  first: string[]
  /** A name that does work or reaches out appears ahead of the refusal, or is missing from the file altogether. */
  order: string[]
}

function inspect(source: string, mustFollow: readonly string[]): Findings {
  const file = parse(source)
  const findings: Findings = { imported: [], first: [], order: [] }

  const importsGuard = file.statements.some(
    (statement) =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === GUARD_MODULE &&
      statement.importClause?.namedBindings !== undefined &&
      ts.isNamedImports(statement.importClause.namedBindings) &&
      statement.importClause.namedBindings.elements.some((element) => element.name.text === GUARD && element.propertyName === undefined),
  )
  if (!importsGuard) findings.imported.push(`${GUARD} is not imported from '${GUARD_MODULE}' under its own name`)

  // Every exported way of answering a request has to be a function declaration this check can read; anything else it cannot judge, which is a finding, not a pass.
  const handlers: ts.FunctionDeclaration[] = []
  for (const statement of file.statements) {
    if (ts.isFunctionDeclaration(statement) && isExported(statement) && statement.name && HTTP_METHODS.includes(statement.name.text)) {
      handlers.push(statement)
    } else if (ts.isVariableStatement(statement) && isExported(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && HTTP_METHODS.includes(declaration.name.text)) findings.first.push(`${declaration.name.text} is exported as a constant: this check only reads function declarations`)
      }
    } else if (ts.isExportDeclaration(statement)) {
      if (!statement.exportClause) findings.first.push('a re-export of everything hides what is exported: this check cannot judge it')
      else if (ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          if (HTTP_METHODS.includes(element.name.text)) findings.first.push(`${element.name.text} is re-exported: this check only reads function declarations`)
        }
      }
    }
  }
  if (!handlers.some((handler) => handler.name?.text === 'POST')) findings.first.push('no exported POST handler was found, so there is nothing to check')

  for (const handler of handlers) {
    const method = handler.name?.text ?? '?'
    const [one, two] = handler.body?.statements ?? []
    const declaration = one !== undefined && ts.isVariableStatement(one) && one.declarationList.declarations.length === 1 ? one.declarationList.declarations[0] : undefined
    const call = declaration?.initializer
    const isRefusalCall =
      declaration !== undefined && ts.isIdentifier(declaration.name) && declaration.name.text === 'refused' &&
      call !== undefined && ts.isCallExpression(call) && ts.isIdentifier(call.expression) && call.expression.text === GUARD && call.arguments.length === 0
    if (!isRefusalCall) {
      findings.first.push(`${method}: its first statement is not \`const refused = ${GUARD}()\``)
      continue
    }
    const returnsIt = two !== undefined && ts.isIfStatement(two) && ts.isIdentifier(two.expression) && two.expression.text === 'refused' && two.elseStatement === undefined && returnsRefused(two.thenStatement)
    if (!returnsIt) findings.first.push(`${method}: its second statement is not \`if (refused) return refused\``)
  }

  // Order is judged on its own, from the first call of the refusal anywhere in the file, so it can fail while the first-statement check passes and the other way round.
  const refusalStart = Math.min(...callsOf(file, GUARD))
  if (refusalStart === Infinity) findings.order.push('there is no refusal for anything to be ahead of')
  else {
    for (const name of mustFollow) {
      const uses = usesOf(file, name)
      if (uses.length === 0) findings.order.push(`${name} is not in the file at all, so checking it comes after the refusal would prove nothing`)
      else if (uses.some((start) => start < refusalStart)) findings.order.push(`${name} is used ahead of the refusal`)
    }
  }

  return findings
}

/** The SQL text and the parameter list of the `dbQuery(` call that reads this table. */
function queryOf(source: string, table: string): { sql: string; params: string } | undefined {
  const file = parse(source)
  let found: { sql: string; params: string } | undefined
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'dbQuery') {
      const [sql, params] = node.arguments
      if (sql !== undefined && (ts.isNoSubstitutionTemplateLiteral(sql) || ts.isStringLiteral(sql)) && new RegExp(`\\bFROM\\s+${table}\\b`, 'i').test(sql.text)) {
        found = { sql: sql.text, params: params?.getText(file) ?? '' }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)

  return found
}

for (const [route, mustFollow] of Object.entries(ROUTES)) {
  describe(route, () => {
    const source = readFileSync(path.resolve(route), 'utf8')

    it('is the file it is meant to be (a real handler, not an empty read)', () => {
      assert.ok(source.length > 1000, `${source.length} characters`)
      assert.match(source, /export async function POST\(/)
    })

    it('imports the refusal from the switch module, under its own name', () => {
      assert.deepEqual(inspect(source, mustFollow).imported, [])
    })

    it('makes the refusal the first statement of every exported handler, before the sign-in check, the database and any call out', () => {
      assert.deepEqual(inspect(source, mustFollow).first, [])
    })

    it('uses nothing that reads, connects or sends ahead of the refusal', () => {
      assert.deepEqual(inspect(source, mustFollow).order, [])
    })
  })
}

describe('the mailbox the e-mail path uses', () => {
  const source = readFileSync(path.resolve(BULK), 'utf8')

  it('is the caller\'s own organisation\'s, never another organisation\'s default mailbox', () => {
    const query = queryOf(source, 'smtp_details')
    assert.ok(query, 'the mailbox query is in the route')
    assert.doesNotMatch(query.sql, /OR\s+module_key/i)
    assert.doesNotMatch(query.sql, /\bOR\b/i, 'no OR at all: only the caller\'s own rows can match')
    assert.match(query.sql, /\bWHERE\s+sub_institute_id\s*=\s*\?\s+AND\s+deleted_at\s+IS\s+NULL\b/i)
    assert.equal((query.sql.match(/\?/g) ?? []).length, 1, 'one placeholder')
    assert.equal(query.params.replace(/\s+/g, ''), '[tenantId]', 'bound to the signed-in organisation, once')
  })

  it('still prefers the organisation\'s default mailbox, then the newest', () => {
    const query = queryOf(source, 'smtp_details')
    assert.ok(query)
    assert.match(query.sql, /\bORDER BY\s+\(\s*module_key\s*=\s*'default'\s*\)\s+DESC\s*,\s*id\s+DESC\s+LIMIT\s+1\s*$/i)
  })

  it('has SMS and WhatsApp accounts that are also the caller\'s own organisation\'s alone (unchanged)', () => {
    for (const table of ['sms_api_details', 'whatapp_user_details']) {
      const query = queryOf(source, table)
      assert.ok(query, table)
      assert.match(query.sql, /\bWHERE\s+sub_institute_id\s*=\s*\?\s+ORDER BY\s+id\s+DESC\s+LIMIT\s+1\b/i, table)
      assert.doesNotMatch(query.sql, /\bOR\b/i, table)
      assert.equal(query.params.replace(/\s+/g, ''), '[tenantId]', table)
    }
  })
})

// ---------------------------------------------------------------- the checker itself can fail

describe('the checker catches what it is meant to catch (each rule run on source it must flag)', () => {
  const GOOD = [
    "import { dbQuery } from '@/lib/mcp/server/datasource/mariadb'",
    "import { refuseWhenSwitchedOff } from '@/lib/crm/send-switch'",
    "export const runtime = 'nodejs'",
    'export async function POST(request: Request) {',
    '  // a comment ahead of the refusal is fine: it is not a statement',
    '  const refused = refuseWhenSwitchedOff()',
    '  if (refused) return refused',
    '  try {',
    "    await dbQuery('SELECT 1', [])",
    "    await fetch('https://example.test')",
    '  } catch {}',
    '}',
    '',
  ].join('\n')
  const REFUSAL = '  const refused = refuseWhenSwitchedOff()\n  if (refused) return refused\n'
  const NAMES = ['dbQuery', 'fetch']
  const clean = { imported: [], first: [], order: [] }

  it('passes a handler that refuses first (comments ahead of it, a `runtime` export and a database import beside it)', () => {
    assert.deepEqual(inspect(GOOD, NAMES), clean)
  })

  it('flags a handler with no refusal at all', () => {
    const found = inspect(GOOD.replace(REFUSAL, ''), NAMES)
    assert.equal(found.first.length, 1)
    assert.equal(found.order.length, 1)
  })

  it('flags a refusal that sits after the first database call, in both the first-statement and the order check', () => {
    const moved = GOOD.replace(REFUSAL, '').replace("    await dbQuery('SELECT 1', [])\n", `    await dbQuery('SELECT 1', [])\n${REFUSAL}`)
    const found = inspect(moved, NAMES)
    assert.equal(found.first.length, 1)
    assert.deepEqual(found.order, ['dbQuery is used ahead of the refusal'])
  })

  it('flags a refusal tucked inside the try, which nothing but the first-statement check can see (nothing is ahead of it, yet it is not first)', () => {
    const inside = GOOD.replace(`${REFUSAL}  try {\n`, `  try {\n  ${REFUSAL.trimStart()}`)
    const found = inspect(inside, NAMES)
    assert.equal(found.first.length, 1, JSON.stringify(found))
    assert.deepEqual(found.order, [])
  })

  it('flags a refusal that exists only in a comment, or only as a word in a string', () => {
    const commented = GOOD.replace(REFUSAL, '  // const refused = refuseWhenSwitchedOff()\n  // if (refused) return refused\n')
    assert.equal(inspect(commented, NAMES).first.length, 1)
    const quoted = GOOD.replace(REFUSAL, "  const note = 'const refused = refuseWhenSwitchedOff()'\n")
    assert.equal(inspect(quoted, NAMES).first.length, 1)
  })

  it('does not take a name in a string or a comment for a use of it', () => {
    const talk = GOOD.replace("await fetch('https://example.test')", "const words = 'we call fetch( and dbQuery( here'; // fetch(") // the real uses stay: one dbQuery call, and the string is no use
    const found = inspect(talk, ['dbQuery'])
    assert.deepEqual(found.order, [])
    const onlyWords = inspect(talk.replace("    await dbQuery('SELECT 1', [])\n", ''), ['dbQuery'])
    assert.equal(onlyWords.order.length, 1, 'no real call is left, so the name is "not in the file"')
  })

  it('flags a refusal that does not return what it was handed', () => {
    assert.equal(inspect(GOOD.replace('if (refused) return refused', 'if (refused) return null'), NAMES).first.length, 1)
    assert.equal(inspect(GOOD.replace('if (refused) return refused', 'if (refused) console.log(refused)'), NAMES).first.length, 1)
    assert.equal(inspect(GOOD.replace('const refused = refuseWhenSwitchedOff()', 'const refused = refuseWhenSwitchedOff(process.env)'), NAMES).first.length, 1, 'the call takes no argument')
  })

  it('flags a missing or aliased import of the refusal', () => {
    assert.equal(inspect(GOOD.replace("import { refuseWhenSwitchedOff } from '@/lib/crm/send-switch'\n", ''), NAMES).imported.length, 1)
    assert.equal(inspect(GOOD.replace("import { refuseWhenSwitchedOff } from '@/lib/crm/send-switch'", "import { refuseWhenSwitchedOff } from './elsewhere'"), NAMES).imported.length, 1)
    assert.equal(inspect(GOOD.replace('{ refuseWhenSwitchedOff }', '{ somethingElse as refuseWhenSwitchedOff }'), NAMES).imported.length, 1)
  })

  it('flags a second exported method that carries no refusal, and handlers this check cannot read', () => {
    assert.equal(inspect(`${GOOD}export async function GET() { return new Response('x') }\n`, NAMES).first.length, 1)
    assert.equal(inspect(`${GOOD}export const DELETE = async () => new Response('x')\n`, NAMES).first.length, 1)
    assert.equal(inspect(`${GOOD}const handler = () => new Response('x')\nexport { handler as PUT }\n`, NAMES).first.length, 1)
    assert.equal(inspect(`${GOOD}export * from './more'\n`, NAMES).first.length, 1)
    const arrowOnly = GOOD.replace('export async function POST(request: Request) {', 'export const POST = async (request: Request) => {')
    assert.ok(inspect(arrowOnly, NAMES).first.length >= 1)
  })

  it('flags a file with no POST, and a name the file no longer uses', () => {
    assert.ok(inspect('export const runtime = "nodejs"\n', NAMES).first.length >= 1)
    assert.equal(inspect(GOOD, ['dbQuery', 'sendMail']).order.length, 1)
  })

  it('finds a property access like request.json', () => {
    const source = GOOD.replace("    await fetch('https://example.test')", '    const body = await request.json()')
    assert.deepEqual(inspect(source, ['request.json']).order, [])
    const early = source.replace(REFUSAL, '  const early = await request.json()\n' + REFUSAL)
    assert.deepEqual(inspect(early, ['request.json']).order, ['request.json is used ahead of the refusal'])
  })

  it('reads the SQL and parameters of a query, and not another', () => {
    const sample = "const a = await dbQuery<any[]>(`SELECT * FROM smtp_details WHERE sub_institute_id = ? LIMIT 1`, [tenantId])\nconst b = await dbQuery('SELECT 1 FROM other', [])\n"
    assert.deepEqual(queryOf(sample, 'smtp_details'), { sql: 'SELECT * FROM smtp_details WHERE sub_institute_id = ? LIMIT 1', params: '[tenantId]' })
    assert.equal(queryOf(sample, 'sms_api_details'), undefined)
  })
})
