// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { useEffect, useRef, useState } from 'react'
import type { BranchInfo, PrDraft, PrParticipant } from '@shared/protocol'
import { useDismiss } from '../components/lib/overlay/useDismiss'
import { BranchMenu } from '../components/changes/BranchMenu'
import { PrPeoplePicker } from './PrPeoplePicker'
import { MarkdownText } from '../components/thread/MarkdownText'
import { keyNameTip } from '../components/lib/chords'
import { ESC } from '../components/lib/keyHint'
import { prHost } from '../components/review/reviewLogic'
import { useT } from '../i18n'

const BranchGlyph = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
    <circle cx="4.5" cy="4.2" r="1.5" />
    <circle cx="4.5" cy="11.8" r="1.5" />
    <circle cx="11.5" cy="4.2" r="1.5" />
    <path d="M4.5 5.7v4.6M11.5 5.7v1a3.3 3.3 0 0 1-3.3 3.3H4.5" />
  </svg>
)
const GenerateGlyph = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round">
    <path fill="currentColor" stroke="none" d="M4 0.6L5.05 3.35L7.8 4.4L5.05 5.45L4 8.2L2.95 5.45L0.2 4.4L2.95 3.35Z" />
    <path d="M11.2 5.9l2.5 2.5L6.6 14l-3 .5.5-3z" />
    <path d="M10.4 7.1l2.5 2.5" />
  </svg>
)
const EyeIcon = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5}>
    <path d="M1.5 8Q8 2.5 14.5 8Q8 13.5 1.5 8Z" />
    <circle cx="8" cy="8" r="2" />
  </svg>
)
const CodeIcon = (): React.JSX.Element => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
    <path d="M5.5 5 2.5 8l3 3" />
    <path d="M10.5 5 13.5 8l-3 3" />
    <path d="M9.3 4.2 6.7 11.8" />
  </svg>
)
const Caret = (): React.JSX.Element => (
  <svg className="ic-caret" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.5 9.5 8 6.5l3.5 3" />
  </svg>
)

function titleFromBranch(branch: string | null): string {
  if (!branch) return ''
  const leaf = (branch.split('/').pop() ?? branch).replace(/[-_]+/g, ' ').trim()
  return leaf ? leaf.charAt(0).toUpperCase() + leaf.slice(1) : ''
}

