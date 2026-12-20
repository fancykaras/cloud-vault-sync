import { t } from "./i18n";
import { Notice, Platform, Plugin, setIcon, TAbstractFile } from "obsidian";
import { E2EEEngine, randomId } from "./crypto/webcrypto";
import { BaiduNetdiskProvider } from "./providers/baiduNetdiskProvider";
import { GoogleDriveProvider } from "./providers/googleDriveProvider";
import { CloudStorageProvider, normalizeVaultPath } from "./providers/provider";
import { SyncPathFilter } from "./sync/filter";
import { VaultSyncEngine } from "./sync/syncEngine";
import { VersionHistoryManager } from "./sync/versionHistory";
import {
  CloudVaultSyncSettings,
  DEFAULT_SETTINGS,
  PLUGIN_ID,
  SyncProgress,
  SyncStateDB,
} from "./types";
import {
  PairingModal,
  SyncDashboardModal,
  VersionHistoryModal,
} from "./ui/modals";
import { CloudVaultSyncSettingTab } from "./ui/settingsTab";

export default class CloudVaultSyncPlugin extends Plugin {
  settings!: CloudVaultSyncSettings;
  stateDB!: SyncStateDB;

  e2ee!: E2EEEngine;
  googleDriveProvider!: GoogleDriveProvider;
  baiduNetdiskProvider!: BaiduNetdiskProvider;
  historyManager!: VersionHistoryManager;
  syncEngine!: VaultSyncEngine;

  private ribbonIconEl: HTMLElement | null = null;
  private statusBarEl: HTMLElement | null = null;
  private intervalTimerId: number | null = null;
  private debounceTimerId: number | null = null;
  private startupTimerId: number | null = null;
  private progressListeners = new Set<(prog: SyncProgress) => void>();

