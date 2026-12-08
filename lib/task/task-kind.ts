/**
 * What kind of task is this: an ongoing responsibility or an action (Track F2, 8 Dec 2026, CONTRACT C9/C10.1).
 *
 * Looking after a customer is not a one-time task: the organization owner has an ONGOING responsibility (no due date, never completed by the person, moves with the owner). Every
 * other task is an ACTION. The server says which in `source.kind` on every task payload that carries `source`. A missing date is NOT the signal: legacy rows with no date exist and
 * are somebody's forgotten date, so every screen asks this one function and nothing else. Everything is pure.
 */

import type { TaskSource } from './task-source'

export type TaskKind = 'ongoing' | 'action'

/** `source` as the contract sends it: the chip's fields (see task-source.ts) plus `kind`. A back end that does not send `kind` yet is read as "no kind", never as ongoing. */
export type KindedTaskSource = TaskSource & { kind?: TaskKind }

/** The kind a `source` carries, or null for no source, an unknown shape or a source without a kind. */
export function sourceKind(source: unknown): TaskKind | null {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null
  const kind = (source as { kind?: unknown }).kind
  return kind === 'ongoing' || kind === 'action' ? kind : null
}

/** True only for `source.kind === 'ongoing'`. Takes any task-shaped object (a My Tasks row, a Dashboard row, a project's linked task, a picker row): they all carry `source` the same way. */
export function isOngoing(task: object | null | undefined): boolean {
  return sourceKind((task as { source?: unknown } | null | undefined)?.source) === 'ongoing'
}

/** A task with no link is an action (C9). */
export function taskKind(task: object | null | undefined): TaskKind {
  return isOngoing(task) ? 'ongoing' : 'action'
}

export function withoutOngoing<T extends { source?: unknown }>(tasks: readonly T[]): T[] {
  return tasks.filter((task) => !isOngoing(task))
}

export function onlyOngoing<T extends { source?: unknown }>(tasks: readonly T[]): T[] {
  return tasks.filter((task) => isOngoing(task))
}

/** The dated work first and the responsibilities after it, each in the order they came. A new array. */
export function ongoingLast<T extends { source?: unknown }>(tasks: readonly T[]): T[] {
  return [...withoutOngoing(tasks), ...onlyOngoing(tasks)]
}
