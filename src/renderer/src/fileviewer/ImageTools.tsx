// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RefObject } from 'react'
import type { FileContent } from '@shared/protocol'
import { CopiedImage, CopyImage, Download, ZoomActual, ZoomFit } from '../components/icons'
import { trace } from '../components/lib/trace'
import { leafName } from '../components/lib/uniqueSuffix'
import { useCopyImage } from './ImageView'
import { diagramPng, downloadUrl } from './download'
import type { ImageZoom } from './useImageZoom'
import { useT } from '../i18n'

const log = trace('fileviewer')

export function ImageTools({ content, zoom }: { content: FileContent; zoom: ImageZoom }): React.JSX.Element {
  const { copied, copy } = useCopyImage(content)
  const t = useT()
  const zoomName = zoom.atFit ? t('files.image.actualSize') : t('files.image.fit')
  return (
    <>
      <button className="qv-ico" data-tip={copied ? t('common.copied') : t('files.image.copy')} aria-label={copied ? t('common.copied') : t('files.image.copy')} onClick={copy}>
        {copied ? <CopiedImage /> : <CopyImage />}
      </button>
      <DownloadButton onClick={() => content.dataUrl && downloadUrl(content.dataUrl, leafName(content.path))} />
      {!(zoom.atFit && zoom.fitsAtFull) && (
        <button
          className="qv-ico"
          data-tip={zoomName}
          aria-label={zoomName}
          onClick={() => {
            log('image-mode', { path: content.path, mode: zoom.atFit ? 'actual' : 'fit' })
            zoom.toggle()
          }}
        >
          {zoom.atFit ? <ZoomActual /> : <ZoomFit />}
        </button>
      )}
      <span className="qv-rule" aria-hidden="true" />
    </>
  )
}

function DownloadButton({ onClick }: { onClick: () => void }): React.JSX.Element {
  const t = useT()
  return (
    <button className="qv-ico" data-tip={t('files.image.download')} aria-label={t('files.image.download')} onClick={onClick}>
      <Download />
    </button>
  )
}

export function DiagramDownload({ bodyRef, path }: { bodyRef: RefObject<HTMLElement | null>; path: string }): React.JSX.Element {
  const save = async (): Promise<void> => {
    const svg = bodyRef.current?.querySelector<SVGSVGElement>('.mmd-scale > svg')
    if (!svg) return
    log('diagram-download', { path })
    downloadUrl(await diagramPng(svg), leafName(path).replace(/\.[^.]*$/, '') + '.png')
  }
  return <DownloadButton onClick={() => void save()} />
}

export function ZoomPill({ zoom }: { zoom: ImageZoom }): React.JSX.Element {
  return (
    <div className={zoom.pill ? 'fv-zoom-pill on' : 'fv-zoom-pill'} role="status" aria-live="polite">
      {zoom.size ? `${Math.round(zoom.scale * 100)}%` : ''}
    </div>
  )
}
