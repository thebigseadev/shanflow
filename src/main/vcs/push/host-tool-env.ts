// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { homedir } from 'os'
import { resolveLoginShellEnv } from '../../boot/shell-env'
import { DIAG_TIMEOUT_MS, runTool, toolEnv } from './net-env'
import { cached } from './tool-cache'

const SIGN_IN_VARS = {
  gh: ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN', 'GH_CONFIG_DIR'],
  glab: ['GITLAB_TOKEN', 'GITLAB_ACCESS_TOKEN', 'OAUTH_TOKEN', 'GITLAB_HOST', 'GLAB_CONFIG_DIR']
} as const

export type HostTool = keyof typeof SIGN_IN_VARS

export async function hostToolEnv(tool: HostTool): Promise<NodeJS.ProcessEnv> {
  const env: NodeJS.ProcessEnv = { ...(await toolEnv()), NO_COLOR: '1' }
  const login = await resolveLoginShellEnv()
  const missing = SIGN_IN_VARS[tool].filter((name) => login[name] && !env[name])
  if (!missing.length) return env
  const signedIn = await cached(`${tool}-own-sign-in`, async () => (await runTool(tool, ['auth', 'status'], { cwd: homedir(), env, timeoutMs: DIAG_TIMEOUT_MS })).ok)
  return signedIn ? env : { ...env, ...Object.fromEntries(missing.map((name) => [name, login[name]])) }
}
