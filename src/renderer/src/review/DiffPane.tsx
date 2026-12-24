// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import type { DiffIgnore, DiffLayout, FileChange, MdView } from '@shared/protocol'
import { langFromExt } from '@shared/file-lang'
import { MdDiff, MdSplitDiff } from '../components/diff/MdDiff'
import { MarkdownText } from '../components/thread/MarkdownText'
import { fullFileDiff } from '../components/diff/fullFileDiff'
import { makeLineTokenizer } from '../components/diff/diffTokens'
import { useHighlightReady } from '../fileviewer/highlight'
import { Code, Image } from '../components/icons'
import { FileFindBar } from '../components/FileFindBar'
import { formatSizeDelta } from '../components/changes/ChangesBrowser'
import { useDiffFind, useDiffFindKeys } from './useDiffFind'
import { buildModel, foldStep, type Opened } from './reader/model'
import { searchLines, splitRows, unifiedRows } from './reader/rows'
import { SideBySide } from './reader/SideBySide'
import { Unified } from './reader/Unified'
import { DiffBar, FileActs, FileIdent, SideLabel, SideTitles, type FileStep, type SideTitle } from './reader/ReaderBar'
import { useReaderNav, type FileNav } from './reader/useReaderNav'
import { useNarrow } from './reader/useNarrow'
import type { ViewNav } from './reader/views'
import type { Place } from './reader/geometry'
import { trace } from '../components/lib/trace'
import { useFullText } from './useFullText'
import { findingReveal, readerFindings, type ReaderFindings } from './readerFindings'
import type { ReaderOpts } from './ReaderSettingsMenu'
import { useT } from '../i18n'

const log = trace('review')

export interface ReaderPrefs {
  layout: DiffLayout
  mdView: MdView
  opts: ReaderOpts
  onLayout: (l: DiffLayout) => void
  onMdView: (v: MdView) => void
  onOpt: (k: keyof ReaderOpts) => void
}

