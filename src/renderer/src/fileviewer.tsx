// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import React from 'react'
import ReactDOM from 'react-dom/client'
import { FileViewerApp } from './fileviewer/FileViewerApp'
import { applyToolWindowSettings } from './toolwindows/windowSettings'
import { trace } from './components/lib/trace'
import { panelWindowFailed } from './failed/panel-window'
import { initI18n } from './i18n'
import { loadKeyboardLayout } from './components/lib/chords'
import { runMenuCommands } from './shortcuts/window-bindings'
import { restoreToolWidths } from './components/lib/placement/widths'
import { bindWebLinkCopy } from './components/thread/prose/webCopy'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/jetbrains-mono'
import './index.css'
import './fileviewer/fileviewer.css'
import './review/review.css'
import './review/reader/reader.css'

void applyToolWindowSettings()
await initI18n()
restoreToolWidths()

trace('app')('boot', { window: 'fileviewer' })
loadKeyboardLayout()
runMenuCommands()
bindWebLinkCopy()
document.documentElement.dataset.platform = window.api.platform

ReactDOM.createRoot(document.getElementById('root')!, { onUncaughtError: (error) => panelWindowFailed(error, 'card') }).render(
  <React.StrictMode>
    <FileViewerApp />
  </React.StrictMode>
)
