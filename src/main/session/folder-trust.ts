// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { playgroundPath } from '@shared/playground'
import type { FolderTrustAsk, Project } from '@shared/protocol'
import { checkoutRoots, nativeRealpathOr } from '../platform/checkout-roots'
import { samePath } from '../platform/path-key'
import type { Ports } from '../ports'

interface AskedFolder {
  path: string
  root: string
}

type AddFolder = (path: string, trustedRoot?: string) => Promise<Project>
type OnYes = (add: AddFolder) => Promise<Project[]>

const rootOf = (path: string): string => checkoutRoots(path)[0]
const has = (roots: Iterable<string> | undefined, root: string): boolean => [...(roots ?? [])].some((r) => samePath(r, root))

const isPlayground = (path: string): boolean => samePath(path, nativeRealpathOr(playgroundPath(homedir(), process.platform)))

export type FolderTrustRules = Pick<FolderTrust, keyof FolderTrust>

export class FolderTrust {
  private readonly asked = new Map<string, OnYes>()
  private readonly newSessionRoots = new Set<string>()

  public constructor(private readonly ports: Pick<Ports, 'agent' | 'projectStore' | 'sessionStore'>) {}

  public knownRoot(path: string): string | undefined {
    if (isPlayground(path)) return path
    const root = rootOf(path)
    const known = this.ports.projectStore.listProjects().some((p) => p.trustedRoot && samePath(p.trustedRoot, root))
    return known || this.ports.agent.trustedInClaudeCode?.(root) ? root : undefined
  }

  public knownOrAddedRoot(path: string): string | undefined {
    const root = rootOf(path)
    return this.knownRoot(path) ?? (this.ports.projectStore.listProjects().some((p) => has(p.addedRoots, root)) ? root : undefined)
  }

  public addToSession(projectId: string, dir: string, added: () => void): FolderTrustAsk | undefined {
    return this.askAdded(dir, (root) => {
      this.keepAdded(projectId, root)
      added()
    })
  }

  public addToNewSession(dir: string): FolderTrustAsk | undefined {
    return this.askAdded(dir, (root) => void this.newSessionRoots.add(root))
  }

  public hasYes(dirs: string[]): boolean {
    return dirs.every((dir) => this.addedYes(dir))
  }

  public startWith(projectId: string, dirs: string[]): void {
    if (!this.hasYes(dirs)) throw new Error('Rejected: an added folder is not trusted yet')
    for (const root of dirs.map((dir) => this.addedYes(dir)!)) {
      this.keepAdded(projectId, root)
      this.newSessionRoots.delete(root)
    }
  }

  public sessionTrusted(sessionId: string): boolean {
    const session = this.ports.sessionStore.getSession(sessionId)
    const project = session && this.ports.projectStore.getProject(session.projectId)
    return !project || !!project.trustedRoot
  }

  public async add(picked: string[], add: AddFolder): Promise<{ projects: Project[]; ask?: FolderTrustAsk }> {
    const projects: Project[] = []
    const folders: AskedFolder[] = []
    for (const path of picked.map(nativeRealpathOr)) {
      if (this.ports.projectStore.findProjectByPath(path) || this.knownOrAddedRoot(path)) projects.push(await add(path))
      else folders.push({ path, root: rootOf(path) })
    }
    return folders.length ? { projects, ask: this.hold(folders) } : { projects }
  }

  public async ask(projectId: string): Promise<FolderTrustAsk | null> {
    const project = this.ports.projectStore.getProject(projectId)
    if (!project || project.trustedRoot) return null
    const known = this.knownRoot(project.path)
    if (!known) return { ...this.hold([{ path: project.path, root: rootOf(project.path) }]), older: true }
    this.trustListed(project.path, known)
    return null
  }

  public async answer(askId: string, trust: boolean, add: AddFolder): Promise<Project[]> {
    const onYes = this.asked.get(askId)
    this.asked.delete(askId)
    return trust && onYes ? onYes(add) : []
  }

  private addedYes(dir: string): string | undefined {
    const path = nativeRealpathOr(dir)
    const root = rootOf(path)
    return this.knownOrAddedRoot(path) ?? (has(this.newSessionRoots, root) ? root : undefined)
  }

  private askAdded(dir: string, onYes: (root: string) => void): FolderTrustAsk | undefined {
    const known = this.addedYes(dir)
    if (known) return void onYes(known)
    const path = nativeRealpathOr(dir)
    const root = rootOf(path)
    return this.hold([{ path, root }], async () => (onYes(root), []))
  }

  private keepAdded(projectId: string, root: string): void {
    const project = this.ports.projectStore.getProject(projectId)
    if (project && !has(project.addedRoots, root)) this.ports.projectStore.upsertProject({ ...project, addedRoots: [...(project.addedRoots ?? []), root] })
  }

  private async listAll(folders: AskedFolder[], add: AddFolder): Promise<Project[]> {
    const projects: Project[] = []
    for (const { path, root } of folders) projects.push(this.trustListed(path, root) ?? (await add(path, root)))
    return projects
  }

  private hold(folders: AskedFolder[], onYes: OnYes = (add) => this.listAll(folders, add)): FolderTrustAsk {
    const id = randomUUID()
    this.asked.set(id, onYes)
    return { id, roots: [...new Set(folders.map((f) => f.root))] }
  }

  private trustListed(path: string, trustedRoot: string): Project | undefined {
    const listed = this.ports.projectStore.findProjectByPath(path)
    if (!listed) return undefined
    const project = { ...listed, trustedRoot }
    this.ports.projectStore.upsertProject(project)
    return project
  }
}
