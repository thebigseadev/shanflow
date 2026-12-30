// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import Markdown, { type Components } from 'react-markdown'
import { copyText } from '../../lib/clipboard'
import { keepFileUrls } from './fileLink'
import { remarkPluginsFor } from './reply-plugins'
import { toPlain } from './selection-format'
import { contentBlocks } from './selection-model'

const REMARK_PLUGINS = remarkPluginsFor({ doc: false, formulas: true, board: false, live: false })

function FormulaSource({ 'data-formula': raw, 'data-own-line': ownLine }: { 'data-formula': string; 'data-own-line'?: string }) {
  const Tag = ownLine === undefined ? 'span' : 'div'
  return <Tag data-formula={raw} />
}

const COMPONENTS: Components & { 'x-formula': typeof FormulaSource } = { 'x-formula': FormulaSource }

async function withoutMarks(markdown: string): Promise<string> {
  const { renderToStaticMarkup } = await import('react-dom/server')
  const html = renderToStaticMarkup(
    <Markdown remarkPlugins={REMARK_PLUGINS} components={COMPONENTS} urlTransform={keepFileUrls}>
      {markdown}
    </Markdown>
  )
  return toPlain(contentBlocks(new DOMParser().parseFromString(html, 'text/html').body))
}

export async function plainReply(markdown: string): Promise<string> {
  const plain = await withoutMarks(markdown).catch(() => '')
  return plain || markdown
}

export const copyReply = async (markdown: string): Promise<boolean> => copyText(await plainReply(markdown))
