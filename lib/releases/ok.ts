import assert from 'node:assert/strict'

/**
 * `assert.ok` that always has a message. Without one, Node writes the message by reading the source of the test around the call, and under the loader these tests run in (which moves
 * the columns) that search can run for minutes on a failure instead of reporting it. A test that fails should say so at once, so the tests of this folder use this and not `assert.ok`.
 */
export function ok(value: unknown, message: string): asserts value {
  assert.ok(value, message)
}

/**
 * That nothing is there: for a part of the page that should not be on it. A failing `assert.equal(element, null)` tries to print the element and everything it points to (a page's
 * elements point to React's whole tree), which takes the process down instead of reporting the failure.
 */
export function absent(value: unknown, message: string): void {
  assert.ok(value === null || value === undefined, message)
}

/** That two page elements are the same one, for the same reason: they are compared with `===`, and a failure says only the sentence. */
export function same(actual: unknown, expected: unknown, message: string): void {
  assert.ok(actual === expected, message)
}
