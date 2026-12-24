// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export const NATIVE_HOST_NAME = 'dev.shanflow.browser'
const LOAD_MS = 15_000
const RECONNECT_ALARM = 'shanflow-reconnect'
const GROUP_COLOR = 'orange'
const QUIET_MS = 30_000
const CARRY_MS = 60_000

function view(tab) {
  return { id: tab.id, title: tab.title ?? '', url: tab.url || tab.pendingUrl || '', active: tab.active === true }
}

const NOT_THEIRS = "That tab isn't one of this session's."

export class BridgeWorker {
  constructor({ chrome, navigator = globalThis.navigator, now = Date.now }) {
    this.chrome = chrome
    this.navigator = navigator
    this.now = now
    this.port = null
    this.ready = false
    this.attached = new Set()
    this.calls = 0
    this.lastCall = 0
    this.restored = Promise.resolve()
  }

  start() {
    const c = this.chrome
    c.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name !== RECONNECT_ALARM) return
      this.connect()
      void this.applyUpdate()
    })
    c.runtime.onUpdateAvailable.addListener(() => c.storage.session.set({ updateWaiting: true }))
    c.runtime.onStartup.addListener(() => this.connect())
    c.runtime.onInstalled.addListener(() => this.connect())
    c.runtime.onMessage.addListener((msg) => {
      if (msg === 'connect') this.connect()
    })
    c.debugger.onEvent.addListener((source, method, params) => {
      if (this.attached.has(source.tabId)) this.send({ t: 'event', tabId: source.tabId, method, params: params ?? {} })
    })
    c.debugger.onDetach.addListener((source) => {
      if (this.attached.delete(source.tabId)) this.send({ t: 'detached', tabId: source.tabId })
    })
    c.tabs.onUpdated.addListener((tabId, change) => {
      if (change.groupId === undefined || !this.attached.has(tabId)) return
      void this.detach(tabId)
      this.send({ t: 'detached', tabId })
    })
    c.alarms.create(RECONNECT_ALARM, { periodInMinutes: 0.5 })
    this.restored = this.restoreGroups()
    void this.setStatus('disconnected')
    this.connect()
  }

  async applyUpdate() {
    const { session, local } = this.chrome.storage
    const { updateWaiting } = await session.get('updateWaiting')
    const { groups = {} } = await session.get('groups')
    if (!updateWaiting || this.calls > 0 || this.attached.size > 0 || this.now() - this.lastCall < QUIET_MS) return
    await local.set({ carried: { groups, at: this.now() } })
    this.chrome.runtime.reload()
  }

  async restoreGroups() {
    const { session, local } = this.chrome.storage
    const { carried } = await local.get('carried')
    if (!carried) return
    await local.remove('carried')
    if (this.now() - carried.at < CARRY_MS) await session.set({ groups: carried.groups })
  }

  connect() {
    if (this.port) return
    const port = this.chrome.runtime.connectNative(NATIVE_HOST_NAME)
    this.port = port
    port.onMessage.addListener((msg) => this.receive(port, msg))
    port.onDisconnect.addListener(() => {
      void this.chrome.runtime.lastError
      if (this.port !== port) return
      this.port = null
      this.ready = false
      this.releaseAll()
      void this.setStatus('disconnected')
    })
  }

  releaseAll() {
    for (const tabId of this.attached) this.chrome.debugger.detach({ tabId }).catch(() => {})
    this.attached.clear()
  }

  receive(port, msg) {
    if (this.port !== port) return
    if (msg?.t === 'ready' && !this.ready) {
      this.ready = true
      void this.hello(port)
      return this.setStatus('connected')
    }
    if (this.ready && msg?.t === 'req') void this.serve(port, msg)
    if (msg?.t === 'profile') void this.chrome.storage.session.set({ profile: { name: msg.name, several: msg.several } })
  }

  async hello(port) {
    const [browser, profileId] = await Promise.all([this.browserName(), this.profileId()])
    const { version } = this.chrome.runtime.getManifest()
    if (this.port === port) port.postMessage({ t: 'hello', browser, profileId, version })
  }

  async profileId() {
    const { local } = this.chrome.storage
    const { profileId } = await local.get('profileId')
    if (profileId) return profileId
    const made = crypto.randomUUID()
    await local.set({ profileId: made })
    return made
  }

  async browserName() {
    const nav = this.navigator
    const brands = (nav?.userAgentData?.brands ?? []).map((b) => b.brand)
    const brave = brands.includes('Brave') || (await Promise.resolve(nav?.brave?.isBrave?.()).catch(() => false)) === true
    if (brave) return 'Brave'
    if (brands.includes('Microsoft Edge')) return 'Edge'
    return brands.includes('Google Chrome') ? 'Chrome' : ''
  }

  async serve(port, { id, method, params }) {
    let reply
    this.calls++
    try {
      reply = { t: 'res', id, result: (await this.call(method, params ?? {})) ?? null }
    } catch (err) {
      reply = { t: 'res', id, error: err instanceof Error ? err.message : String(err) }
    }
    this.calls--
    this.lastCall = this.now()
    if (this.port === port) port.postMessage(reply)
  }

  call(method, p) {
    switch (method) {
      case 'tabs.list':
        return this.list(p.group)
      case 'tabs.create':
        return this.create(p.group, p.url)
      case 'tabs.get':
        return this.tabIn(p.group, p.tabId).then((tab) => (tab ? view(tab) : null))
      case 'tabs.close':
        return this.close(p.group, p.tabId)
      case 'cdp.attach':
        return this.attach(p.group, p.tabId)
      case 'cdp.detach':
        return this.detach(p.tabId)
      case 'cdp.send':
        return this.sendCdp(p.group, p.tabId, p.method, p.params)
      default:
        throw new Error(`Unknown method ${method}`)
    }
  }

  send(msg) {
    if (this.ready) this.port?.postMessage(msg)
  }

  setStatus(status) {
    return this.chrome.storage.session.set({ status })
  }

  async groupOf(key) {
    await this.restored
    const { groups = {} } = await this.chrome.storage.session.get('groups')
    const id = groups[key]
    if (id === undefined) return null
    return await this.chrome.tabGroups.get(id).catch(() => null)
  }

  async tabIn(group, tabId) {
    const g = await this.groupOf(group?.key)
    if (!g || typeof tabId !== 'number') return null
    const tab = await this.chrome.tabs.get(tabId).catch(() => null)
    return tab && tab.groupId === g.id ? tab : null
  }

  async list(group) {
    const g = await this.groupOf(group?.key)
    return g ? (await this.chrome.tabs.query({ groupId: g.id })).map(view) : []
  }

  async create(group, url) {
    const c = this.chrome
    const g = await this.groupOf(group.key)
    const tab = await c.tabs.create({ url, active: true, ...(g ? { windowId: g.windowId } : {}) })
    if (g) await c.tabs.group({ tabIds: tab.id, groupId: g.id })
    else {
      const groupId = await c.tabs.group({ tabIds: tab.id, createProperties: { windowId: tab.windowId } })
      await c.tabGroups.update(groupId, { title: group.title, color: GROUP_COLOR })
      const { groups = {} } = await c.storage.session.get('groups')
      await c.storage.session.set({ groups: { ...groups, [group.key]: groupId } })
    }
    await this.loaded(tab.id)
    return view(await c.tabs.get(tab.id))
  }

  loaded(tabId) {
    const tabs = this.chrome.tabs
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer)
        tabs.onUpdated.removeListener(onUpdated)
        resolve()
      }
      const onUpdated = (id, change) => {
        if (id === tabId && change.status === 'complete') done()
      }
      const timer = setTimeout(done, LOAD_MS)
      tabs.onUpdated.addListener(onUpdated)
      tabs.get(tabId).then((tab) => tab.status === 'complete' && done(), done)
    })
  }

  async close(group, tabId) {
    if (!(await this.tabIn(group, tabId))) throw new Error(NOT_THEIRS)
    this.attached.delete(tabId)
    await this.chrome.tabs.remove(tabId)
    return null
  }

  async attach(group, tabId) {
    if (!(await this.tabIn(group, tabId))) throw new Error(NOT_THEIRS)
    if (this.attached.has(tabId)) return null
    await this.chrome.debugger.attach({ tabId }, '1.3')
    this.attached.add(tabId)
    return null
  }

  async detach(tabId) {
    if (!this.attached.delete(tabId)) return null
    await this.chrome.debugger.detach({ tabId }).catch(() => {})
    return null
  }

  async sendCdp(group, tabId, method, params) {
    if (!this.attached.has(tabId) || !(await this.tabIn(group, tabId))) throw new Error(NOT_THEIRS)
    return (await this.chrome.debugger.sendCommand({ tabId }, method, params ?? {})) ?? {}
  }
}
