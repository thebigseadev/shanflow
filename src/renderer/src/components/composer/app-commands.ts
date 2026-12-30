// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ENGINES, ENGINE_IDS, enginesWith } from '@shared/engines'
import type { AgentEngine, ModelId, SlashCommand, SupportedModel, ThinkingMode } from '@shared/protocol'
import { useStore } from '../../store'
import { getT } from '../../i18n'
import type { DocSeg, SettingsTab } from '../../store/types'
import { runCommand } from '../../shortcuts/router'
import { openPlanBox } from '../sidebar/EngineUsageBox'
import { listedModel } from '../lib/model-label'
import { THEMES } from '../settings/options'
import { copyMarkdown } from '../thread/prose/richCopy'
import { assistantText } from '../thread/blocks'
import { changesShownAt } from '../../store/slices/changes-place'
import { activeRemoteOffered } from '../../store/remote-status'
import { availableRungs } from './effort-rungs'
import { CLI_SCREEN_COMMANDS, described, type AppCommandRow } from './cli-screen-commands'
import { fastOffered, toggleFast } from './fast-mode'
import { engineModels, optionPatch, pillModel, upSwitchBurns } from './engine-models'
import { rankByRelevance } from './mention'
import type { SlashRow } from './MenuPopover'
import { applyOption } from './useOptionCascade'
import { isWorkflowTool } from '../../tasks/task-kind'

type AppState = ReturnType<typeof useStore.getState>

export interface AppCommandCtx {
  s: AppState
  engine: AgentEngine
  sessionId: string | null
}

export interface AppCommand {
  name: string
  aliases?: string[]
  description: string
  argumentHint?: string
  example?: string
  engines: readonly AgentEngine[]
  newView: boolean
  when?: (s: AppState) => boolean
  run?: (ctx: AppCommandCtx, arg: string) => void
  argToEngine?: readonly AgentEngine[]
}

const ALL: readonly AgentEngine[] = ENGINE_IDS
const CLAUDE: readonly AgentEngine[] = ['claude']
const PLANS: readonly AgentEngine[] = enginesWith((c) => c.modes.includes('plan'))
const EFFORTS: readonly AgentEngine[] = enginesWith((c) => c.efforts.length > 0)
const MCP: readonly AgentEngine[] = enginesWith((c) => c.mcp !== 'none')
const REMOTE: readonly AgentEngine[] = enginesWith((c) => c.remote !== false)

const command = (id: string) => (): void => void runCommand(id)
const settings = (tab: SettingsTab) => ({ s }: AppCommandCtx): void => s.openSettings(tab)

export function resolveModel(arg: string, models: SupportedModel[], engine: AgentEngine): ModelId | undefined {
  const a = arg.toLowerCase()
  return engineModels(models, engine).find((m) =>
    [m.value, m.displayName, m.value.slice(ENGINES[engine].prefix.length)].some((n) => n.toLowerCase() === a)
  )?.value
}

export function resolveEffort(arg: string, levels: string[] | undefined, engine: AgentEngine): ThinkingMode | undefined {
  const a = arg.toLowerCase() === 'xhigh' ? 'extra' : arg.toLowerCase()
  return availableRungs(levels, engine).find((r) => r.value === a || r.label.toLowerCase() === a)?.value
}

function setModel({ s, engine }: AppCommandCtx, arg: string): void {
  const to = resolveModel(arg, s.supportedModels, engine)
  const from = listedModel(pillModel(s), s.supportedModels)
  const tokens = s.activeId ? (s.usage[s.activeId]?.contextTokens ?? 0) : 0
  if (!to || upSwitchBurns(engine, from, to, tokens)) return void runCommand('model')
  applyOption(s, optionPatch(s, 'model', to))
}

function setEffort({ s, engine }: AppCommandCtx, arg: string): void {
  const model = listedModel(pillModel(s), s.supportedModels)
  const to = resolveEffort(arg, s.supportedModels.find((m) => m.value === model)?.supportedEffortLevels, engine)
  if (!to) return void runCommand('effort')
  applyOption(s, optionPatch(s, 'thinking', to))
}

