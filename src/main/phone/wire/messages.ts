// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type {
  AgentEngine,
  AgentEvent,
  ChangeType,
  DiffLine,
  GateAnswer,
  HistoryItem,
  PermissionDecision,
  PermissionMode,
  PermissionRequest,
  PlanDecision,
  Project,
  SendReceipt,
  Session,
  ThinkingMode
} from '@shared/protocol'
import { fromUtf8, utf8 } from './bytes'

export const PROTO = 1
export const OLDEST_PROTO = 1
export const MIN_DESKTOP_VERSION = '0.13.0'

export type ByeReason = 'removed' | 'disabled' | 'replaced' | 'pair-closed' | 'code-used' | 'pair-denied'

export interface Hello {
  t: 'hello'
  proto: number
  app: string
  caps: string[]
  host?: { name: string }
  vapid?: string
  lang?: string
  workspaces?: PhoneWorkspace[]
}

export interface PhoneWorkspace {
  id: string
  name: string
  order: number
  projectIds: string[]
  waiting?: boolean
}

export interface Req {
  t: 'req'
  id: number
  call: string
  args: unknown[]
}

export type ErrCode =
  | 'unsupported'
  | 'bad-args'
  | 'not-paired'
  | 'code-wrong'
  | 'code-expired'
  | 'code-used'
  | 'pair-closed'
  | 'not-found'
  | 'failed'
  | 'desktop-only'
  | 'not-shared'
  | 'disconnected'
  | 'timeout'

export type Res = { t: 'res'; id: number; ok: unknown } | { t: 'res'; id: number; err: { code: ErrCode; message: string } }

export type Evt = { t: 'evt'; e: AgentEvent } | { t: 'evt'; batch: AgentEvent[] }

export interface Resync {
  t: 'resync'
  sessionId?: string
}

export interface Bye {
  t: 'bye'
  reason: ByeReason
}

export interface Paired {
  t: 'paired'
  deviceId: string
}

export interface Closed {
  t: 'closed'
  sessionId: string
  reason: 'not-shared'
}

export type Message = Hello | Req | Res | Evt | Resync | Bye | Paired | Closed

export type PhoneSession = Session & {
  statusAt?: number
  turnStartedAt?: number | undefined
  mode?: PermissionMode
  labels?: SessionLabels
  need?: SessionNeed
}

export type SessionNeed = 'command' | 'edit' | 'plan' | 'question' | 'message' | 'mcpInput' | 'startSession' | 'schedule'

export interface SessionLabels {
  model?: string
  effort?: string
  mode?: string
}

export interface ModelChoice {
  id: string
  label: string
  older?: boolean
  noEffort?: boolean
}

export interface EffortChoice {
  id: ThinkingMode
  label: string
  line: string
}

export interface ModeChoice {
  id: PermissionMode
  label: string
  line?: string
  phoneMay: boolean
}

export interface SessionChoices {
  model: string
  effort?: ThinkingMode
  mode: PermissionMode
  models: ModelChoice[]
  efforts: EffortChoice[]
  modes: ModeChoice[]
}

export type SessionChoice = { model: string } | { effort: ThinkingMode } | { mode: PermissionMode }

export interface DecidedCard {
  request: PermissionRequest
  answer: GateAnswer
  at: number
}

export interface HistoryReply {
  items: HistoryItem[]
  more: boolean
  decided: DecidedCard[]
  sent: string[]
  missing?: 'gone'
}

export type PhoneDecision = Extract<PermissionDecision, 'allow-once' | 'allow-turn' | 'allow-session' | 'deny'>
export const PHONE_DECISIONS: readonly PhoneDecision[] = ['allow-once', 'allow-turn', 'allow-session', 'deny']

