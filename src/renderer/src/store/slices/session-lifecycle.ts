// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ConversationTag } from '@shared/conversation-ref'
import type {
  AgentEngine,
  IsolationSetup,
  OptionOverrides,
  GroupId,
  ProjectId,
  ProjectWorktree,
  PromptFile,
  PromptImage,
  Session,
  SessionSetup
} from '@shared/protocol'
import { isUntitled, placeholderTitle } from '@shared/session-title'
import { NEW_OPTS, newViewOptions } from '@shared/options'
import type { ComposerDoc, HeldFile } from '../types'
import { trace } from '../../components/lib/trace'
import type { StoreGet, StoreSet } from './kit'
import { seedSendTrust } from './messaging'
import { keptSessions } from '../kept-sessions'
import { forgetSessions } from '../forget-sessions'
import { sessionStatus } from '../session-status'
import { sessionsForProject, shownTopIds } from '../session-sort'
import { usage } from '../../usage'
import { PLAYGROUND_ID } from '../playground'
import { getT } from '../../i18n'

const api = window.api
const log = trace('store')

interface StartSessionArgs {
  projectId: ProjectId
  prompt: string
  opts:
    | {
        isolation?: IsolationSetup | undefined
        images?: PromptImage[] | undefined
        files?: PromptFile[] | undefined
        held?: HeldFile[] | undefined
        doc?: ComposerDoc | undefined
        engine?: AgentEngine | undefined
        conversations?: ConversationTag[] | undefined
      }
    | undefined
}

function placeOf(get: StoreGet, projectId: ProjectId): { isolation?: IsolationSetup; groupId?: GroupId } {
  const { newPlace: place, worktrees } = get()
  if (place?.projectId !== projectId) return {}
  if (place.kind === 'group') return { groupId: place.groupId }
  const wt = worktrees[projectId]?.find((w) => w.path === place.path)
  return wt ? { isolation: { adoptPath: wt.path, name: wt.name, branch: wt.branch, base: '', createBranch: false } } : {}
}

let starting = false

export const startInFlight = (): boolean => starting

export async function startSessionImpl(set: StoreSet, get: StoreGet, args: StartSessionArgs): Promise<void> {
  if (starting) return
  starting = true
  try {
    await startOnce(set, get, args)
  } finally {
    starting = false
  }
}

function giveBack(set: StoreSet, get: StoreGet, args: StartSessionArgs): void {
  const doc = args.opts?.doc
  if (!doc) return
  if (get().view === 'new') set({ pendingRestore: { doc, focus: true } })
  else get().restoreDoc('new', doc)
}

interface Created {
  session: Session
  projectId: ProjectId
  mcpOff: string[] | undefined
}

async function create(get: StoreGet, args: StartSessionArgs): Promise<Created | null> {
  const { images, files, held, engine } = args.opts ?? {}
  const projectId = args.projectId === PLAYGROUND_ID ? await playgroundProject(get) : args.projectId
  if (!projectId) return null
  const { groupId, isolation = args.opts?.isolation } = placeOf(get, projectId)
  log('startSession', { projectId, engine, isolated: !!isolation, images: images?.length ?? 0, files: files?.length ?? 0, held: held?.length ?? 0 })
  const { setup, mcpOff } = newViewSetup(get, projectId, engine)
  const listed = get().worktrees[projectId]
  try {
    let session = await api.createSession(projectId, undefined, isolation, setup)
    if (groupId && (await api.assignSessionToGroup(session.id, groupId)).ok) session = { ...session, groupId }
    newWorktreeOnTop(get, projectId, listed, session)
    return { session, projectId, mcpOff }
  } catch (err) {
    log.error('startSession.err', { projectId, err: readable(err) })
    get().flashHint(startFailed(readable(err)), 6000)
    return null
  }
}

