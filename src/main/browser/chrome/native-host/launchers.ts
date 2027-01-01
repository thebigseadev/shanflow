// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { basename, join } from 'node:path'
import { channelPath, helloFile, hostDir } from './paths'

export interface LauncherFile {
  readonly path: string
  readonly text: string
  readonly mode?: number
}

export interface Launcher {
  readonly entry: string
  readonly files: readonly LauncherFile[]
}

const shQuote = (s: string): string => `'${s.replaceAll("'", "'\\''")}'`
const psQuote = (s: string): string => `'${s.replaceAll("'", "''")}'`

export function launcherPaths(userData: string): string[] {
  return ['host.sh', 'host.bat', 'host.ps1'].map((name) => join(hostDir(userData), name))
}

export function launcherFor(userData: string, platform: NodeJS.Platform): Launcher {
  return platform === 'win32' ? windowsLauncher(userData) : macLauncher(userData)
}

function macLauncher(userData: string): Launcher {
  const entry = join(hostDir(userData), 'host.sh')
  const text = `#!/bin/sh\nexec /usr/bin/nc -U ${shQuote(channelPath(userData, 'darwin'))}\n`
  return { entry, files: [{ path: entry, text, mode: 0o700 }] }
}

function windowsLauncher(userData: string): Launcher {
  const dir = hostDir(userData)
  const entry = join(dir, 'host.bat')
  const pipeName = channelPath(userData, 'win32').replace(/^\\\\\.\\pipe\\/, '')
  const bat = [
    '@echo off',
    `if exist \\\\?\\pipe\\* if not exist \\\\?\\pipe\\${pipeName} exit /b`,
    'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0host.ps1"',
    ''
  ].join('\r\n')
  const ps1 = [
    "$ErrorActionPreference = 'Stop'",
    `$pipe = New-Object System.IO.Pipes.NamedPipeClientStream('.', ${psQuote(pipeName)}, [System.IO.Pipes.PipeDirection]::InOut, [System.IO.Pipes.PipeOptions]::Asynchronous)`,
    '$pipe.Connect(3000)',
    '$owner = $pipe.GetAccessControl().GetOwner([System.Security.Principal.SecurityIdentifier]).Value',
    "if ($owner -ne [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value -and $owner -ne 'S-1-5-32-544') { exit 1 }",
    `$hello = [System.IO.File]::ReadAllBytes((Join-Path $PSScriptRoot ${psQuote(basename(helloFile(userData)))}))`,
    '$pipe.Write($hello, 0, $hello.Length)',
    '$pipe.Flush()',
    '$up = [Console]::OpenStandardInput().CopyToAsync($pipe)',
    '$down = $pipe.CopyToAsync([Console]::OpenStandardOutput())',
    '[void][System.Threading.Tasks.Task]::WaitAny([System.Threading.Tasks.Task[]]@($up, $down))',
    '$pipe.Dispose()',
    ''
  ].join('\r\n')
  return { entry, files: [{ path: entry, text: bat }, { path: join(dir, 'host.ps1'), text: ps1 }] }
}