function togglePlan({ s, sessionId }: AppCommandCtx, arg: string): void {
  if (s.sessions.find((x) => x.id === sessionId)?.readOnly === 'review') return
  const plan = s.effectiveOptions(sessionId).permissionMode === 'plan'
  applyOption(s, { permissionMode: plan && !arg ? 'default' : 'plan' })
}

function showUsage({ s, engine }: AppCommandCtx): void {
  if (!s.sidebarOpen || !openPlanBox(engine)) runCommand('insights')
}

function rename({ s, sessionId }: AppCommandCtx, arg: string): void {
  if (arg) void s.renameSession(sessionId!, arg)
  else runCommand('rename')
}

function pickStyle({ s, sessionId }: AppCommandCtx, arg: string): void {
  if (!sessionId) return s.openSettings('claude')
  if (!arg) return s.requestComposer('style')
  void s.listOutputStyles(sessionId).then((styles) => {
    const hit = styles.find((n) => n.toLowerCase() === arg.toLowerCase())
    const now = useStore.getState()
    if (hit) now.setSessionOption(sessionId, { outputStyle: hit })
    else if (now.activeId === sessionId) now.requestComposer('style')
  })
}

const toggleFastMode = ({ s }: AppCommandCtx): void => (fastOffered(s) ? toggleFast(s) : void runCommand('model'))

const openSkills = ({ s, engine, sessionId }: AppCommandCtx): void =>
  s.openSettings(engine === 'claude' && sessionId ? 'skillsproj' : 'skillsapp', engine, s.sessions.find((x) => x.id === sessionId)?.projectId)

export function currentWorkflow(s: AppState, sessionId: string): string | undefined {
  const cards = (s.threads[sessionId] ?? []).flatMap((it) => (it.role === 'action' && isWorkflowTool(it.card.tool) ? [it.card.id] : []))
  const live = Object.values(s.tasks[sessionId] ?? {}).filter((t) => ['running', 'pending', 'paused'].includes(t.status))
  return cards.findLast((id) => live.some((t) => t.toolUseId === id)) ?? cards.at(-1)
}

export function openWorkflow(s: AppState, sessionId: string): void {
  const id = currentWorkflow(s, sessionId)
  if (id) s.openAgent(id)
  else s.focusBackgroundTasks()
}

export function openChanges(s: AppState): void {
  if (s.pressHeldTool('changes')) return
  if (s.sideHidden) s.showSide()
  if (!changesShownAt(s)) s.summonTool('changes')
}

const showChanges = ({ s }: AppCommandCtx): void => openChanges(s)

export function lastAnswer(s: AppState, sessionId: string): string {
  const items = s.threads[sessionId] ?? []
  const from = items.findLastIndex((it) => it.role === 'user' && !it.steer)
  return assistantText(items.slice(from + 1))
}

function copyLastAnswer({ s, sessionId }: AppCommandCtx): void {
  const text = lastAnswer(s, sessionId!)
  if (!text) return s.flashHint(getT()('composer.hint.noAnswer'), 2500)
  void copyMarkdown(text).then((ok) => ok && s.flashHint(getT()('composer.hint.answerCopied'), 2000))
}

function rewindLast({ s, sessionId }: AppCommandCtx): void {
  if (s.runMeta[sessionId!]) return s.flashHint(getT()('composer.hint.rewindAfterTurn'), 3000)
  const last = (s.threads[sessionId!] ?? []).findLast((it) => it.role === 'user' && !!it.checkpointUuid && !it.forgotten)
  if (!last) return s.flashHint(getT()('composer.hint.nothingToRewind'), 2500)
  s.askRewind(last.id)
}

function fork({ s, engine }: AppCommandCtx, arg: string): void {
  const to = ALL.find((e) => e === arg.toLowerCase())
  void s.forkActive(to && to !== engine ? to : undefined)
}

function setTheme({ s }: AppCommandCtx, arg: string): void {
  const pref = THEMES.find((t) => t.value === arg.toLowerCase())?.value
  if (pref) s.setThemePref(pref)
  else s.openSettings('general')
}

function sideChat({ s, sessionId }: AppCommandCtx, arg: string): void {
  if (arg) void s.startAside(sessionId!, arg)
  else s.openNewAside()
}