async function startOnce(set: StoreSet, get: StoreGet, args: StartSessionArgs): Promise<void> {
  const { prompt, opts } = args
  const { images, files, held, doc, conversations } = opts ?? {}
  const created = await create(get, args)
  if (!created) return giveBack(set, get, args)
  const { session, projectId, mcpOff } = created
  log('startSession.ok', { sid: session.id, projectId, mcpOff: mcpOff?.length })
  if (mcpOff) await api.setSessionMcpDisabled(session.id, mcpOff)
  set((s) => ({
    newDirs: [],
    newCaps: null,
    newOpts: NEW_OPTS,
    newPlace: null,
    firstRun: false,
    playgroundPicked: false,
    ...(mcpOff ? { mcpDisabled: { ...s.mcpDisabled, [session.id]: mcpOff } } : {}),
    sessions: [session, ...s.sessions.filter((x) => x.id !== session.id)],
    activeId: session.id,
    view: 'session',
    selectedProjectId: projectId,
    expanded: { ...s.expanded, [projectId]: true },
    threads: { ...s.threads, [session.id]: [] },
    historyState: { ...s.historyState, [session.id]: 'loaded' },
    agentStack: [],
    focusedPeerId: null
  }))
  const staged = await stageHeld(session.id, held ?? [])
  const all = [...(files ?? []), ...staged]
  await get().sendComposed({
    sessionId: session.id,
    text: prompt,
    images,
    files: all.length ? all : undefined,
    doc: doc && withStaged(doc, staged),
    conversations
  })
  api.gitBranch(session.id).then((b) =>
    set((s) => ({ branches: { ...s.branches, [session.id]: b } }))
  )
}

async function playgroundProject(get: StoreGet): Promise<ProjectId | null> {
  try {
    return (await get().ensurePlayground()).id
  } catch (err) {
    log.error('ensurePlayground.err', { err: readable(err) })
    get().flashHint(readable(err), 6000)
    return null
  }
}

function newWorktreeOnTop(get: StoreGet, projectId: ProjectId, listed: readonly ProjectWorktree[] | undefined, session: Session): void {
  const path = session.worktree?.path
  if (path && !listed?.some((w) => w.path === path)) get().putOnTop(projectId, path)
}

function newViewSetup(get: StoreGet, projectId: string, engine: AgentEngine | undefined): { setup: SessionSetup | undefined; mcpOff: string[] | undefined } {
  const dirs: SessionSetup | undefined = get().newDirs.length ? { extraDirs: get().newDirs } : undefined
  const options = newViewOptions(engine ?? 'claude', get().newOpts)
  if (engine && engine !== 'claude') return { setup: { engine, ...dirs, options }, mcpOff: undefined }
  const picks = get().newCaps
  const caps = picks?.projectId === projectId ? picks : undefined
  return { setup: { ...dirs, options: caps?.skills ? { ...options, skills: caps.skills } : options }, mcpOff: caps?.mcpOff.length ? caps.mcpOff : undefined }
}

async function stageHeld(sid: string, held: HeldFile[]): Promise<PromptFile[]> {
  const out: PromptFile[] = []
  for (const h of held) {
    try {
      out.push(await api.stageAttachment(sid, h.name, h.mediaType, h.data))
    } catch {
      log.warn('stage-held-fail', { sid, name: h.name })
    }
  }
  return out
}

function withStaged(doc: ComposerDoc, staged: PromptFile[]): ComposerDoc {
  const byName = new Map(staged.map((f) => [f.name, f]))
  const blocks = doc.blocks.map((b) => {
    const file = b.media?.held && byName.get(b.media.held.name)
    return file && b.media ? { ...b, media: { ...b.media, file, held: undefined } } : b
  })
  return { ...doc, blocks }
}

export function warmNewSessionImpl(projectId: string, picks: OptionOverrides): void {
  api.warmNewSession(projectId, newViewOptions('claude', picks)).catch(() => {})
}

export function adoptTitleFromPromptImpl(set: StoreSet, id: string, text: string): void {
  set((s) => ({
    sessions: s.sessions.map((x) =>
      x.id === id && isUntitled(x.title) ? { ...x, title: placeholderTitle(text) } : x
    )
  }))
}

