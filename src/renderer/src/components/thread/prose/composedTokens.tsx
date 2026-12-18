// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ReactNode } from 'react'
import type { ComposerBlock, DocSeg } from '../../../store/types'
import { refLabel } from '../../composer/tokens'
import { RefGlyph } from '../../composer/RefPeek'
import { frefShown } from '../../composer/folder-name'
import { activateProps, type ActivateEvent } from '../../lib/activate'
import { splitName } from '../../lib/uniqueSuffix'
import { useT } from '../../../i18n'

export function RefBox({ block, onOpen }: { block: ComposerBlock; onOpen?: ((e: ActivateEvent) => void) | undefined }) {
  const t = useT()
  const { glyph, slot, slotKind, count } = refLabel(block)
  const act = onOpen && {
    ...activateProps(onOpen, 'button'),
    'data-tip': t(block.kind === 'media' ? 'thread.ref.openImage' : 'thread.ref.openPasted')
  }
  return (
    <span className="iref" {...act}>
      <span className="g">{glyph ?? <RefGlyph kind={block.kind} />}</span>
      <span className={slotKind}>{slot}</span>
      {count && <span className="ct">{count}</span>}
    </span>
  )
}

export function PathBox({ path, kind }: { path: string; kind: 'file' | 'folder' }) {
  const { dir, base } = splitName(path.replace(/[\\/]+$/, ''))
  return (
    <span className="fref">
      <span className="n">
        {dir && <span className="dir">{dir}</span>}
        {base + (kind === 'folder' ? '/' : '')}
      </span>
    </span>
  )
}

export function TermBox({ name }: { name: string }) {
  return (
    <span className="tref">
      <span className="g">&gt;_</span>
      <span className="nm">{name}</span>
    </span>
  )
}

export function ConvBox({ title }: { title: string }) {
  return (
    <span className="cref">
      <span className="g">@</span>
      <span className="nm">{title}</span>
    </span>
  )
}

export function composedToken(seg: DocSeg, blocks: ReadonlyMap<string, ComposerBlock>): ReactNode {
  switch (seg.k) {
    case 'text':
      return seg.text
    case 'hash':
      return seg.typed ? `#${seg.name}` : <span className="men hash">#{seg.name}</span>
    case 'agent':
      return <span className="men agent">/{seg.name}</span>
    case 'fref':
      return <PathBox path={frefShown(seg.path, seg.root)} kind={seg.kind} />
    case 'term':
      return <TermBox name={seg.name} />
    case 'conv':
      return <ConvBox title={seg.title} />
    case 'ref': {
      const block = blocks.get(seg.id)
      return block ? <RefBox block={block} /> : null
    }
  }
}
