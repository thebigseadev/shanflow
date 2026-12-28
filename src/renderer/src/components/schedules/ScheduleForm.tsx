// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useRef, useState, type KeyboardEvent } from 'react'
import type { ProjectId, ScheduleDraft, ScheduleTarget, ScheduleView, ScheduleWhen } from '@shared/protocol'
import { useStore } from '../../store'
import type { ScheduleFormState } from '../../store/slices/schedules'
import { ScheduleClock } from '../icons'
import { isCmdOrCtrl, isComposing } from '../lib/keyboard'
import { trace } from '../lib/trace'
import { useReturnFocus } from './focus'
import { onEscape } from '../lib/overlay/escape'
import { useModalFocus } from '../lib/overlay/useModalFocus'
import { ProjectPick, SessionPill, tabOf, useRunsInTabs, type RunsIn } from './RunsInPicker'
import { FolderPill, ModelPill, ModePill, SessionFact, useRunsOn, type RunsOn } from './RunsOnRows'
import { WhenRow } from './WhenRow'
import { bumpPastToday, echoOf, fieldsOf, forTarget, suggestName, whenOf, type Echo, type WhenFields } from './when-form'
import { useClock } from './schedule-actions'
import { useT } from '../../i18n'
import { Button, Segmented, Switch } from '../controls'

const log = trace('schedules')

const formKeys = new WeakMap<object, number>()
let lastKey = 0
const keyOf = (form: object): number => {
  const known = formKeys.get(form)
  if (known !== undefined) return known
  formKeys.set(form, ++lastKey)
  return lastKey
}

export function ScheduleForm() {
  const form = useStore((s) => s.scheduleForm)
  if (!form) return null
  return <FormSheet key={keyOf(form)} form={form} />
}

const sameWhen = (a: ScheduleWhen, b: ScheduleWhen): boolean => JSON.stringify(a) === JSON.stringify(b)

function draftToSave(draft: ScheduleDraft, when: ScheduleWhen, name: string, runsOn: RunsOn): ScheduleDraft {
  if (draft.target.kind === 'session') {
    const { id, projectId, prompt, target } = draft
    return { ...(id ? { id } : {}), projectId, name: '', prompt, when, target }
  }
  const { engine, model, effort, mode } = runsOn
  return { ...draft, name: name.trim() || suggestName(draft.prompt), when, engine, model, effort, permissionMode: mode }
}

const runsInSession = (target: ScheduleTarget): boolean => target.kind !== 'new-session'

interface FormModel {
  now: number
  draft: ScheduleDraft
  setDraft: (draft: ScheduleDraft) => void
  fields: WhenFields
  setFields: (fields: WhenFields) => void
  name: string
  setName: (name: string) => void
  inSession: boolean
  when: ScheduleWhen | null
  echo: Echo | null
  runsOn: ReturnType<typeof useRunsOn>
  onRunsIn: (v: RunsIn) => void
  onProject: (id: ProjectId) => void
  tabs: ReturnType<typeof useRunsInTabs>
  dirty: boolean
}

function useFormModel(form: ScheduleFormState, view: ScheduleView | undefined): FormModel {
  const now = useClock()
  const [draft, setDraft] = useState<ScheduleDraft>(form.draft)
  const [fields, setFields] = useState<WhenFields>(() => fieldsOf(form.draft.when, runsInSession(form.draft.target), now))
  const [opened] = useState(() => JSON.stringify([form.draft, fields]))
  const [named, setNamed] = useState(!!form.draft.name.trim() || !!form.editId)
  const runsOn = useRunsOn(draft)
  const inSession = runsInSession(draft.target)
  const shown = bumpPastToday(fields, now)
  const when = whenOf(shown, form.draft.when, now)
  const unchanged = !!view && !!when && sameWhen(when, view.when) && view.target.kind === draft.target.kind
  const echo = when && echoOf({ when, inSession, now, endsAt: view?.expiresAt, ...(unchanged && view ? { next: view.nextFireAt } : {}) })
  const onRunsIn = (v: RunsIn): void => {
    setDraft({ ...draft, projectId: v.projectId, target: v.target })
    if (runsInSession(v.target) !== inSession) setFields(forTarget(shown, runsInSession(v.target), now))
  }
  const tabs = useRunsInTabs({ projectId: draft.projectId, target: draft.target }, onRunsIn)
  return {
    now,
    draft,
    setDraft,
    fields: shown,
    setFields,
    name: named ? draft.name : suggestName(draft.prompt),
    setName: (name) => {
      setNamed(true)
      setDraft({ ...draft, name })
    },
    inSession,
    when,
    echo,
    runsOn,
    onRunsIn,
    onProject: tabs.pickProject,
    tabs,
    dirty: JSON.stringify([draft, fields]) !== opened
  }
}

