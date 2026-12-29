// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { Send, Stop } from '../icons'
import { MenuPopover, menuLen } from './MenuPopover'
import { BurnForecast } from './BurnForecast'
import { ControlPills } from './ControlPills'
import { TrustPill } from './TrustPill'
import { AddMenu } from './AddMenu'
import { RichInput } from './RichInput'
import { PageNotesChip } from './PageNotesChip'
import { TurnHistory, useTurnList } from './TurnHistory'
import { usePageNotes } from './usePageNotes'
import { RefPeek } from './RefPeek'
import { RefTip, useRefTip } from './RefTip'
import { TermPeek } from './TermPeek'
import { FileChip } from '../lib/FileChip'
import { useStore } from '../../store'
import { StartFixSeat, startFixKind } from '../newsession/StartFix'
import { type ComposerVM } from './useComposer'
import { useSessionDrop } from './useSessionDrop'
import { chordLabel, keyTip } from '../lib/chords'
import { openFileFromEvent } from '../lib/openFile'
import { useT } from '../../i18n'
import { TEST_IDS } from '../../testids'
import { stopEndsBackground } from '../../tasks/stop-scope'
import { useDictation, type DictationVM } from './dictation/useDictation'
import { DictationEnd } from './dictation/DictationEnd'
import { DictationLine } from './dictation/DictationSeat'

function Peeks({ refPeek, termPeek }: Pick<ComposerVM, 'refPeek' | 'termPeek'>) {
  if (termPeek.tag) return <TermPeek tag={termPeek.tag} onClose={termPeek.close} />
  if (!refPeek.block) return null
  return (
    <RefPeek
      block={refPeek.block}
      editable
      onChange={refPeek.edit}
      onUnfold={refPeek.unfold}
      onClose={refPeek.close}
    />
  )
}

function TurnGlyph({ running }: { running: boolean }) {
  const armed = useStore((s) => !!s.activeId && s.escStopFor === s.activeId)
  if (!running) return <Send />
  return armed ? <span className="esc">Esc</span> : <Stop />
}

function BarControls({ recording, pillMenu, setPillMenu }: { recording: boolean } & Pick<ComposerVM, 'pillMenu' | 'setPillMenu'>) {
  if (recording) return null
  return (
    <>
      <ControlPills pillMenu={pillMenu} setPillMenu={setPillMenu} />
      <div className="trust-seat">
        <TrustPill pillMenu={pillMenu} setPillMenu={setPillMenu} />
      </div>
    </>
  )
}

interface SendSeatProps {
  newSession: boolean
  hint: boolean
  running: boolean
  empty: boolean
  onSend: () => void
  onStop: () => void
}

function SendSeat({ newSession, hint, running, empty, onSend, onStop }: SendSeatProps) {
  const t = useT()
  const fix = useStore((s) => (newSession ? startFixKind(s) : null))
  const ends = useStore((s) => !!running && !!s.activeId && stopEndsBackground(s, s.activeId))
  if (fix) return <StartFixSeat kind={fix} />
  const stopWith = ends ? t('composer.send.stopWithCommands') : undefined
  const label = running ? (stopWith ?? t('common.stop')) : t(newSession ? 'composer.send.startSession' : 'common.send')
  return (
    <>
      {hint && <span className="start-hint">{t('composer.send.startHint', { chord: chordLabel('send') })}</span>}
      <button
        className={`action-btn${running ? ' stopping' : ''}`}
        data-testid={TEST_IDS.composerAction}
        data-tip-delay="2000"
        data-tip={label}
        {...keyTip(running ? 'stop' : 'send')}
        aria-label={running ? (stopWith ?? t('composer.send.stopAgent')) : t(newSession ? 'composer.send.startTheSession' : 'common.send')}
        onClick={running ? onStop : onSend}
        disabled={!running && empty}
      >
        <TurnGlyph running={running} />
      </button>
    </>
  )
}

function BarAction({ dict, newSession, running, ...seat }: { dict: DictationVM } & Omit<SendSeatProps, 'hint' | 'onSend'>) {
  const recording = dict.phase !== 'off'
  return (
    <DictationEnd d={dict}>
      <SendSeat {...seat} newSession={newSession} hint={newSession && !recording} running={running && !recording} onSend={dict.onSend} />
    </DictationEnd>
  )
}

