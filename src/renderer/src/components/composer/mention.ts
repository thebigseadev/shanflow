// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { conversationToken, type ConversationTag } from '@shared/conversation-ref'
import type { AgentSummary, PaletteItem, SendMention } from '@shared/protocol'
import { terminalToken } from '@shared/terminal-output'
import type { TerminalTag } from '../../store/types'
import type { AtAgent, AtItem } from './MenuPopover'
import { convTagOf, refSentinel, termTagOf } from './tokens'
import { frefTarget } from './folder-name'
import { encodeAgentMentions } from '../lib/user-wire'

const AT_AGENT_HIDDEN = new Set(['claude', 'statusline-setup'])

export function nameDescScore(
  name: string,
  description: string | undefined,
  aliases: string[] | undefined,
  q: string
): number {
  if (!q) return 1
  const n = name.toLowerCase()
  if (n === q) return 5
  if (n.startsWith(q)) return 4
  if (n.includes(q)) return 3
  if (aliases?.some((a) => a.toLowerCase().includes(q))) return 2
  if (description && description.toLowerCase().includes(q)) return 1
  return 0
}

export function rankByRelevance<T>(
  items: readonly T[],
  q: string,
  key: (it: T) => { name: string; description?: string | undefined; aliases?: string[] | undefined }
): T[] {
  return items
    .map((it) => {
      const f = key(it)
      return { it, s: nameDescScore(f.name, f.description, f.aliases, q) }
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.it)
}

export function atAgentItems(
  native: AgentSummary[],
  file: PaletteItem[],
  preSession: boolean,
  ql: string
): AtAgent[] {
  type AgentItem = AtAgent
  const source: AgentItem[] = preSession
    ? file
        .filter((c) => c.kind === 'agent')
        .map((c) => ({
          type: 'agent',
          name: c.name,
          description: c.description,
          ...(c.source === 'builtin' ? {} : { scope: c.source === 'project' ? ('project' as const) : ('global' as const) })
        }))
    : native.map((a) => ({
        type: 'agent',
        name: a.name,
        description: a.description,
        ...(a.model ? { model: a.model } : {})
      }))
  return rankByRelevance(
    source.filter((a) => !AT_AGENT_HIDDEN.has(a.name)),
    ql,
    (a) => ({ name: a.name })
  )
}

export interface Mention {
  id?: string | undefined
  name: string
  leading: boolean
  start: number
}

export interface RichValue {
  text: string
  mentions: Mention[]
  terminals?: TerminalTag[]
  conversations?: ConversationTag[]
}

export function needsQuotes(name: string): boolean {
  return /[\s"]/.test(name)
}

export function mentionToken(name: string): string {
  return needsQuotes(name) ? `#"${name.replace(/"/g, '')}"` : `#${name}`
}

function elementText(el: HTMLElement): string {
  if (el.classList.contains('at') && el.classList.contains('agent')) {
    return `@agent-${el.dataset.name ?? ''}`
  }
  if (el.classList.contains('fref')) return `@${frefTarget(el.dataset.path ?? '', el.dataset.root)}`
  if (el.classList.contains('iref')) return refSentinel(el.dataset.refId ?? '')
  return el.textContent ?? ''
}

export function serialize(root: HTMLElement): RichValue {
  let text = ''
  const mentions: Mention[] = []
  const terminals: TerminalTag[] = []
  const conversations: ConversationTag[] = []
  const walk = (parent: Node): void => {
    parent.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        text += child.textContent ?? ''
        return
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return
      const el = child as HTMLElement
      if (el.classList.contains('restored')) {
        walk(el)
        return
      }
      if (el.tagName === 'BR') {
        if (el !== root.lastChild) text += '\n'
        return
      }
      if (el.classList.contains('hash')) {
        const name = el.dataset.name ?? ''
        const start = text.length
        mentions.push({ id: el.dataset.id || undefined, name, leading: text.slice(0, start).trim() === '', start })
        text += mentionToken(name)
        return
      }
      if (el.classList.contains('cref')) {
        const tag = convTagOf(el)
        if (!conversations.some((c) => c.sessionId === tag.sessionId)) conversations.push(tag)
        text += conversationToken(tag.title)
        return
      }
      if (el.classList.contains('tref')) {
        const tag = termTagOf(el)
        terminals.push(tag)
        text += terminalToken(tag.name)
        return
      }
      text += elementText(el)
    })
  }
  walk(root)
  return { text, mentions, ...(terminals.length ? { terminals } : {}), ...(conversations.length ? { conversations } : {}) }
}

export const expandAgentMentions = encodeAgentMentions

export function leadingTarget(value: RichValue): SendMention | undefined {
  const lead = value.mentions.find((m) => m.leading)
  if (!lead) return undefined
  return lead.id ? { id: lead.id, name: lead.name } : { name: lead.name }
}

function baseName(path: string): string {
  return (path.endsWith('/') ? path.slice(0, -1) : path).split('/').pop() ?? path
}

export function isWholeNameMatch(path: string, query: string): boolean {
  return query !== '' && baseName(path).toLowerCase() === query.toLowerCase()
}

export function rankFileRefs<T extends { path: string; ignored?: boolean }>(
  items: T[],
  query: string
): T[] {
  const q = query.toLowerCase()
  const bare = (p: string): string => (p.endsWith('/') ? p.slice(0, -1) : p)
  const depth = (p: string): number => bare(p).split('/').length
  const tier = (p: string): number => {
    if (!q) return 3
    const name = baseName(p).toLowerCase()
    if (name === q) return 0
    if (name.startsWith(q)) return 1
    if (bare(p).toLowerCase().split('/').some((s) => s.startsWith(q))) return 2
    return 3
  }
  return [...items].sort((a, b) => {
    const ai = a.ignored ? 1 : 0
    const bi = b.ignored ? 1 : 0
    if (ai !== bi) return ai - bi
    const at = tier(a.path)
    const bt = tier(b.path)
    if (at !== bt) return at - bt
    const ad = depth(a.path)
    const bd = depth(b.path)
    if (ad !== bd) return ad - bd
    return a.path.localeCompare(b.path)
  })
}

export function mergeFileRefs<T extends { path: string; ignored?: boolean }>(
  files: T[],
  folders: T[],
  query: string
): T[] {
  if (!query.trim()) return [...folders, ...files]
  const exact = (it: T): boolean => !it.ignored && isWholeNameMatch(it.path, query)
  return [
    ...files.filter(exact),
    ...folders.filter(exact),
    ...files.filter((it) => !exact(it)),
    ...folders.filter((it) => !exact(it))
  ]
}

export interface TypedMentionChip {
  id?: string
  name: string
  typed?: boolean
  fuzzy?: boolean
}

export interface ResolvedTypedMention {
  token: string
  chip: TypedMentionChip
}

export function resolveTypedMention<T extends { id: string; title: string; disabled?: boolean }>(
  local: string,
  matchSessions: (name: string) => T[]
): ResolvedTypedMention | null {
  const quoted = /#"([^"]+)"$/.exec(local)
  const bare = quoted ? null : /^\s*#([^\s"#]+)\s$/.exec(local)
  const m = quoted ?? bare
  if (!m) return null
  const name = (m[1] ?? '').trim()
  if (!name) return null
  const live = matchSessions(name).filter((s) => !s.disabled)
  const exact = live.filter((s) => s.title.toLowerCase() === name.toLowerCase())
  if (exact.length === 1) return { token: m[0], chip: { id: exact[0]!.id, name: exact[0]!.title } }
  return { token: m[0], chip: { name, typed: true, fuzzy: live.length > 1 } }
}
