// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { z } from 'zod'
import type { SessionMapGuideline } from '@shared/protocol'
import { mapUpdateText, type MapCallAsk, type MapCallChange, type MapCallNotMade } from '@shared/session-map/map-call-text'
import { mapDiff } from '@shared/session-map/map-diff'
import type { UPDATE_SHAPE } from './map-tool-defs'
import type { MapTargets } from './map-target'
import type { SessionMapAgentChange, SessionMapAgentCommand, SessionMapAgentRefusal, SessionMapAgentResult } from './session-map-core'

export type MapUpdateArgs = z.infer<z.ZodObject<typeof UPDATE_SHAPE>>
type Pair = { from: string; to: string }

const ASK_OF: Record<SessionMapAgentCommand['op'], MapCallAsk> = {
  take_off: 'take_off',
  guide: 'guideline',
  unguide: 'remove_guideline',
  mark_dispatcher: 'dispatcher'
}

export const asksNothing = (a: MapUpdateArgs): boolean =>
  a.dispatcher === undefined && ![a.add, a.take_off, a.guidelines, a.remove_guidelines].some((list) => list?.length)

export class MapUpdate {
  private readonly add: string[] = []
  private readonly commands: SessionMapAgentCommand[] = []
  private readonly notMade: MapCallNotMade[] = []

  public constructor(private readonly targets: MapTargets, args: MapUpdateArgs) {
    for (const name of args.add ?? []) this.one('add', name, (box) => this.add.push(box))
    for (const pair of args.remove_guidelines ?? []) this.pair('remove_guideline', pair, (boxes) => this.commands.push({ op: 'unguide', ...boxes }))
    for (const { title, description, ...pair } of args.guidelines ?? [])
      this.pair('guideline', pair, (boxes) => this.commands.push({ op: 'guide', ...boxes, words: title, description }))
    for (const name of args.take_off ?? []) this.one('take_off', name, (sessionId) => this.commands.push({ op: 'take_off', sessionId }))
    this.mark(args.dispatcher)
  }

  public get change(): Omit<SessionMapAgentChange, 'by'> {
    return { add: this.add, commands: this.commands }
  }

  public reply(result: SessionMapAgentResult): string {
    return mapUpdateText(this.changesOf(result), [...this.notMade, ...result.refused.map((r) => this.refusedOf(r)), ...this.neverThere(result)])
  }

  private one(change: MapCallAsk, asked: string, make: (box: string) => void): void {
    const found = this.targets.find(asked)
    if ('close' in found) this.notMade.push({ change, names: [asked], reason: 'unknown_session', asked, close: found.close })
    else make(found.box)
  }

  private pair(change: MapCallAsk, { from, to }: Pair, make: (boxes: Pair) => void): void {
    const ends = [from, to].map((asked) => ({ asked, found: this.targets.find(asked) }))
    const names = ends.map(({ asked, found }) => ('close' in found ? asked : found.session.title))
    const boxes: string[] = []
    for (const { asked, found } of ends) {
      if ('close' in found) return void this.notMade.push({ change, names, reason: 'unknown_session', asked, close: found.close })
      boxes.push(found.box)
    }
    const [a = '', b = ''] = boxes
    if (a === b) this.notMade.push({ change, names, reason: 'same_session', close: [] })
    else make({ from: a, to: b })
  }

  private mark(asked: string | null | undefined): void {
    if (asked === undefined) return
    if (asked === null) return void this.commands.push({ op: 'mark_dispatcher', sessionId: null })
    const found = this.targets.find(asked)
    if ('session' in found && found.session.id !== found.box) this.notMade.push({ change: 'dispatcher', names: [found.session.title], reason: 'nested', close: [] })
    else this.one('dispatcher', asked, (sessionId) => this.commands.push({ op: 'mark_dispatcher', sessionId }))
  }

  private refusedOf(refusal: SessionMapAgentRefusal): MapCallNotMade {
    const { reason } = refusal
    const [change, ids]: [MapCallAsk, (string | null)[]] = 'add' in refusal ? ['add', [refusal.add]] : [ASK_OF[refusal.command.op], idsOf(refusal.command)]
    const names = ids.map((id) => this.targets.named(id ?? '').name)
    if (reason !== 'no_such_session' && reason !== 'nothing_to_undo') return { change, names, reason, close: [] }
    return change === 'take_off' ? { change, names, reason: 'not_on_map', close: [] } : { change, names, reason: 'unknown_session', asked: names[0], close: [] }
  }

  private neverThere({ before }: SessionMapAgentResult): MapCallNotMade[] {
    return this.commands.flatMap((c) => {
      if (c.op !== 'unguide' || before.guidelines.some((g) => g.from === c.from && g.to === c.to)) return []
      return [{ change: 'remove_guideline' as const, names: [c.from, c.to].map((id) => this.targets.named(id).name), reason: 'no_guideline' as const, close: [] }]
    })
  }

  private changesOf({ before, map }: SessionMapAgentResult): MapCallChange[] {
    const diff = mapDiff(before, map)
    const named = (id: string) => this.targets.named(id)
    const said = ({ from, to, words }: SessionMapGuideline) => ({ from: named(from), to: named(to), words })
    const { was = null, now = null } = diff.dispatcher ?? {}
    const marked = now ?? was
    return [
      ...diff.added.map((id) => ({ kind: 'added' as const, session: named(id) })),
      ...(marked ? [{ kind: now ? ('marked' as const) : ('unmarked' as const), session: named(marked) }] : []),
      ...diff.guided.map((g) => ({ kind: 'guideline_added' as const, ...said(g), description: g.description })),
      ...diff.reworded.map(({ guideline: now, before: old }) => ({
        kind: 'guideline_changed' as const,
        ...said(now),
        ...(old.words !== now.words && { before: old.words }),
        ...(old.description !== now.description && { description: now.description, descriptionBefore: old.description })
      })),
      ...diff.unguided.map((g) => ({ kind: 'guideline_removed' as const, ...said(g) })),
      ...diff.takenOff.map((id) => ({
        kind: 'taken_off' as const,
        session: named(id),
        guidelines: before.guidelines.filter((g) => g.from === id || g.to === id).length,
        dispatcher: before.dispatcher === id
      }))
    ]
  }
}

function idsOf(command: SessionMapAgentCommand): (string | null)[] {
  return 'sessionId' in command ? [command.sessionId] : [command.from, command.to]
}
