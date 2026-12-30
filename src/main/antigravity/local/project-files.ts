// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { folderQuestionOn } from '@shared/folder-question'
import { searchedFolders } from '../acp/workspace-skills'

const CUSTOM_DIRS = ['.agents', '.agent', '_agents', '_agent']
const CUSTOM_FILES = ['hooks.json', 'mcp_config.json', 'plugins.json', 'plugins']
const FILES = [...CUSTOM_DIRS.flatMap((dir) => CUSTOM_FILES.map((file) => join(dir, file))), join('.gemini', 'config.json')]

const exists = (path: string): Promise<boolean> => access(path).then(() => true, () => false)

export async function runsOwnCommands(folders: readonly string[]): Promise<boolean> {
  const searched = (await Promise.all(folders.map(searchedFolders))).flat()
  const found = await Promise.all([...new Set(searched)].flatMap((dir) => FILES.map((file) => exists(join(dir, file)))))
  return found.includes(true)
}

export const waitsForYes = (trusted: boolean): boolean => folderQuestionOn(process.env) && !trusted

export async function unlessOwnCommands<T>(folders: readonly string[], open: () => Promise<T>): Promise<T> {
  if (await runsOwnCommands(folders)) throw new Error('left to the Send, as a folder of the session has files that can run commands')
  return open()
}
