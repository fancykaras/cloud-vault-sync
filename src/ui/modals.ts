import { t } from "../i18n";
import { App, ButtonComponent, Modal, Notice, TFile } from "obsidian";
import type CloudVaultSyncPlugin from "../main";
import { exportPairingCode, importPairingCode } from "../crypto/pairing";
import { DeviceCodeSession, formatBytes } from "../providers/provider";
import { isMergeableTextPath } from "../sync/filter";
import { PlannedSyncAction, RemoteHistoryItem, SyncProgress } from "../types";

// ============================================================================
// 0. Native Obsidian Confirmation Modal (avoids window.confirm)
// ============================================================================
class ConfirmActionModal extends Modal {
  constructor(
    app: App,
    private titleText: string,
    private messageText: string,
    private confirmLabel: string,
    private onConfirm: () => Promise<void> | void
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("cvs-modal");
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.titleText });
    contentEl.createEl("p", { text: this.messageText, cls: "cvs-card-sub" });

    const row = contentEl.createDiv({ cls: "cvs-action-row" });
    new ButtonComponent(row)
      .setButtonText(t.cancel)
      .onClick(() => this.close());

    new ButtonComponent(row)
      .setButtonText(this.confirmLabel)
      .setClass("mod-warning")
      .onClick(async () => {
        this.close();
        await this.onConfirm();
      });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

// ============================================================================
// 1. Interactive OAuth Device Code Modal (Baidu QR/Code & Google Device Code)
// ============================================================================
export class DeviceAuthModal extends Modal {
  private pollTimer: number | null = null;
  private closed = false;

  constructor(
    app: App,
    private providerLabel: string,
    private session: DeviceCodeSession,
    private pollFn: (deviceCode: string) => Promise<"pending" | "completed">,
    private onSuccess: () => void
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("cvs-modal");
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: t.deviceAuthTitle(this.providerLabel) });

    contentEl.createEl("p", {
      text: t.deviceAuthHelp,
      cls: "cvs-card-sub",
    });

    if (this.session.qrCodeUrl) {
      const qrWrap = contentEl.createDiv({ cls: "cvs-qr-box" });
      qrWrap.createEl("img", {
        attr: {
          src: this.session.qrCodeUrl,
          alt: t.qrAlt,
        },
      });
      qrWrap.createSpan({
        text: t.scanQr,
        cls: "cvs-qr-caption",
      });
    }

    const codeCard = contentEl.createDiv({ cls: "cvs-card" });
    codeCard.createDiv({
      text: t.copyCodeHelp,
      cls: "cvs-card-sub",
    });
    codeCard.createDiv({
      text: this.session.userCode,
      cls: "cvs-code-box cvs-user-code",
    });

    const btnRow = codeCard.createDiv({ cls: "cvs-action-row" });
    new ButtonComponent(btnRow)
      .setButtonText(t.copyDeviceCode)
      .onClick(async () => {
        await navigator.clipboard.writeText(this.session.userCode);
        new Notice(t.deviceCodeCopied);
      });

    new ButtonComponent(btnRow)
      .setButtonText(t.openVerification)
      .setCta()
      .onClick(() => {
        window.open(this.session.verificationUrl, "_blank");
      });

    const statusEl = contentEl.createDiv({
      text: t.waitingForAuth,
      cls: "cvs-card-sub cvs-status-strong",
    });

    const intervalMs = Math.max(4, this.session.intervalSec || 5) * 1000;
    const deadline = Date.now() + (this.session.expiresIn || 600) * 1000;

    const tick = async () => {
      if (this.closed) return;
      if (Date.now() > deadline) {
        statusEl.setText(t.codeExpired);
        return;
      }

      try {
        const res = await this.pollFn(this.session.deviceCode);
        if (this.closed) return;
        if (res === "completed") {
          statusEl.setText(t.authComplete);
          new Notice(t.providerAuthorized(this.providerLabel));
          this.onSuccess();
          this.close();
          return;
        }
      } catch (err) {
        if (this.closed) return;
        const msg = err instanceof Error ? err.message : String(err);
        statusEl.setText(t.authFailed(msg));
        return;
      }

      this.pollTimer = window.setTimeout(() => {
        void tick();
      }, intervalMs);
    };

    this.pollTimer = window.setTimeout(() => {
      void tick();
    }, intervalMs);
  }

  onClose(): void {
    this.closed = true;
    if (this.pollTimer !== null) {
      window.clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    this.contentEl.empty();
  }
}

