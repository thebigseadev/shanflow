// Launches a packaged app with a DevTools port and fails unless its window renders and settles: the title is ShanFlow
// (or "ShanFlow — <pane>"), the page has buttons, and no uncaught error was thrown.
// Usage: node render-check.mjs <app executable>
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const exe = process.argv[2]
const PORT = 9333
const TITLE = 'ShanFlow'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// A fresh profile, as a new user has: never the machine's real one.
const profile = mkdtempSync(join(tmpdir(), 'render-check-'))
// A mock keychain: a signed build must not stop on a prompt for the machine's real keychain items.
const flags = [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, ...(process.platform === 'darwin' ? ['--use-mock-keychain'] : [])]
const app = spawn(exe, flags, { stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform === 'darwin' })
const output = []
for (const s of [app.stdout, app.stderr]) s.on('data', (d) => output.push(String(d)))
app.on('exit', (code) => output.push(`[app exited with ${code}]`))

function quit() {
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/pid', String(app.pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {}
  } else {
    // Its own group, so the engines it started end too: left alone, they run on from a DMG that is gone.
    try {
      process.kill(-app.pid, 'SIGKILL')
    } catch {}
  }
}

function fail(message) {
  console.error(message)
  console.error('app output (last 40 lines):\n' + output.join('').split('\n').slice(-40).join('\n'))
  quit()
  process.exit(1)
}

// The first launch from a DMG that was just mounted took 67 s on a busy Mac; the next one took 2 s.
async function pageTarget() {
  for (let i = 0; i < 240; i++) {
    if (app.exitCode !== null) fail('the app exited before it opened a window')
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
      const page = list.find((t) => t.type === 'page' && !t.url.startsWith('devtools://') && t.webSocketDebuggerUrl)
      if (page) return page
    } catch {}
    await sleep(1000)
  }
  fail(`no page on the DevTools port after 4 minutes`)
}

function connect(url) {
  const ws = new WebSocket(url)
  let id = 0
  const pending = new Map()
  const errors = []
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails
      errors.push(String(d.exception?.description ?? d.text).slice(0, 300))
    }
  })
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      pending.set(++id, resolve)
      ws.send(JSON.stringify({ id, method, params }))
    })
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.result?.value
  return new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve({ send, evaluate, errors, close: () => ws.close() }))
    ws.addEventListener('error', reject)
  })
}

const target = await pageTarget()
const page = await connect(target.webSocketDebuggerUrl)
await page.send('Runtime.enable')

let rendered = false
for (let i = 0; i < 60 && !rendered; i++) {
  rendered = await page.evaluate(`document.querySelector('#root > *') !== null`)
  if (!rendered) await sleep(1000)
}
if (!rendered) fail(`nothing rendered in #root after 60 s (${target.url})`)

// A new profile opens on "Sign in to start" while the app looks for the engines, then goes to New session when one is
// signed in. Wait until the screen has stayed the same for three seconds with no check running.
const look = () =>
  page.evaluate(`({ title: document.title, buttons: document.querySelectorAll('button').length, checking: document.body.innerText.includes('Checking…') })`)
let seen = await look()
let still = 0
for (let i = 0; i < 45 && still < 3; i++) {
  await sleep(1000)
  const now = await look()
  still = now.title === seen.title && now.buttons === seen.buttons && !now.checking ? still + 1 : 0
  seen = now
}
if (still < 3) fail(`the first screen did not settle in 45 s: ${JSON.stringify(seen)}`)
page.close()
quit()
const result = { title: seen.title, buttons: seen.buttons, errors: page.errors }
console.log(JSON.stringify(result))
const titled = seen.title === TITLE || seen.title.startsWith(`${TITLE} — `)
if (!titled || seen.buttons === 0 || page.errors.length) fail('the app did not render as expected')
process.exit(0)
