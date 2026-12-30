// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { InlineDoc, TerminalOutputPart } from '@shared/protocol'
import { getT } from '../../../i18n'

const DIAGRAM_NAMES: Record<string, string> = {
  graph: 'Flowchart',
  flowchart: 'Flowchart',
  sequenceDiagram: 'Sequence',
  classDiagram: 'Class',
  stateDiagram: 'State',
  'stateDiagram-v2': 'State',
  erDiagram: 'ER',
  journey: 'Journey',
  gantt: 'Gantt',
  pie: 'Pie',
  quadrantChart: 'Quadrant',
  mindmap: 'Mindmap',
  timeline: 'Timeline',
  gitGraph: 'Git',
  sankey: 'Sankey',
  'sankey-beta': 'Sankey',
  xychart: 'XY',
  'xychart-beta': 'XY'
}

function declarationLine(chart: string): string {
  let inFrontMatter = false
  for (const raw of chart.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    if (line === '---') {
      inFrontMatter = !inFrontMatter
      continue
    }
    if (inFrontMatter || line.startsWith('%%')) continue
    return line
  }
  return ''
}

export function diagramName(chart: string): string {
  const keyword = declarationLine(chart).split(/[\s:;({]/, 1)[0] ?? ''
  return `${DIAGRAM_NAMES[keyword] ?? 'Diagram'}.mmd`
}

function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16)
}

export function diagramDoc(chart: string): InlineDoc {
  return { id: `mmd-${hash(chart)}`, text: chart }
}

export function terminalDoc(part: TerminalOutputPart): InlineDoc {
  const text = part.excerpt
    ? part.excerpt.text || getT()('thread.term.noOutputYet')
    : getT()('thread.term.closedBeforeSend')
  return { id: `term-${hash(`${part.name}\n${text}`)}`, text }
}

export function messageDoc(id: string, text: string, reply: boolean): InlineDoc {
  return { id: `msg-${id}-${hash(text)}`, text, reply }
}

export const PASTED_NAME = 'Pasted text.txt'

export function pastedDoc(text: string): InlineDoc {
  return { id: `paste-${hash(text)}`, text }
}

export const COMMAND_NAME = 'command.sh'

export function commandDoc(cmd: string): InlineDoc {
  return { id: `sh-${hash(cmd)}`, text: cmd }
}

const DATA_URL_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp'
}

export function imageName(dataUrl: string): string {
  const mime = /^data:([^;,]+)/.exec(dataUrl)?.[1]?.toLowerCase() ?? ''
  const ext = DATA_URL_EXT[mime]
  return ext ? `Pasted image.${ext}` : 'Pasted image'
}

export function imageDoc(dataUrl: string): InlineDoc {
  return { id: `img-${hash(dataUrl)}`, dataUrl }
}
