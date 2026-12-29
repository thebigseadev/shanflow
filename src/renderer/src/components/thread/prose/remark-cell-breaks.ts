// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { MdastNode } from './remark-chat-breaks'

const BREAK = /^<br\s*\/?>$/i
const cellBreak = { type: 'cellBreak', data: { hName: 'br' }, children: [] }

function walk(node: MdastNode, inCell: boolean): void {
  if (!node.children) return
  const cell = inCell || node.type === 'tableCell'
  node.children = node.children.map((child) => {
    if (cell && child.type === 'html' && BREAK.test(child.value!)) return cellBreak
    walk(child, cell)
    return child
  })
}

export function remarkCellBreaks() {
  return (tree: MdastNode): void => walk(tree, false)
}
