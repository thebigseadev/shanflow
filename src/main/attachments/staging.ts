// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { closeSync, mkdirSync, openSync, rmSync } from 'node:fs'
import { copyFile, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { ATTACHMENT_MAX_BYTES, type PromptFile } from '@shared/protocol'
import type { StagingService } from '../ports'
import { uniquifyName } from '@shared/uniquify'

interface StagedEntry {
  absPath: string
  file: PromptFile
}

function sanitizeName(name: string): string {
  const base = name.replace(/[/\\\x00]/g, '_').trim()
  return base === '' || base === '.' || base === '..' ? 'file' : base
}

function claim(absPath: string): boolean {
  try {
    closeSync(openSync(absPath, 'wx'))
    return true
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') return false
    throw err
  }
}

export function createStagingService(baseDir: string): StagingService {
  const sessions = new Map<string, Map<string, StagedEntry>>()

  const dirFor = (sessionId: string): string =>
    join(baseDir, sessionId.replace(/[^a-zA-Z0-9_-]/g, '-'))

  const entriesFor = (sessionId: string): Map<string, StagedEntry> => {
    const existing = sessions.get(sessionId)
    if (existing) return existing
    const fresh = new Map<string, StagedEntry>()
    sessions.set(sessionId, fresh)
    return fresh
  }

  const place = async (sessionId: string, name: string, mediaType: string, write: (absPath: string) => Promise<number>): Promise<PromptFile> => {
    const dir = dirFor(sessionId)
    mkdirSync(dir, { recursive: true })
    const finalName = uniquifyName(sanitizeName(name), (candidate) => !claim(join(dir, candidate)))
    const absPath = join(dir, finalName)
    const size = await write(absPath).catch((err) => {
      rmSync(absPath, { force: true })
      throw err
    })
    const id = randomUUID()
    const file: PromptFile = { id, name: finalName, mediaType, size, path: absPath }
    entriesFor(sessionId).set(id, { absPath, file })
    return file
  }

  return {
    async stage(sessionId, name, mediaType, dataBase64) {
      const bytes = Buffer.from(dataBase64, 'base64')
      if (bytes.length > ATTACHMENT_MAX_BYTES) {
        const mb = Math.round(ATTACHMENT_MAX_BYTES / (1024 * 1024))
        throw new Error(`Attachment exceeds the ${mb}MB limit`)
      }
      return place(sessionId, name, mediaType, async (absPath) => {
        await writeFile(absPath, bytes)
        return bytes.length
      })
    },

    async stagePath(sessionId, srcPath, mediaType) {
      const info = await stat(srcPath)
      if (!info.isFile()) throw new Error(`"${basename(srcPath)}" is a folder, not a file.`)
      return place(sessionId, basename(srcPath), mediaType, async (absPath) => {
        await copyFile(srcPath, absPath)
        return info.size
      })
    },

    readopt(sessionId, files) {
      for (const file of files) entriesFor(sessionId).set(file.id, { absPath: join(dirFor(sessionId), sanitizeName(file.name)), file })
    },

    unstage(sessionId, id) {
      const entries = sessions.get(sessionId)
      if (!entries) return
      const entry = entries.get(id)
      if (!entry) return
      entries.delete(id)
      try {
        rmSync(entry.absPath, { force: true })
      } catch {
      }
    },

    pathFor(sessionId, id) {
      return sessions.get(sessionId)?.get(id)?.absPath ?? null
    },

    dir(sessionId) {
      const d = dirFor(sessionId)
      mkdirSync(d, { recursive: true })
      return d
    },

    sweep(sessionId) {
      sessions.delete(sessionId)
      try {
        rmSync(dirFor(sessionId), { recursive: true, force: true })
      } catch {
      }
    }
  }
}
