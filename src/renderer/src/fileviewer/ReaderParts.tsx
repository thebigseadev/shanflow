// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import { trace } from '../components/lib/trace'
import { Check } from '../components/icons'
import { RailMenu, type MenuPos } from '../components/sidebar/RailMenu'
import { leafName } from '../components/lib/uniqueSuffix'
import { FileBody, paneOwnsZoom } from './FileBody'
import { FileFindBar } from '../components/FileFindBar'
import { isActualSize, useContentZoom, type ContentZoom } from './useContentZoom'
import { ZoomBadge } from './ZoomBadge'
import { ZoomPill } from './ImageTools'
import type { ImageZoom } from './useImageZoom'
import { readerFindKey, type FileReader } from './useFileReader'
import { useGitLines } from './useGitLines'
import { useWrapPlace } from './wrapPlace'
import { GitWord, gitClass, gitMarkOf, gitPathTip } from '../components/lib/gitStatus'
import { useGitFiles } from '../components/lib/useGitFiles'
import { FacesPair } from './FacesPair'
import { useT } from '../i18n'
import { richFormat } from '../i18n/rich'

const log = trace('fileviewer')

export function Breadcrumb({ path }: { path: string }): React.JSX.Element {
  const mark = gitMarkOf(useGitFiles()(path))
  return (
    <div className="glance-path" data-tip={gitPathTip(path, mark)}>
      <b className={gitClass(mark)}>{leafName(path)}</b>
      <GitWord mark={mark} />
    </div>
  )
}

export const showsRendered = ({ isHtml, preview, raw }: FileReader): boolean => (isHtml ? preview : !raw)

export function ReaderFaces({ reader, rule = true }: { reader: FileReader; rule?: boolean }): React.JSX.Element | null {
  const { rk, isHtml, setRaw, setPreview } = reader
  if (!rk) return null
  const show = (asRendered: boolean): void => {
    log('glance-view-mode', { mode: asRendered ? 'rendered' : 'raw' })
    if (isHtml) setPreview(asRendered)
    else setRaw(!asRendered)
  }
  return <FacesPair rendered={showsRendered(reader)} onShow={show} rule={rule} />
}

interface BodyProps {
  reader: PageReader
  image: ImageZoom
  imageTools?: boolean | undefined
  onBrowse?: ((path: string) => void) | undefined
}

export type PageReader = Omit<FileReader, 'setRaw' | 'setPreview' | 'isHtml' | 'isCode'>

export function ReaderBody(props: BodyProps): React.JSX.Element {
  const { content, path, raw, preview, rk, bodyRef } = props.reader
  const zoom = useContentZoom(bodyRef, path, !paneOwnsZoom(content, rk, raw, preview))
  return <ReaderPage {...props} zoom={zoom} />
}

export function ReaderPage({ reader, image, imageTools, onBrowse, zoom: { zoom, reset: resetZoom, style: zoomStyle }, pageFind }: BodyProps & {
  zoom: ContentZoom
  pageFind?: React.ReactNode
}): React.JSX.Element {
  const { content, path, raw, preview, bodyRef, find, canFind, lineFind, wrap, toggleWrap, canWrap, stale } = reader
  const t = useT()
  const [menu, setMenu] = useState<MenuPos | null>(null)
  const git = useGitLines(path, stale ? undefined : content)
  const holdPlace = useWrapPlace(bodyRef, wrap)
  const picture = content?.kind === 'image'

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (picture && image.key(e)) return
    if (canFind) readerFindKey(e, find)
    if (e.defaultPrevented || zoom === 1 || !isActualSize(e)) return
    e.preventDefault()
    resetZoom()
  }

  return (
    <div className="glance-bodywrap">
      {stale && (
        <div className="fv-stale" role="status">
          {richFormat((m) => t('files.stale.note', m), {
            reload: (
              <button type="button" onClick={reader.reload}>
                {t('files.stale.reload')}
              </button>
            )
          })}
        </div>
      )}
      <div
        className="glance-body"
        ref={bodyRef}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        data-src-path={path}
        onContextMenu={(e) => {
          if (!canWrap) return
          e.preventDefault()
          setMenu({ x: e.clientX, y: e.clientY })
        }}
      >
        {(find.open || pageFind) && (
          <div className="glance-find-pin">
            {pageFind || (
              <FileFindBar
                query={find.query}
                count={find.count}
                onQuery={find.setQuery}
                onNext={find.next}
                onPrev={find.prev}
                onClose={find.close}
              />
            )}
          </div>
        )}
        <div className="glance-zoom" style={zoomStyle}>
          <FileBody
            content={content}
            path={path}
            raw={raw}
            preview={preview}
            wrap={wrap}
            scrollRef={bodyRef}
            find={lineFind ? { byLine: find.byLine, activeLine: find.activeLine } : undefined}
            onBrowse={onBrowse}
            noVirtual={zoom !== 1}
            git={git}
            image={image}
            imageTools={imageTools}
          />
        </div>
        {menu && (
          <RailMenu pos={menu} onClose={() => setMenu(null)} className="in-file">
            <button
              role="menuitemcheckbox"
              aria-checked={wrap}
              onClick={() => {
                log('glance-wrap', { path, wrap: !wrap })
                holdPlace()
                toggleWrap()
              }}
            >
              {t('files.wrap')}
              {wrap && <Check className="rm-cur" />}
            </button>
          </RailMenu>
        )}
      </div>
      <ZoomBadge zoom={zoom} onReset={resetZoom} className="glance-zoom-badge" />
      {picture && <ZoomPill zoom={image} />}
    </div>
  )
}
