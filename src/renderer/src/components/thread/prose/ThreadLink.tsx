// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { createContext, Fragment, useContext, useEffect, useState } from 'react'
import { openOutside } from '../../browser/openOutside'
import { routesToBrowser } from '../../browser/routeLink'
import { Compass, Copy, DirIcon, FileTypeIcon, GlobeGlyph, Search, WebIcon } from '../../icons'
import { copyText } from '../../lib/clipboard'
import { RailMenu, type MenuPos } from '../../sidebar/RailMenu'
import { classifyMdUrl } from './fileLink'
import { syncSpawnMount } from './stream-spawn'
import { FileLinkMenuContext, revealLabel, useFileMenu } from './useFileMenu'
import { isBareLink, webName } from './webName'
import { useT } from '../../../i18n'

export const LinkOpenContext = createContext<((href: string) => void) | null>(null)

type OpenFile = (e: { metaKey: boolean; ctrlKey: boolean }, path: string, line?: number) => void
export const FileLinkOpenContext = createContext<OpenFile | null>(null)

interface LinkFolders {
  kindOf(path: string): Promise<'file' | 'dir' | null>
  reveal(path: string): void
  finder(path: string): void
  copyPath(path: string): void
}
export const FileLinkFolderContext = createContext<LinkFolders | null>(null)

export type LeadAttrs = {
  className?: string | undefined
  style?: React.CSSProperties | undefined
  'data-sa'?: unknown
  'data-dur'?: unknown
}

const LINE_TAIL = /^(.+?)(:\d+(?:[-–]\d+)?)$/

function FileName({ text, line }: { text: React.ReactNode; line: number | undefined }) {
  const m = typeof text === 'string' ? LINE_TAIL.exec(text) : null
  const tail = m ? m[2] : line ? `:${line}` : ''
  return (
    <>
      <span className="n">{m ? m[1] : text}</span>
      {tail && (
        <span className="ln" data-in-words={m ? '' : undefined}>
          {tail}
        </span>
      )}
    </>
  )
}

function FolderAnchor({
  href,
  path,
  folders,
  label,
  lead
}: {
  href: string | undefined
  path: string
  folders: LinkFolders
  label: React.ReactNode
  lead: LeadAttrs | undefined
}) {
  const t = useT()
  const menu = useFileMenu()
  const act = (fn: (p: string) => void) => () => {
    menu.close()
    fn(path)
  }
  return (
    <>
      <a
        {...lead}
        ref={syncSpawnMount}
        href={href}
        className="fref"
        data-tip={path}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          folders.reveal(path)
        }}
        onContextMenu={menu.onContextMenu}
      >
        <DirIcon />
        <span className="n">{label}</span>
      </a>
      {menu.pos && (
        <RailMenu pos={menu.pos} onClose={menu.close}>
          <button onClick={act(folders.finder)}>
            <Search /> {revealLabel()}
          </button>
          <div className="rail-div" />
          <button onClick={act(folders.copyPath)}>
            <Copy /> {t('thread.file.copyPath')}
          </button>
        </RailMenu>
      )}
    </>
  )
}

function FileAnchor({
  href,
  path,
  line,
  openFile,
  lead,
  children
}: {
  href: string | undefined
  path: string
  line: number | undefined
  openFile: OpenFile
  lead: LeadAttrs | undefined
  children?: React.ReactNode
}) {
  const FileMenu = useContext(FileLinkMenuContext)
  const folders = useContext(FileLinkFolderContext)
  const fileMenu = useFileMenu()
  const [kind, setKind] = useState<'file' | 'dir' | null>(null)
  useEffect(() => {
    if (!folders) return
    let live = true
    void folders.kindOf(path).then((k) => live && setKind(k))
    return () => {
      live = false
    }
  }, [folders, path])
  if (kind === 'dir') return <FolderAnchor href={href} path={path} folders={folders!} label={children} lead={lead} />
  return (
    <>
      <a
        {...lead}
        ref={syncSpawnMount}
        href={href}
        className="fref"
        data-tip={path}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          openFile(e, path, line)
        }}
        onContextMenu={FileMenu ? fileMenu.onContextMenu : undefined}
      >
        <FileTypeIcon name={path} />
        <FileName text={children} line={line} />
      </a>
      {FileMenu && fileMenu.pos && <FileMenu path={path} line={line} pos={fileMenu.pos} onClose={fileMenu.close} />}
    </>
  )
}

