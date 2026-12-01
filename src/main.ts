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
      "Cloud Vault Sync：打开同步中心（按住 Shift 点击可立即同步）",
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
      this.updateStatusBarText("☁️ 云同步就绪");
    }

    // 3. Settings Tab
    this.addSettingTab(new CloudVaultSyncSettingTab(this.app, this));

    // 4. Command Palette Commands (Desktop & Mobile Command Palette / Slash / Toolbar)
    this.addCommand({
      id: "sync-now",
      name: "立即双向同步仓库 (Sync Vault Now)",
      icon: "refresh-cw",
      callback: async () => {
        await this.triggerSync("manual");
      },
    });

    this.addCommand({
      id: "open-sync-dashboard",
      name: "打开云同步控制中心与日志 (Open Sync Dashboard)",
      icon: "cloud",
      callback: () => {
        new SyncDashboardModal(this.app, this).open();
      },
    });

    this.addCommand({
      id: "view-active-file-history",
      name: "查看当前笔记的云端历史版本 (View Active File Version History)",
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
      name: "浏览全部云端历史版本与误删回收站 (Browse Version History & Trash)",
      icon: "archive-restore",
      callback: () => {
        new VersionHistoryModal(this.app, this).open();
      },
    });

    this.addCommand({
      id: "device-pairing-code",
      name: "电脑 ↔ 手机一键加密配对码 (Export / Import Pairing Code)",
      icon: "smartphone",
      callback: () => {
        new PairingModal(this.app, this, "export").open();
      },
    });

    this.addCommand({
      id: "switch-cloud-provider",
      name: "切换激活的云存储服务商 (Google Drive ⇄ 百度网盘)",
      icon: "repeat",
      callback: async () => {
        this.settings.activeProvider =
          this.settings.activeProvider === "googledrive"
            ? "baidunetdisk"
            : "googledrive";
        await this.saveSettings();
        const prov = this.getActiveProvider();
        new Notice(`☁️ 已切换同步服务商至：${prov.displayName}`);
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
        new Notice("⏳ 同步正在进行中，请稍候...");
      }
      return;
    }

    const provider = this.getActiveProvider();
    if (!provider.isAuthenticated()) {
      if (source === "manual") {
        new Notice(`⚠️ 请先在插件设置中完成 ${provider.displayName} 账号授权！`);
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
              `🔄 同步中 ${prog.completed}/${prog.total}`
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
        this.updateStatusBarText(`⚠️ 同步含 ${summary.errors.length} 项错误`);
        if (source === "manual" || changedTotal > 0) {
          new Notice(
            `⚠️ 同步完成但有 ${summary.errors.length} 个错误，点击云图标查看详情。`
          );
        }
      } else {
        this.updateStatusBarIdle();
        if (source === "manual") {
          new Notice(
            changedTotal === 0
              ? `✅ ${provider.displayName} 已是最新状态，无需更新。`
              : `✅ 同步完成：↑${summary.uploaded} ↓${summary.downloaded} ⇄${summary.merged}` +
                  (summary.conflicts > 0 ? ` ⚠️冲突${summary.conflicts}` : "")
          );
        } else if (changedTotal > 0) {
          new Notice(
            `☁️ 自动同步完成：↑${summary.uploaded} ↓${summary.downloaded}` +
              (summary.merged > 0 ? ` ⇄合并${summary.merged}` : "")
          );
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.updateStatusBarText("⚠️ 同步失败");
      if (source === "manual") {
        new Notice(`❌ 同步失败: ${msg}`);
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
      this.updateStatusBarText(`☁️ ${prov.displayName}: 未登录`);
      return;
    }
    if (last) {
      const d = new Date(last);
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      this.updateStatusBarText(`☁️ ${prov.displayName} ${hh}:${mm}`);
    } else {
      this.updateStatusBarText(`☁️ ${prov.displayName} 就绪`);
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