const ROWS: AppCommandRow[] = [
  { name: 'model', description: 'composer.cmd.model', argumentHint: '[name]', example: '/model sonnet', engines: ALL, newView: true, run: setModel },
  { name: 'effort', description: 'composer.cmd.effort', argumentHint: '[level]', example: '/effort high', engines: EFFORTS, newView: true, run: setEffort },
  { name: 'plan', description: 'composer.cmd.plan', engines: PLANS, newView: true, run: togglePlan },
  { name: 'fast', description: 'composer.cmd.fast', engines: ALL, newView: true, when: fastOffered, run: toggleFastMode },
  { name: 'output-style', description: 'composer.cmd.outputStyle', argumentHint: '[name]', engines: CLAUDE, newView: true, run: pickStyle },
  { name: 'permissions', aliases: ['allowed-tools'], description: 'composer.cmd.permissions', engines: ALL, newView: true, run: settings('projpermissions') },
  { name: 'mcp', description: 'composer.cmd.mcp', engines: MCP, newView: false, run: ({ s, sessionId }) => s.openMcp({ mode: 'roster', sessionId: sessionId! }) },
  { name: 'context', description: 'composer.cmd.context', engines: ALL, newView: false, run: ({ s }) => s.openContextPanel() },
  { name: 'usage', aliases: ['cost', 'stats'], description: 'composer.cmd.usage', engines: ALL, newView: true, run: showUsage },
  { name: 'status', description: 'composer.cmd.status', engines: ALL, newView: false, run: command('rail.details') },
  { name: 'config', aliases: ['settings'], description: 'composer.cmd.config', engines: ALL, newView: true, run: command('settings') },
  { name: 'rename', aliases: ['name'], description: 'composer.cmd.rename', argumentHint: '[title]', engines: ALL, newView: false, run: rename },
  { name: 'fork', aliases: ['branch'], description: 'composer.cmd.fork', argumentHint: '[claude|codex|antigravity]', example: '/fork codex', engines: ALL, newView: false, run: fork },
  { name: 'add-dir', description: 'composer.cmd.addDir', argumentHint: '[path]', engines: ALL, newView: false, run: ({ s, sessionId }, arg) => void s.addSessionDir(sessionId!, arg || undefined) },
  { name: 'rewind', aliases: ['undo', 'checkpoint'], description: 'composer.cmd.rewind', engines: ALL, newView: false, run: rewindLast },
  { name: 'export', description: 'composer.cmd.export', engines: ALL, newView: false, run: ({ s, sessionId }) => void s.exportSession(sessionId!) },
  { name: 'resume', aliases: ['continue'], description: 'composer.cmd.resume', engines: ALL, newView: true, run: ({ s }) => s.openHistory() },
  { name: 'skills', description: 'composer.cmd.skills', engines: ALL, newView: true, run: openSkills, argToEngine: ['antigravity'] },
  { name: 'agents', aliases: ['hooks'], description: 'composer.cmd.agents', engines: CLAUDE, newView: true, run: settings('hooksproj') },
  { name: 'memory', description: 'composer.cmd.memory', engines: ALL, newView: true, run: settings('projinstructions') },
  { name: 'diff', description: 'composer.cmd.diff', engines: ALL, newView: false, run: showChanges },
  { name: 'review', description: 'composer.cmd.review', engines: ALL, newView: false, run: ({ s }) => s.requestComposer('review') },
  { name: 'copy', description: 'composer.cmd.copy', engines: ALL, newView: false, run: copyLastAnswer },
  { name: 'plugin', aliases: ['plugins', 'marketplace'], description: 'composer.cmd.plugin', engines: ALL, newView: true, run: ({ s, engine, sessionId }) => s.openPlugins({ engine, ...(sessionId ? { sessionId } : {}) }) },
  { name: 'remote-control', aliases: ['rc'], description: 'composer.cmd.remoteControl', engines: REMOTE, newView: false, when: activeRemoteOffered, run: ({ s }) => s.openRemoteControl() },
  { name: 'tasks', aliases: ['bashes'], description: 'composer.cmd.tasks', engines: ALL, newView: false, run: ({ s }) => s.focusBackgroundTasks() },
  { name: 'workflows', description: 'composer.cmd.workflows', engines: CLAUDE, newView: false, run: ({ s, sessionId }) => openWorkflow(s, sessionId!) },
  { name: 'help', aliases: ['keybindings'], description: 'composer.cmd.help', engines: ALL, newView: true, run: command('shortcuts') },
  { name: 'theme', description: 'composer.cmd.theme', argumentHint: '[light|dark|system]', engines: ALL, newView: true, run: setTheme },
  { name: 'side', aliases: ['btw'], description: 'composer.cmd.side', argumentHint: '[question]', engines: ALL, newView: false, run: sideChat },
  { name: 'clear', description: 'composer.cmd.clear', engines: ALL, newView: false },
  { name: 'compact', description: 'composer.cmd.compact', engines: ALL, newView: false },
  { name: 'loop', description: 'composer.cmd.loop', example: '/loop 10m check CI on PR #482', engines: ALL, newView: false },
  { name: 'send-message', description: 'composer.cmd.sendMessage', engines: CLAUDE, newView: false },
]