export function PrForm({
  exists = false,
  gitlab,
  branch,
  startBase,
  branches,
  busy,
  draftBusy,
  participants,
  onSubmit,
  onCancel,
  onGenerate,
  onLoadBranches,
  onLoadParticipants
}: {
  exists?: boolean
  gitlab?: boolean | undefined
  branch: string | null
  startBase?: string | undefined
  branches: BranchInfo[] | null
  participants: PrParticipant[] | null
  busy: boolean
  draftBusy: boolean
  onSubmit: (draft: PrDraft) => void
  onCancel: () => void
  onGenerate: (base?: string) => Promise<{ title: string; body: string } | null>
  onLoadBranches: () => void
  onLoadParticipants: () => void
}): React.JSX.Element {
  const t = useT()
  const h = prHost(gitlab)
  const [title, setTitle] = useState(() => titleFromBranch(branch))
  const [body, setBody] = useState('')
  const [base, setBase] = useState<string | null>(null)
  const [draft, setDraft] = useState(true)
  const [reviewers, setReviewers] = useState<string[]>([])
  const [assignees, setAssignees] = useState<string[]>([])
  const [previewOn, setPreviewOn] = useState(false)
  const [baseOpen, setBaseOpen] = useState(false)
  const baseWrapRef = useRef<HTMLSpanElement>(null)

  useEffect(() => onLoadBranches(), [])
  useEffect(() => onLoadParticipants(), [])
  useEffect(() => {
    if (base != null || !branches?.length) return
    setBase((branches.find((b) => b.name === startBase) ?? branches.find((b) => b.isDefault) ?? branches[0])!.name)
  }, [branches, base, startBase])

  useDismiss(baseOpen, baseWrapRef, () => setBaseOpen(false))

  const toggleIn =
    (set: React.Dispatch<React.SetStateAction<string[]>>) =>
    (login: string): void =>
      set((cur) => (cur.includes(login) ? cur.filter((x) => x !== login) : [...cur, login]))

  const generate = async (): Promise<void> => {
    const res = await onGenerate(base ?? undefined)
    if (res) {
      setTitle(res.title)
      setBody(res.body)
    }
  }
  const submit = (): void => {
    onSubmit({
      title: title.trim(),
      body,
      draft,
      ...(base ? { base } : {}),
      ...(reviewers.length ? { reviewers } : {}),
      ...(assignees.length ? { assignees } : {})
    })
  }
  const canSubmit = !busy && !exists && title.trim() !== ''

  return (
    <div className="pr-form" role="dialog" aria-label={t('review.pr.open', h)}>
      <div className="pf-lbl">
        {t('review.pr.title')}
        <button
          type="button"
          className="pf-gen"
          disabled={draftBusy}
          aria-disabled={draftBusy}
          onClick={generate}
          data-tip={t('review.pr.generate.tip', h)}
          aria-label={t('review.pr.generate.label', h)}
        >
          <GenerateGlyph />
          {draftBusy ? t('review.pr.generating') : t('review.pr.generate')}
        </button>
      </div>
      <input
        className="pf-in"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={t('review.pr.titlePlaceholder', h)}
        aria-label={t('review.pr.titlePlaceholder', h)}
      />

      <div className="pf-lbl">
        {t('review.pr.description')}
        <button
          type="button"
          className="pf-preview"
          aria-pressed={previewOn}
          onClick={() => setPreviewOn((v) => !v)}
          data-tip={previewOn ? t('review.md.showSource') : t('review.md.preview')}
          aria-label={t('review.md.toggle')}
        >
          {previewOn ? <CodeIcon /> : <EyeIcon />}
        </button>
      </div>
      {previewOn ? (
        <div className="pf-in pf-rendered">
          {body.trim() ? <MarkdownText text={body} formulas={false} /> : <p className="pf-empty">{t('review.pr.nothingToPreview')}</p>}
        </div>
      ) : (
        <textarea
          className="pf-in pf-src"
          rows={6}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={t('review.pr.bodyPlaceholder', h)}
          aria-label={t('review.pr.bodyLabel', h)}
        />
      )}

      <div className="pf-lbl">{t('review.pr.destination')}</div>
      <div className="pf-dest">
        <BranchGlyph />
        <span className="pf-head">{branch ?? 'HEAD'}</span>
        <span className="pf-arrow">→</span>
        <span className="pf-remote">origin</span>
        <span className="pf-base-wrap" ref={baseWrapRef}>
          <button
            type="button"
            className="pf-base-btn"
            aria-haspopup="menu"
            aria-expanded={baseOpen}
            onClick={() => setBaseOpen((v) => !v)}
          >
            <span>{base ?? t('review.pr.defaultBranch')}</span>
            <Caret />
          </button>
          {baseOpen && (
            <BranchMenu
              branches={branches}
              selected={base}
              onPick={(name) => {
                setBase(name)
                setBaseOpen(false)
              }}
              className="pf-base-menu"
            />
          )}
        </span>
      </div>

      <PrPeoplePicker
        label={t('review.pr.reviewers')}
        noun="reviewer"
        participants={participants}
        selected={reviewers}
        onToggle={toggleIn(setReviewers)}
      />
      <PrPeoplePicker
        label={t('review.pr.assignees')}
        noun="assignee"
        participants={participants}
        selected={assignees}
        onToggle={toggleIn(setAssignees)}
      />

      <label className="pf-draft">
        <input type="checkbox" checked={draft} onChange={(e) => setDraft(e.target.checked)} />
        {t('review.pr.asDraft')}
      </label>
      <div className="pf-actions">
        <button className="cmt-btn" onClick={onCancel} {...keyNameTip(t('common.cancel'), ESC)}>
          {t('common.cancel')}
        </button>
        <button
          className="cmt-btn primary"
          disabled={!canSubmit}
          aria-disabled={!canSubmit}
          onClick={submit}
        >
          {busy ? t('review.pr.submitting') : draft ? t('review.pr.createDraft', h) : t('review.pr.submit', h)}
        </button>
      </div>
    </div>
  )
}
