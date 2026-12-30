// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, type ReactNode } from 'react'
import type { BrowserPage } from '@shared/protocol'
import { ListEdge } from '../lib/placement/ListLayout'
import type { ListWidth } from '../lib/placement/listRange'
import { PageList } from './PageList'
import { useT } from '../../i18n'

export function PageColumn(p: { sessionId: string; pages: BrowserPage[]; selected: string | null; toggle: ReactNode; list: ListWidth; named?: boolean }): React.JSX.Element {
  const t = useT()
  const col = useRef<HTMLElement>(null)
  return (
    <aside ref={col} className="bw-col" aria-label={t('files.browser.pages')} style={{ width: p.list.css }}>
      <div className="ladder-head dock">
        {p.toggle}
        {p.named && <span className="nm">{t('files.browser.title')}</span>}
      </div>
      <PageList sessionId={p.sessionId} pages={p.pages} selected={p.selected} />
      <ListEdge list={p.list} box={() => col.current} />
    </aside>
  )
}
