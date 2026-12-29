// Checks a packaged app archive: it holds only node_modules, out and package.json, the main bundle points at the
// expected backend host, and everything the packaging config ships beside the archive is there. electron-builder only
// logs a source that doesn't exist, and packs the app without it.
// Usage: node check-archive.mjs <app.asar> <api host>     (from the folder that holds electron-builder.config.cjs)
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'

const [archive, host] = process.argv.slice(2)
if (!archive || !host) {
  console.error('usage: node check-archive.mjs <app.asar> <api host>')
  process.exit(2)
}
const require = createRequire(join(process.cwd(), 'package.json'))
const asar = require('@electron/asar')

const top = [...new Set(asar.listPackage(archive).map((p) => p.replaceAll('\\', '/').split('/')[1]).filter(Boolean))].sort()
const expected = ['node_modules', 'out', 'package.json']
if (top.join() !== expected.join()) {
  console.error(`the archive holds ${top.join(', ')}; expected only ${expected.join(', ')}`)
  process.exit(1)
}
if (!readFileSync(archive).includes(host)) {
  console.error(`the archive does not contain ${host}`)
  process.exit(1)
}
const config = require('./electron-builder.config.cjs')
const shipped = [...config.extraResources, ...config[process.platform === 'win32' ? 'win' : 'mac'].extraResources].map(({ to }) => to)
const missing = shipped.filter((to) => !existsSync(join(dirname(archive), to)))
if (missing.length) {
  console.error(`the app ships without ${missing.join(', ')}`)
  process.exit(1)
}
console.log(`archive ok: ${top.join(', ')}; points at ${host}; beside it: ${shipped.join(', ')}`)