  async onload(): Promise<void> {
    await this.loadSettings();
    await this.loadStateDB();

    this.e2ee = new E2EEEngine();

    this.googleDriveProvider = new GoogleDriveProvider(
      () => this.settings.googleDrive,
      async (updated) => {
        this.settings.googleDrive = updated;
        await this.saveSettings();
      }
    );

    this.baiduNetdiskProvider = new BaiduNetdiskProvider(
      () => this.settings.baiduNetdisk,
      async (updated) => {
        this.settings.baiduNetdisk = updated;
        await this.saveSettings();
      }
    );

    this.historyManager = new VersionHistoryManager(
      this.e2ee,
      () => this.settings.versionHistory,
      () => this.syncEngine.getEffectiveDeviceName()
    );

    this.syncEngine = new VaultSyncEngine(
      this.app,
      this.e2ee,
      this.historyManager,
      () => this.settings,
      () => this.getActiveProvider(),
      () => this.stateDB,
      () => this.saveStateDB()
    );

    // 1. Left Ribbon Button (works on both Desktop Ribbon & Mobile Quick Action / Ribbon)
    this.ribbonIconEl = this.addRibbonIcon(
      "cloud",
      t.ribbonHint,
      async (evt: MouseEvent) => {
        if (evt.shiftKey) {
          await this.triggerSync("manual");
        } else {
          new SyncDashboardModal(this.app, this).open();
        }
      }
    );

    // 2. Desktop Status Bar Indicator
    if (!Platform.isMobile) {
      this.statusBarEl = this.addStatusBarItem();
      this.statusBarEl.addClass("cvs-status-bar");
      this.statusBarEl.onclick = () => {
        new SyncDashboardModal(this.app, this).open();
      };
      this.updateStatusBarText(t.ready);
    }

    // 3. Settings Tab
    this.addSettingTab(new CloudVaultSyncSettingTab(this.app, this));

    // 4. Command Palette Commands (Desktop & Mobile Command Palette / Slash / Toolbar)
    this.addCommand({
      id: "sync-now",
      name: t.syncNowCommand,
      icon: "refresh-cw",
      callback: async () => {
        await this.triggerSync("manual");
      },
    });

    this.addCommand({
      id: "open-sync-dashboard",
      name: t.dashboardCommand,
      icon: "cloud",
      callback: () => {
        new SyncDashboardModal(this.app, this).open();
      },
    });

    this.addCommand({
      id: "view-active-file-history",
      name: t.fileHistoryCommand,
      icon: "history",
      checkCallback: (checking: boolean) => {
        const active = this.app.workspace.getActiveFile();
        if (!active) return false;
        if (!checking) {
          new VersionHistoryModal(this.app, this, active.path).open();
        }
        return true;
      },
    });

    this.addCommand({
      id: "browse-all-history-and-trash",
      name: t.allHistoryCommand,
      icon: "archive-restore",
      callback: () => {
        new VersionHistoryModal(this.app, this).open();
      },
    });

    this.addCommand({
      id: "device-pairing-code",
      name: t.pairingCommand,
      icon: "smartphone",
      callback: () => {
        new PairingModal(this.app, this, "export").open();
      },
    });

    this.addCommand({
      id: "switch-cloud-provider",
      name: t.switchProviderCommand,
      icon: "repeat",
      callback: async () => {
        this.settings.activeProvider =
          this.settings.activeProvider === "googledrive"
            ? "baidunetdisk"
            : "googledrive";
        await this.saveSettings();
        const prov = this.getActiveProvider();
        new Notice(t.providerChanged(prov.displayName));
        this.updateStatusBarIdle();
      },
    });

    // 5. Vault File Watcher + Startup Sync + Interval Sync (after workspace layout is ready)
    this.app.workspace.onLayoutReady(() => {
      this.registerVaultWatchers();
      this.refreshAutoSyncSchedules();

      if (
        this.settings.autoSync.syncOnStartup &&
        this.getActiveProvider().isAuthenticated()
      ) {
        const delayMs = Math.max(1, this.settings.autoSync.startupDelaySec || 4) * 1000;
        this.startupTimerId = window.setTimeout(() => {
          this.triggerSync("auto").catch(() => undefined);
        }, delayMs);
      } else {
        this.updateStatusBarIdle();
      }
    });
  }

  onunload(): void {
    if (this.intervalTimerId !== null) {
      window.clearInterval(this.intervalTimerId);
      this.intervalTimerId = null;
    }
    if (this.debounceTimerId !== null) {
      window.clearTimeout(this.debounceTimerId);
      this.debounceTimerId = null;
    }
    if (this.startupTimerId !== null) {
      window.clearTimeout(this.startupTimerId);
      this.startupTimerId = null;
    }
    this.progressListeners.clear();
  }

  getActiveProvider(): CloudStorageProvider {
    return this.settings.activeProvider === "baidunetdisk"
      ? this.baiduNetdiskProvider
      : this.googleDriveProvider;
  }

  onSyncProgress(listener: (prog: SyncProgress) => void): () => void {
    this.progressListeners.add(listener);
    return () => {
      this.progressListeners.delete(listener);
    };
  }

  private emitProgress(prog: SyncProgress): void {
    for (const fn of this.progressListeners) {
      try {
        fn(prog);
      } catch {
        // Ignore UI listener error
      }
    }
  }

