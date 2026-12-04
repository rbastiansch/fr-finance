import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Regression guard for security advisories fixed by lockfile-only upgrades.
 * Each entry maps a package to the first patched version that must be resolved
 * in the corresponding workspace lockfile.
 *
 * See GHSA-ghv9-86vm-4v8m (cross-spawn) and the tar advisories listed in
 * GHSA-ph3c-p786-j4rp et al.
 */
function findRepositoryRoot(): string {
  let directory = process.cwd()
  while (true) {
    if (
      existsSync(join(directory, 'front', 'yarn.lock')) &&
      existsSync(join(directory, 'api', 'yarn.lock'))
    ) {
      return directory
    }
    const parent = dirname(directory)
    if (parent === directory) throw new Error('Could not locate repository root')
    directory = parent
  }
}

const repositoryRoot = findRepositoryRoot()
const lockfiles = {
  front: join(repositoryRoot, 'front', 'yarn.lock'),
  api: join(repositoryRoot, 'api', 'yarn.lock'),
} as const

type Workspace = keyof typeof lockfiles

function resolvedVersion(workspace: Workspace, packageName: string): string {
  const content = readFileSync(lockfiles[workspace], 'utf8')
  const escaped = packageName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = content.match(new RegExp(`(?:^|\\n)${escaped}@[^\\n]*:\\n {2}version "([^"]+)"`))
  if (!match) throw new Error(`No lockfile entry for ${packageName} in ${workspace}`)
  return match[1]
}

function isAtLeast(installed: string, minimum: string): boolean {
  const actual = installed.split('.').map((part) => Number.parseInt(part, 10))
  const expected = minimum.split('.').map((part) => Number.parseInt(part, 10))
  for (let i = 0; i < Math.max(actual.length, expected.length); i += 1) {
    const left = actual[i] ?? 0
    const right = expected[i] ?? 0
    if (left !== right) return left > right
  }
  return true
}

const minimumVersions: Array<[Workspace, string, string]> = [
  ['front', 'cross-spawn', '7.1.0'],
  ['api', 'cross-spawn', '7.1.0'],
  ['front', 'tar', '7.5.24'],
]

describe('security-sensitive dependencies', () => {
  it.each(minimumVersions)('%s %s is at least %s', (workspace, packageName, minimum) => {
    const installed = resolvedVersion(workspace, packageName)
    expect(
      isAtLeast(installed, minimum),
      `${workspace} ${packageName}@${installed} is below patched version ${minimum}`
    ).toBe(true)
  })
})
