// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { app } from "electron";
import { NsisUpdater, type UpdateInfo } from "electron-updater";
import { logger } from "../platform/logger";
import type { Updater } from "./self-update";
import { prepareUpdater } from "./updater-setup";
import { NO_SIGNATURE, verifyUpdateSignature, verifyUpdateSignatureSync, type SignedInstaller } from "./update-signature";

const log = logger("updates");

const PUBLISHER = "ShanFlow update key";

type SignedUpdateInfo = UpdateInfo & { shanflowSignature?: unknown };

class CheckedUpdater extends NsisUpdater {
  public signedAs: (file: string) => SignedInstaller = (file) => ({ version: undefined, signature: undefined, file, publicKey: "" });

  public override install(isSilent?: boolean, isForceRunAfter?: boolean): boolean {
    const refused = this.installerPath && verifyUpdateSignatureSync(this.signedAs(this.installerPath));
    if (!refused) return super.install(isSilent, isForceRunAfter);
    log.info(`installer not started: ${refused}`);
    return false;
  }
}

interface Slot {
  updater: NsisUpdater;
  unsigned(): boolean;
}

function openSlot(feedUrl: string, publicKey: string, folder: string): Slot {
  const updater = new CheckedUpdater();
  prepareUpdater(updater, feedUrl, { publisherName: [PUBLISHER] }, folder);
  updater.disableWebInstaller = true;
  let found: SignedUpdateInfo | null = null;
  let unsigned = false;
  updater.on("update-available", (info: SignedUpdateInfo) => (found = info));
  updater.signedAs = (file) => ({ version: found?.version, signature: found?.shanflowSignature, file, publicKey });
  updater.verifyUpdateCodeSignature = async (_publishers, file) => {
    const refused = await verifyUpdateSignature(updater.signedAs(file));
    log.info(refused ? `update refused: ${refused}` : `update ${found?.version} signature verified`);
    unsigned = refused === NO_SIGNATURE;
    return refused;
  };
  return { updater, unsigned: () => unsigned };
}

export function electronWinUpdater(feedUrl: string, publicKey: string): Updater {
  const progress: ((percent: number) => void)[] = [];
  const ready: ((version: string) => void)[] = [];
  const errors: ((err: unknown, unsupported: boolean) => void)[] = [];
  let holding: Slot | null = null;
  let restarting = false;

  const open = (folder: string): Slot => {
    const slot = openSlot(feedUrl, publicKey, folder);
    slot.updater.on("download-progress", (p) => progress.forEach((tell) => tell(p.percent)));
    slot.updater.on("error", (err) => errors.forEach((tell) => tell(err, slot.unsigned())));
    slot.updater.on("update-downloaded", (info) => {
      if (holding) holding.updater.autoInstallOnAppQuit = false;
      holding = slot;
      slot.updater.autoInstallOnAppQuit = !restarting;
      ready.forEach((tell) => tell(info.version));
    });
    return slot;
  };
  const first = open("");
  let second: Slot | null = null;
  const free = (): Slot => (holding === first ? (second ??= open("-2")) : first);

  return {
    download: () => free().updater.checkForUpdates().then((r) => r?.downloadPromise),
    onProgress: (listener) => progress.push(listener),
    onReady: (listener) => ready.push(listener),
    onReplacing: () => undefined,
    onError: (listener) => errors.push(listener),
    install: () => {
      restarting = true;
      if (holding) holding.updater.autoInstallOnAppQuit = false;
      app.once("quit", () => holding?.updater.install(true, true));
      return false;
    },
  };
}
