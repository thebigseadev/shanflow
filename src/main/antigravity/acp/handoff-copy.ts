// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isUserStep, type LedgerEntry } from '../item-ids'
import { mediaDir, type PromptLedgers } from '../ledger'
import type { TurnRecords } from '../turn-records'
import type { AcpStep } from './acp-step'
import type { AcpConversation, AcpRecordStore } from './record'
import type { ToolContent } from './wire/types'

export interface CopyDeps {
  ledgers: PromptLedgers
  records: TurnRecords
  record: AcpRecordStore
  saveDir(): string
}

export interface SourceConversation {
  conv: AcpConversation
  entries: readonly LedgerEntry[]
}

export interface Cut {
  steps: AcpStep[]
  entries: LedgerEntry[]
  meta: AcpConversation['meta']
}

export function cutOf(conv: AcpConversation, entries: readonly LedgerEntry[], k: number | undefined): Cut {
  const at = k === undefined ? undefined : conv.steps.filter(isUserStep)[k]
  const steps = at ? conv.steps.filter((s) => s.index < at.index) : conv.steps
  return { steps, entries: k === undefined ? [...entries] : entries.slice(0, k), meta: conv.meta }
}

export function copyConversation(d: CopyDeps, { from, next }: { from: string; next: string }, cut: Cut, carry: string | undefined): void {
  const source = d.ledgers.of(from)
  const cwd = source.cwd() || cut.meta?.cwd || ''
  const earlier = source.earlier()
  const entries = cut.entries.map(({ renewed: _mark, ...entry }) => entry)
  const steps = cut.steps.map((step) => rebased(d.saveDir(), from, next, step))
  const kept = new Set(cut.entries.map((e) => e.anchor))
  copyMedia(d.saveDir(), from, next, kept)
  d.record.together(() => {
    d.ledgers.create(next, { entries, cwd, ...(earlier.length ? { earlier: [...earlier] } : {}) })
    d.record.seed(next, steps, { acpSessionId: '', cwd, dirs: cut.meta?.dirs ?? [], pendingCarry: carry, nextIndex: (cut.steps.at(-1)?.index ?? -1) + 1 })
    d.records.copy(from, next, kept)
  })
}

function rebased(saveDir: string, from: string, next: string, step: AcpStep): AcpStep {
  const base = { ...step, id: `${next}:${step.index}`, trajectoryId: next }
  const { acp } = step
  return acp ? { ...base, acp: { ...acp, content: acp.content.map((c) => relocated(c, mediaDir(saveDir, from), mediaDir(saveDir, next))) } } : base
}

function relocated(content: ToolContent, fromDir: string, toDir: string): ToolContent {
  if (content.type !== 'content' || content.content.type !== 'resource_link' || !content.content.uri.startsWith('file:')) return content
  const path = fileURLToPath(content.content.uri)
  if (dirname(path) !== fromDir || !existsSync(path)) return content
  const copy = join(toDir, basename(path))
  mkdirSync(toDir, { recursive: true })
  copyFileSync(path, copy)
  return { ...content, content: { ...content.content, uri: pathToFileURL(copy).href } }
}

function copyMedia(saveDir: string, from: string, next: string, kept: ReadonlySet<string>): void {
  const source = mediaDir(saveDir, from)
  if (!existsSync(source)) return
  const target = mediaDir(saveDir, next)
  for (const name of readdirSync(source)) {
    if (![...kept].some((anchor) => name.includes(anchor)) || existsSync(join(target, name))) continue
    mkdirSync(target, { recursive: true })
    copyFileSync(join(source, name), join(target, name))
  }
}
