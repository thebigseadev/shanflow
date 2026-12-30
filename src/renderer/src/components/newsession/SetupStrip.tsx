// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useStore } from '../../store'
import type { BranchInfo, IsolationSetup, WorktreeEntry, WorktreeSetupInfo } from '@shared/protocol'
import { freeName, sanitizeBranch, sanitizeName, slugFromTask, stripWtPrefix } from '@shared/worktree-names'
import { Check, ChevronDown, GitBranch, Plus } from '../icons'
import { NoGitNote } from './NoGitNote'
import { PlaceLabel } from './PlaceLabel'
import { relAge } from './age'
import { WorktreeList } from './WorktreeList'
import { ListHead, NoMatch, filterHit } from './ListHead'
import './setup-strip.css'
import { CleanedInput } from '../lib/CleanedInput'
import { isComposing } from '../lib/keyboard'
import { FactDot } from '../lib/FactDot'
import { useEscape } from '../lib/overlay/escape'
import { usePopFit } from './pop-fit'
import { useT } from '../../i18n'


function autoBranchFor(setup: WorktreeSetupInfo | null, taskText: string, projectName: string): string {
  const branches = new Set(setup?.branches.map((b) => b.name))
  const worktrees = new Set(setup?.worktrees.map((w) => w.name))
  const slug = slugFromTask(taskText) || sanitizeName(projectName)
  return `wt/${freeName(slug, (s) => branches.has(`wt/${s}`) || worktrees.has(s))}`
}

function autoWorktreeName(setup: WorktreeSetupInfo | null, branch: string): string {
  const worktrees = new Set(setup?.worktrees.map((w) => w.name))
  return freeName(sanitizeName(stripWtPrefix(branch)), (n) => worktrees.has(n))
}

type BranchChoice = { kind: 'existing'; name: string } | { kind: 'create' }
type NameChoice = { kind: 'create' } | { kind: 'adopt'; path: string }
type OpenPop = 'branch' | 'name' | null

interface Props {
  projectId: string
  projectName: string
  projectPath: string
  taskText: string
  onIsolation(isolation: IsolationSetup | null): void
}

