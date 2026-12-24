// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { AvailableUpdate, ReleaseChannel, UpdateState } from "@shared/protocol";
import { logger } from "../platform/logger";
import type { UsageCounter } from "../ports/usage-counter";

const log = logger("updates");

export interface Updater {
  download(): Promise<unknown>;
  onProgress(listener: (percent: number) => void): void;
  onReady(listener: (version: string) => void): void;
  onReplacing(listener: () => void): void;
  onError(listener: (err: unknown, unsupported: boolean) => void): void;
  install(): boolean;
}

export type FoundBy = "auto" | "menu";

export interface SkippedVersion {
  get(): string | null;
  set(version: string): void;
}

export interface SelfUpdatePorts {
  skipped: SkippedVersion;
  usage: Pick<UsageCounter, "count">;
  automatic(): boolean;
}

export const updatesItself = (
  platform: NodeJS.Platform,
  channel: ReleaseChannel,
): boolean =>
  (platform === "darwin" || platform === "win32") && channel !== "dev";

export class SelfUpdate {
  private now: UpdateState | null = null;
  private waiting: string | null = null;
  private unsupported: boolean;
  private restartAsked = false;
  private installing = false;

  public constructor(
    private readonly updater: Updater | null,
    private readonly running: string,
    private readonly emit: (state: UpdateState | null) => void,
    private readonly ports: SelfUpdatePorts,
  ) {
    this.unsupported = updater === null;
    updater?.onProgress((p) => this.progressed(Math.floor(p)));
    updater?.onReady((version) => this.readied(version));
    updater?.onReplacing(() => this.replaced());
    updater?.onError((err, unsupported) => this.failed(err, unsupported));
  }

  public found(update: AvailableUpdate, by: FoundBy): void {
    const automatic = this.ports.automatic() && !this.unsupported;
    if (by === "auto" && !automatic && this.ports.skipped.get() === update.version) return;
    const fresh = this.now?.version !== update.version;
    if (fresh) this.take(update, by);
    if (automatic && this.now?.kind === "available") return this.download();
    if (fresh) return this.offer();
    if (by === "auto" && this.now?.kind === "failed") this.download();
  }

  public skip(): void {
    if (this.now?.kind !== "available") return;
    log.info(`skipping ${this.now.version}`);
    this.ports.skipped.set(this.now.version);
    this.now = null;
    this.emit(null);
  }

  public start(): void {
    if (!this.now || this.unsupported) return;
    if (this.now.kind === "available") this.ports.usage.count("update.started", { trigger: this.now.auto ? "auto" : "manual" });
    if (this.now.kind === "available" || this.now.kind === "failed") this.download();
  }

  public state(): UpdateState | null {
    return this.now;
  }

  public restart(quit: () => void): boolean {
    if (!this.restartable()) return false;
    this.restartAsked = true;
    quit();
    return true;
  }

  public quitDismissed(): void {
    this.restartAsked = false;
  }

  public installOnQuit(): boolean {
    if (!this.restartAsked || this.installing || !this.updater) return false;
    this.installing = true;
    log.info(`restarting into ${this.restartable()}`);
    return this.updater.install();
  }

  private take(update: AvailableUpdate, by: FoundBy): void {
    log.info(`a newer version is out: ${update.version}`);
    if (this.now?.kind === "ready") this.waiting = this.now.version;
    this.now = { ...update, running: this.running, auto: by === "auto", kind: "available", selfUpdates: !this.unsupported };
  }

  private offer(): void {
    this.restartAsked = false;
    this.emit(this.now);
  }

  private restartable(): string | null {
    if (this.now?.kind === "ready") return this.now.version;
    return this.now?.kind === "downloading" || this.now?.kind === "failed" ? (this.now.waiting ?? null) : null;
  }

  private download(): void {
    this.set({ ...this.base(), ...this.held(), kind: "downloading" });
    void this.updater!.download().catch(() => undefined);
  }

  private progressed(percent: number): void {
    if (this.now?.kind === "downloading" && this.now.percent !== percent) this.set({ ...this.now, percent });
  }

  private readied(version: string): void {
    if (!this.now) return;
    log.info(`version ${version} is downloaded`);
    this.waiting = null;
    this.set({ ...this.base(), version, kind: "ready" });
  }

  private replaced(): void {
    if (this.waiting === null) return;
    this.waiting = null;
    this.restartAsked = false;
    if (this.now?.kind !== "downloading") return;
    const { waiting: _dropped, ...state } = this.now;
    this.set(state);
  }

  private failed(err: unknown, unsupported: boolean): void {
    if (!this.now || this.now.kind === "ready") return;
    if (unsupported) {
      log.info("this build can't install updates; the update form offers the download page", err);
      this.unsupported = true;
      return this.set({ ...this.base(), kind: "available", selfUpdates: false });
    }
    log.info("the update could not be downloaded; the next check tries again", err);
    this.set({ ...this.base(), ...this.held(), kind: "failed" });
  }

  private base(): Pick<UpdateState, "version" | "url" | "running" | "auto"> {
    const { version, url, running, auto } = this.now!;
    return { version, url, running, auto };
  }

  private held(): { waiting?: string } {
    return this.waiting === null ? {} : { waiting: this.waiting };
  }

  private set(state: UpdateState): void {
    this.now = state;
    this.emit(state);
  }
}
