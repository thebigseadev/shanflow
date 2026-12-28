// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useState } from 'react'
import { trace } from '../components/lib/trace'
import { Check } from '../components/icons'
import { RailMenu, type MenuPos } from '../components/sidebar/RailMenu'
import { leafName } from '../components/lib/uniqueSuffix'
import { FileBody, paneOwnsZoom } from './FileBody'
import { FileFindBar } from '../components/FileFindBar'
import { isActualSize, useContentZoom } from './useContentZoom'
import { ZoomBadge } from './ZoomBadge'
import { ZoomPill } from './ImageTools'
import type { ImageZoom } from './useImageZoom'
import { readerFindKey, type FileReader } from './useFileReader'
import { useGitLines } from './useGitLines'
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

export function ReaderBody({
  reader,
  image,
  imageTools,
  onBrowse
}: {
  reader: FileReader
  image: ImageZoom
  imageTools?: boolean | undefined
  onBrowse?: ((path: string) => void) | undefined
}): React.JSX.Element {
  const { content, path, raw, preview, rk, bodyRef, find, canFind, lineFind, wrap, toggleWrap, canWrap, stale } = reader
  const t = useT()
  const [menu, setMenu] = useState<MenuPos | null>(null)
  const git = useGitLines(path, stale ? undefined : content)
  const zoomOff = paneOwnsZoom(content, rk, raw, preview)
  const { zoom, reset: resetZoom, style: zoomStyle } = useContentZoom(bodyRef, path, !zoomOff)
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
        {find.open && (
          <div className="glance-find-pin">
            <FileFindBar
              query={find.query}
              count={find.count}
              onQuery={find.setQuery}
              onNext={find.next}
              onPrev={find.prev}
              onClose={find.close}
            />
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
