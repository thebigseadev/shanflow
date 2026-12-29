// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { readdir, readFile, stat } from 'fs/promises'
import { homedir } from 'os'
import { dirname, join, parse, relative, resolve, sep } from 'path'
import { placeIn, realpathOr } from '../platform/checkout-roots'

export type AskGit = (cwd: string, args: string[], input?: string) => Promise<string>

const MAY_NAME_A_PLACE = /include|(?<!:)[\\/]{2}|[\\/]\?\?/i
const SPLITS = /"|\\\r?\n/g
const INCLUDE = /^include(?:if\..*)?\.path$/i
const ADDRESS = /^(?:remote|branch|url|submodule)\.|url$/i
const SUBMODULE = '160000 '
const QUOTED = /^".*/

const textOf = async (file: string): Promise<string> => readFile(placeIn(dirname(file), file), 'utf8').catch(() => '')
const namesIn = async (folder: string): Promise<string[]> => readdir(placeIn(folder, folder)).catch(() => [])

class RepositoryFiles {
  private readonly read = new Set<string>()

  public constructor(private readonly ask: AskGit) {}

  public async check(dotGit: string): Promise<void> {
    const kind = await stat(placeIn(dirname(dotGit), dotGit)).catch(() => undefined)
    if (!kind) return
    const pointer = kind.isFile() ? /^gitdir:(.*)/s.exec(await textOf(dotGit))?.[1] : dotGit
    if (!pointer) return
    const own = placeIn(dirname(dotGit), pointer)
    const shared = placeIn(own, await textOf(join(own, 'commondir')))
    for (const file of [join(shared, 'config'), join(shared, 'config.worktree'), join(own, 'config.worktree')]) await this.checkSettings(file)
    await this.checkObjects(join(shared, 'objects'))
    const records = join(shared, 'worktrees')
    for (const name of await namesIn(records)) placeIn(join(records, name), await textOf(join(records, name, 'gitdir')))
  }

  private isNew(path: string): boolean {
    return !this.read.has(path) && !!this.read.add(path)
  }

  private async checkSettings(file: string): Promise<void> {
    const text = this.isNew(file) ? await textOf(file) : ''
    if (!MAY_NAME_A_PLACE.test(text.replace(SPLITS, ''))) return
    const settings = await this.ask(parse(file).root, ['config', '-f', '-', '--no-includes', '-z', '--list'], text)
    for (const setting of settings.split('\0')) {
      const [key = '', ...lines] = setting.split('\n')
      if (ADDRESS.test(key)) continue
      const path = placeIn(dirname(file), lines.join('\n').replace(/^\w+:\/\//, '').replace(/^~(?=[\\/])/, () => homedir()))
      if (INCLUDE.test(key)) await this.checkSettings(path)
    }
  }

  private async checkObjects(objects: string): Promise<void> {
    if (!this.isNew(objects)) return
    for (const line of (await textOf(join(objects, 'info', 'alternates'))).split('\n')) {
      if (line && !line.startsWith('#')) await this.checkObjects(placeIn(objects, line.replace(QUOTED, '//')))
    }
  }
}

async function checkInside(cwd: string, ask: AskGit): Promise<void> {
  const root = (await ask(cwd, ['rev-parse', '--show-toplevel']).catch(() => '')).trim()
  if (!root) return
  const top = resolve(root)
  const files = new RepositoryFiles(ask)
  const staged = (await ask(top, ['ls-files', '--stage', '-z'])).split('\0')
  for (const entry of staged) if (entry.startsWith(SUBMODULE)) await files.check(join(top, entry.slice(entry.indexOf('\t') + 1), '.git'))
  const inside = [top]
  for (const repository of inside) {
    for (let level = [repository]; level.length; ) {
      const found = await Promise.all(level.map((folder) => readdir(folder, { withFileTypes: true }).catch(() => [])))
      const folders = found.flatMap((entries, i) => entries.filter((e) => e.isDirectory() && e.name !== '.git').map((e) => join(level[i]!, e.name)))
      const nested = level.filter((folder, i) => folder !== repository && found[i]!.some((e) => e.name === '.git'))
      for (const folder of nested) await files.check(join(folder, '.git'))
      inside.push(...nested)
      level = await notIgnored(repository, folders.filter((folder) => !nested.includes(dirname(folder))), ask)
    }
  }
}

async function notIgnored(repository: string, folders: string[], ask: AskGit): Promise<string[]> {
  if (!folders.length) return folders
  const names = folders.map((folder) => relative(repository, folder).split(sep).join('/'))
  const ignored = new Set((await ask(repository, ['check-ignore', '--stdin', '-z'], names.join('\0')).catch(() => '')).split('\0'))
  return folders.filter((_, i) => !ignored.has(names[i]!))
}

const looked = new Map<string, Promise<void>>()

export async function checkPlaces(cwd: string, inside: boolean, ask: AskGit): Promise<void> {
  const files = new RepositoryFiles(ask)
  for (let folder = realpathOr(cwd); ; folder = dirname(folder)) {
    await files.check(join(folder, '.git'))
    if (dirname(folder) === folder) break
  }
  if (!inside) return
  const look = looked.get(cwd) ?? checkInside(cwd, ask)
  looked.set(cwd, look)
  await look.catch((e: unknown) => {
    looked.delete(cwd)
    throw e
  })
}
