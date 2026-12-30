// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app, net } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AgentEvent, UpdateSheetView, UpdateState } from "@shared/protocol";
import type { MachineIdentity } from "../ports";
import type { UsageCounter } from "../ports/usage-counter";
import { UpdateCheck } from "../updates/update-check";
import { UrgentWatch } from "../updates/urgent-watch";
import { SelfUpdate, updatesItself, type SkippedVersion, type Updater } from "../updates/self-update";
import { electronMacUpdater } from "../updates/electron-mac-updater";
import { electronWinUpdater } from "../updates/electron-win-updater";
import { logger } from "../platform/logger";
import { appChannel } from "./app-channel";

const log = logger("updates");

export interface AppUpdates {
  state(): UpdateState | null;
  start(): void;
  skip(): void;
  restart(): boolean;
  quitDismissed(): void;
  installOnQuit(): boolean;
  automaticChanged(): void;
  checkNow(): Promise<void>;
}

export interface UpdateHooks {
  automatic(): boolean;
  onManifest?: (manifest: unknown) => void;
}

const platformUpdater = (): Updater =>
  process.platform === "win32"
    ? electronWinUpdater(__UPDATE_FEED_URL__, __UPDATE_PUBLIC_KEY__)
    : electronMacUpdater(__UPDATE_FEED_URL__, __UPDATE_PUBLIC_KEY__);

function skippedVersionFile(): SkippedVersion {
  const file = join(app.getPath("userData"), "update-skipped.txt");
  return {
    get: () => {
      try {
        return readFileSync(file, "utf8").trim() || null;
      } catch {
        return null;
      }
    },
    set: (version) => writeFileSync(file, version),
  };
}

export function wireUpdates(
  machine: MachineIdentity,
  emit: (event: AgentEvent) => void,
  usage: UsageCounter,
  hooks: UpdateHooks,
): AppUpdates {
  const channel = appChannel();
  let selfUpdate = new SelfUpdate(null, app.getVersion(), () => undefined, { skipped: { get: () => null, set: () => undefined }, usage, automatic: hooks.automatic });
  const config = {
    apiUrl: __API_URL__,
    appVersion: app.getVersion(),
    os: process.platform,
    arch: process.arch,
  };
  const ports = {
    identity: machine,
    fetch: (url: string, init: RequestInit) => net.fetch(url, init),
  };
  const check = new UpdateCheck(config, ports, (update, by) => selfUpdate.found(update, by));
  if (channel !== "dev")
    void app.whenReady().then(() => {
      const updater = updatesItself(process.platform, channel) ? platformUpdater() : null;
      selfUpdate = new SelfUpdate(updater, config.appVersion, (state) => emit({ type: "update.state", state }), { skipped: skippedVersionFile(), usage, automatic: hooks.automatic });
      check.start();
      const manifest = `${__UPDATE_FEED_URL__.replace(/\/*$/, "/")}release.json`;
      new UrgentWatch({ manifestUrl: manifest, running: config.appVersion, fetch: ports.fetch, onManifest: hooks.onManifest }, check).start();
    });
  const found = async (): Promise<UpdateSheetView> => {
    const kind = selfUpdate.state()?.kind;
    if (kind === "downloading" || kind === "ready") return "state";
    try {
      await check.checkNow("menu");
    } catch (err) {
      log.info("the update check asked from the menu failed", err);
      if (!kind) return "check-failed";
    }
    return selfUpdate.state() ? "state" : "latest";
  };
  return {
    state: () => selfUpdate.state(),
    start: () => selfUpdate.start(),
    skip: () => selfUpdate.skip(),
    automaticChanged: () => {
      if (channel === "dev" || !hooks.automatic()) return;
      check.checkNow("auto").catch((err: unknown) => log.info("the update check on turning automatic updates on failed", err));
    },
    checkNow: async () => emit({ type: "update.sheet", view: await found(), running: config.appVersion }),
    restart: () => selfUpdate.restart(() => app.quit()),
    quitDismissed: () => selfUpdate.quitDismissed(),
    installOnQuit: () => selfUpdate.installOnQuit(),
  };
}