// ============================================================================
// 2. PC <-> Mobile Encrypted One-Click Pairing Modal
// ============================================================================
export class PairingModal extends Modal {
  private mode: "export" | "import" = "export";

  constructor(
    app: App,
    private plugin: CloudVaultSyncPlugin,
    initialMode: "export" | "import" = "export",
    private onImported?: () => void
  ) {
    super(app);
    this.mode = initialMode;
  }

  onOpen(): void {
    this.modalEl.addClass("cvs-modal");
    this.render();
  }

  private render(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: t.pairingTitle });

    const tabs = contentEl.createDiv({ cls: "cvs-provider-tabs" });
    const expBtn = tabs.createEl("button", {
      text: t.exportPairing,
      cls: `cvs-tab-btn ${this.mode === "export" ? "is-active" : ""}`,
    });
    const impBtn = tabs.createEl("button", {
      text: t.importPairing,
      cls: `cvs-tab-btn ${this.mode === "import" ? "is-active" : ""}`,
    });

    expBtn.onclick = () => {
      this.mode = "export";
      this.render();
    };
    impBtn.onclick = () => {
      this.mode = "import";
      this.render();
    };

    if (this.mode === "export") {
      const card = contentEl.createDiv({ cls: "cvs-card" });
      card.createDiv({
        text: t.exportHelp,
        cls: "cvs-card-sub",
      });

      const pinInput = card.createEl("input", {
        type: "password",
        placeholder: t.temporaryPassphrase,
        cls: "cvs-full-input",
      });

      const outputArea = card.createEl("textarea", {
        placeholder: t.pendingCode,
        cls: "cvs-mono-textarea",
        attr: {
          rows: "5",
          readonly: "true",
        },
      });

      const actions = card.createDiv({ cls: "cvs-action-row" });
      new ButtonComponent(actions)
        .setButtonText(t.generateCode)
        .setCta()
        .onClick(async () => {
          try {
            const code = await exportPairingCode(
              this.plugin.settings,
              pinInput.value
            );
            outputArea.value = code;
            await navigator.clipboard.writeText(code);
            new Notice(t.pairingGenerated);
          } catch (err) {
            new Notice(`❌ ${err instanceof Error ? err.message : String(err)}`);
          }
        });

      new ButtonComponent(actions)
        .setButtonText(t.copyPairingCode)
        .onClick(async () => {
          if (!outputArea.value) {
            new Notice(t.generateFirst);
            return;
          }
          await navigator.clipboard.writeText(outputArea.value);
          new Notice(t.pairingCopied);
        });
    } else {
      const card = contentEl.createDiv({ cls: "cvs-card" });
      card.createDiv({
        text: t.importHelp,
        cls: "cvs-card-sub",
      });

      const codeArea = card.createEl("textarea", {
        placeholder: t.pastePairingCode,
        cls: "cvs-mono-textarea",
        attr: { rows: "5" },
      });

      const pinInput = card.createEl("input", {
        type: "password",
        placeholder: t.pairingPassphrase,
        cls: "cvs-full-input",
      });

      const actions = card.createDiv({ cls: "cvs-action-row" });
      new ButtonComponent(actions)
        .setButtonText(t.importSettings)
        .setCta()
        .onClick(async () => {
          try {
            const imported = await importPairingCode(
              codeArea.value,
              pinInput.value
            );
            Object.assign(this.plugin.settings, imported);
            await this.plugin.saveSettings();
            new Notice(t.pairingImported);
            this.onImported?.();
            this.close();
          } catch (err) {
            new Notice(`❌ ${err instanceof Error ? err.message : String(err)}`);
          }
        });
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

// ============================================================================
// 3. Sync Dashboard & Activity Log Modal (Mobile + Desktop Friendly)
// ============================================================================
export class SyncDashboardModal extends Modal {
  private progressBarEl?: HTMLElement;
  private statusTextEl?: HTMLElement;
  private logContainerEl?: HTMLElement;
  private plannedPreview: PlannedSyncAction[] | null = null;
  private unsubscribeProgress?: () => void;

  constructor(app: App, private plugin: CloudVaultSyncPlugin) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("cvs-modal");
    this.unsubscribeProgress = this.plugin.onSyncProgress((prog) => {
      this.updateProgressUI(prog);
    });
    this.render();
  }

  private render(): void {
    const { contentEl } = this;
    contentEl.empty();

    const provider = this.plugin.getActiveProvider();
    const state =
      this.plugin.stateDB.providerStates[provider.id]?.lastSyncAt || 0;
    const lastSyncStr = state
      ? new Date(state).toLocaleString()
      : t.neverSynced;

    const header = contentEl.createDiv({ cls: "cvs-card-header" });
    header.createEl("h2", {
      text: t.dashboardTitle,
      cls: "cvs-title-reset",
    });
    header.createSpan({
      text: provider.isAuthenticated()
        ? t.authorized(provider.displayName)
        : t.unauthorized(provider.displayName),
      cls: `cvs-badge ${
        provider.isAuthenticated() ? "cvs-badge-ok" : "cvs-badge-warn"
      }`,
    });

    const topCard = contentEl.createDiv({ cls: "cvs-card" });
    topCard.createDiv({
      text: t.deviceInfo(
        this.plugin.syncEngine.getEffectiveDeviceName(),
        lastSyncStr,
        this.plugin.settings.encryption.enabled ? t.encrypted : t.unencrypted
      ),
      cls: "cvs-card-sub",
    });

    const progWrap = topCard.createDiv({ cls: "cvs-progress-wrap" });
    this.progressBarEl = progWrap.createDiv({ cls: "cvs-progress-bar" });
    this.progressBarEl.setCssProps({
      "--cvs-progress": this.plugin.syncEngine.isSyncing() ? "50%" : "0%",
    });

    this.statusTextEl = topCard.createDiv({
      text: this.plugin.syncEngine.isSyncing()
        ? t.syncingNow
        : t.dashboardReady,
      cls: "cvs-card-sub",
    });

    const btnRow = topCard.createDiv({ cls: "cvs-action-row" });

    new ButtonComponent(btnRow)
      .setButtonText(t.runSync)
      .setCta()
      .onClick(async () => {
        this.plannedPreview = null;
        await this.plugin.triggerSync("manual");
        this.renderLogsSection();
      });

    new ButtonComponent(btnRow)
      .setButtonText(t.previewChanges)
      .onClick(async () => {
        try {
          const { actions } = await this.plugin.syncEngine.previewChanges(
            (p) => this.updateProgressUI(p)
          );
          this.plannedPreview = actions;
          this.renderLogsSection();
        } catch (err) {
          new Notice(
            t.previewFailed(err instanceof Error ? err.message : String(err))
          );
        }
      });

    new ButtonComponent(btnRow)
      .setButtonText(t.historyButton)
      .onClick(() => {
        this.close();
        new VersionHistoryModal(this.app, this.plugin).open();
      });

    new ButtonComponent(btnRow)
      .setButtonText(t.pairingButton)
      .onClick(() => {
        new PairingModal(this.app, this.plugin, "export").open();
      });

    // Advanced Force Push / Pull Row
    const advDetails = contentEl.createEl("details", { cls: "cvs-guide" });
    advDetails.createEl("summary", {
      text: t.advancedActions,
    });
    const advRow = advDetails.createDiv({ cls: "cvs-action-row" });

    new ButtonComponent(advRow)
      .setButtonText(t.forceUpload)
      .setClass("mod-warning")
      .onClick(() => {
        new ConfirmActionModal(
          this.app,
          t.forceUploadTitle,
          t.forceUploadWarning,
          t.confirmForceUpload,
          async () => {
            await this.plugin.triggerSync("manual", "force-push");
            this.renderLogsSection();
          }
        ).open();
      });

    new ButtonComponent(advRow)
      .setButtonText(t.forceDownload)
      .setClass("mod-warning")
      .onClick(() => {
        new ConfirmActionModal(
          this.app,
          t.forceDownloadTitle,
          t.forceDownloadWarning,
          t.confirmForceDownload,
          async () => {
            await this.plugin.triggerSync("manual", "force-pull");
            this.renderLogsSection();
          }
        ).open();
      });

    new ButtonComponent(advRow)
      .setButtonText(t.resetBaseline)
      .onClick(async () => {
        this.plugin.stateDB.providerStates[provider.id] = {
          lastSyncAt: 0,
          files: {},
        };
        await this.plugin.saveStateDB();
        new Notice(t.baselineReset);
        this.render();
      });

    this.logContainerEl = contentEl.createDiv();
    this.renderLogsSection();
  }

  private updateProgressUI(prog: SyncProgress): void {
    if (this.statusTextEl) {
      this.statusTextEl.setText(prog.message);
    }
    if (this.progressBarEl) {
      let widthVal = "30%";
      if (prog.phase === "done") {
        widthVal = "100%";
      } else if (prog.total > 0) {
        const pct = Math.min(
          100,
          Math.round((prog.completed / prog.total) * 100)
        );
        widthVal = `${pct}%`;
      } else if (prog.phase === "idle") {
        widthVal = "0%";
      }
      this.progressBarEl.setCssProps({ "--cvs-progress": widthVal });
    }
  }

  private renderLogsSection(): void {
    if (!this.logContainerEl) return;
    this.logContainerEl.empty();

    if (this.plannedPreview !== null) {
      const titleRow = this.logContainerEl.createDiv({
        cls: "cvs-card-header",
      });
      titleRow.createEl("h3", {
        text: t.previewTitle(this.plannedPreview.length),
        cls: "cvs-card-title",
      });
      new ButtonComponent(titleRow)
        .setButtonText(t.backToLog)
        .onClick(() => {
          this.plannedPreview = null;
          this.renderLogsSection();
        });

      const list = this.logContainerEl.createDiv({ cls: "cvs-log-list" });
      if (this.plannedPreview.length === 0) {
        list.createDiv({
          text: t.noChanges,
          cls: "cvs-card-sub cvs-center-empty",
        });
        return;
      }

      for (const item of this.plannedPreview) {
        const row = list.createDiv({ cls: "cvs-log-item" });
        const left = row.createDiv();
        left.createSpan({
          text: this.actionLabel(item.type),
          cls: `cvs-badge cvs-mr-6 ${this.actionBadgeClass(item.type)}`,
        });
        left.createSpan({ text: item.path, cls: "cvs-log-path" });
        row.createSpan({ text: item.reason, cls: "cvs-log-time" });
      }
      return;
    }

    const logHeader = this.logContainerEl.createDiv({
      cls: "cvs-card-header",
    });
    logHeader.createEl("h3", {
      text: t.activityTitle(this.plugin.stateDB.recentLogs.length),
      cls: "cvs-card-title",
    });
    if (this.plugin.stateDB.recentLogs.length > 0) {
      new ButtonComponent(logHeader)
        .setButtonText(t.clearLog)
        .onClick(async () => {
          this.plugin.stateDB.recentLogs = [];
          await this.plugin.saveStateDB();
          this.renderLogsSection();
        });
    }

    const list = this.logContainerEl.createDiv({ cls: "cvs-log-list" });
    if (this.plugin.stateDB.recentLogs.length === 0) {
      list.createDiv({
        text: t.noActivity,
        cls: "cvs-card-sub cvs-center-empty",
      });
      return;
    }

    for (const entry of this.plugin.stateDB.recentLogs.slice(0, 120)) {
      const row = list.createDiv({ cls: "cvs-log-item" });
      const left = row.createDiv();
      left.createSpan({
        text: this.actionLabel(entry.action),
        cls: `cvs-badge cvs-mr-6 ${this.actionBadgeClass(entry.action)}`,
      });
      left.createSpan({ text: entry.path, cls: "cvs-log-path" });
      if (entry.detail) {
        left.createDiv({
          text: entry.detail,
          cls: "cvs-card-sub cvs-detail-text",
        });
      }
      row.createSpan({
        text: new Date(entry.timestamp).toLocaleTimeString(),
        cls: "cvs-log-time",
      });
    }
  }

  private actionLabel(action: string): string {
    switch (action) {
      case "upload":
        return t.uploadAction;
      case "download":
        return t.downloadAction;
      case "merge":
        return t.mergeAction;
      case "conflict":
      case "conflict-copy":
        return t.conflictAction;
      case "delete-local":
        return t.deleteLocalAction;
      case "delete-remote":
        return t.deleteRemoteAction;
      case "update-baseline":
        return t.baselineAction;
      case "error":
        return t.errorAction;
      default:
        return t.infoAction;
    }
  }

  private actionBadgeClass(action: string): string {
    switch (action) {
      case "upload":
      case "download":
      case "update-baseline":
        return "cvs-badge-info";
      case "merge":
        return "cvs-badge-ok";
      case "conflict":
      case "conflict-copy":
      case "delete-local":
      case "delete-remote":
        return "cvs-badge-warn";
      case "error":
        return "cvs-badge-err";
      default:
        return "cvs-badge-info";
    }
  }

  onClose(): void {
    this.unsubscribeProgress?.();
    this.contentEl.empty();
  }
}