export function ComposerView({ cx }: { cx: ComposerVM }): React.JSX.Element {
  const t = useT()
  const {
    rich,
    cbarRef,
    fileInput,
    text,
    newSession,
    newProjectId,
    localRunning,
    placeholder,
    pillMenu,
    setPillMenu,
    picker,
    attach,
    refPeek,
    termPeek,
    handleInput,
    onCaretClick,
    onPaste,
    onBlur,
    onCompositionStart,
    onCompositionEnd,
    onStop,
    onUndo
  } = cx
  const drop = useSessionDrop(cx)
  const marks = usePageNotes(newSession)
  const activeId = useStore((s) => s.activeId)
  const dict = useDictation(cx, 'main', activeId)
  const turns = useTurnList(activeId ?? '')
  const nothingToSend =
    !text.trim() &&
    attach.images.length === 0 &&
    attach.files.length === 0 &&
    marks === 0
  const refTip = useRefTip(refPeek.find, !!refPeek.block)
  const listed = menuLen(picker.menu) > 0
  return (
    <div className={`composer-wrap${newSession ? ' in-landing' : ''}`} data-region="composer" tabIndex={-1}>
      <div className="composer">
        <BurnForecast />
        <div className="cbox-wrap">
          {picker.menu && (
            <MenuPopover
              menu={picker.menu}
              hi={picker.hi}
              onPick={picker.selectItem}
              setHi={picker.setHi}
              refreshing={picker.refreshing}
            />
          )}
          <Peeks refPeek={refPeek} termPeek={termPeek} />
          {refTip.tip && <RefTip tip={refTip.tip} />}
          <div
            className={`cbox${drop.over ? ' drag-over' : ''}`}
            data-testid={TEST_IDS.composerBox}
            onDrop={drop.onDrop}
            onDragOver={drop.onDragOver}
            onDragLeave={drop.onDragLeave}
            onKeyDownCapture={turns.onKey}
            onMouseOver={refTip.onMouseOver}
            onMouseOut={refTip.onMouseOut}
          >
            {attach.error && <div className="img-error">{attach.error}</div>}
            {attach.images.length > 0 && (
              <div className="attachments">
                {attach.images.map((a) => (
                  <div
                    className="thumb"
                    key={a.id}
                    style={{ backgroundImage: `url(${a.url})` }}
                    onClick={() => refPeek.open(a.id)}
                  >
                    <span className="nm">{a.name}</span>
                    <button
                      type="button"
                      className="rm"
                      data-tip={t('common.remove')}
                      aria-label={t('composer.removeNamed', { name: a.name })}
                      onClick={(e) => {
                        e.stopPropagation()
                        attach.removeImage(a.id)
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            {attach.files.length > 0 && (
              <div className="attachments file-chips">
                {attach.files.map((f) => (
                  <FileChip
                    key={f.id}
                    name={f.name}
                    size={f.size}
                    onRemove={() => attach.removeFile(f.id)}
                    onOpen={f.path ? (e) => openFileFromEvent(e, f.path!) : undefined}
                  />
                ))}
              </div>
            )}
            {marks > 0 && activeId && <PageNotesChip sessionId={activeId} />}
            <RichInput
              ref={rich}
              peeking={cx.peeking}
              placeholder={dict.phase === 'listening' ? t('composer.dictation.listening') : placeholder}
              ariaExpanded={!!picker.menu}
              ariaControls={listed ? 'composer-menu' : undefined}
              ariaActiveDescendant={listed ? `mention-opt-${picker.hi}` : undefined}
              onInput={handleInput}
              onKeyDown={dict.onKey}
              onPaste={onPaste}
              onRefClick={refPeek.open}
              onTermClick={termPeek.open}
              onFileClick={cx.openFileTag}
              onCaretClick={onCaretClick}
              onBlur={onBlur}
              onCompositionStart={onCompositionStart}
              onCompositionEnd={onCompositionEnd}
              onUndo={onUndo}
            />
            {activeId && !newSession && <TurnHistory turns={turns} />}
            <DictationLine d={dict} />
            {}
            <div
              className="cbar"
              ref={cbarRef}
              onMouseDown={(e) => {
                if ((e.target as Element).closest('button')) e.preventDefault()
              }}
            >
              <AddMenu pillMenu={pillMenu} setPillMenu={setPillMenu} onAttach={attach.openFilePicker} newProjectId={newProjectId} />
              <input
                ref={fileInput}
                type="file"
                multiple
                style={{ display: 'none' }}
                onChange={attach.onPickFiles}
              />

              <BarControls recording={dict.phase !== 'off'} pillMenu={pillMenu} setPillMenu={setPillMenu} />
              <BarAction dict={dict} newSession={newSession} running={localRunning} empty={nothingToSend || attach.staging} onStop={onStop} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
