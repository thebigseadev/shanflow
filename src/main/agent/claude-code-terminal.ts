// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { homedir } from 'os'
import { join } from 'path'
import { CLAUDE_INSTALL_FAILED as INSTALL_FAILED } from '@shared/protocol'

const MAC_INSTALL = 'curl -fsSL https://claude.ai/install.sh | bash'
const WIN_INSTALL = 'irm https://claude.ai/install.ps1 | iex'

export function signInCommand(claudeCode: string | undefined, platform: NodeJS.Platform = process.platform): { file: string; args: string[] } {
  return platform === 'win32' ? windowsCommand(claudeCode) : posixCommand(claudeCode)
}

function posixCommand(claudeCode: string | undefined): { file: string; args: string[] } {
  const lines = ['set -o pipefail']
  if (claudeCode === undefined) {
    lines.push(`echo '$ ${MAC_INSTALL}'`, MAC_INSTALL, `[ -x "$1" ] || exit ${INSTALL_FAILED}`, 'echo')
  }
  lines.push(`echo '$ claude auth login'`, 'exec "$1" auth login')
  return { file: '/bin/bash', args: ['-c', lines.join('\n'), 'bash', claudeCode ?? join(homedir(), '.local', 'bin', 'claude')] }
}

function windowsCommand(claudeCode: string | undefined): { file: string; args: string[] } {
  if (claudeCode?.toLowerCase().endsWith('.exe')) return { file: claudeCode, args: ['auth', 'login'] }
  const quoted = claudeCode === undefined ? '"$env:USERPROFILE\\.local\\bin\\claude.exe"' : `'${claudeCode.replace(/'/g, "''")}'`
  const lines = [`$c = ${quoted}`]
  if (claudeCode === undefined) {
    lines.push(`Write-Host '> ${WIN_INSTALL}'`, WIN_INSTALL, `if (-not (Test-Path $c)) { exit ${INSTALL_FAILED} }`, 'Write-Host')
  }
  lines.push(`Write-Host '> claude auth login'`, '& $c auth login', 'exit $LASTEXITCODE')
  return { file: 'powershell.exe', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', lines.join('; ')] }
}

export function signInEndLine(end: { code: number | null; closed: boolean }, installing: boolean, installed: boolean): string | undefined {
  if (!end.closed && end.code === 0) return undefined
  const step = endStep(end, installing, installed)
  return end.closed ? `sign-in terminal closed during the ${step} step` : `sign-in terminal ended in the ${step} step, exit ${end.code}`
}

export const endStep = (end: { code: number | null }, installing: boolean, installed: boolean): 'install' | 'sign-in' =>
  end.code === INSTALL_FAILED || (installing && !installed) ? 'install' : 'sign-in'
