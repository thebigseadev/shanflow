// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SessionMapGuideline } from '@shared/protocol'
import { useT } from '../../../i18n'
import { Button, IconButton } from '../../controls'
import { Edit, Plus, Trash } from '../../icons'
import { mapState } from '../map-store'
import { Author } from './Author'
import { Direction } from './Direction'

function removeGuideline(button: HTMLElement, { from, to }: SessionMapGuideline): void {
  button.closest<HTMLElement>('.smap-panel')!.focus({ preventScroll: true })
  void mapState().unguide(from, to)
}

export function GuidelineBlock({ guideline }: { guideline: SessionMapGuideline }) {
  const t = useT()
  const { from, to, words, description } = guideline
  return (
    <div className="smap-guide">
      <div className="smap-row">
        <Direction from={from} to={to} />
        <IconButton small variant="ghost" label={t('session-map.panel.edit')} onClick={() => mapState().editGuideline(from, to)}>
          <Edit />
        </IconButton>
        <IconButton small variant="ghost" label={t('session-map.panel.remove')} onClick={(e) => removeGuideline(e.currentTarget, guideline)}>
          <Trash />
        </IconButton>
      </div>
      <div className="smap-words">{words}</div>
      {description && <p className="smap-about">{description}</p>}
      <Author guideline={guideline} />
    </div>
  )
}

export function UnsaidWay({ from, to }: { from: string; to: string }) {
  const t = useT()
  return (
    <div className="smap-unsaid">
      <Direction from={from} to={to} />
      <Button small variant="ghost" className="smap-addrule" onClick={() => mapState().editGuideline(from, to)}>
        <Plus />
        {t('session-map.panel.add')}
      </Button>
    </div>
  )
}
