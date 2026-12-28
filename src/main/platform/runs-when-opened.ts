// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { stat } from 'fs/promises'
import { extname } from 'path'
import { canonicalPath } from '../allowed-root'

const RUN_EVERYWHERE = [
  '.app', '.command', '.tool', '.terminal', '.workflow', '.scpt', '.applescript', '.pkg', '.mpkg', '.prefpane',
  '.fileloc', '.inetloc', '.jar', '.desktop', '.appimage', '.dylib', '.saver', '.mobileconfig', '.jnlp'
]
const RUN_ON_WINDOWS = [
  '.exe', '.bat', '.cmd', '.com', '.ps1', '.psm1', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh', '.msi', '.msp', '.msc',
  '.lnk', '.scr', '.pif', '.hta', '.cpl', '.reg', '.url', '.inf', '.appref-ms', '.application', '.scf',
  '.settingcontent-ms', '.chm', '.py', '.pyw', '.pyz', '.pyzw', '.sh', '.msix', '.msixbundle', '.appx', '.appxbundle',
  '.appinstaller', '.iso', '.img', '.vhd', '.vhdx', '.rb', '.rbw', '.pl', '.diagcab', '.xll', '.rdp', '.library-ms', '.search-ms',
  '.website', '.msu'
]

function runsByType(path: string, platform: NodeJS.Platform): boolean {
  const ext = extname(path).toLowerCase()
  return RUN_EVERYWHERE.includes(ext) || (platform === 'win32' && RUN_ON_WINDOWS.includes(ext))
}

export async function runsWhenOpened(path: string, platform: NodeJS.Platform = process.platform): Promise<boolean> {
  const real = canonicalPath(path)
  if (runsByType(path, platform) || runsByType(real, platform)) return true
  if (platform === 'win32' || extname(real) !== '') return false
  const st = await stat(real).catch(() => null)
  return !!st?.isFile() && (st.mode & 0o111) !== 0
}
