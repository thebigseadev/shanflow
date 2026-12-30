// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import type { DiffLine, InlineDoc } from '@shared/protocol'
import { langFromExt } from '@shared/file-lang'
import { Diff } from '../components/diff/Diff'
import { PlacementShell } from '../components/lib/placement/PlacementShell'
import { SurfaceHead } from '../components/lib/placement/SurfaceHead'
import type { InWindowPlacement, PlacementMode } from '../components/lib/placement/mode'
import { isComposing, isEditableTarget } from '../components/lib/keyboard'
import { trace } from '../components/lib/trace'
import { typeToFind, useFileReader } from './useFileReader'
import { Breadcrumb, ReaderBody, ReaderFaces, showsRendered } from './ReaderParts'
import { QuickHead } from './QuickHead'
import { DiagramDownload, ImageTools } from './ImageTools'
import { useImageZoom } from './useImageZoom'
import type { FileFind } from './fileFind'
import { FILES_RUNGS } from './filesPlacement'
import { MaximizeButton } from '../components/lib/placement/MaximizeButton'
import { useListStop } from '../components/lib/placement/ListStop'
import { useT } from '../i18n'

const log = trace('fileviewer')

interface FrameProps {
  path: string
  onOpenFiles?: ((rendered?: boolean) => void) | undefined
  onOpenWindow: () => void
  onBrowse?: ((path: string) => void) | undefined
  placement?: InWindowPlacement | undefined
  onPlacement?: ((m: PlacementMode) => void) | undefined
  lead?: ReactNode
  slide?: ReactNode
  heading?: ReactNode
  onClose?: (() => void) | undefined
  overlayAbove?: (() => boolean) | undefined
  onWalk?: ((dir: 1 | -1) => void) | undefined
  copyReply?: ((markdown: string) => Promise<boolean>) | undefined
}

const WALK_KEYS: Record<string, 1 | -1> = { ArrowLeft: -1, ArrowRight: 1 }

export function GlanceReader({
  line,
  inline,
  opened,
  diff,
  ...frame
}: FrameProps & {
  line?: number | undefined
  inline?: InlineDoc | undefined
  opened?: { rendered?: boolean | undefined } | undefined
  diff?: DiffLine[] | undefined
}): React.JSX.Element {
  return diff ? <DiffGlance diff={diff} {...frame} /> : <FileGlance line={line} inline={inline} opened={opened} {...frame} />
}

function FileGlance({
  line,
  inline,
  opened,
  onOpenFiles,
  onBrowse,
  ...frame
}: FrameProps & { line: number | undefined; inline: InlineDoc | undefined; opened: { rendered?: boolean | undefined } | undefined }): React.JSX.Element {
  const reader = useFileReader(frame.path, line, inline, opened)
  const wide = !!useListStop()?.wide
  const image = useImageZoom(reader.bodyRef, inline?.id ?? frame.path)
  const quick = !frame.onPlacement
  const content = reader.content
  const text = content?.kind === 'text' && !content.truncated ? content.text : undefined
  const quickActions =
    content?.kind === 'image' ? (
      <ImageTools content={content} zoom={image} />
    ) : (
      <>
        {reader.rk === 'mermaid' && !reader.raw && <DiagramDownload bodyRef={reader.bodyRef} path={frame.path} />}
        <ReaderFaces reader={reader} />
      </>
    )
  return (
    <GlanceFrame
      {...frame}
      copyReply={showsRendered(reader) ? frame.copyReply : undefined}
      onOpenFiles={onOpenFiles && (() => onOpenFiles(reader.rk ? showsRendered(reader) : undefined))}
      actions={quick ? quickActions : <ReaderFaces reader={reader} rule={wide} />}
      keys={content?.kind === 'image' ? image.key : reader.canFind ? (e) => findOnType(e, reader.find) : undefined}
      copyText={text === undefined ? undefined : () => text}
      copyPath={inline ? undefined : frame.path}
      body={<ReaderBody reader={reader} image={image} imageTools={!quick} onBrowse={onBrowse} />}
    />
  )
}

function findOnType(e: React.KeyboardEvent, find: FileFind): boolean {
  if (!find.open && !e.defaultPrevented && !isComposing(e)) typeToFind(e, find)
  return e.defaultPrevented
}

