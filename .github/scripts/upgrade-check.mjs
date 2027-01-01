// Checks that installing this version over the previous one keeps a user's data: a project, a session and settings.
// Usage: node upgrade-check.mjs make <old app executable> <profile dir>
//        node upgrade-check.mjs verify <new app executable> <profile dir> <expected version>
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

const [mode, exe, profile, version] = process.argv.slice(2)
if (!['make', 'verify'].includes(mode) || !profile || (mode === 'verify' && !version)) {
  console.error('usage: upgrade-check.mjs make <exe> <profile> | verify <exe> <profile> <version>')
  process.exit(2)
}
// Each differs from the app's default, so a profile that was reset shows.
const SETTINGS = { model: 'haiku', themePref: 'light', density: 'compact', notifyOnTurnEnd: false }
const EXPECTED = join(profile, 'upgrade-check.json')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

mkdirSync(profile, { recursive: true })
const port = await new Promise((resolve) => {
  const s = createServer().listen(0, '127.0.0.1', () => {
    const p = s.address().port
    s.close(() => resolve(p))
  })
})
// Offline and with a mock keychain, as nobody's computer: no update, no user counted, no prompt.
const flags = [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
const mac = process.platform === 'darwin'
const app = spawn(exe, [...flags, ...(mac ? ['--use-mock-keychain'] : [])], { stdio: 'ignore', detached: mac })

function quit() {
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(app.pid), '/T', '/F'], { stdio: 'ignore' })
    else process.kill(-app.pid, 'SIGKILL')
  } catch {}
}
function fail(message) {
  console.error(`upgrade check, ${mode}: ${message}`)
  quit()
  process.exit(1)
}
async function until(what, look, seconds = 60) {
  for (let i = 0; i < seconds * 2; i++) {
    const found = await look().catch(() => undefined)
    if (found) return found
    await sleep(500)
  }
  return fail(`no ${what} after ${seconds} s`)
}

const target = await until('window', async () => {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  return list.find((t) => t.type === 'page' && t.url.startsWith('file:') && t.webSocketDebuggerUrl)
})
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve)
  ws.addEventListener('error', reject)
})
let id = 0
const evaluate = (body) =>
  new Promise((resolve, reject) => {
    const mine = ++id
    const read = (e) => {
      const m = JSON.parse(e.data)
      if (m.id !== mine) return
      ws.removeEventListener('message', read)
      const bad = m.error ?? m.result.exceptionDetails
      if (bad) reject(new Error(bad.exception?.description ?? bad.message ?? bad.text))
      else resolve(m.result.result.value)
    }
    ws.addEventListener('message', read)
    ws.send(JSON.stringify({ id: mine, method: 'Runtime.evaluate', params: { expression: `(async () => { ${body} })()`, awaitPromise: true, returnByValue: true } }))
  })

await until('first screen', () => evaluate(`return !!document.querySelector('.landing, .thread')`))
const READ = `
  const projects = (await window.api.listProjects()).map(({ id, name, path }) => ({ id, name, path }))
  const sessions = (await window.api.listSessions()).map(({ id, title }) => ({ id, title }))
  const all = await window.api.getSettings()
  const settings = Object.fromEntries(${JSON.stringify(Object.keys(SETTINGS))}.map((k) => [k, all[k]]))
  return { projects, sessions, settings }`

if (mode === 'make') {
  const dir = join(profile, 'project')
  mkdirSync(dir)
  await evaluate(`
    await window.api.saveSettings(${JSON.stringify(SETTINGS)})
    const { projects: [p] } = await window.api.addProject([${JSON.stringify(dir)}])
    await window.api.createSession(p.id, 'Kept session', undefined, { model: 'haiku' })`).catch((e) => fail(e.message))
  const made = await evaluate(READ)
  if (made.projects.length !== 1 || made.sessions.length !== 1) fail(`the old version kept ${JSON.stringify(made)}`)
  // The app is ended by force below, so wait until its files hold everything: app.json, or the database newer versions keep.
  await until('saved session', async () =>
    readdirSync(profile).some((f) => /^(app\.json|shanflow\.db(-wal)?)$/.test(f) && readFileSync(join(profile, f)).includes(made.sessions[0].id))
  )
  await sleep(2000)
  writeFileSync(EXPECTED, JSON.stringify(made))
  console.log(`made: ${JSON.stringify(made)}`)
} else {
  if (!existsSync(EXPECTED)) fail(`no ${EXPECTED}: run make first`)
  const running = (await evaluate('return navigator.userAgent')).match(/(?:ShanFlow|claude-code-ui)\/([\d.]+)/)?.[1]
  if (running !== version) fail(`version ${running} is running, expected ${version}`)
  const was = JSON.parse(readFileSync(EXPECTED, 'utf8'))
  const now = await evaluate(READ).catch((e) => fail(e.message))
  for (const what of ['projects', 'sessions', 'settings'])
    if (JSON.stringify(now[what]) !== JSON.stringify(was[what])) fail(`${what} changed\n  before: ${JSON.stringify(was[what])}\n  after:  ${JSON.stringify(now[what])}`)
  console.log(`kept by ${running}: ${JSON.stringify(now)}`)
}
ws.close()
quit()
process.exit(0)
