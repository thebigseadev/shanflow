// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AgentEvent } from '@shared/protocol'
import type { DeviceStore } from '../devices'
import type { PhoneKeys } from '../phone-keys'
import type { PhoneHandlers } from '../rpc-router'
import { alertPayload, AlertPolicy, alertWords, type AlertFact } from './alert-policy'
import { sendPush, type PushFetch } from './web-push'

export interface AlertSenderDeps {
  devices: DeviceStore
  keys: PhoneKeys
  handlers: () => PhoneHandlers
  hostName: string
  watching(deviceId: string, sessionId: string): boolean
  post: PushFetch | undefined
  log(line: string): void
}

export class AlertSender {
  private readonly policy = new AlertPolicy()
  private readonly post: PushFetch

  public constructor(private readonly d: AlertSenderDeps) {
    this.post = d.post ?? ((url, init) => fetch(url, init))
  }

  public observe(e: AgentEvent): void {
    const alert = this.policy.alertFor(e)
    if (alert) this.send(alert)
  }

  private send(a: AlertFact): void {
    const id = this.d.keys.current
    const targets = this.d.devices.list().filter((x) => x.push && !this.d.watching(x.id, a.sessionId))
    if (!id || !targets.length) return
    void this.titleOf(a.sessionId).then((title) => {
      for (const device of targets) {
        const payload = alertPayload(id.room, a, device.alerts === 'full' ? { title, hostName: this.d.hostName } : null, alertWords(device.lang))
        void sendPush(device.push!, payload, id.vapid, this.post).then((outcome) => {
          if (outcome === 'gone') this.d.devices.update(device.id, { push: null })
          if (outcome !== 'sent') this.d.log(`phone ${device.id} push ${outcome}`)
        })
      }
    })
  }

  private async titleOf(sessionId: string): Promise<string | undefined> {
    const sessions = await Promise.resolve(this.d.handlers().listSessions()).catch(() => [])
    return sessions.find((s) => s.id === sessionId)?.title
  }
}