// ============================================================================
// 4. Version History & Deleted File Trash Recovery Modal
// ============================================================================
export class VersionHistoryModal extends Modal {
  private filterCurrentFileOnly = false;
  private items: RemoteHistoryItem[] = [];
  private selectedItem: RemoteHistoryItem | null = null;

  constructor(
    app: App,
    private plugin: CloudVaultSyncPlugin,
    private initialPath?: string
  ) {
    super(app);
    if (initialPath) {
      this.filterCurrentFileOnly = true;
    }
  }

  async onOpen(): Promise<void> {
    this.modalEl.addClass("cvs-modal");
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: t.historyTitle });

    const activeFile = this.app.workspace.getActiveFile();
    const targetPath = this.initialPath || activeFile?.path;

    if (targetPath) {
      const filterTabs = contentEl.createDiv({ cls: "cvs-provider-tabs" });
      const curBtn = filterTabs.createEl("button", {
        text: t.currentFile(targetPath.split("/").pop()),
        cls: `cvs-tab-btn ${this.filterCurrentFileOnly ? "is-active" : ""}`,
      });
      const allBtn = filterTabs.createEl("button", {
        text: t.vaultHistory,
        cls: `cvs-tab-btn ${!this.filterCurrentFileOnly ? "is-active" : ""}`,
      });

      curBtn.onclick = () => {
        this.filterCurrentFileOnly = true;
        this.selectedItem = null;
        void this.loadSnapshots(targetPath);
      };
      allBtn.onclick = () => {
        this.filterCurrentFileOnly = false;
        this.selectedItem = null;
        void this.loadSnapshots(undefined);
      };
    }

    await this.loadSnapshots(this.filterCurrentFileOnly ? targetPath : undefined);
  }

  private async loadSnapshots(filterPath?: string): Promise<void> {
    const { contentEl } = this;
    let bodyEl = contentEl.querySelector<HTMLElement>(".cvs-history-body");
    if (!bodyEl) {
      bodyEl = contentEl.createDiv({ cls: "cvs-history-body" });
    }
    bodyEl.empty();

    const provider = this.plugin.getActiveProvider();
    if (!provider.isAuthenticated()) {
      bodyEl.createDiv({
        text: t.authorizeForHistory,
        cls: "cvs-card-sub",
      });
      return;
    }

    const loading = bodyEl.createDiv({
      text: t.loadingHistory(provider.displayName),
      cls: "cvs-card-sub",
    });

    try {
      this.items = await this.plugin.historyManager.listSnapshots(
        provider,
        filterPath
      );
      loading.remove();
    } catch (err) {
      loading.setText(
        t.loadFailed(err instanceof Error ? err.message : String(err))
      );
      return;
    }

    if (this.items.length === 0) {
      bodyEl.createDiv({
        text: t.noHistory,
        cls: "cvs-card-sub cvs-center-empty",
      });
      return;
    }

    const listEl = bodyEl.createDiv({ cls: "cvs-log-list" });
    const previewContainer = bodyEl.createDiv();

    for (const item of this.items) {
      const row = listEl.createDiv({ cls: "cvs-log-item cvs-clickable-row" });

      const left = row.createDiv();
      left.createSpan({
        text: item.kind === "deleted" ? t.trash : t.history,
        cls: `cvs-badge cvs-mr-6 ${
          item.kind === "deleted" ? "cvs-badge-warn" : "cvs-badge-info"
        }`,
      });
      left.createSpan({ text: item.originalPath, cls: "cvs-log-path" });
      left.createDiv({
        text: t.snapshotInfo(item.device, formatBytes(item.size)),
        cls: "cvs-card-sub cvs-detail-text",
      });

      row.createSpan({
        text: new Date(item.timestamp).toLocaleString(),
        cls: "cvs-log-time",
      });

      row.onclick = () => {
        this.selectedItem = item;
        void this.renderItemPreview(previewContainer, item);
      };
    }
  }

  private async renderItemPreview(
    container: HTMLElement,
    item: RemoteHistoryItem
  ): Promise<void> {
    container.empty();
    const card = container.createDiv({ cls: "cvs-card cvs-mt-12" });

    card.createEl("h4", {
      text: `${item.originalPath} (${new Date(item.timestamp).toLocaleString()})`,
      cls: "cvs-card-title",
    });

    const status = card.createDiv({
      text: t.readingSnapshot,
      cls: "cvs-card-sub",
    });

    const provider = this.plugin.getActiveProvider();
    try {
      const salt = this.plugin.settings.encryption.enabled
        ? await this.plugin.historyManager.fetchRemoteSalt(provider)
        : undefined;
      const plainBuf = await this.plugin.historyManager.downloadSnapshotPlain(
        provider,
        item,
        this.plugin.settings.encryption.password,
        salt
      );
      status.remove();

      if (isMergeableTextPath(item.originalPath)) {
        const text = new TextDecoder().decode(plainBuf);
        card.createDiv({
          text:
            text.slice(0, 8000) +
            (text.length > 8000 ? t.truncated : ""),
          cls: "cvs-history-preview",
        });
      } else {
        card.createDiv({
          text: t.binaryPreview(formatBytes(plainBuf.byteLength)),
          cls: "cvs-card-sub",
        });
      }

      const actions = card.createDiv({ cls: "cvs-action-row" });
      new ButtonComponent(actions)
        .setButtonText(t.restoreOriginal)
        .setCta()
        .onClick(async () => {
          await this.plugin.syncEngine.writeLocalBinary(
            item.originalPath,
            plainBuf,
            Date.now()
          );
          new Notice(t.fileRestored(item.originalPath));
          const f = this.app.vault.getAbstractFileByPath(item.originalPath);
          if (f instanceof TFile) {
            await this.app.workspace.getLeaf(false).openFile(f);
          }
          this.close();
        });

      new ButtonComponent(actions)
        .setButtonText(t.restoreCopy)
        .onClick(async () => {
          const dot = item.originalPath.lastIndexOf(".");
          const copyPath =
            dot > 0
              ? `${item.originalPath.slice(0, dot)}.restored-${item.timestamp}${item.originalPath.slice(dot)}`
              : `${item.originalPath}.restored-${item.timestamp}`;
          await this.plugin.syncEngine.writeLocalBinary(
            copyPath,
            plainBuf,
            Date.now()
          );
          new Notice(t.copyRestored(copyPath));
          this.close();
        });
    } catch (err) {
      status.setText(
        t.snapshotFailed(err instanceof Error ? err.message : String(err))
      );
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
