// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import type { ProjectId, SessionId } from '@shared/protocol'
import { freeName, typedWorktreeName, worktreeBranch, worktreeNameFromTitle } from '@shared/worktree-names'
import { useStore, freeBandName, bandNameTaken } from '../../store'
import { IsoMark, Plus } from '../icons'
import { isComposing } from '../lib/keyboard'
import { useModalFocus } from '../lib/overlay/useModalFocus'
import { onEscape } from '../lib/overlay/escape'
import { nameUsed, type WorktreeRetry } from '../../store/slices/worktree'
import type { State as AppState } from '../../store/types'
import { trace } from '../lib/trace'
import { BranchList } from './BranchList'
import { nameFromBranch, type BranchChoice } from './branch-pick'
import { CopiedLine, EngineRow, useForkEngine } from './ForkRows'
import './worktree.css'
import type { MessageKey } from '@shared/i18n'
import { useT } from '../../i18n'
import { NODE, withNodes } from '../../i18n/rich'
import { Button } from '../controls'

const log = trace('sidebar')

export function NewWorktreeForm() {
  const projectId = useStore((s) => s.wtNaming)
  if (!projectId) return null
  return <Form key={projectId} projectId={projectId} />
}

function firstName(projectId: ProjectId, moving: SessionId | undefined): string {
  const s = useStore.getState()
  const title = moving && s.sessions.find((x) => x.id === moving)?.title
  const base = title ? worktreeNameFromTitle(title) : ''
  return base ? freeName(base, (n) => bandNameTaken(s, projectId, n)) : freeBandName(s, projectId, (n) => `worktree-${n}`)
}

function BranchFact({ branch, base }: { branch: string; base: string | null }) {
  const t = useT()
  return (
    <div className="pick fact" id="wf-br-v">
      <span className="ic"><Plus /></span>
      <span className="v" data-tip={branch}>{branch}</span>
      <span className="m">{base ? t('chrome.wt.newFrom', { base }) : t('chrome.setup.new')}</span>
    </div>
  )
}

interface BranchPickProps {
  buttonRef: RefObject<HTMLButtonElement | null>
  branch: string
  base: string | null
  existing: boolean
  open: boolean
  onToggle: () => void
}

function BranchPick({ buttonRef, branch, base, existing, open, onToggle }: BranchPickProps) {
  const t = useT()
  return (
    <button
      ref={buttonRef}
      type="button"
      className="pick"
      aria-haspopup="menu"
      aria-expanded={open}
      aria-labelledby="wf-br-k wf-br-v"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={onToggle}
    >
      <span className="ic">{existing ? <IsoMark /> : <Plus />}</span>
      <span className="v" id="wf-br-v">{branch}</span>
      {!existing && <span className="m">{base ? t('chrome.wt.newFrom', { base }) : t('chrome.setup.new')}</span>}
      <svg className="chev" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M2 4l3 3 3-3" />
      </svg>
    </button>
  )
}

function CarryLine({ carry }: { carry: number | null | undefined }) {
  const t = useT()
  if (!carry) return null
  return (
    <p className="wf-carry">
      {withNodes(t('chrome.wt.carry', { files: NODE[0] }), <b>{t('chrome.wt.changedFiles', { count: carry })}</b>)}
    </p>
  )
}

const COPY: Record<'create' | 'move' | 'fork', { title: MessageKey; go: MessageKey; cls: string }> = {
  create: { title: 'chrome.palette.newWorktree', go: 'chrome.wt.create', cls: 'sheet wt-form' },
  move: { title: 'chrome.wt.moveTitle', go: 'chrome.wt.move', cls: 'sheet wt-form move' },
  fork: { title: 'chrome.wt.forkTitle', go: 'chrome.wt.fork', cls: 'sheet wt-form fork' }
}

const kindOf = (s: Pick<AppState, 'wtFork' | 'wtMove'>): keyof typeof COPY => (s.wtFork ? 'fork' : s.wtMove ? 'move' : 'create')

const baseOf = (s: Pick<AppState, 'wtFork' | 'gitInfo'>, projectId: ProjectId): string | null =>
  s.wtFork ? s.wtFork.base : (s.gitInfo[projectId]?.branch ?? null)