export function DiffPane({
  sessionId,
  selected,
  layout,
  mdView,
  ignore = 'none',
  opts,
  onLayout,
  onMdView,
  onIgnore,
  onOpt,
  fileNav,
  files,
  startAt,
  titles,
  openFile,
  srcCommit,
  ownHead = false,
  lead,
  frame,
  head,
  openRef,
  fullText,
  findings
}: ReaderPrefs & {
  sessionId: string | null
  selected: FileChange | undefined
  ignore?: DiffIgnore
  onIgnore?: ((i: DiffIgnore) => void) | undefined
  fileNav?: FileNav | undefined
  files?: FileStep | undefined
  startAt?: { path: string; change: number } | null | undefined
  titles: SideTitle
  openFile?: ((path: string, line: number) => void) | undefined
  srcCommit?: string | null | undefined
  ownHead?: boolean
  lead?: ReactNode
  frame?: ReactNode
  head?: ReactNode
  openRef?: MutableRefObject<(() => void) | null> | undefined
  fullText?: string | null | undefined
  findings?: ReaderFindings | undefined
}): React.JSX.Element {
  const t = useT()
  const full = useFullText(sessionId, selected, fullText)
  const [opened, setOpened] = useState<Opened>(new Map())
  const [query, setQuery] = useState('')
  const navRef = useRef<ViewNav | null>(null)
  const placeRef = useRef<Place | null>(null)
  const wentRef = useRef<string | null>(null)
  useLayoutEffect(() => void (placeRef.current = null), [selected?.path])
  const findBarRef = useRef<HTMLDivElement>(null)
  useEffect(() => setOpened((o) => (o.size ? new Map() : o)), [selected?.path, opts.collapse])

  const [rootRef, narrow, readerEl, stacked] = useNarrow()
  const one: 'add' | 'del' | null =
    selected?.changeType === 'A' || selected?.changeType === 'N' ? 'add' : selected?.changeType === 'D' ? 'del' : null
  const split = layout === 'split' && !one && !narrow
  const preview = !!selected && /\.md$/i.test(selected.fileName) && mdView === 'preview'
  const [ra, rb] = findingReveal(findings)
  const model = useMemo(
    () =>
      selected
        ? buildModel(selected.hunks, full, { collapse: opts.collapse, opened, query, reveal: ra ? [ra, rb] : undefined })
        : null,
    [selected, full, opts.collapse, opened, query, ra, rb]
  )
  const fv = readerFindings(findings, selected?.path, model)
  const count = model?.changes.length ?? 0
  const findable = !!model && !selected?.binary && !preview && count + model.segs.length > 0
  const lines = useMemo(() => {
    if (!model || !findable) return []
    if (split) {
      const { l, r } = splitRows(model.segs, count)
      return searchLines([l, r])
    }
    return searchLines([unifiedRows(model.segs, count)])
  }, [model, findable, split, count])
  const find = useDiffFind(lines, selected?.path)
  useEffect(() => setQuery(find.open ? find.query : ''), [find.open, find.query])
  useDiffFindKeys(findable, find, findBarRef, readerEl)
  useEffect(() => {
    if (find.activeRow != null) navRef.current?.toRow(find.activeRow)
  }, [find.activeRow])

  const path = selected?.path
  const canOpen = !!openFile && !!selected && one !== 'del'
  const openAtCurrent = (b: number): void => {
    const c = model?.changes[b]
    if (canOpen && path) openFile!(path, c ? c.newAt : 1)
  }
  const navCur = useRef(0)
  const nav = useReaderNav({
    path,
    count,
    fileNav,
    navRef,
    startAt,
    holdAt: fv.holdAt,
    onOpen: canOpen ? () => openAtCurrent(navCur.current) : undefined
  })
  navCur.current = nav.cur
  if (openRef) openRef.current = canOpen ? () => openAtCurrent(nav.cur) : null

  const highlightReady = useHighlightReady()
  const lang = selected ? langFromExt(selected.fileName) : 'plain'
  const tok = useMemo(() => makeLineTokenizer(lang, highlightReady), [lang, highlightReady])
  const onFold = useCallback((key: string, count: number) => {
    log('fold.open', { key, count })
    setOpened((s) => new Map(s).set(key, (s.get(key) ?? 0) + foldStep(count)))
  }, [])
  const openFileRef = useRef(openFile)
  openFileRef.current = openFile
  const openAt = useMemo(
    () => (canOpen && path ? (n: number) => openFileRef.current!(path, n) : undefined),
    [canOpen, path]
  )

  if (!selected) return <div className="review-diff reader empty" ref={rootRef} />
  const viewProps = {
    model: model!,
    tok,
    wrap: opts.wrap,
    cur: nav.cur,
    onCur: nav.setCur,
    openAt,
    onFold,
    marks: find.open ? find.byRow : undefined,
    navRef,
    placeRef,
    wentRef,
    findings: fv.view
  }
  return (
    <div
      className={`review-diff reader${split ? ' split' : ' uni'}${opts.wrap ? ' wrap' : ''}${one ? ` one-${one}` : ''}${stacked ? ' r2-stacked' : ''}`}
      style={{ ['--gd' as string]: model!.digits } as React.CSSProperties}
      data-src-path={selected.path}
      data-src-commit={srcCommit}
      ref={rootRef}
      tabIndex={-1}
      onKeyDown={nav.onKeyDown}
    >
      <div className="bar">
        {ownHead && (
          <div className="row r1">
            {lead}
            <FileIdent file={selected} />
            <FileActs onOpen={canOpen ? () => openAtCurrent(nav.cur) : undefined} files={files} />
            <span className="grow" />
            {frame}
          </div>
        )}
        <DiffBar
          cur={nav.cur}
          count={count}
          canPrev={nav.canPrev}
          canNext={nav.canNext}
          onStep={nav.step}
          layout={one ? null : split ? 'split' : 'unified'}
          narrow={narrow}
          onLayout={onLayout}
          ignore={ignore}
          onIgnore={one ? undefined : onIgnore}
          collapse={(preview ? full != null : sessionId || full != null) && !one ? opts.collapse && opened.size === 0 : null}
          onCollapse={() => (opts.collapse && opened.size ? setOpened(new Map()) : onOpt('collapse'))}
          sync={split ? opts.syncScroll : null}
          onSync={() => onOpt('syncScroll')}
          wrap={opts.wrap}
          onWrap={() => {
            navRef.current?.keepPlace()
            onOpt('wrap')
          }}
          extra={/\.md$/i.test(selected.fileName) && <MdToggle preview={preview} onMdView={onMdView} />}
          side={!selected.binary && !preview && !split && <SideLabel t={titles} one={one} />}
        />
        {find.open && (
          <div className="dfind" ref={findBarRef}>
            <FileFindBar
              label={t('review.diff.find')}
              query={find.query}
              count={find.count}
              onQuery={find.setQuery}
              onNext={find.next}
              onPrev={find.prev}
              onClose={find.close}
            />
          </div>
        )}
      </div>
      {head}
      {!selected.binary && !preview && <SideTitles t={titles} split={split} one={one} />}
      {selected.binary ? (
        <div className="dbody-note">{t('review.diff.binary', { size: formatSizeDelta(selected.sizeDelta) })}</div>
      ) : preview ? (
        <MdBody file={selected} full={opts.collapse ? null : full} split={split} one={one} />
      ) : count === 0 && model!.segs.length === 0 ? (
        <div className="dbody-note">
          {ignore !== 'none' ? t('review.diff.noChangesIgnored') : t('review.diff.noLineChanges')}
        </div>
      ) : split ? (
        <SideBySide {...viewProps} sync={opts.syncScroll} />
      ) : (
        <Unified {...viewProps} />
      )}
      {findings?.foot}
    </div>
  )
}

function MdToggle({ preview, onMdView }: { preview: boolean; onMdView: (v: MdView) => void }): React.JSX.Element {
  const t = useT()
  return (
    <button
      type="button"
      className="icon-btn rd-btn md-toggle"
      aria-pressed={preview}
      onClick={() => onMdView(preview ? 'code' : 'preview')}
      data-tip={preview ? t('review.md.showSource') : t('review.md.preview')}
      aria-label={t('review.md.toggle')}
    >
      {preview ? <Code /> : <Image />}
    </button>
  )
}

function MdBody({ file, full, split, one }: { file: FileChange; full: string | null; split: boolean; one: 'add' | 'del' | null }): React.JSX.Element {
  if (one === 'add')
    return (
      <div className="md-body">
        <div className="md-preview">
          <MarkdownText text={file.hunks.filter((h) => h.type === 'add').map((h) => h.text).join('\n')} doc />
        </div>
      </div>
    )
  const rows = full != null ? fullFileDiff(full, file.hunks) : file.hunks
  return <div className="md-body">{split ? <MdSplitDiff hunks={rows} /> : <MdDiff hunks={rows} />}</div>
}
