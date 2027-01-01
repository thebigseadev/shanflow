// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useId, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react'
import { GUIDELINE_DESCRIPTION_MAX_CHARS, GUIDELINE_MAX_CHARS } from '@shared/session-map/map-limits'
import { guidelineLength, guidelineRefusal } from '@shared/session-map/map-rules'
import { useT } from '../../../i18n'
import { Button, Field } from '../../controls'
import { cx } from '../../controls/Button'
import { isComposing } from '../../lib/keyboard'
import { keepOneParagraph } from '../../lib/one-paragraph'
import { mapState, useSessionMap } from '../map-store'
import { Direction } from './Direction'
import { PanelHead } from './PanelHead'

const NEAR_THE_LIMIT = 0.8

function FieldHead({ field, label, value, max }: { field: string; label: string; value: string; max: number }) {
  const t = useT()
  const length = guidelineLength(value)
  return (
    <div className="smap-fieldhead">
      <label htmlFor={field}>{label}</label>
      {length >= max * NEAR_THE_LIMIT && <span className={cx('smap-left', length > max && 'over')}>{t('session-map.form.count', { n: length, max })}</span>}
    </div>
  )
}

export function GuidelineForm({ from, to }: { from: string; to: string }) {
  const t = useT()
  const [titleId, aboutId] = [useId(), useId()]
  const old = useSessionMap((s) => s.shown.guidelines.find((g) => g.from === from && g.to === to))
  const [words, setWords] = useState(old?.words ?? '')
  const [description, setDescription] = useState(old?.description ?? '')
  const refused = guidelineRefusal({ words, description })
  const save = (e: FormEvent | KeyboardEvent): void => {
    e.preventDefault()
    if (!refused) void mapState().guide(from, to, { words, description })
  }
  const describe = (e: ChangeEvent<HTMLTextAreaElement>): void => {
    keepOneParagraph(e)
    setDescription(e.currentTarget.value)
  }
  return (
    <>
      <PanelHead>{t(old ? 'session-map.form.edit' : 'session-map.form.new')}</PanelHead>
      <form className="smap-detail smap-form" onSubmit={save}>
        <Direction from={from} to={to} />
        <FieldHead field={titleId} label={t('session-map.form.title')} value={words} max={GUIDELINE_MAX_CHARS} />
        <Field id={titleId} required autoComplete="off" aria-invalid={refused === 'too_long'} placeholder={t('session-map.form.hint')} value={words} onChange={(e) => setWords(e.target.value)} />
        <FieldHead field={aboutId} label={t('session-map.form.description')} value={description} max={GUIDELINE_DESCRIPTION_MAX_CHARS} />
        <textarea
          id={aboutId}
          className="field"
          rows={2}
          aria-invalid={refused === 'description_too_long'}
          placeholder={t('session-map.form.descriptionHint')}
          value={description}
          onChange={describe}
          onKeyDown={(e) => e.key === 'Enter' && !isComposing(e) && save(e)}
        />
        <p className="smap-advice">{t('session-map.panel.advice')}</p>
        <div className="smap-formacts">
          <Button onClick={() => mapState().closePanel()}>{t('common.cancel')}</Button>
          <Button variant="primary" submit disabled={refused !== undefined}>
            {t('session-map.form.save')}
          </Button>
        </div>
      </form>
    </>
  )
}
