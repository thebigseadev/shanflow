// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { asProjectId, type BrowserMarksAct, type ToolAct } from '@shared/protocol'
import { docAtRef } from '../components/lib/docAtRef'
import { filesProjectOf, filesRoot } from './files-root'
import { trace } from '../components/lib/trace'
import type { StoreGet, StoreSet } from './slices/kit'
import { ensureSubAgentRuns } from './slices/subagent-runs'
import { showProjectChange } from './project-change'
import { sessionEngineOf } from './context-window'
import { deriveTaskView, redirectPrefill } from '../tasks/task-view'

const log = trace('store')

export function browserMarksFromWindow(get: StoreGet, act: BrowserMarksAct): void {
  get().receivePageNotes(act)
}

export async function redirectFromWindow(set: StoreSet, get: StoreGet, sessionId: string, taskId: string): Promise<void> {
  await ensureSubAgentRuns(set, get, sessionId)
  const s = get()
  const tasks = s.tasks[sessionId]
  const data = { thread: s.threads[sessionId] ?? [], runs: s.subAgentRuns[sessionId] ?? {}, meta: {}, tasks }
  const view = deriveTaskView(data, [taskId])
  const task = view?.liveTask ?? tasks?.[taskId] ?? { taskId }
  s.requestRestore(redirectPrefill(sessionEngineOf(s, sessionId), view?.subject ?? 'delegated', task))
}

async function changesFromWindow(get: StoreGet, act: Extract<ToolAct, { kind: 'place-changes' }>): Promise<void> {
  const s = get()
  if (act.file) {
    s.rememberPlacement('changes', act.placement)
    s.hideChanges()
    await get().openReview({ file: act.file })
  } else s.showChanges(act.placement)
  get().takeCommitCarry(act.sessionId, act.carry)
}

async function fileFromWindow(get: StoreGet, act: Extract<ToolAct, { kind: 'open-file' }>): Promise<void> {
  const found = act.ref ? await docAtRef({ ...act, ref: act.ref }) : null
  if (found) get().glanceInline(found.label, found.doc, act.line)
  else get().browseFile(act.path, act.line)
}

type ScopedAct = Extract<ToolAct, { sessionId: string }>

async function showScope(get: StoreGet, act: ScopedAct): Promise<void> {
  if (act.kind === 'place-files' && filesRoot(get(), filesProjectOf(get())) === act.root) return
  if (get().activeId !== act.sessionId) await get().openSession(act.sessionId)
}

type ViewerAct = Extract<ToolAct, { kind: 'place-files' | 'place-changes' | 'open-file' | 'open-change' | 'code-review' }>

function runViewerAct(get: StoreGet, act: ViewerAct): Promise<unknown> | void {
  switch (act.kind) {
    case 'place-files':
      return get().placeFiles(act.placement, act.file)
    case 'place-changes':
      return changesFromWindow(get, act)
    case 'open-file':
      return fileFromWindow(get, act)
    case 'open-change':
      return get().openReview({ file: act.file, change: act.change })
    case 'code-review':
      return get().sendComposed({ sessionId: act.sessionId, text: act.text })
  }
}

export async function runToolAct(set: StoreSet, get: StoreGet, act: ToolAct): Promise<void> {
  log('toolWindows.act', { kind: act.kind })
  if (act.kind === 'open-settings') {
    get().selectProject(asProjectId(act.projectId))
    return get().openSettings(act.section)
  }
  if (act.kind === 'file-commit') return get().showFileCommit(act.path, act.commit)
  if (act.kind === 'browse-file') return get().openFileInBrowser(act.path)
  if (act.kind === 'project-change') return showProjectChange(get, act.projectId, act.change)
  await showScope(get, act)
  switch (act.kind) {
    case 'quote':
      return get().quoteToComposer(act.text)
    case 'aside':
      return get().seedAsideAttach(act.text)
    case 'edit-run':
      return get().openSmartRun(act.runId)
    case 'stop-turn':
      return get().interrupt(act.sessionId)
    case 'browser-marks':
      return browserMarksFromWindow(get, act)
    case 'redirect':
      return redirectFromWindow(set, get, act.sessionId, act.taskId)
    case 'tasks-open':
      return get().showAgentStack(act.stack)
    case 'open-session':
      return
    default:
      await runViewerAct(get, act)
  }
}
