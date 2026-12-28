// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { fragment, type MdastNode } from './remark-chat-breaks'

const ITEM = /(?<![\w#&/])#([1-9]\d{0,6})(?!\w)/g
const ITEM_ALONE = /^#([1-9]\d{0,6})$/
const TOPIC = /(?<![\w"])"([^\s"][^"]{0,79})"(?!\w)|“([^“”]{1,80})”/g
const OTHER_NUMBER = /\b(?:pull request|PR|merge request|MR|issue)s?[\s(]*$/i

interface RefNode extends MdastNode {
  data?: { hName: string; hProperties: Record<string, string> }
}

interface Place {
  start: number
  end: number
  props: Record<string, string>
}

type Arriving = (end: number | undefined) => boolean

const itemProps = (itemNumber: string) => ({ 'data-board-item': itemNumber })
const refTo = (props: Record<string, string>, child: MdastNode): RefNode => ({
  type: 'boardRef',
  data: { hName: 'a', hProperties: props },
  children: [child],
  position: child.position
})

function cut(node: MdastNode, places: Place[]): MdastNode[] {
  const { value = '', position } = node
  const { line, column, offset } = position?.start ?? { line: 1, column: 1 }
  const piece = (from: number, to: number) => fragment(value.slice(from, to), line, column + from, offset === undefined ? undefined : offset + from)
  const out: MdastNode[] = []
  let at = 0
  for (const { start, end, props } of places) {
    if (start > at) out.push(piece(at, start))
    out.push(refTo(props, piece(start, end)))
    at = end
  }
  if (at < value.length) out.push(piece(at, value.length))
  return out
}

function withTopics(node: MdastNode): MdastNode[] {
  const places = [...node.value!.matchAll(TOPIC)].map((match): Place => {
    const name = match[1] ?? match[2]!
    return { start: match.index + 1, end: match.index + 1 + name.length, props: { 'data-board-topic': name } }
  })
  return cut(node, places)
}

function withItems(node: MdastNode, before: string, arriving: Arriving): MdastNode[] {
  const value = node.value!
  const from = node.position?.start.offset ?? 0
  const places = [...value.matchAll(ITEM)]
    .map((match): Place => ({ start: match.index, end: match.index + match[0].length, props: itemProps(match[1]!) }))
    .filter(({ start, end }) => !OTHER_NUMBER.test(before + value.slice(0, start)) && !arriving(from + end))
  return cut(node, places)
}

function fromCode(node: MdastNode, before: string, arriving: Arriving): MdastNode[] {
  const value = node.value!
  if (OTHER_NUMBER.test(before)) return [node]
  if (arriving(node.position?.end.offset)) return /^#\d*$/.test(value) ? [refTo(itemProps(''), node)] : [node]
  const itemNumber = ITEM_ALONE.exec(value)?.[1]
  return itemNumber ? [refTo(itemProps(itemNumber), node)] : [node]
}

function marked(node: MdastNode, before: string, arriving: Arriving): MdastNode[] {
  if (node.type === 'link' || node.type === 'linkReference') return [node]
  if (node.type === 'inlineCode') return fromCode(node, before, arriving)
  if (node.type === 'text')
    return withTopics(node).flatMap((part) => {
      if (part.type === 'text') return withItems(part, before, arriving)
      return [{ ...part, children: part.children!.flatMap((name) => withItems(name, '', arriving)) }]
    })
  const kids = node.children
  if (kids) node.children = kids.flatMap((child, i) => marked(child, kids[i - 1]?.value ?? '', arriving))
  return [node]
}

export function remarkBoardRefs({ live }: { live?: boolean } = {}) {
  return (tree: MdastNode, file: unknown): void => {
    const source = String(file)
    const arriving: Arriving = (end) => !!live && /^[`*~]*$/.test(source.slice(end))
    marked(tree, '', arriving)
  }
}
