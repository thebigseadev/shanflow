// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app } from 'electron'
import { homedir, userInfo } from 'os'
import type { ClaudeAccount, ClaudeLogin } from '@shared/protocol'
import { AnalyticsService, type AnalyticsPorts } from '../analytics/analytics-service'
import { usagePlan } from '../analytics/usage-dims'
import type { UsageCounter } from '../ports'
import type { SignedIn } from '../analytics/signed-in'
import { isCrashReason } from '../analytics/usage-policy'
import { appChannel } from './app-channel'
import log from '../platform/logger'
import { reportText } from '../analytics/error-scrub'

export function wireAnalytics(ports: AnalyticsPorts): AnalyticsService {
  const config = {
    channel: appChannel(),
    appVersion: app.getVersion(),
    platform: process.platform,
    osVersion: process.getSystemVersion(),
    arch: process.arch,
    who: { home: homedir(), user: userInfo().username }
  }
  const service = new AnalyticsService(config, ports)
  watchCrashes(service)
  reportLogLines(service)
  app.on('browser-window-created', () => service.count('window.opened'))
  app.once('browser-window-created', (_e, window) =>
    window.once('ready-to-show', () => service.sample('app.open', process.uptime() * 1000))
  )
  const openedByUpdate = process.argv.includes('--updated')
  void app.whenReady().then(() => service.start(openedByUpdate))
  return service
}

function watchCrashes(service: AnalyticsService): void {
  process.on('uncaughtException', () => service.crash('main'))
  app.on('render-process-gone', (_e, contents, details) => {
    if (contents.getType() === 'window' && isCrashReason(details.reason)) service.crash('renderer')
  })
  app.on('child-process-gone', (_e, details) => {
    if (isCrashReason(details.reason)) service.crash(details.type === 'GPU' ? 'gpu' : 'utility')
  })
}

function reportLogLines(service: AnalyticsService): void {
  log.hooks.push((message, transport) => {
    const { level, scope = '' } = message
    if (transport === log.transports.file && (level === 'info' || level === 'warn' || level === 'error') && !scope.startsWith('analytics')) {
      try {
        service.logLine(level, scope, reportText(message.data))
      } catch {
      }
    }
    return message
  })
}

export function claudeSignInCounter(
  usage: UsageCounter,
  signedIn: SignedIn,
  read: { login: () => ClaudeLogin; account: () => ClaudeAccount }
): () => void {
  let counted = false
  return () => {
    const login = read.login()
    if (counted || login === 'unread' || (login === null && !read.account().email)) return
    counted = true
    signedIn('claude')
    usage.count('claude.plan', { plan: usagePlan(read.account().plan, login) })
  }
}
