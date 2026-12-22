// Finds the signed Mac build that was tested before this release, so the release ships those files instead of new ones.
// test-build.sh leaves it on the build Mac in ~/shanflow-releases/<version>-<commit>-owner-test/, with the id of its
// source in SOURCE. Prints the folder, or nothing when nobody tested this version; fails when only other source was tested.
// Usage: node tested-build.mjs <repo> <version>     node tested-build.mjs --source <repo>
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// The commit's files without .github/, which holds the release workflow and nothing that is built into the app.
export function sourceId(repo) {
  const git = (args, input) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', input })
  const entries = git(['ls-tree', 'HEAD']).split('\n').filter((l) => l && !l.endsWith('\t.github'))
  return git(['mktree'], entries.join('\n') + '\n').trim()
}

export function testedBuild(repo, version, releases = join(homedir(), 'shanflow-releases')) {
  const tested = (existsSync(releases) ? readdirSync(releases) : [])
    .filter((n) => n.startsWith(`${version}-`) && n.endsWith('-owner-test'))
    .map((n) => join(releases, n))
  if (!tested.length) return ''
  const source = sourceId(repo)
  const same = tested.find((dir) => readFileSync(join(dir, 'SOURCE'), 'utf8').trim() === source)
  if (!same) throw new Error(`${version} was tested from other source: ${tested.join(', ')}`)
  return same
}

if (import.meta.main) {
  const [a, b] = process.argv.slice(2)
  try {
    console.log(a === '--source' ? sourceId(b) : testedBuild(a, b))
  } catch (e) {
    console.error(`tested-build: ${e.message}`)
    process.exit(1)
  }
}