function Form({ projectId }: { projectId: ProjectId }) {
  const git = useStore((s) => s.gitInfo[projectId])
  const createWorktree = useStore((s) => s.createWorktree)
  const moveToWorktree = useStore((s) => s.moveToWorktree)
  const move = useStore((s) => s.wtMove)
  const fork = useStore((s) => s.wtFork)
  const kind = useStore(kindOf)
  const base = useStore((s) => baseOf(s, projectId))
  const forkToWorktree = useStore((s) => s.forkToWorktree)
  const forkEngine = useForkEngine(fork)
  const close = useStore((s) => s.endWorktreeName)
  const [retry] = useState(() => useStore.getState().wtRetry)
  const [name, setName] = useState(() => retry?.name ?? firstName(projectId, (fork ?? move)?.sessionId))
  const [typed, setTyped] = useState(!!retry)
  const [pick, setPick] = useState<BranchChoice>(retry?.pick ?? null)
  const [error, setError] = useState<WorktreeRetry['error'] | null>(retry?.error ?? null)
  const [listOpen, setListOpen] = useState(false)
  const t = useT()
  const sheetRef = useRef<HTMLDivElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const pickRef = useRef<HTMLButtonElement>(null)
  useModalFocus(sheetRef)
  useEffect(() => {
    if (retry?.error.field === 'branch') return (pickRef.current ?? nameRef.current!).focus()
    nameRef.current!.focus()
    nameRef.current!.select()
  }, [])
  const selectName = (): void => {
    requestAnimationFrame(() => {
      nameRef.current?.focus()
      nameRef.current?.select()
    })
  }

  const copy = COPY[kind]
  const branch = worktreeBranch(pick, name)
  const branchError = git?.isGit === false ? t('chrome.git.notRepo') : error?.field === 'branch' ? error.text : null

  const create = (): void => {
    if (!name) return selectName()
    if (bandNameTaken(useStore.getState(), projectId, name)) {
      setError({ field: 'name', text: nameUsed() })
      return selectName()
    }
    if (fork) {
      log('worktree-fork', { projectId, sessionId: fork.sessionId, engine: forkEngine.picked })
      return void forkToWorktree(name, forkEngine.picked)
    }
    if (move) {
      log('worktree-move', { projectId, sessionId: move.sessionId })
      return void moveToWorktree(move.sessionId, name)
    }
    log('worktree-create', { projectId, existing: !!pick?.existing })
    void createWorktree(projectId, name, pick)
  }
  const choose = (next: BranchChoice): void => {
    setPick(next)
    if (next && !typed) setName(nameFromBranch(next.name))
    setError(null)
    setListOpen(false)
    selectName()
  }
  const escape = onEscape(close)
  const onKeyDown = (e: KeyboardEvent): void => {
    if (isComposing(e) || e.defaultPrevented) return
    if (e.key === 'Escape') escape(e)
    else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault()
      create()
    }
  }

  return (
    <div className="exit-scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={sheetRef}
        className={copy.cls}
        role="dialog"
        aria-modal="true"
        aria-label={t(copy.title)}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onMouseDown={() => listOpen && setListOpen(false)}
      >
        <div className="sheet-head">
          <b>{t(copy.title)}</b>
        </div>
        <div className="wf-grid">
          <label className="k" htmlFor="wf-name">{t('chrome.wt.name')}</label>
          <div className="c">
            <input
              ref={nameRef}
              id="wf-name"
              className="fld"
              spellCheck={false}
              autoComplete="off"
              value={name}
              onChange={(e) => {
                setName(typedWorktreeName(e.target.value))
                setTyped(true)
                setError(null)
              }}
            />
            {error?.field === 'name' && <div className="wf-err" role="alert">{error.text}</div>}
          </div>
          <span className="k" id="wf-br-k">{t('chrome.setup.branch')}</span>
          <div className="c">
            {kind === 'create' ? (
              <BranchPick buttonRef={pickRef} branch={branch} base={base} existing={!!pick?.existing} open={listOpen} onToggle={() => setListOpen((o) => !o)} />
            ) : (
              <BranchFact branch={branch} base={base} />
            )}
            {listOpen && (
              <BranchList
                git={git}
                base={base}
                name={name}
                pick={pick}
                onPick={choose}
                onClose={() => {
                  setListOpen(false)
                  pickRef.current?.focus()
                }}
              />
            )}
            {branchError && <div className="wf-err" role="alert">{branchError}</div>}
          </div>
          {fork && <EngineRow {...forkEngine} />}
        </div>
        {fork ? <CopiedLine fork={fork} /> : <CarryLine carry={move?.carry} />}
        <div className="sheet-actions">
          <Button keys={{ key: 'Escape' }} onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" keys={{ key: 'Enter' }} onClick={create}>
            {t(copy.go)}
          </Button>
        </div>
      </div>
    </div>
  )
}
