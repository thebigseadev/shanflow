// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { RequestsHome, SignedOutHost } from '@shared/protocol'

const ASK_AGAIN_MS = 15_000
const USUAL_DEFAULTS = ['main', 'master']

export interface BranchUnreadDeps {
  home(cwd: string): Promise<RequestsHome | null>
  signedOut(home: RequestsHome): Promise<boolean>
  git(cwd: string, args: string[]): Promise<string | null>
  now?: () => number
}

export class BranchUnread {
  private readonly asked = new Map<string, { branch: string; at: number; answer: Promise<SignedOutHost | null> }>()

  public constructor(private readonly deps: BranchUnreadDeps) {}

  public of(cwd: string, branch: string): Promise<SignedOutHost | null> {
    const now = (this.deps.now ?? Date.now)()
    const last = this.asked.get(cwd)
    if (last?.branch === branch && now - last.at < ASK_AGAIN_MS) return last.answer
    const answer = this.ask(cwd, branch)
    this.asked.set(cwd, { branch, at: now, answer })
    return answer
  }

  private async ask(cwd: string, branch: string): Promise<SignedOutHost | null> {
    const { home: homeOf, signedOut, git } = this.deps
    const home = await homeOf(cwd)
    if (!home || !(await git(cwd, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`]))) return null
    const head = await git(cwd, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])
    if (head ? head === `origin/${branch}` : USUAL_DEFAULTS.includes(branch)) return null
    return (await signedOut(home)) ? { host: home.host, hostname: new URL(home.url).host } : null
  }
}
