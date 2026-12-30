// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef } from 'react'
import { useT } from '../../i18n'
import { Button } from '../controls'
import { DrawGuidelineIcon, Plus } from '../icons'
import { WindowOf } from '../lib/placement/WindowOf'
import { focusMap } from './map-focus'
import { MapPicker } from './MapPicker'
import { MAP_KEYS } from './map-keys'
import { mapState, useSessionMap } from './map-store'
import { MapTitleFilter } from './MapTitleFilter'

export function MapTitle() {
  const t = useT()
  const countedAt = useSessionMap((s) => s.counts?.at)
  return (
    <>
      <span className="nm">{t('session-map.title')}</span>
      <WindowOf />
      <span className="smap-period" data-tip={countedAt === undefined ? undefined : t('session-map.head.periodTip', { date: t.date(countedAt, { dateStyle: 'medium' }) })}>
        {t('session-map.head.period')}
      </span>
    </>
  )
}

export function MapHeadActions() {
  const t = useT()
  const add = useRef<HTMLButtonElement>(null)
  const canDraw = useSessionMap((s) => s.shown.boxes.length > 1)
  const drawing = useSessionMap((s) => s.drawing !== null)
  const picker = useSessionMap((s) => s.picker)
  const { beginDrawing, clearAll, setPicker } = mapState()
  const toggleDrawing = (): void => {
    focusMap()
    if (drawing) clearAll()
    else beginDrawing()
  }
  return (
    <>
      <MapTitleFilter />
      {canDraw && (
        <Button
          small
          variant="ghost"
          className="smap-act"
          tip={t('session-map.box.draw')}
          keys={MAP_KEYS.draw}
          aria-label={t('session-map.head.draw')}
          aria-pressed={drawing}
          onClick={toggleDrawing}
        >
          <DrawGuidelineIcon />
          <span className="cap">{t('session-map.head.draw')}</span>
        </Button>
      )}
      <Button
        ref={add}
        small
        variant="ghost"
        className="smap-act"
        aria-label={t('session-map.head.add')}
        aria-haspopup="dialog"
        aria-expanded={picker}
        onClick={() => setPicker(!picker)}
      >
        <Plus />
        <span className="cap">{t('session-map.head.add')}</span>
      </Button>
      {picker && <MapPicker anchor={add} />}
    </>
  )
}
