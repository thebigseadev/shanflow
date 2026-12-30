// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { isTurnChromeTool } from '@shared/tool-kind'
import { isCompactSummary, isInterruptNotice } from '../transcript'
import { streamTranscriptFrames } from '../transcript/stream'
import { importerMessage, tokensOf } from './carry-estimate'
import type { FrameContentBlock, TranscriptFrame } from './transcript-frame'

export { importerTokens } from './carry-estimate'

export const CARRY_BUDGET_TOKENS = 100_000

export interface CleanedCarry {
  frames: TranscriptFrame[]
  turns: number
  summary: boolean
  omitted: number
}

interface Turn {
  frames: TranscriptFrame[]
  sizes: number[]
  bytes: number
  summary: boolean
  cut: boolean
}

const COMMAND_ECHO = /^\s*<(?:local-)?command-/
const CARRIED = new Set(['user', 'assistant', 'attachment', 'system'])

const isBoundary = (f: TranscriptFrame): boolean => f.type === 'system' && f.subtype === 'compact_boundary'

const userText = (f: TranscriptFrame): string => {
  const content = f.message?.content
  if (typeof content === 'string') return content
  return (content ?? []).flatMap((b) => (b?.type === 'text' && typeof b.text === 'string' ? [b.text] : [])).join('\n')
}

function isNoise(f: TranscriptFrame): boolean {
  if (f.isMeta === true || f.isSidechain === true || !CARRIED.has(f.type ?? '')) return true
  if (f.type === 'assistant') return f.isApiErrorMessage === true || f.message?.model === '<synthetic>'
  if (f.type !== 'user') return false
  const text = userText(f)
  return COMMAND_ECHO.test(text) || isInterruptNotice(text)
}

export async function readCarry(file: string, deadRoots: string[], upTo?: string): Promise<CleanedCarry> {
  const window = new CarryWindow(deadRoots)
  let ended = false
  const add = (frame: TranscriptFrame): void => {
    if (ended) return
    window.add(frame)
    ended = upTo !== undefined && frame.uuid === upTo
  }
  await streamTranscriptFrames(file, add, () => !ended)
  return window.finish()
}

export class CarryWindow {
  private readonly seen = new Set<string>()
  private readonly dead: Set<string>
  private readonly chrome = new Set<string>()
  private head: TranscriptFrame[] = []
  private turns: Turn[] = []
  private bytes = 0
  private omitted = 0

  public constructor(
    deadRoots: string[],
    private readonly budget = CARRY_BUDGET_TOKENS
  ) {
    this.dead = new Set(deadRoots)
  }

  public get frames(): TranscriptFrame[] {
    return [...this.head, ...this.turns.flatMap((t) => t.frames)]
  }

  public add(frame: TranscriptFrame): void {
    const { uuid } = frame
    if (typeof uuid !== 'string' || !uuid || this.seen.has(uuid)) return
    this.seen.add(uuid)
    if (this.isRewound(uuid, frame.parentUuid)) return
    if (isNoise(frame)) return
    if (isBoundary(frame)) this.restart()
    if (!this.isTurnChrome(frame)) this.keep(frame)
  }

  public finish(): CleanedCarry {
    this.cutSteps()
    const first = this.firstPrompt()
    return { frames: this.frames, turns: this.turns.length - first, summary: first === 1, omitted: this.omitted }
  }

  private isRewound(uuid: string, parent: unknown): boolean {
    if (!this.dead.has(uuid) && !(typeof parent === 'string' && this.dead.has(parent))) return false
    this.dead.add(uuid)
    return true
  }

  private restart(): void {
    this.chrome.clear()
    this.head = []
    this.turns = []
    this.bytes = 0
    this.omitted = 0
  }

  private isTurnChrome(frame: TranscriptFrame): boolean {
    const content = frame.message?.content
    return Array.isArray(content) && content.length > 0 && content.every((b) => this.isChromeBlock(b))
  }

  private isChromeBlock(b: FrameContentBlock): boolean {
    if (b.type === 'tool_result') return this.chrome.has(b.tool_use_id ?? '')
    if (b.type !== 'tool_use' || !isTurnChromeTool(b.name)) return false
    if (b.id) this.chrome.add(b.id)
    return true
  }

  private keep(frame: TranscriptFrame): void {
    const message = importerMessage(frame)
    if (message?.user) this.turns.push({ frames: [], sizes: [], bytes: 0, summary: isCompactSummary(frame), cut: false })
    const turn = this.turns.at(-1)
    if (!turn) {
      this.head.push(frame)
      return
    }
    const size = message ? Buffer.byteLength(message.text, 'utf8') : 0
    turn.frames.push(frame)
    turn.sizes.push(size)
    turn.bytes += size
    this.bytes += size
    this.dropOldTurns()
    if (!turn.summary) this.cutSteps()
  }

  private firstPrompt(): number {
    return this.turns[0]?.summary ? 1 : 0
  }

  private isOver(): boolean {
    return tokensOf(this.bytes) > this.budget
  }

  private dropOldTurns(): void {
    const first = this.firstPrompt()
    while (this.turns.length - 1 > first && (this.isOver() || this.turns[first]!.cut)) {
      this.bytes -= this.turns.splice(first, 1)[0]!.bytes
      this.omitted++
    }
  }

  private cutSteps(): void {
    const newest = this.turns.at(-1)
    while (newest && newest.frames.length > 2 && this.isOver()) {
      const [size] = newest.sizes.splice(1, 1) as [number]
      newest.frames.splice(1, 1)
      newest.bytes -= size
      newest.cut = true
      this.bytes -= size
    }
  }
}