export const APP_COMMANDS: AppCommand[] = [...ROWS.map(described), ...CLI_SCREEN_COMMANDS]

export function offeredAppCommands(engine: AgentEngine, inSession: boolean): AppCommand[] {
  return APP_COMMANDS.filter((c) => c.engines.includes(engine) && (inSession || c.newView))
}

export function findAppCommand(word: string, engine: AgentEngine, inSession: boolean): AppCommand | undefined {
  const w = word.toLowerCase()
  return offeredAppCommands(engine, inSession).find((c) => c.name === w || !!c.aliases?.includes(w))
}

const asSlash = ({ name, description, argumentHint, aliases }: AppCommand): SlashCommand => ({
  name,
  description,
  kind: 'command',
  ...(argumentHint ? { argumentHint } : {}),
  ...(aliases ? { aliases } : {})
})

export function withAppCommands(rows: SlashCommand[], engine: AgentEngine, inSession: boolean): SlashCommand[] {
  const offered = offeredAppCommands(engine, inSession)
  const owned = new Set(offered.flatMap((c) => [c.name, ...(c.aliases ?? [])]))
  const kept = rows.filter((r) => !owned.has(r.name) && !r.aliases?.some((a) => owned.has(a)))
  const shown = offered.filter((c) => c.when?.(useStore.getState()) ?? true)
  return [...shown.map(asSlash), ...kept].sort((a, b) => a.name.localeCompare(b.name))
}

export function slashRows(rows: SlashCommand[], engine: AgentEngine, inSession: boolean, q: string): Extract<SlashRow, { kind: 'command' }>[] {
  const offered = offeredAppCommands(engine, inSession)
  return rankByRelevance(withAppCommands(rows, engine, inSession), q, (c) => ({ name: c.name, aliases: c.aliases })).map(
    (c) => ({ ...c, kind: 'command', itemKind: c.kind, app: offered.find((a) => a.name === c.name) })
  )
}

function runApp(app: AppCommand, engine: AgentEngine, arg: string): void {
  const s = useStore.getState()
  app.run?.({ s, engine, sessionId: s.activeId }, arg)
}

export function runPicked(row: SlashRow, engine: AgentEngine, clear: () => void, complete?: boolean): boolean {
  const app = row.kind === 'command' ? row.app : undefined
  if (!app?.run || (complete && app.argumentHint)) return false
  clear()
  runApp(app, engine, '')
  return true
}

export function runTyped(
  typed: string,
  engine: AgentEngine,
  inSession: boolean,
  clear: (keep: boolean) => void
): AppCommand | undefined {
  const m = /^\/(\S+)(?:\s+([\s\S]*))?$/.exec(typed.trim())
  const app = m ? findAppCommand(m[1]!, engine, true) : undefined
  if (!app?.run) return undefined
  const arg = (m?.[2] ?? '').trim()
  if (arg && app.argToEngine?.includes(engine)) return undefined
  if (!inSession && app.name === 'add-dir' && engine === 'antigravity') return undefined
  if (!inSession && !app.newView) return app
  clear(!app.argumentHint && !!arg)
  runApp(app, engine, arg)
  return app
}

export function dropCommandWord(segs: DocSeg[]): DocSeg[] {
  const [first, ...rest] = segs
  if (first?.k !== 'text') return segs
  const text = first.text.replace(/^\s*\/\S+\s*/, '')
  return text ? [{ k: 'text', text }, ...rest] : rest
}
