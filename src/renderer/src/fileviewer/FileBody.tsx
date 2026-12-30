// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { FileContent, InlineDoc } from '@shared/protocol'
import { langFromExt } from '@shared/file-lang'
import { formatBytes } from './bytes'
import { Facts } from '../components/lib/FactDot'
import { leafName } from '../components/lib/uniqueSuffix'
import { isHtmlPath, isSvgPath, isCsvPath, isMermaidPath } from '../components/lib/viewerPath'
import type { LineRange } from './fileFind'
import { CodeView } from './CodeView'
import type { GitLines } from './gitMarks'
import { MarkdownView } from './MarkdownView'
import { HtmlView } from './HtmlView'
import { ImageView } from './ImageView'
import type { ImageZoom } from './useImageZoom'
import { SvgView } from './SvgView'
import { CsvView } from './CsvView'
import { JsonView } from './JsonView'
import { Mermaid } from './Mermaid'
import { getT } from '../i18n'

export interface FindDecoration {
  byLine: Map<number, LineRange[]>
  activeLine: number | undefined
}

export type RenderedKind = 'markdown' | 'html' | 'svg' | 'csv' | 'json' | 'mermaid'

export function renderedKind(content: FileContent | undefined, path: string): RenderedKind | null {
  if (content?.kind !== 'text') return null
  if (isHtmlPath(path)) return 'html'
  if (isSvgPath(path)) return 'svg'
  if (isCsvPath(path)) return 'csv'
  if (isMermaidPath(path)) return 'mermaid'
  if (content.lang === 'markdown') return 'markdown'
  if (content.lang === 'json') return 'json'
  return null
}

export function paneOwnsZoom(
  content: FileContent | undefined,
  kind: RenderedKind | null,
  raw: boolean,
  preview: boolean
): boolean {
  if (content?.kind === 'image') return true
  if (kind === 'html') return preview
  return kind === 'mermaid' && !raw
}

export function inlineContent(label: string, doc: Omit<InlineDoc, 'id'>): FileContent {
  if (doc.dataUrl !== undefined) return { kind: 'image', path: label, dataUrl: doc.dataUrl }
  const text = doc.text ?? ''
  return { kind: 'text', path: label, text, totalLines: text.split('\n').length, lang: langFromExt(label), reply: doc.reply }
}

function unreadableNotice(content: FileContent): React.JSX.Element | null {
  const t = getT()
  if (content.kind === 'missing')
    return (
      <Notice
        title={t('files.notice.missing.title')}
        sub={t('files.notice.missing.sub', { name: leafName(content.path) })}
        icon="missing"
      />
    )
  if (content.kind === 'binary')
    return (
      <Notice
        title={noPreviewTitle(content.path)}
        sub={`${content.path} · ${formatBytes(content.size)}`}
        icon="binary"
        action={{
          label: t('files.menu.openInEditor'),
          onClick: () => void window.api.openInEditor(content.path)
        }}
      />
    )
  return null
}

export function FileBody({
  content,
  path,
  raw,
  preview,
  wrap,
  scrollRef,
  find,
  onBrowse,
  noVirtual,
  git,
  image,
  imageTools
}: {
  content?: FileContent | undefined
  path: string
  raw: boolean
  preview: boolean
  wrap?: boolean | undefined
  scrollRef: React.RefObject<HTMLElement | null>
  find?: FindDecoration | undefined
  onBrowse?: ((path: string) => void) | undefined
  noVirtual?: boolean | undefined
  git?: GitLines | undefined
  image: ImageZoom
  imageTools?: boolean | undefined
}): React.JSX.Element | null {
  if (!content) return null
  const notice = unreadableNotice(content)
  if (notice) return notice
  if (content.kind === 'image') return <ImageView key={content.path} content={content} zoom={image} tools={imageTools} />
  const kind = renderedKind(content, path)
  if (kind === 'html')
    return (
      <HtmlView
        content={content}
        preview={preview}
        wrap={wrap}
        scrollRef={scrollRef}
        find={find}
        onBrowse={onBrowse}
        git={git}
      />
    )
  const face = raw ? null : renderedFace(kind, content, path)
  if (face) return face
  const code = (
    <CodeView
      content={content}
      wrap={wrap}
      noVirtual={noVirtual}
      scrollRef={scrollRef}
      matchesByLine={find?.byLine}
      focusLine={find?.activeLine}
      git={git}
    />
  )
  if (kind === 'json' && !raw) return <JsonView content={content} fallback={code} />
  return code
}

function renderedFace(kind: RenderedKind | null, content: FileContent, path: string): React.JSX.Element | null {
  if (kind === 'markdown') return <MarkdownView content={content} />
  if (kind === 'svg') return <SvgView content={content} />
  if (kind === 'mermaid') return <Mermaid chart={content.text ?? ''} />
  if (kind === 'csv') return <CsvView content={content} path={path} />
  return null
}

function noPreviewTitle(path: string): string {
  const base = leafName(path)
  const dot = base.lastIndexOf('.')
  return dot > 0 ? getT()('files.notice.binary.ext', { ext: base.slice(dot) }) : getT()('files.notice.binary.unknown')
}

export function Notice({
  title,
  sub,
  icon,
  action
}: {
  title: string
  sub: string
  icon: 'binary' | 'missing'
  action?: { label: string; onClick: () => void }
}): React.JSX.Element {
  return (
    <div className="fv-notice">
      <div className="ic">
        {icon === 'binary' ? (
          <svg fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="9" cy="9" r="2" />
            <path d="m21 15-3.6-3.6a2 2 0 0 0-2.8 0L6 20" />
          </svg>
        ) : (
          <svg fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <path d="M14 2v6h6" />
            <path d="m9.5 12.5 5 5M14.5 12.5l-5 5" />
          </svg>
        )}
      </div>
      <div className="nt">{title}</div>
      <div className="ns">
        <Facts text={sub} />
      </div>
      {action && (
        <button type="button" className="fv-notice-act" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  )
}