function overlayAbove(e: globalThis.KeyboardEvent): boolean {
  const s = useStore.getState()
  if (s.quitSheet || s.commandPalette || s.settingsOpen || s.glance) return true
  const menu = e.key === 'Escape' ? '.rail-menu.sch-menu' : '.rail-menu.sch-menu:not(.tpop)'
  return !!document.querySelector(menu) || document.querySelectorAll('.exit-scrim').length > 1
}

function KindFact({ target }: { target: ScheduleTarget }) {
  const sid = target.kind === 'session' ? target.sessionId : undefined
  const t = useT()
  const title = useStore((s) => (sid ? s.sessions.find((x) => x.id === sid)?.title : undefined))
  const words =
    target.kind === 'new-session'
      ? t('schedules.form.newEachRun')
      : target.kind === 'kept-session'
        ? t('schedules.form.sameEachRun')
        : `# ${title ?? t('schedules.row.removedSession')}`
  return (
    <span className="tf-kind" data-tip={t('schedules.form.kindFixed')}>
      {words}
    </span>
  )
}

function TaskBox({ m, editing }: { m: FormModel; editing: boolean }) {
  const t = useT()
  const { draft } = m
  const target = draft.target
  return (
    <div className="tf-box">
      {target.kind !== 'session' && <input className="tf-name" aria-label={t('schedules.form.name')} placeholder={t('schedules.form.name')} value={m.name} onChange={(e) => m.setName(e.target.value)} />}
      <textarea
        className="tf-prompt"
        aria-label={t('schedules.task.prompt')}
        rows={3}
        autoFocus
        placeholder={t(m.inSession ? 'schedules.form.promptInSession' : 'schedules.form.promptFresh')}
        value={draft.prompt}
        onChange={(e) => m.setDraft({ ...draft, prompt: e.target.value })}
      />
      <div className="tf-bar">
        {target.kind === 'session' ? (
          <>
            <SessionPill
              projectId={draft.projectId}
              sessionId={target.sessionId}
              fixed={editing}
              onPick={(x) => m.onRunsIn({ projectId: x.projectId, target: { kind: 'session', sessionId: x.id } })}
            />
            <SessionFact sessionId={target.sessionId} />
          </>
        ) : (
          <>
            <ModelPill draft={draft} {...m.runsOn} onDraft={m.setDraft} />
            <ModePill draft={draft} value={m.runsOn.value} onDraft={m.setDraft} />
            <FolderPill draft={draft} onDraft={m.setDraft} />
          </>
        )}
      </div>
    </div>
  )
}

function SameSessionSwitch({ m }: { m: FormModel }) {
  const t = useT()
  const target = m.draft.target
  if (target.kind === 'session') return null
  const on = target.kind === 'kept-session'
  const flip = (): void => m.onRunsIn({ projectId: m.draft.projectId, target: { kind: on ? 'new-session' : 'kept-session', worktree: target.worktree } })
  return (
    <div className="tf-sw" data-tip={t('schedules.form.sameTip')}>
      <Switch on={on} onChange={flip} ariaLabel={t('schedules.form.sameEachRun')} />
      <span onClick={flip}>{t('schedules.form.sameEachRun')}</span>
    </div>
  )
}

