/**
 * Version numbers, as CONTRACT.md section 2 of the Releases effort defines them.
 *
 * `MAJOR.MINOR.PATCH`, digits only, no leading zeros, each part at most six digits, nothing before or after. The order is by the three parts as numbers, so 1.10.0 is above 1.9.0. The
 * server is the judge (it stores the parts and enforces the format); this is the same rule on this side, so the editor can say "that is not a version number" before it sends, and can
 * suggest the next number.
 */

export interface Version {
  major: number
  minor: number
  patch: number
}

const PART = '(0|[1-9][0-9]{0,5})'

/** JavaScript's `$` matches only at the very end of the text (unlike PHP's, which also matches before a final newline), so "1.0.0\n" and "1.0.0 " are not versions. */
const VERSION = new RegExp(`^${PART}\\.${PART}\\.${PART}$`)

/** The highest a part can be: six digits. */
export const MAX_PART = 999_999

export function parseVersion(text: string): Version | null {
  const match = VERSION.exec(text)

  if (!match) return null

  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) }
}

export const isValidVersion = (text: string): boolean => parseVersion(text) !== null

export const formatVersion = (version: Version): string => `${version.major}.${version.minor}.${version.patch}`

/**
 * Negative when `a` is lower, positive when `a` is higher, 0 when they are the same version. For two valid versions the sign is the one PHP's `version_compare` gives.
 * Text that is not a version sorts below every real version (and two such texts by their own letters), so a list never throws on a value the server should not have sent.
 */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a)
  const right = parseVersion(b)

  if (left && right) return left.major - right.major || left.minor - right.minor || left.patch - right.patch
  if (left) return 1
  if (right) return -1

  return a < b ? -1 : a > b ? 1 : 0
}

/** A copy of `rows`, newest version first. The sort is stable, so rows with the same version keep their order. */
export function newestFirst<T extends { version: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => compareVersions(b.version, a.version))
}

/** The highest real version in `versions`, or null when there is none. */
export function highestVersion(versions: readonly string[]): string | null {
  let best: string | null = null

  for (const version of versions) {
    if (isValidVersion(version) && (best === null || compareVersions(version, best) > 0)) best = version
  }

  return best
}

function bump(version: string, part: 'major' | 'minor' | 'patch'): string | null {
  const parsed = parseVersion(version)

  if (!parsed) return null

  const next: Version =
    part === 'major' ? { major: parsed.major + 1, minor: 0, patch: 0 }
      : part === 'minor' ? { major: parsed.major, minor: parsed.minor + 1, patch: 0 }
        : { ...parsed, patch: parsed.patch + 1 }

  // A part that would need a seventh digit is not a version the server accepts.
  return next.major > MAX_PART || next.minor > MAX_PART || next.patch > MAX_PART ? null : formatVersion(next)
}

export const nextPatch = (version: string): string | null => bump(version, 'patch')
export const nextMinor = (version: string): string | null => bump(version, 'minor')
export const nextMajor = (version: string): string | null => bump(version, 'major')

export interface VersionSuggestion {
  label: string
  version: string
}

/**
 * The numbers worth offering when a release is created or renumbered: the next patch, minor and major after the highest version there is, or just 1.0.0 when there is none yet.
 * Every suggestion is above the highest version, so none of them can already be taken.
 */
export function suggestVersions(versions: readonly string[]): VersionSuggestion[] {
  const highest = highestVersion(versions)

  if (highest === null) return [{ label: 'First version', version: '1.0.0' }]

  const wanted: Array<[string, string | null]> = [['Patch', nextPatch(highest)], ['Minor', nextMinor(highest)], ['Major', nextMajor(highest)]]

  return wanted.flatMap(([label, version]) => (version === null ? [] : [{ label, version }]))
}