const onlyText = (c: React.ReactNode): string | null =>
  typeof c === 'string' ? c : Array.isArray(c) && c.length === 1 && typeof c[0] === 'string' ? c[0] : null

type WebKind = 'label' | 'named' | 'whole'

function WholeAddress({ href }: { href: string }) {
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.exec(href)?.[0] ?? ''
  const pieces = href.slice(scheme.length).split(/(?<=[/?&=.])/)
  return (
    <span className="n">
      <span className="wlead">
        <WebIcon />
        {scheme}
      </span>
      {pieces.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          <span className="wseg">{p}</span>
        </Fragment>
      ))}
    </span>
  )
}

function webFace(href: string, children: React.ReactNode): { kind: WebKind; face: React.ReactNode } {
  const text = onlyText(children)
  const name = text !== null && isBareLink(text, href) ? webName(href) : null
  if (name && 'whole' in name) return { kind: 'whole', face: <WholeAddress href={href} /> }
  return {
    kind: name ? 'named' : 'label',
    face: (
      <>
        <WebIcon />
        {name && <span className="full">{href}</span>}
        <span className="n">{name ? name.named : children}</span>
      </>
    )
  }
}

export function ThreadLink({
  href,
  lead,
  children
}: {
  href?: string | undefined
  lead?: LeadAttrs | undefined
  children?: React.ReactNode
}) {
  const t = useT()
  const openInApp = useContext(LinkOpenContext)
  const openFile = useContext(FileLinkOpenContext)
  const [menu, setMenu] = useState<MenuPos | null>(null)
  const url = classifyMdUrl(href ?? '')
  if (url.kind === 'file' && openFile)
    return (
      <FileAnchor href={href} path={url.path} line={url.line} openFile={openFile} lead={lead}>
        {children}
      </FileAnchor>
    )
  const web = url.kind === 'web' ? href : undefined
  if (!web)
    return (
      <a {...lead} ref={syncSpawnMount} href={href} target="_blank" rel="noreferrer">
        {children}
      </a>
    )
  const { kind, face } = webFace(web, children)
  const cls = `fref wlink ${kind}${lead?.className ? ` ${lead.className}` : ''}`
  const tip = kind === 'whole' ? undefined : web
  if (!openInApp)
    return (
      <a {...lead} ref={syncSpawnMount} href={web} className={cls} data-tip={tip} target="_blank" rel="noreferrer">
        {face}
      </a>
    )
  const act = (fn: () => void) => () => {
    setMenu(null)
    fn()
  }
  return (
    <>
      <a
        {...lead}
        ref={syncSpawnMount}
        href={web}
        className={cls}
        data-tip={tip}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => {
          if (!routesToBrowser(web)) return
          e.preventDefault()
          openInApp(web)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setMenu({ x: e.clientX, y: e.clientY })
        }}
      >
        {face}
      </a>
      {menu && (
        <RailMenu pos={menu} onClose={() => setMenu(null)}>
          <button onClick={act(() => openInApp(web))}>
            <GlobeGlyph /> {t('thread.web.openInBrowserPanel')}
          </button>
          <button onClick={act(() => openOutside(web))}>
            <Compass /> {t('thread.file.openInBrowser')}
          </button>
          <div className="rail-div" />
          <button onClick={act(() => void copyText(web))}>
            <Copy /> {t('thread.web.copyAddress')}
          </button>
        </RailMenu>
      )}
    </>
  )
}
