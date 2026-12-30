// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createContext, useContext, type ComponentProps, type ReactNode, type Ref } from 'react'
import Markdown, { type Components } from 'react-markdown'
import type { BoardNamed } from '@shared/protocol'
import { boardFileName } from '@shared/board/board-outputs'
import { useT } from '../../i18n'
import { cx } from '../controls/Button'
import { FileTypeIcon } from '../icons/fileType'
import { activateProps } from '../lib/activate'
import { leafName } from '../lib/uniqueSuffix'
import { CodeBlock, MARKDOWN_COMPONENTS } from '../thread/MarkdownText'
import { REMARK_PLUGINS } from '../thread/prose/reply-plugins'
import { classifyMdUrl, keepFileUrls } from '../thread/prose/fileLink'
import { ThreadLink } from '../thread/prose/ThreadLink'
import { useBoardHost } from './board-host'
import { remarkBoardLinks, useBoardNamed } from './board-prose-links'

export interface BoardProseProps {
  text: string
  className?: string | undefined
  ref?: Ref<HTMLDivElement> | undefined
}

const NamedContext = createContext<readonly BoardNamed[]>([])

function NamedLink({ named: { word, path, commit }, label }: { named: BoardNamed; label: ReactNode }) {
  const t = useT()
  const host = useBoardHost()
  if (path)
    return (
      <span className="fref" {...activateProps(() => host.openFile(path))} data-tip={word}>
        <FileTypeIcon name={path} />
        <span className="n">{label ?? boardFileName(word)}</span>
      </span>
    )
  return (
    <span className="bdi-ref" {...activateProps(() => host.openChange({ commit: commit! }))} data-tip={t('board-item.output.openCommit')}>
      {label ?? word}
    </span>
  )
}

function ProseLink({ href = '', 'data-bare': bare, children }: ComponentProps<'a'> & { 'data-bare'?: string }) {
  const named = useContext(NamedContext)
  const target = classifyMdUrl(href)
  if (target.kind === 'web') return <ThreadLink href={href}>{children}</ThreadLink>
  const found = target.kind === 'file' && named.find(({ word }) => word === target.path)
  return found ? <NamedLink named={found} label={bare === undefined ? children : undefined} /> : children
}

const COMPONENTS: Components = {
  ...MARKDOWN_COMPONENTS,
  a: ProseLink,
  img: ({ src, alt }) => alt || leafName(String(src)),
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>
}
const PLUGINS = [...REMARK_PLUGINS, remarkBoardLinks]

export function BoardProse({ text, className, ref }: BoardProseProps) {
  return (
    <div ref={ref} className={cx('bdi-rd agent-detail-body', className)}>
      <NamedContext value={useBoardNamed(text)}>
        <Markdown remarkPlugins={PLUGINS} components={COMPONENTS} urlTransform={keepFileUrls}>
          {text}
        </Markdown>
      </NamedContext>
    </div>
  )
}