export function SetupStrip({ projectId, projectName, projectPath, taskText, onIsolation }: Props) {
  const placeWorktree = useStore((s) => {
    const place = s.newPlace?.projectId === projectId ? s.newPlace : null
    return place?.kind === 'worktree' && !!s.worktrees[projectId]?.some((w) => w.path === place.path)
  })
  const [setup, setSetup] = useState<WorktreeSetupInfo | null>(null)
  const [wtOn, setWtOn] = useState(false)
  const [branchChoice, setBranchChoice] = useState<BranchChoice>({ kind: 'existing', name: '' })
  const [nameChoice, setNameChoice] = useState<NameChoice>({ kind: 'create' })
  const [branchEdit, setBranchEdit] = useState<string | null>(null)
  const [nameEdit, setNameEdit] = useState<string | null>(null)
  const [openPop, setOpenPop] = useState<OpenPop>(null)
  const [initBusy, setInitBusy] = useState(false)
  const [initError, setInitError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  useEffect(() => setQuery(''), [openPop])
  const cacheRef = useRef(new Map<string, WorktreeSetupInfo>())
  const rootRef = useRef<HTMLSpanElement>(null)
  const branchInputRef = useRef<HTMLInputElement>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)
  const namePopRef = useRef<HTMLDivElement>(null)
  const branchPopRef = useRef<HTMLDivElement>(null)
  const namePickRef = useRef<HTMLButtonElement>(null)
  const branchPickRef = useRef<HTMLButtonElement>(null)
  const byKey = useRef(false)

  function showSetup(info: WorktreeSetupInfo) {
    setSetup(info)
    setBranchChoice({ kind: 'existing', name: info.currentBranch ?? '' })
  }

  useEffect(() => {
    setWtOn(false)
    setNameChoice({ kind: 'create' })
    setBranchEdit(null)
    setNameEdit(null)
    setOpenPop(null)
    setInitError(null)
    const cached = cacheRef.current.get(projectId)
    if (cached) {
      showSetup(cached)
      return
    }
    setSetup(null)
    setBranchChoice({ kind: 'existing', name: '' })
    let stale = false
    window.api.getWorktreeSetup(projectId).then((info) => {
      cacheRef.current.set(projectId, info)
      if (!stale) showSetup(info)
    })
    return () => {
      stale = true
    }
  }, [projectId])

  const currentBranch = setup?.currentBranch ?? null
  const autoBranch = useMemo(
    () => autoBranchFor(setup, taskText, projectName),
    [setup, taskText, projectName]
  )
  const branchName = branchChoice.kind === 'create' ? (branchEdit ?? autoBranch) : branchChoice.name
  const adoptEntry =
    nameChoice.kind === 'adopt'
      ? setup?.worktrees.find((w) => w.path === nameChoice.path)
      : undefined
  const wtName = adoptEntry ? adoptEntry.name : (nameEdit ?? autoWorktreeName(setup, branchName))

  const isolation = useMemo<IsolationSetup | null>(() => {
    if (!setup?.isGit || currentBranch === null || !wtOn || placeWorktree) return null
    if (adoptEntry) {
      return {
        branch: adoptEntry.branch,
        createBranch: false,
        base: currentBranch,
        name: adoptEntry.name,
        adoptPath: adoptEntry.path
      }
    }
    return {
      branch: branchName,
      createBranch: branchChoice.kind === 'create',
      base: currentBranch,
      name: wtName
    }
  }, [setup, currentBranch, wtOn, placeWorktree, adoptEntry, branchName, branchChoice.kind, wtName])

  useEffect(() => {
    onIsolation(isolation)
  }, [isolation, onIsolation])

  useEffect(() => {
    if (!openPop) return
    const field = (openPop === 'name' ? nameInputRef : branchInputRef).current!
    field.focus()
    field.select()
  }, [openPop])

  useEffect(() => {
    if (!openPop) return
    function onDoc(e: MouseEvent) {
      const t = e.target
      if (t instanceof Element && t.closest('.pick-wrap') && rootRef.current?.contains(t)) return
      setOpenPop(null)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [openPop])

  useEscape(openPop !== null, () => {
    const pick = (openPop === 'name' ? namePickRef : branchPickRef).current
    setOpenPop(null)
    if (byKey.current) pick?.focus()
    else (document.activeElement as HTMLElement | null)?.blur()
  })
  const nameFit = usePopFit(namePopRef, openPop === 'name')
  const branchFit = usePopFit(branchPopRef, openPop === 'branch')
  const toggle = (pop: 'name' | 'branch', detail: number): void => {
    byKey.current = detail === 0
    setOpenPop(openPop === pop ? null : pop)
  }

  async function initGit() {
    setInitBusy(true)
    const error = await window.api.initGit(projectId)
    const info = error ? null : await window.api.getWorktreeSetup(projectId)
    setInitBusy(false)
    setInitError(error)
    if (!info) return
    cacheRef.current.set(projectId, info)
    showSetup(info)
  }

  const t = useT()
  const placeLabel = <PlaceLabel projectId={projectId} />
  if (placeWorktree || !setup) return placeLabel
  if (!setup.isGit) {
    return (
      <>
        {placeLabel}
        <NoGitNote elsewhere={!!setup.gitElsewhere} error={initError} busy={initBusy} onInit={() => void initGit()} />
      </>
    )
  }
  if (currentBranch === null) return placeLabel
  const base = currentBranch
  const unborn = setup.branches.length === 0

  const worktreeOf = (branch: string) => setup.worktrees.find((w) => w.branch === branch)
  const branchWorktrees = setup.worktrees.filter((w) => w.branch === branchName)
  const shownBranches = setup.branches.filter((b) => filterHit(query, b.name))
  const mustAdopt = branchChoice.kind === 'existing' && branchWorktrees.length > 0

  function pickBranch(b: BranchInfo) {
    setBranchChoice({ kind: 'existing', name: b.name })
    const wt = worktreeOf(b.name)
    setNameChoice(wt ? { kind: 'adopt', path: wt.path } : { kind: 'create' })
    if (!b.current) setWtOn(true)
    setOpenPop(null)
  }

  function pickCreateBranch() {
    setBranchChoice({ kind: 'create' })
    setNameChoice({ kind: 'create' })
    setWtOn(true)
    branchInputRef.current?.focus()
  }

  function toggleWorktree(on: boolean) {
    setWtOn(on)
    if (on) {
      if (branchChoice.kind === 'existing' && branchChoice.name === base) {
        setBranchChoice({ kind: 'create' })
      }
      return
    }
    setBranchChoice({ kind: 'existing', name: base })
    setNameChoice({ kind: 'create' })
    setBranchEdit(null)
    setNameEdit(null)
    setOpenPop(null)
  }

  function pickAdopt(w: WorktreeEntry) {
    setBranchChoice({ kind: 'existing', name: w.branch })
    setNameChoice({ kind: 'adopt', path: w.path })
    setOpenPop(null)
  }

  function pickCreateName() {
    setNameChoice({ kind: 'create' })
    nameInputRef.current?.focus()
  }

  function onBranchInput(v: string) {
    const clean = sanitizeBranch(v)
    setBranchEdit(clean === '' ? null : clean)
    setBranchChoice({ kind: 'create' })
    setNameChoice({ kind: 'create' })
    setWtOn(true)
  }

  function onNameInput(v: string) {
    const clean = sanitizeName(v)
    setNameEdit(clean === '' ? null : clean)
    setNameChoice({ kind: 'create' })
  }

  function onBranchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || isComposing(e)) return
    e.preventDefault()
    setBranchChoice({ kind: 'create' })
    setNameChoice({ kind: 'create' })
    setWtOn(true)
    setOpenPop(null)
  }

  function onNameKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || isComposing(e)) return
    e.preventDefault()
    setNameChoice({ kind: 'create' })
    setOpenPop(null)
  }

  function branchMeta(b: BranchInfo): string {
    if (b.current) return t('chrome.setup.current')
    if (worktreeOf(b.name)) return t('chrome.setup.worktreeWord')
    return relAge(b.lastCommitAt)
  }

  return (
    <>
    {placeLabel}
    <span className="wt-group" ref={rootRef}>
      <label className="ghost wt-toggle" data-tip={t(unborn ? 'chrome.setup.unbornTip' : 'chrome.setup.worktreeTip')}>
        <input
          type="checkbox"
          id="wtOn"
          checked={wtOn}
          disabled={unborn}
          onChange={(e) => toggleWorktree(e.target.checked)}
        />
        {t('chrome.setup.worktree')}
      </label>
      {}
      {wtOn && (
        <>
          <span className="pick-wrap">
            <button
              ref={namePickRef}
              className="ghost wt-name-pick"
              aria-haspopup="menu"
              aria-expanded={openPop === 'name'}
              aria-label={t('chrome.setup.worktreeName', { name: wtName })}
              data-tip={t('chrome.setup.worktree')}
              onClick={(e) => toggle('name', e.detail)}
            >
              <span className="ws-name">{wtName === '' ? '…' : wtName}</span>
              <ChevronDown className="chev" />
            </button>
            <div
              ref={namePopRef}
              className={`ctl-pop pick-pop wtname-pop${openPop === 'name' ? ' open' : ''} ${nameFit.className}`}
              style={nameFit.style}
              role="menu"
              aria-label={t('chrome.setup.worktree')}
            >
              <div className="bp-lbl">
                {t('chrome.setup.worktree')}
                <FactDot />
                {branchName === '' ? 'wt/…' : branchName}
              </div>
              {}
              <div
                className="bp-new"
                role="menuitemradio"
                aria-checked={nameChoice.kind === 'create'}
                aria-disabled={mustAdopt}
                data-tip={
                  mustAdopt
                    ? t('chrome.setup.branchHasWorktree')
                    : `${projectPath}/.claude/worktrees/${wtName}`
                }
                onClick={mustAdopt ? undefined : pickCreateName}
              >
                <Plus className="bg" />
                <CleanedInput
                  ref={nameInputRef}
                  type="text"
                  value={nameChoice.kind === 'create' ? wtName : (nameEdit ?? '')}
                  placeholder="worktree-name"
                  spellCheck={false}
                  aria-label={t('chrome.setup.newWorktreeName')}
                  onText={onNameInput}
                  onKeyDown={onNameKey}
                />
                <span className="val">{t('chrome.setup.new')}</span>
                <Check className="tick" />
              </div>
              <WorktreeList
                key={openPop === 'name' ? 'open' : 'shut'}
                worktrees={setup.worktrees}
                pickedPath={nameChoice.kind === 'adopt' ? nameChoice.path : null}
                onPick={pickAdopt}
                query={query}
                onQuery={setQuery}
              />
            </div>
          </span>
          <span className="pick-wrap">
            <button
              ref={branchPickRef}
              className="ghost branch-pick"
              aria-haspopup="menu"
              aria-expanded={openPop === 'branch'}
              aria-label={t('chrome.setup.branchLabel', { branch: branchName })}
              data-tip={t('chrome.setup.branchOff', { base })}
              onClick={(e) => toggle('branch', e.detail)}
            >
              <GitBranch className="gi" />
              <span className="ws-name">{branchName === '' ? 'wt/…' : branchName}</span>
              <ChevronDown className="chev" />
            </button>
            <div
              ref={branchPopRef}
              className={`ctl-pop pick-pop branch-pop${openPop === 'branch' ? ' open' : ''} ${branchFit.className}`}
              style={branchFit.style}
              role="menu"
              aria-label={t('chrome.setup.branch')}
            >
              <div className="bp-lbl">{t('chrome.setup.createNew')}</div>
              <div
                className="bp-new"
                role="menuitemradio"
                aria-checked={branchChoice.kind === 'create'}
                onClick={pickCreateBranch}
              >
                <Plus className="bg" />
                <CleanedInput
                  ref={branchInputRef}
                  type="text"
                  value={branchChoice.kind === 'create' ? branchName : (branchEdit ?? autoBranch)}
                  placeholder="new-branch-name"
                  spellCheck={false}
                  aria-label={t('chrome.setup.newBranchName')}
                  onText={onBranchInput}
                  onKeyDown={onBranchKey}
                />
                <span className="val">{t('chrome.setup.off', { base })}</span>
                <Check className="tick" />
              </div>
              <ListHead
                label={t('chrome.setup.branches')}
                kind="branch"
                rows={setup.branches.length}
                query={query}
                onQuery={setQuery}
              />
              <div className="bp-list">
                {shownBranches.map((b) => {
                  const taken = b.current
                  return (
                    <button
                      key={b.name}
                      className="m-row"
                      role="menuitemradio"
                      aria-checked={branchChoice.kind === 'existing' && branchChoice.name === b.name}
                      disabled={taken}
                      data-tip={taken ? t('chrome.setup.branchInUse') : undefined}
                      onClick={() => pickBranch(b)}
                    >
                      <span className="nm">
                        <GitBranch className="bg" />
                        {b.name}
                        <span className="val">{branchMeta(b)}</span>
                      </span>
                    </button>
                  )
                })}
                {shownBranches.length === 0 && <NoMatch kind="branch" query={query} />}
              </div>
            </div>
          </span>
        </>
      )}
    </span>
    </>
  )
}
