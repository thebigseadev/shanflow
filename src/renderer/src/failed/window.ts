// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { ask, readLook } from './look'
import { button, draw, make } from './message'
import { PAGE } from './page-id'
import { leaveReloadNote } from './reload-note'

const ASK_EVERY_MS = 1_000

interface AppStore {
  getState(): { activeId: string | null; selectedProjectId: string | null; sessions: { id: string; projectId: string }[] }
}

const read = <T>(from: () => T): T | undefined => {
  try {
    return from()
  } catch {
    return undefined
  }
}

function projectNow(): string | undefined {
  const { store } = window as unknown as { store: AppStore }
  return (
    read(() => store.getState().sessions.find((s) => s.id === store.getState().activeId)?.projectId) ??
    read(() => store.getState().selectedProjectId) ??
    undefined
  )
}

let failed = false

export async function windowFailed(error: unknown): Promise<void> {
  reportError(error)
  if (failed) return
  failed = true
  const tell = () => ask(() => window.api.windowFailed(PAGE))
  const [first, look] = await Promise.all([tell(), readLook()])
  const { words } = look
  const line = make('p', '')
  line.id = 'work'
  line.setAttribute('aria-live', 'polite')
  const quit = button('quit', words.quit, () => void window.api.confirmQuit('quit'))
  const show = (answer: { working: boolean } | null): void => {
    const text = answer?.working ? words.line : ''
    if (line.textContent !== text) line.textContent = text
    quit.classList.toggle('stops', text !== '')
  }
  let told: Promise<unknown> = Promise.resolve()
  const asking = setInterval(() => void (told = tell().then(show)), ASK_EVERY_MS)
  const reload = button('reload', words.reload, () => {
    clearInterval(asking)
    leaveReloadNote(projectNow())
    void told.then(() => location.reload())
  })
  show(first)
  draw(look, 'sidebar', [make('h1', '', words.title), line], [reload, quit])
}