export interface PushSubscriptionData {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export interface ChangedFile {
  path: string
  changeType: ChangeType
  oldPath?: string
  additions: number
  deletions: number
  binary?: boolean
}

export interface FileDiff extends ChangedFile {
  hunks: DiffLine[]
  truncated?: boolean
}

export const FILE_MAX_BYTES = 1024 * 1024
export const FILE_MAX_LINES = 5_000

export const isRelativePath = (p: unknown): p is string =>
  typeof p === 'string' &&
  p.length > 0 &&
  p.length <= 1024 &&
  !p.startsWith('/') &&
  !/^[A-Za-z]:|[\\\0]/.test(p) &&
  !p.split('/').includes('..')

export type SessionFile = { kind: 'text'; text: string; lines: number } | { kind: 'binary' | 'too-big' | 'missing' }

export interface EngineChoice {
  engine: AgentEngine
  signedIn: boolean
  model: string
  mode: PermissionMode
  choices?: SessionChoices
}

export interface NewSessionSetup {
  engine: AgentEngine
  engines: EngineChoice[]
}

export const PHOTOS_CAP = 'photos'
export const PHOTOS_MAX = 5
export const PHOTO_MAX_CHARS = 2_000_000
export const PHOTO_MAX_SIDE = 2_000

export interface PhoneCalls {
  listProjects: { args: []; result: Project[] }
  listSessions: { args: []; result: PhoneSession[] }
  listRunning: { args: []; result: string[] }
  history: { args: [sessionId: string, opts: { before?: string; limit: number }]; result: HistoryReply }
  sendPrompt: {
    args: [sessionId: string, prompt: string, params: { clientMsgId: string; steer?: boolean; photos?: string[] }]
    result: SendReceipt
  }
  interrupt: { args: [sessionId: string]; result: void }
  answerPermission: { args: [requestId: string, decision: PhoneDecision]; result: void }
  answerPlanDecision: { args: [requestId: string, decision: PlanDecision]; result: void }
  answerQuestion: { args: [requestId: string, answers: string[][] | null, sessionId: string]; result: void }
  setQueuePaused: { args: [sessionId: string, paused: boolean]; result: void }
  subscribe: { args: [sessionId: string]; result: void }
  unsubscribe: { args: [sessionId: string]; result: void }
  pair: { args: [code: string, deviceName: string]; result: { verify: string } }
  forget: { args: []; result: void }
  setPush: { args: [subscription: PushSubscriptionData | null]; result: void }
  setAlerts: { args: [mode: 'full' | 'plain']; result: void }
  sessionChanges: { args: [sessionId: string]; result: ChangedFile[] }
  fileDiff: { args: [sessionId: string, path: string]; result: FileDiff }
  readSessionFile: { args: [sessionId: string, path: string]; result: SessionFile }
  newSessionSetup: { args: [projectId: string]; result: NewSessionSetup }
  startSession: {
    args: [
      projectId: string,
      engine: AgentEngine,
      prompt: string,
      params: { clientMsgId: string; model?: string; effort?: ThinkingMode; mode?: PermissionMode }
    ]
    result: { sessionId: string }
  }
  searchSessions: { args: [query: string]; result: PhoneSession[] }
  sessionChoices: { args: [sessionId: string]; result: SessionChoices }
  setSessionChoice: { args: [sessionId: string, choice: SessionChoice]; result: { appliesNextTurn?: boolean } }
}

export type CallName = keyof PhoneCalls
export const CALLS: readonly CallName[] = [
  'listProjects',
  'listSessions',
  'listRunning',
  'history',
  'sendPrompt',
  'interrupt',
  'answerPermission',
  'answerPlanDecision',
  'answerQuestion',
  'setQueuePaused',
  'subscribe',
  'unsubscribe',
  'pair',
  'forget',
  'setPush',
  'setAlerts',
  'sessionChanges',
  'fileDiff',
  'readSessionFile',
  'newSessionSetup',
  'startSession',
  'searchSessions',
  'sessionChoices',
  'setSessionChoice'
]

export const encodeMessage = (m: Message): Uint8Array => utf8(JSON.stringify(m))

export function decodeMessage(b: Uint8Array): Message | null {
  const v = JSON.parse(fromUtf8(b)) as Record<string, unknown>
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('message is not an object')
  switch (v.t) {
    case 'hello':
      if (typeof v.proto !== 'number' || typeof v.app !== 'string' || !isStrings(v.caps)) throw new Error('bad hello')
      if (v.lang !== undefined && !isLang(v.lang)) delete v.lang
      if (v.workspaces !== undefined) {
        if (Array.isArray(v.workspaces)) v.workspaces = v.workspaces.filter(isWorkspace)
        else delete v.workspaces
      }
      return v as unknown as Hello
    case 'req':
      if (typeof v.id !== 'number' || typeof v.call !== 'string' || !Array.isArray(v.args)) throw new Error('bad req')
      return v as unknown as Req
    case 'res':
      if (typeof v.id !== 'number' || (!('ok' in v) && !isErr(v.err))) throw new Error('bad res')
      return v as unknown as Res
    case 'evt':
      if (!isEvent(v.e) && !(Array.isArray(v.batch) && v.batch.every(isEvent))) throw new Error('bad evt')
      return v as unknown as Evt
    case 'resync':
      return { t: 'resync', ...(typeof v.sessionId === 'string' ? { sessionId: v.sessionId } : {}) }
    case 'bye':
      if (typeof v.reason !== 'string') throw new Error('bad bye')
      return v as unknown as Bye
    case 'paired':
      if (typeof v.deviceId !== 'string') throw new Error('bad paired')
      return v as unknown as Paired
    case 'closed':
      if (typeof v.sessionId !== 'string' || typeof v.reason !== 'string') throw new Error('bad closed')
      return v as unknown as Closed
    default:
      return null
  }
}

export const isLang = (v: unknown): v is string => typeof v === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(v) && v.length <= 16

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string')
const isWorkspace = (v: unknown): v is PhoneWorkspace => {
  const w = v as Partial<PhoneWorkspace> | null
  return !!w && typeof w.id === 'string' && typeof w.name === 'string' && typeof w.order === 'number' && isStrings(w.projectIds) && (w.waiting === undefined || typeof w.waiting === 'boolean')
}
const isErr = (v: unknown): boolean =>
  !!v && typeof v === 'object' && typeof (v as { code?: unknown }).code === 'string'
const isEvent = (v: unknown): boolean => !!v && typeof v === 'object' && typeof (v as { type?: unknown }).type === 'string'
