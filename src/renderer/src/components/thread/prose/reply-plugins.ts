// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { Options } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { remarkBoardRefs } from './remark-board-refs'
import { remarkCellBreaks } from './remark-cell-breaks'
import { remarkChatBreaks } from './remark-chat-breaks'
import { remarkFormulas } from './remark-formulas'

type Plugins = NonNullable<Options['remarkPlugins']>

export const REMARK_PLUGINS = [remarkGfm, remarkChatBreaks, remarkCellBreaks]
const DOC: Plugins = [remarkGfm]

function replyPlugins(live: boolean): { plain: Plugins; board: Plugins } {
  const plain: Plugins = [...REMARK_PLUGINS, [remarkFormulas, { live }]]
  return { plain, board: [...plain, [remarkBoardRefs, { live }]] }
}
const SETTLED = replyPlugins(false)
const LIVE = replyPlugins(true)

interface Kind {
  doc: boolean | undefined
  formulas: boolean
  board: boolean
  live: boolean
}

export function remarkPluginsFor({ doc, formulas, board, live }: Kind): Plugins {
  if (doc) return DOC
  if (!formulas) return REMARK_PLUGINS
  return (live ? LIVE : SETTLED)[board ? 'board' : 'plain']
}