function FormFields({ m, editing }: { m: FormModel; editing: boolean }) {
  const runsIn: RunsIn = { projectId: m.draft.projectId, target: m.draft.target }
  return (
    <div className="tf-body">
      <div className="tf-proj">
        <ProjectPick value={runsIn.projectId} fixed={editing && runsIn.target.kind !== 'new-session'} onPick={m.onProject} />
      </div>
      <TaskBox m={m} editing={editing} />
      <div className="tf-when">
        <ScheduleClock className="ck" />
        <div className="sched">
          <WhenRow fields={m.fields} onFields={m.setFields} inSession={m.inSession} now={m.now} kept={m.draft.when} echo={m.echo} />
        </div>
      </div>
      {!editing && <SameSessionSwitch m={m} />}
    </div>
  )
}

function RunsInTabs({ m }: { m: FormModel }) {
  const t = useT()
  const { options, switchTo } = m.tabs
  const tab = tabOf(m.draft.target)
  return <Segmented ariaLabel={t('schedules.form.runsIn')} value={tab} options={options} onChange={switchTo} />
}

function FormSheet({ form }: { form: ScheduleFormState }) {
  const t = useT()
  const close = useStore((s) => s.closeScheduleForm)
  const saveSchedule = useStore((s) => s.saveSchedule)
  const deleteSchedule = useStore((s) => s.deleteSchedule)
  const view = useStore((s) => (form.editId ? s.schedules.find((t) => t.id === form.editId) : undefined))
  const m = useFormModel(form, view)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  useReturnFocus()
  useModalFocus(sheetRef)
  const editing = !!form.editId
  const stoppable = editing && form.draft.target.kind !== 'new-session'
  const ready = !!m.when && !m.echo?.warn && !!m.draft.prompt.trim() && !!m.draft.projectId && !busy
  const submit = (): void => {
    if (!ready || !m.when) return
    const out = draftToSave(m.draft, m.when, m.name, m.runsOn.value)
    log('save', { id: out.id, target: out.target.kind, when: out.when.kind })
    setBusy(true)
    setError(null)
    saveSchedule(out)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false))
  }
  const stop = (): void => {
    if (!form.editId) return
    log('stop-repeat', { id: form.editId })
    void deleteSchedule(form.editId)
    close()
  }
  const cancelRef = useRef<HTMLButtonElement>(null)
  const leave = (): void => (m.dirty ? cancelRef.current!.focus() : close())
  const onKeyDown = (e: KeyboardEvent): void => {
    if (isComposing(e) || e.defaultPrevented || overlayAbove(e.nativeEvent)) return
    if (e.key === 'Escape') onEscape(leave)(e)
    else if (e.key === 'Enter' && isCmdOrCtrl(e)) {
      e.preventDefault()
      submit()
    }
  }
  const title = t(form.editId ? 'schedules.form.editTitle' : 'schedules.form.newTitle')
  return (
    <div className="exit-scrim sch-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); leave() } }}>
      <div ref={sheetRef} className="sheet tf" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={onKeyDown}>
        <div className="sheet-head">
          <ScheduleClock className="ck" />
          <b>{title}</b>
          {editing ? <KindFact target={m.draft.target} /> : <RunsInTabs m={m} />}
        </div>
        <FormFields m={m} editing={editing} />
        {error && (
          <div className="tf-err" role="alert">
            {error}
          </div>
        )}
        <div className="sheet-actions">
          {stoppable && (
            <Button variant="danger" onClick={stop}>
              {t('common.stop')}
            </Button>
          )}
          <Button className="tf-cancel" keys={{ key: 'Escape' }} ref={cancelRef} onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" keys={{ accel: true, key: 'Enter' }} disabled={!ready} onClick={submit}>
            {t(form.editId ? 'common.save' : 'schedules.form.schedule')}
          </Button>
        </div>
      </div>
    </div>
  )
}