export async function refreshSessionsImpl(set: StoreSet, get: StoreGet): Promise<void> {
  const before = get().sessions.map((x) => x.id)
  const fresh = await api.listSessions()
  const listed = new Set(fresh.map((x) => x.id))
  forgetSessions(set, get, new Set(before.filter((id) => !listed.has(id))))
  set((s) => {
    const sessions = keptSessions(s.sessions, fresh)
    const sendTrust = seedSendTrust(s.sendTrust, fresh)
    return sessions === s.sessions && sendTrust === s.sendTrust ? s : { sessions, sendTrust }
  })
  get().applyPresence(await api.listRunning())
}

export function startFailed(message: string): string {
  const why = message.replace(/^(fatal|error): /i, '').trim()
  return why
    ? getT()('chrome.session.startFailedWhy', { why: `${why[0]!.toUpperCase()}${why.slice(1)}` })
    : getT()('chrome.session.startFailed')
}

const readable = (err: unknown): string =>
  String(err instanceof Error ? err.message : err).replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

interface ForkAt {
  checkpointUuid?: string | undefined
  engine?: AgentEngine | undefined
}

async function forkAndOpen(set: StoreSet, get: StoreGet, id: string, at: ForkAt = {}): Promise<void> {
  if (get().forking) return
  const { checkpointUuid, engine } = at
  log('fork', { sid: id, at: checkpointUuid ?? 'end', engine })
  set({ forking: true })
  let session: Session
  try {
    session = await api.forkSession(id, checkpointUuid, engine)
  } catch (err) {
    log.error('fork.err', { sid: id, err: readable(err) })
    if (engine) get().flashHint(readable(err), 6000)
    else get().flashHint(getT()('chrome.session.forkFailed'), 4000)
    return
  } finally {
    set({ forking: false })
  }
  log('fork.ok', { sid: id, forkId: session.id })
  set((s) => ({ sessions: [session, ...s.sessions.filter((x) => x.id !== session.id)] }))
  forkBelowSource(get, id, session)
  await get().openSession(session.id)
}

function forkBelowSource(get: StoreGet, sourceId: string, fork: Session): void {
  const s = get()
  const project = s.projects.find((p) => p.id === fork.projectId)
  if (s.sessionSort !== 'none' || !project) return
  const top = shownTopIds(s, project, 'none')
  if (top.includes(sourceId)) return s.saveTopOrder(project.id, placedAfter(top, sourceId, fork.id))
  const all = sessionsForProject(s.sessions, project.id, 'none', project.sessionOrder).map((x) => x.id)
  s.reorderSessions(project.id, placedAfter(all, sourceId, fork.id))
}

function placedAfter<T extends string>(ids: T[], anchor: string, id: T): T[] {
  const rest = ids.filter((x) => x !== id)
  const at = rest.indexOf(anchor as T) + 1
  return at > 0 ? [...rest.slice(0, at), id, ...rest.slice(at)] : ids
}

const LIVE: ReadonlySet<string> = new Set(['running', 'awaiting-input', 'awaiting-permission'])

export async function forkActiveImpl(set: StoreSet, get: StoreGet, engine?: AgentEngine): Promise<void> {
  const id = get().activeId
  if (id) await forkBeforeImpl(set, get, { id, itemId: null }, engine)
}

export async function forkBeforeImpl(
  set: StoreSet,
  get: StoreGet,
  { id, itemId }: { id: string; itemId: string | null },
  engine?: AgentEngine
): Promise<void> {
  if (itemId === null) {
    if (LIVE.has(sessionStatus(get(), id) ?? '')) return get().flashHint(getT()('chrome.session.forkAfterTurn'), 3000)
    await forkAndOpen(set, get, id, { engine })
    return
  }
  const item = (get().threads[id] ?? []).find((it) => it.id === itemId)
  const checkpointUuid = item?.role === 'user' ? item.checkpointUuid : item?.role === 'assistant' ? item.compact?.checkpointUuid : undefined
  if (!checkpointUuid) return
  if (item?.role === 'assistant') usage.count('fork.made', { fork: 'compaction' })
  await forkAndOpen(set, get, id, { checkpointUuid, engine })
}
