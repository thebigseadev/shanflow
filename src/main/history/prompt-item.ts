// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { statSync } from 'fs'
import { basename } from 'path'
import type { HistoryItem } from '@shared/protocol'
import type { ClassifiedUserFrame } from '../transcript'
import type { TranscriptFrame } from './transcript-frame'

function namedSizes(paths: string[]): Record<string, number> | undefined {
  const out: Record<string, number> = {}
  for (const p of paths) {
    try {
      out[basename(p)] = statSync(p).size
    } catch {
    }
  }
  return Object.keys(out).length ? out : undefined
}

export const promptId = (obj: TranscriptFrame): string => obj.attachment?.source_uuid ?? String(obj.uuid)

type UserItem = Extract<HistoryItem, { kind: 'user' }>

export function promptItem(frame: ClassifiedUserFrame, at: number | undefined, id: string): UserItem {
  const { kind: _kind, onlyImages: _only, toolResults: _results, framed: _framed, carried: _carried,
    wake: _wake, carry: _carry, lateAnswers: _late, images, attachedFiles, namedPaths, ...prompt } = frame
  const sizes = namedSizes(namedPaths ?? [])
  return {
    kind: 'user', id, ...prompt,
    ...(at !== undefined ? { at } : {}),
    ...(images.length ? { images } : {}),
    ...(attachedFiles.length ? { attachedFiles } : {}),
    ...(sizes ? { pastedSizes: sizes } : {})
  }
}
