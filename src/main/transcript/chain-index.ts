// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { statSync } from 'fs'
import type { TranscriptFrame } from '../history/transcript-frame'
import { resumeTranscriptFramesSync, streamTranscriptFrames, type ScanCursor } from './stream'

const CHAIN_KEYS = ['uuid', 'parentUuid', 'isSidechain', 'type', 'subtype', 'logicalParentUuid', 'copyOf'] as const

export type ChainFrame = Pick<TranscriptFrame, (typeof CHAIN_KEYS)[number]>

interface Chain {
  ino: number
  cursor: ScanCursor
  frames: ChainFrame[]
  seen: Set<string>
}

const MAX_CHAINS = 8
const chains = new Map<string, Chain>()
const warming = new Map<string, Promise<void>>()

const emptyChain = (ino: number): Chain => ({ ino, cursor: { offset: 0, anchor: new Uint8Array() }, frames: [], seen: new Set() })

function adder(chain: Chain): (f: TranscriptFrame) => void {
  return (f) => {
    const uuid = typeof f.uuid === 'string' ? f.uuid : undefined
    if (uuid) {
      if (chain.seen.has(uuid)) return
      chain.seen.add(uuid)
    }
    chain.frames.push(chainFrame(f))
  }
}

function chainFrame(f: TranscriptFrame): ChainFrame {
  const out: ChainFrame = {}
  for (const key of CHAIN_KEYS) if (f[key] !== undefined) Object.assign(out, { [key]: f[key] })
  return out
}

function keep(file: string, chain: Chain): void {
  chains.delete(file)
  chains.set(file, chain)
  if (chains.size > MAX_CHAINS) chains.delete(chains.keys().next().value!)
}

export function chainFrames(file: string): ChainFrame[] {
  const ino = statSync(file).ino
  const known = chains.get(file)
  let chain = known?.ino === ino ? known : emptyChain(ino)
  let next = resumeTranscriptFramesSync(file, chain.cursor, adder(chain))
  if (!next) {
    chain = emptyChain(ino)
    next = resumeTranscriptFramesSync(file, chain.cursor, adder(chain))!
  }
  chain.cursor = next
  keep(file, chain)
  return chain.frames
}

export function warmChain(file: string): Promise<void> {
  const pending = warming.get(file)
  if (pending) return pending
  const run = build(file)
    .catch(() => {})
    .finally(() => warming.delete(file))
  warming.set(file, run)
  return run
}

async function build(file: string): Promise<void> {
  const ino = statSync(file).ino
  if (chains.get(file)?.ino === ino) {
    chainFrames(file)
    return
  }
  const chain = emptyChain(ino)
  chain.cursor = await streamTranscriptFrames(file, adder(chain))
  const now = chains.get(file)
  if (now?.ino === ino && now.cursor.offset >= chain.cursor.offset) return
  keep(file, chain)
}