function DiffGlance({ diff, ...frame }: FrameProps & { diff: DiffLine[] }): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  return (
    <GlanceFrame
      {...frame}
      copyPath={frame.path}
      body={
        <div className="glance-bodywrap">
          <div className="glance-body glance-diff" ref={scrollRef} tabIndex={-1}>
            <Diff hunks={diff} lang={langFromExt(frame.path)} scrollRef={scrollRef} signs />
          </div>
        </div>
      }
    />
  )
}

function GlanceFrame({
  path,
  onOpenFiles,
  onOpenWindow,
  placement,
  onPlacement,
  lead,
  slide,
  heading,
  onClose,
  overlayAbove,
  onWalk,
  copyReply,
  actions,
  keys,
  copyText,
  copyPath,
  body
}: FrameProps & {
  actions?: ReactNode
  copyText?: (() => string) | undefined
  copyPath?: string | undefined
  keys?: ((e: React.KeyboardEvent) => boolean) | undefined
  body: ReactNode
}): React.JSX.Element {
  const t = useT()
  const stop = useListStop()
  const title = heading ?? <Breadcrumb path={path} />
  const promote = (): void => {
    log('glance-promote', { path })
    if (onOpenFiles) onOpenFiles()
    else onOpenWindow()
  }
  const frameRef = useRef<HTMLDivElement>(null)
  useOverlayFocus(frameRef, placement === 'popover')
  const onFrameKey = (e: React.KeyboardEvent): void => {
    if (keys?.(e)) return
    const dir = WALK_KEYS[e.key]
    if (onWalk && dir && !e.defaultPrevented && !isEditableTarget(e.target as HTMLElement) && !overlayAbove?.()) {
      e.preventDefault()
      onWalk(dir)
      return
    }
    if (e.key !== 'Enter' || e.defaultPrevented || isComposing(e) || overlayAbove?.()) return
    const el = e.target as HTMLElement
    if (isEditableTarget(el) || el.closest('button, a, [role="button"], [role^="menu"]')) return
    e.preventDefault()
    promote()
  }

  if (!onPlacement) {
    const head = (
      <QuickHead
        title={title}
        actions={actions}
        copyText={copyText}
        write={copyReply}
        copyPath={copyPath}
        toFiles={!!onOpenFiles}
        onOpen={promote}
        onClose={onClose}
      />
    )
    return (
      <div className="glance-frame" data-reply={copyReply ? '' : undefined} ref={frameRef} onKeyDown={onFrameKey}>
        <PlacementShell
          overlayAbove={overlayAbove}
          placement="popover"
          modal
          draggable
          resizable
          allowedModes={[]}
          onPlacement={() => {}}
          label={t('files.file.label')}
          title={title}
          head={head}
          onClose={onClose ?? (() => {})}
          closeTitle={t('files.file.close')}
        >
          {body}
        </PlacementShell>
      </div>
    )
  }

  const narrow = !stop?.wide
  return (
    <div className={`glance-reader${narrow ? ' docked' : ''}`}>
      <SurfaceHead
        dock={narrow}
        lead={lead}
        title={title}
        actions={
          !heading && (
            <>
              {actions}
              {stop && (stop.beside || stop.solo) && <MaximizeButton maximized={stop.solo} onToggle={() => stop.setSolo(!stop.solo)} />}
            </>
          )
        }
        placement={placement ?? 'dock'}
        allowedModes={FILES_RUNGS}
        onPlacement={onPlacement}
        switcherLabel={t('files.placement')}
        {...(onClose ? { onClose, closeTitle: t('files.close') } : {})}
      />
      {body}
      {slide}
    </div>
  )
}

function useOverlayFocus(ref: RefObject<HTMLDivElement | null>, on: boolean): void {
  useEffect(() => {
    if (!on) return
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null
    ref.current?.querySelector<HTMLElement>('.glance-body')?.focus({ preventScroll: true })
    return () => {
      const now = document.activeElement
      if (prev?.isConnected && (!now || now === document.body)) prev.focus({ preventScroll: true })
    }
  }, [on, ref])
}
