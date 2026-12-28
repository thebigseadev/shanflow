// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
interface Point {
  line: number
  column: number
  offset?: number | undefined
}

export interface MdastNode {
  type: string
  value?: string
  children?: MdastNode[]
  position?: { start: Point; end: Point } | undefined
}

export function fragment(value: string, line: number, column: number, offset: number | undefined): MdastNode {
  if (offset == null) return { type: 'text', value }
  return {
    type: 'text',
    value,
    position: {
      start: { line, column, offset },
      end: { line, column: column + value.length, offset: offset + value.length }
    }
  }
}

function splitAtNewlines(node: MdastNode): MdastNode[] {
  const start = node.position?.start
  const out: MdastNode[] = []
  let consumed = 0
  const lines = (node.value ?? '').split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) out.push({ type: 'break' })
    const text = lines[i]!
    if (text) {
      out.push(
        fragment(
          text,
          (start?.line ?? 1) + i,
          i === 0 ? (start?.column ?? 1) : 1,
          start?.offset == null ? undefined : start.offset + consumed
        )
      )
    }
    consumed += text.length + 1
  }
  return out
}

function walk(node: MdastNode): void {
  const kids = node.children
  if (!kids) return
  for (let i = 0; i < kids.length; i++) {
    const child = kids[i]!
    if (child.type === 'text' && (child.value ?? '').includes('\n')) {
      const repl = splitAtNewlines(child)
      kids.splice(i, 1, ...repl)
      i += repl.length - 1
    } else {
      walk(child)
    }
  }
}

export function remarkChatBreaks() {
  return (tree: MdastNode): void => walk(tree)
}