  async triggerSync(
    source: "manual" | "auto",
    forceMode: "normal" | "force-pull" | "force-push" = "normal"
  ): Promise<void> {
    if (this.syncEngine.isSyncing()) {
      if (source === "manual") {
        new Notice(t.syncInProgress);
      }
      return;
    }

    const provider = this.getActiveProvider();
    if (!provider.isAuthenticated()) {
      if (source === "manual") {
        new Notice(t.authorizeFirst(provider.displayName));
      }
      return;
    }

    this.setRibbonSpinning(true);

    try {
      const summary = await this.syncEngine.runSync({
        forceMode,
        onProgress: (prog) => {
          this.emitProgress(prog);
          if (prog.phase === "transferring" && prog.total > 0) {
            this.updateStatusBarText(
              t.syncing(prog.completed, prog.total)
            );
          } else if (prog.phase !== "done" && prog.phase !== "error") {
            this.updateStatusBarText(`🔄 ${prog.message.slice(0, 22)}`);
          }
        },
      });

      const changedTotal =
        summary.uploaded +
        summary.downloaded +
        summary.merged +
        summary.conflicts +
        summary.deletedLocal +
        summary.deletedRemote;

      if (summary.errors.length > 0) {
        this.updateStatusBarText(t.errorsStatus(summary.errors.length));
        if (source === "manual" || changedTotal > 0) {
          new Notice(
            t.errorsNotice(summary.errors.length)
          );
        }
      } else {
        this.updateStatusBarIdle();
        if (source === "manual") {
          new Notice(
            changedTotal === 0
              ? t.upToDate(provider.displayName)
              : t.syncComplete(summary.uploaded, summary.downloaded, summary.merged) +
                  (summary.conflicts > 0 ? t.conflictCount(summary.conflicts) : "")
          );
        } else if (changedTotal > 0) {
          new Notice(
            t.autoSyncComplete(summary.uploaded, summary.downloaded) +
              (summary.merged > 0 ? t.mergeCount(summary.merged) : "")
          );
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.updateStatusBarText(t.syncFailed);
      if (source === "manual") {
        new Notice(t.syncFailedDetail(msg));
      }
    } finally {
      this.setRibbonSpinning(false);
    }
  }

  refreshAutoSyncSchedules(): void {
    if (this.intervalTimerId !== null) {
      window.clearInterval(this.intervalTimerId);
      this.intervalTimerId = null;
    }

    const mins = this.settings.autoSync.intervalMinutes;
    if (mins > 0) {
      this.intervalTimerId = window.setInterval(() => {
        if (!this.syncEngine.isSyncing() && this.getActiveProvider().isAuthenticated()) {
          this.triggerSync("auto").catch(() => undefined);
        }
      }, mins * 60 * 1000);
      this.registerInterval(this.intervalTimerId);
    }
  }

  private registerVaultWatchers(): void {
    const onVaultChange = (file: TAbstractFile, oldPath?: string) => {
      if (!this.settings.autoSync.syncOnFileChange) return;
      if (!this.getActiveProvider().isAuthenticated()) return;

      const path = normalizeVaultPath(file.path);
      if (this.syncEngine.isPathSuppressed(path)) return;
      if (oldPath && this.syncEngine.isPathSuppressed(oldPath)) return;

      const filter = new SyncPathFilter(
        this.settings.selective,
        this.app.vault.configDir
      );
      if (!filter.shouldSyncPath(path)) return;

      if (this.debounceTimerId !== null) {
        window.clearTimeout(this.debounceTimerId);
      }
      const waitMs = Math.max(5, this.settings.autoSync.debounceSeconds || 10) * 1000;
      this.debounceTimerId = window.setTimeout(() => {
        this.debounceTimerId = null;
        if (!this.syncEngine.isSyncing()) {
          this.triggerSync("auto").catch(() => undefined);
        }
      }, waitMs);
    };

    this.registerEvent(this.app.vault.on("modify", (f) => onVaultChange(f)));
    this.registerEvent(this.app.vault.on("create", (f) => onVaultChange(f)));
    this.registerEvent(this.app.vault.on("delete", (f) => onVaultChange(f)));
    this.registerEvent(
      this.app.vault.on("rename", (f, oldPath) => onVaultChange(f, oldPath))
    );
  }

  private setRibbonSpinning(spinning: boolean): void {
    if (!this.ribbonIconEl) return;
    if (spinning) {
      setIcon(this.ribbonIconEl, "refresh-cw");
      this.ribbonIconEl.addClass("cvs-spinning");
    } else {
      this.ribbonIconEl.removeClass("cvs-spinning");
      setIcon(this.ribbonIconEl, "cloud");
    }
  }

  private updateStatusBarIdle(): void {
    const prov = this.getActiveProvider();
    const last = this.stateDB.providerStates[prov.id]?.lastSyncAt;
    if (!prov.isAuthenticated()) {
      this.updateStatusBarText(t.signedOutStatus(prov.displayName));
      return;
    }
    if (last) {
      const d = new Date(last);
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      this.updateStatusBarText(`☁️ ${prov.displayName} ${hh}:${mm}`);
    } else {
      this.updateStatusBarText(t.readyStatus(prov.displayName));
    }
  }

  private updateStatusBarText(text: string): void {
    if (this.statusBarEl) {
      this.statusBarEl.setText(text);
    }
  }

  // ===========================================================================
  // Settings & Separate Per-Device SyncStateDB Persistence
  // ===========================================================================
  async loadSettings(): Promise<void> {
    const rawSaved = (await this.loadData()) as Partial<CloudVaultSyncSettings> | null;
    const saved: Partial<CloudVaultSyncSettings> =
      rawSaved && typeof rawSaved === "object" ? rawSaved : {};
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...saved,
      googleDrive: {
        ...DEFAULT_SETTINGS.googleDrive,
        ...(saved.googleDrive ?? {}),
      },
      baiduNetdisk: {
        ...DEFAULT_SETTINGS.baiduNetdisk,
        ...(saved.baiduNetdisk ?? {}),
      },
      encryption: {
        ...DEFAULT_SETTINGS.encryption,
        ...(saved.encryption ?? {}),
      },
      selective: {
        ...DEFAULT_SETTINGS.selective,
        ...(saved.selective ?? {}),
      },
      autoSync: {
        ...DEFAULT_SETTINGS.autoSync,
        ...(saved.autoSync ?? {}),
      },
      versionHistory: {
        ...DEFAULT_SETTINGS.versionHistory,
        ...(saved.versionHistory ?? {}),
      },
    };

    // Seed vault subfolder default from actual vault name on first run
    if (
      !saved.baiduNetdisk?.vaultSubfolder &&
      this.app?.vault?.getName
    ) {
      const vName = this.app.vault
        .getName()
        .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, "_");
      if (vName) {
        this.settings.baiduNetdisk.vaultSubfolder = vName;
      }
    }
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  private getStateFilePath(): string {
    return normalizeVaultPath(
      `${this.app.vault.configDir}/plugins/${PLUGIN_ID}/sync-state.json`
    );
  }

  async loadStateDB(): Promise<void> {
    const path = this.getStateFilePath();
    try {
      if (await this.app.vault.adapter.exists(path)) {
        const raw = await this.app.vault.adapter.read(path);
        const parsed = JSON.parse(raw) as SyncStateDB;
        if (parsed && typeof parsed === "object" && parsed.providerStates) {
          this.stateDB = {
            schemaVersion: 1,
            deviceId: parsed.deviceId || randomId(8),
            providerStates: parsed.providerStates || {},
            recentLogs: Array.isArray(parsed.recentLogs) ? parsed.recentLogs : [],
          };
          return;
        }
      }
    } catch {
      // Fall through to initialize fresh state DB
    }

    this.stateDB = {
      schemaVersion: 1,
      deviceId: randomId(8),
      providerStates: {},
      recentLogs: [],
    };
  }

  async saveStateDB(): Promise<void> {
    const path = this.getStateFilePath();
    const slashIdx = path.lastIndexOf("/");
    if (slashIdx > 0) {
      const parent = path.slice(0, slashIdx);
      if (!(await this.app.vault.adapter.exists(parent))) {
        await this.app.vault.adapter.mkdir(parent).catch(() => undefined);
      }
    }
    await this.app.vault.adapter.write(path, JSON.stringify(this.stateDB));
  }
}
