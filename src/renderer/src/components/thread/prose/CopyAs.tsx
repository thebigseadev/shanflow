// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, useState } from 'react'
import { SmallChevron } from '../../icons'
import { RailMenu, type MenuPos } from '../../sidebar/RailMenu'
import { keyText } from '../../lib/chords'
import { useT } from '../../../i18n'
import type { CopyFormat } from './selection-copy'

const keep = (e: React.MouseEvent): void => e.preventDefault()

export function CopyAs({ pick }: { pick: (format: CopyFormat) => void }) {
  const t = useT()
  const ref = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<MenuPos | null>(null)
  const toggle = (): void => {
    if (pos) return setPos(null)
    const r = ref.current!.getBoundingClientRect()
    setPos({ x: r.left, y: r.bottom, fromKeyboard: true })
  }
  const close = (): void => {
    setPos(null)
    ref.current?.focus({ preventScroll: true })
  }
  const row = (format: CopyFormat, label: string, key?: string) => (
    <button
      type="button"
      onMouseDown={keep}
      onClick={() => {
        setPos(null)
        pick(format)
      }}
    >
      {label}
      {key && <span className="key">{key}</span>}
    </button>
  )
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="sel-as"
        aria-label={t('chrome.sel.copyAs')}
        data-tip={t('chrome.sel.copyAs')}
        aria-haspopup="menu"
        aria-expanded={!!pos}
        onClick={toggle}
      >
        <SmallChevron />
      </button>
      {pos && (
        <RailMenu pos={pos} onClose={close} className="ctx-menu sel-formats" alsoInside={[ref]}>
          {row('plain', t('chrome.sel.copyPlain'), keyText({ code: 'KeyC', accel: true }))}
          {row('formatted', t('chrome.sel.copyFormatted'))}
          {row('markdown', t('chrome.sel.copyMarkdown'))}
        </RailMenu>
      )}
    </>
  )
}
