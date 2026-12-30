// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createContext, memo, useContext, type ComponentProps } from 'react'
import Markdown, { type Components } from 'react-markdown'
import type { TerminalOutputPart } from '@shared/protocol'
import { HUGE_TEXT, MARKDOWN_COMPONENTS, MarkdownText } from '../MarkdownText'
import { REMARK_PLUGINS } from './reply-plugins'
import { keepFileUrls } from './fileLink'
import { FoldedToken } from './FoldedToken'
import { maskMarks, remarkMarks, type Piece } from './markdown-marks'
import { markNode, useMentionPeers, useResolvedPaths } from './renderUserText'
import { UserQuote } from './UserQuote'
import { tokenLiteral, unmask, type UserToken } from './userTokens'

type SpanProps = ComponentProps<'span'> & {
  node?: unknown
  'data-mark'?: string
  'data-code'?: string
}

const PiecesContext = createContext<{
  pieces: Piece[]
  resolved: Record<string, string>
}>({ pieces: [], resolved: {} })

function MarkSpan({ 'data-mark': at, 'data-code': code }: SpanProps) {
  const { pieces, resolved } = useContext(PiecesContext)
  const { literal, mark, token } = pieces[Number(at)]!
  const link = mark?.kind === 'path' && resolved[mark.raw]
  if (code !== undefined && !link) return <code>{literal}</code>
  if (mark) return markNode(mark, literal, resolved)
  if (!token) return literal
  return token.k === 'quote' ? <UserQuote text={token.text} /> : <FoldedToken token={token} />
}

const COMPONENTS: Components = { ...MARKDOWN_COMPONENTS, span: MarkSpan }
const BETWEEN = '\uE002'

const Body = memo(function Body({ source, literals }: { source: string; literals: string }) {
  return (
    <Markdown
      remarkPlugins={[...REMARK_PLUGINS, [remarkMarks, literals.split(BETWEEN)]]}
      components={COMPONENTS}
      urlTransform={keepFileUrls}
    >
      {source}
    </Markdown>
  )
})

interface UserMarkdownProps {
  text: string
  tokens: UserToken[]
  terminals: TerminalOutputPart[]
}

export function UserMarkdown(props: UserMarkdownProps) {
  const { text, tokens } = props
  return text.length > HUGE_TEXT ? (
    <MarkdownText text={unmask(text, tokens.map(tokenLiteral))} />
  ) : (
    <MarkedText {...props} />
  )
}

function MarkedText({ text, tokens, terminals }: UserMarkdownProps) {
  const { source, pieces } = maskMarks(text, tokens, useMentionPeers(), terminals)
  const literals = pieces.map((p) => p.literal)
  const paths = pieces.flatMap((p) => (p.mark?.kind === 'path' ? [p.mark.raw] : []))
  const resolved = useResolvedPaths('', paths)
  return (
    <PiecesContext.Provider value={{ pieces, resolved }}>
      <Body source={source} literals={literals.join(BETWEEN)} />
    </PiecesContext.Provider>
  )
}
