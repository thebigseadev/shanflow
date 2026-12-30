// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import type { FileContent } from '@shared/protocol'
import { trace } from '../components/lib/trace'
import { Formula } from '../components/thread/prose/Formula'
import { remarkPluginsFor } from '../components/thread/prose/reply-plugins'
import { Mermaid } from './Mermaid'

const log = trace('fileviewer')

const COMPONENTS: Components & { 'x-formula': typeof Formula } = {
  a: ({ node: _node, ...link }) => <a {...link} target="_blank" rel="noreferrer" />,
  code: ({ node: _node, className, children, ...rest }) =>
    /\blanguage-mermaid\b/.test(className ?? '') ? (
      <Mermaid chart={String(children).replace(/\n$/, '')} />
    ) : (
      <code className={className} {...rest}>
        {children}
      </code>
    ),
  'x-formula': Formula
}

export function MarkdownView({ content }: { content: FileContent }): React.JSX.Element {
  const text = content.text ?? ''
  useEffect(() => {
    log('markdown-render', { bytes: text.length })
  }, [text.length])
  return (
    <div className="fv-pane show">
      <div className={content.reply ? 'fv-md of-reply' : 'fv-md'}>
        <ReactMarkdown remarkPlugins={remarkPluginsFor({ doc: !content.reply, formulas: true, board: false, live: false })} components={COMPONENTS}>
          {text}
        </ReactMarkdown>
      </div>
    </div>
  )
}
