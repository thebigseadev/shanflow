// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { useStore } from './store'
import { trace } from './components/lib/trace'
import { initI18n } from './i18n'
import { loadKeyboardLayout } from './components/lib/chords'
import { openLinkInApp } from './components/browser/openLink'
import { FileLinkFolderContext, FileLinkOpenContext, LinkOpenContext } from './components/thread/prose/ThreadLink'
import { linkFolders, openFileFromEvent } from './components/lib/openFile'
import { FileMenu } from './components/thread/prose/FileMenu'
import { FileLinkMenuContext } from './components/thread/prose/useFileMenu'
import { GitFilesFromStore } from './components/lib/GitFilesFromStore'
import { restoreToolWidths } from './components/lib/placement/widths'
import { bindKeepAwake } from './store/keep-awake'
import { bindShownSession } from './store/shown-session'
import { bindPanelPlaces } from './store/panel-places'
import { bindUsageWatch } from './store/usage-watch'
import { bindSideSlot } from './store/side-slot'
import { bindAgentDue } from './store/agent-due'
import { bindWebLinkCopy } from './components/thread/prose/webCopy'
import { bindCodexWatch } from './store/codex-watch'
import { windowFailed } from './failed/window'
import { openDrafts } from './store/saved-drafts'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/jetbrains-mono'
import './index.css'
import './fileviewer/fileviewer.css'
import './review/review.css'
import './review/reader/reader.css'

await Promise.all([initI18n(), openDrafts(useStore)])
;(window as unknown as { store: typeof useStore }).store = useStore
bindKeepAwake(useStore)
bindShownSession(useStore)
bindPanelPlaces(useStore)
bindUsageWatch(useStore)
bindSideSlot(useStore)
bindAgentDue(useStore)
bindWebLinkCopy()
bindCodexWatch(useStore)

for (const type of ['dragover', 'drop'] as const) {
  window.addEventListener(type, (e: DragEvent) => {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
  })
}

const savedSidebar = localStorage.getItem('sidebarWidth')
if (savedSidebar) document.documentElement.style.setProperty('--sidebar-w', savedSidebar)
restoreToolWidths()

trace('app')('boot', { window: 'main' })
loadKeyboardLayout()

ReactDOM.createRoot(document.getElementById('root')!, { onUncaughtError: windowFailed }).render(
  <React.StrictMode>
    <LinkOpenContext.Provider value={openLinkInApp}>
      <FileLinkOpenContext.Provider value={openFileFromEvent}>
        <FileLinkMenuContext.Provider value={FileMenu}>
          <FileLinkFolderContext.Provider value={linkFolders}>
            <GitFilesFromStore>
              <App />
            </GitFilesFromStore>
          </FileLinkFolderContext.Provider>
        </FileLinkMenuContext.Provider>
      </FileLinkOpenContext.Provider>
    </LinkOpenContext.Provider>
  </React.StrictMode>
)
