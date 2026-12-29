// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app, protocol } from 'electron'
import { join } from 'path'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import {
  resolveFlavor,
  productNameFor,
  sharedUserDataDir,
  devUserDataDir,
  seedDevStore,
  usesMockKeychain,
  LEGACY_SHARED_DIRS,
  LEGACY_DEV_DIRS
} from './flavor'
import { adoptUserDataDir } from './user-data-dir'
import { capHttpCaches } from './http-cache-cap'
import { refusesDebugPort } from './debug-port'
import { stayBehind } from './hidden-run'
import { loadDotenv } from './load-dotenv'
import { answerPtyHelper } from './pty-helper'
import { projectScheme } from '../browser/electron/project-files'
import { demoScheme } from '../file-viewer/demo-protocol'
import { logger } from '../platform/logger'

if (refusesDebugPort(app.isPackaged, (name) => app.commandLine.hasSwitch(name))) {
  console.error('ShanFlow: a debugging port needs the file an administrator creates for it')
  app.exit(1)
}

stayBehind()
protocol.registerSchemesAsPrivileged([demoScheme, projectScheme])

const plog = logger('process')
process.on('uncaughtException', (err) => plog.error('uncaughtException', err))
process.on('unhandledRejection', (reason) => plog.error('unhandledRejection', reason))

const flavor = resolveFlavor(app.isPackaged, __APP_FLAVOR__)

app.setName(productNameFor(flavor))
if (usesMockKeychain(flavor)) app.commandLine.appendSwitch('use-mock-keychain')
capHttpCaches(app.commandLine)

if (!app.commandLine.hasSwitch('user-data-dir')) {
  const appData = app.getPath('appData')
  if (flavor === 'dev') {
    const devData = adoptUserDataDir(appData, devUserDataDir(), LEGACY_DEV_DIRS)
    if (!existsSync(devData)) {
      mkdirSync(devData, { recursive: true })
      const sharedApp = join(appData, sharedUserDataDir(), 'app.json')
      if (existsSync(sharedApp)) {
        try {
          const shared = JSON.parse(readFileSync(sharedApp, 'utf8')) as Record<string, unknown>
          writeFileSync(join(devData, 'app.json'), JSON.stringify(seedDevStore(shared), null, 2))
        } catch {
        }
      }
    }
    app.setPath('userData', devData)
  } else {
    app.setPath('userData', adoptUserDataDir(appData, sharedUserDataDir(), LEGACY_SHARED_DIRS))
  }
}

const isPtyHelper = answerPtyHelper(process.argv, process.platform, (code) => app.exit(code))
if (!isPtyHelper && !app.requestSingleInstanceLock()) app.exit(0)

const applied = loadDotenv(join(app.getPath('userData'), '.env'))
if (applied.length) console.log(`[bootstrap] .env applied: ${applied.join(', ')}`)
if (!app.isPackaged && process.env['CCUI_DEBUG_PORT']) app.commandLine.appendSwitch('remote-debugging-port', process.env['CCUI_DEBUG_PORT'])
