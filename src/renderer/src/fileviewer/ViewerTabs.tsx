// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import type { FileContent } from '@shared/protocol'
import { CompareGlyph } from '../components/sidebar/menu-glyphs'
import { FileTypeIcon } from '../components/icons'
import { GitWord, gitClass, gitMarkOf, gitPathTip } from '../components/lib/gitStatus'
import { useGitFiles } from '../components/lib/useGitFiles'
import { leafName } from '../components/lib/uniqueSuffix'
import { useT } from '../i18n'
import { richFormat } from '../i18n/rich'

export interface Tab {
  id: string
  path: string
  line?: number | undefined
  content?: FileContent | undefined
  raw: boolean
  preview: boolean
  wrap?: boolean | undefined
  stale?: boolean | undefined
  inline?: boolean | undefined
  compare?: string | undefined
}

const TAB_ROOM = 190
const FACES_ROOM = 64

function reveal(strip: HTMLElement): void {
  const tab = strip.querySelector<HTMLElement>('.fv-tab.active')
  if (!tab) return
  if (tab.offsetLeft < strip.scrollLeft) strip.scrollLeft = tab.offsetLeft
  else if (tab.offsetLeft + tab.offsetWidth > strip.scrollLeft + strip.clientWidth)
    strip.scrollLeft = tab.offsetLeft + tab.offsetWidth - strip.clientWidth
}

function fit(strip: HTMLElement): void {
  const row = strip.parentElement!
  row.removeAttribute('data-tight')
  const faces = row.querySelector('.fv-acts .faces') ? 0 : FACES_ROOM
  if (strip.clientWidth - faces < TAB_ROOM) row.setAttribute('data-tight', '')
  reveal(strip)
}

export function useTabsFit(strip: RefObject<HTMLDivElement | null>, shown: string): void {
  useLayoutEffect(() => fit(strip.current!), [shown])
  useEffect(() => {
    const ro = new ResizeObserver(() => fit(strip.current!))
    ro.observe(strip.current!.parentElement!)
    return () => ro.disconnect()
  }, [])
}

export function ViewerTabs({ tabs, activeId, shown, onSelect, onClose }: {
  tabs: Tab[]
  activeId: string | null
  shown: string
  onSelect: (id: string) => void
  onClose: (id: string) => void
}): React.JSX.Element {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  useTabsFit(ref, `${activeId}|${tabs.length}|${shown}`)
  return (
    <div ref={ref} className="fv-tabstrip" role="tablist" aria-label={t('files.viewer.tabs')}>
      {tabs.map((tab) => (
        <ViewerTab key={tab.id} tab={tab} active={tab.id === activeId} onSelect={() => onSelect(tab.id)} onClose={() => onClose(tab.id)} />
      ))}
    </div>
  )
}

function ViewerTab({ tab, active, onSelect, onClose }: { tab: Tab; active: boolean; onSelect: () => void; onClose: () => void }): React.JSX.Element {
  const t = useT()
  const mark = gitMarkOf(useGitFiles()(tab.inline ? undefined : tab.path))
  const name = leafName(tab.path)
  return (
    <button
      className={active ? 'fv-tab active no-drag' : 'fv-tab no-drag'}
      role="tab"
      aria-selected={active}
      data-tip={tab.compare != null ? t('files.compare.tip', { path: tab.path, branch: tab.compare }) : gitPathTip(tab.path, mark)}
      onClick={onSelect}
    >
      {tab.compare != null ? <CompareGlyph className="ficon" /> : <FileTypeIcon name={name} />}
      <span className={mark ? `fv-tabname ${gitClass(mark)}` : 'fv-tabname'}>{name}</span>
      <GitWord mark={mark} />
      {tab.compare != null && (
        <span className="fv-tab-vs">{richFormat((m) => t('files.compare.vs', m), { branch: <code>{tab.compare}</code> })}</span>
      )}
      <span
        className="fv-tab-x"
        role="button"
        aria-label={t('files.viewer.closeTab')}
        data-tip={t('files.viewer.closeTab')}
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
      >
        <svg fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </span>
    </button>
  )
}
