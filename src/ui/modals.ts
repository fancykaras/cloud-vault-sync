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
      .setButtonText("取消")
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
    contentEl.createEl("h2", { text: `${this.providerLabel} 设备授权登录` });

    contentEl.createEl("p", {
      text: "请通过以下任一方式完成账号授权，授权完成后本窗口会自动检测并完成登录：",
      cls: "cvs-card-sub",
    });

    if (this.session.qrCodeUrl) {
      const qrWrap = contentEl.createDiv({ cls: "cvs-qr-box" });
      qrWrap.createEl("img", {
        attr: {
          src: this.session.qrCodeUrl,
          alt: "扫码授权二维码",
        },
      });
      qrWrap.createSpan({
        text: "使用百度网盘 App 扫码直接授权",
        cls: "cvs-qr-caption",
      });
    }

    const codeCard = contentEl.createDiv({ cls: "cvs-card" });
    codeCard.createDiv({
      text: "设备验证码（点击下方按钮复制后在网页中输入）：",
      cls: "cvs-card-sub",
    });
    codeCard.createDiv({
      text: this.session.userCode,
      cls: "cvs-code-box cvs-user-code",
    });

    const btnRow = codeCard.createDiv({ cls: "cvs-action-row" });
    new ButtonComponent(btnRow)
      .setButtonText("📋 复制验证码")
      .onClick(async () => {
        await navigator.clipboard.writeText(this.session.userCode);
        new Notice("已复制验证码到剪贴板！");
      });

    new ButtonComponent(btnRow)
      .setButtonText("🌐 打开验证网页")
      .setCta()
      .onClick(() => {
        window.open(this.session.verificationUrl, "_blank");
      });

    const statusEl = contentEl.createDiv({
      text: "⏳ 正在等待您在浏览器或手机 App 中确认授权...",
      cls: "cvs-card-sub cvs-status-strong",
    });

    const intervalMs = Math.max(4, this.session.intervalSec || 5) * 1000;
    const deadline = Date.now() + (this.session.expiresIn || 600) * 1000;

    const tick = async () => {
      if (this.closed) return;
      if (Date.now() > deadline) {
        statusEl.setText("❌ 验证码已过期，请关闭窗口重新发起授权。");
        return;
      }

      try {
        const res = await this.pollFn(this.session.deviceCode);
        if (this.closed) return;
        if (res === "completed") {
          statusEl.setText("✅ 授权成功！");
          new Notice(`✅ ${this.providerLabel} 授权登录成功！`);
          this.onSuccess();
          this.close();
          return;
        }
      } catch (err) {
        if (this.closed) return;
        const msg = err instanceof Error ? err.message : String(err);
        statusEl.setText(`❌ 授权出错: ${msg}`);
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
    contentEl.createEl("h2", { text: "📱 电脑 ↔ 手机 一键加密配对" });

    const tabs = contentEl.createDiv({ cls: "cvs-provider-tabs" });
    const expBtn = tabs.createEl("button", {
      text: "📤 生成配对码（本机已授权）",
      cls: `cvs-tab-btn ${this.mode === "export" ? "is-active" : ""}`,
    });
    const impBtn = tabs.createEl("button", {
      text: "📥 导入配对码（配置当前设备）",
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
        text: "在电脑端完成 Google Drive 或百度网盘授权后，设置一个临时保护口令即可生成加密配对码（AES-256-GCM 加密）。将该配对码发送到手机并在手机端粘贴导入，即可免去在手机上繁琐输入密钥与网页授权！",
        cls: "cvs-card-sub",
      });

      const pinInput = card.createEl("input", {
        type: "password",
        placeholder: "设置临时保护口令（至少 4 位，如 8888）",
        cls: "cvs-full-input",
      });

      const outputArea = card.createEl("textarea", {
        placeholder: "点击下方「生成加密配对码」后将在此显示...",
        cls: "cvs-mono-textarea",
        attr: {
          rows: "5",
          readonly: "true",
        },
      });

      const actions = card.createDiv({ cls: "cvs-action-row" });
      new ButtonComponent(actions)
        .setButtonText("🔐 生成加密配对码")
        .setCta()
        .onClick(async () => {
          try {
            const code = await exportPairingCode(
              this.plugin.settings,
              pinInput.value
            );
            outputArea.value = code;
            await navigator.clipboard.writeText(code);
            new Notice("✅ 已生成并自动复制加密配对码到剪贴板！");
          } catch (err) {
            new Notice(`❌ ${err instanceof Error ? err.message : String(err)}`);
          }
        });

      new ButtonComponent(actions)
        .setButtonText("📋 复制配对码")
        .onClick(async () => {
          if (!outputArea.value) {
            new Notice("请先生成配对码。");
            return;
          }
          await navigator.clipboard.writeText(outputArea.value);
          new Notice("已复制配对码！");
        });
    } else {
      const card = contentEl.createDiv({ cls: "cvs-card" });
      card.createDiv({
        text: "粘贴从另一台设备导出的 OCS-PAIR-V1: 开头配对码，并输入生成时设置的保护口令：",
        cls: "cvs-card-sub",
      });

      const codeArea = card.createEl("textarea", {
        placeholder: "在此粘贴 OCS-PAIR-V1:... 配对码",
        cls: "cvs-mono-textarea",
        attr: { rows: "5" },
      });

      const pinInput = card.createEl("input", {
        type: "password",
        placeholder: "输入生成配对码时设置的保护口令",
        cls: "cvs-full-input",
      });

      const actions = card.createDiv({ cls: "cvs-action-row" });
      new ButtonComponent(actions)
        .setButtonText("✅ 解密并导入配置")
        .setCta()
        .onClick(async () => {
          try {
            const imported = await importPairingCode(
              codeArea.value,
              pinInput.value
            );
            Object.assign(this.plugin.settings, imported);
            await this.plugin.saveSettings();
            new Notice("✅ 配对配置导入成功！现在可以直接点击「立即同步」了。");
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
      : "尚未执行过同步";

    const header = contentEl.createDiv({ cls: "cvs-card-header" });
    header.createEl("h2", {
      text: "☁️ 云端同步控制中心",
      cls: "cvs-title-reset",
    });
    header.createSpan({
      text: provider.isAuthenticated()
        ? `已授权: ${provider.displayName}`
        : `未授权: ${provider.displayName}`,
      cls: `cvs-badge ${
        provider.isAuthenticated() ? "cvs-badge-ok" : "cvs-badge-warn"
      }`,
    });

    const topCard = contentEl.createDiv({ cls: "cvs-card" });
    topCard.createDiv({
      text: `当前设备：${this.plugin.syncEngine.getEffectiveDeviceName()}  |  上次同步：${lastSyncStr}  |  加密：${
        this.plugin.settings.encryption.enabled ? "🔒 E2EE 已开启" : "🔓 明文同步"
      }`,
      cls: "cvs-card-sub",
    });

    const progWrap = topCard.createDiv({ cls: "cvs-progress-wrap" });
    this.progressBarEl = progWrap.createDiv({ cls: "cvs-progress-bar" });
    this.progressBarEl.setCssProps({
      "--cvs-progress": this.plugin.syncEngine.isSyncing() ? "50%" : "0%",
    });

    this.statusTextEl = topCard.createDiv({
      text: this.plugin.syncEngine.isSyncing()
        ? "🔄 正在同步中..."
        : "就绪：点击下方按钮开始双向增量同步或预览变更",
      cls: "cvs-card-sub",
    });

    const btnRow = topCard.createDiv({ cls: "cvs-action-row" });

    new ButtonComponent(btnRow)
      .setButtonText("🔄 立即同步")
      .setCta()
      .onClick(async () => {
        this.plannedPreview = null;
        await this.plugin.triggerSync("manual");
        this.renderLogsSection();
      });

    new ButtonComponent(btnRow)
      .setButtonText("🔍 预览变更")
      .onClick(async () => {
        try {
          const { actions } = await this.plugin.syncEngine.previewChanges(
            (p) => this.updateProgressUI(p)
          );
          this.plannedPreview = actions;
          this.renderLogsSection();
        } catch (err) {
          new Notice(
            `❌ 预览失败: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      });

    new ButtonComponent(btnRow)
      .setButtonText("🕘 历史与恢复")
      .onClick(() => {
        this.close();
        new VersionHistoryModal(this.app, this.plugin).open();
      });

    new ButtonComponent(btnRow)
      .setButtonText("📱 设备配对码")
      .onClick(() => {
        new PairingModal(this.app, this.plugin, "export").open();
      });

    // Advanced Force Push / Pull Row
    const advDetails = contentEl.createEl("details", { cls: "cvs-guide" });
    advDetails.createEl("summary", {
      text: "高级操作（强制覆盖推送 / 强制拉取 / 清空本地同步缓存）",
    });
    const advRow = advDetails.createDiv({ cls: "cvs-action-row" });

    new ButtonComponent(advRow)
      .setButtonText("⬆️ 强制以本机为准推送到云端")
      .setClass("mod-warning")
      .onClick(() => {
        new ConfirmActionModal(
          this.app,
          "确认强制推送到云端",
          "确认以当前设备的本地文件为准强制覆盖云端吗？（云端多出的文件将被移入回收站或删除）",
          "确认强制推送",
          async () => {
            await this.plugin.triggerSync("manual", "force-push");
            this.renderLogsSection();
          }
        ).open();
      });

    new ButtonComponent(advRow)
      .setButtonText("⬇️ 强制以云端为准拉取到本地")
      .setClass("mod-warning")
      .onClick(() => {
        new ConfirmActionModal(
          this.app,
          "确认强制从云端拉取",
          "确认以云端文件为准强制覆盖本机吗？（本机未上传的新文件将被移入回收站）",
          "确认强制拉取",
          async () => {
            await this.plugin.triggerSync("manual", "force-pull");
            this.renderLogsSection();
          }
        ).open();
      });

    new ButtonComponent(advRow)
      .setButtonText("🧹 重置本机同步基线")
      .onClick(async () => {
        this.plugin.stateDB.providerStates[provider.id] = {
          lastSyncAt: 0,
          files: {},
        };
        await this.plugin.saveStateDB();
        new Notice("已重置本机同步基线记录（不会删除任何本地或云端文件）。");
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
        text: `🔍 待同步变更预览 (${this.plannedPreview.length} 项)`,
        cls: "cvs-card-title",
      });
      new ButtonComponent(titleRow)
        .setButtonText("返回活动日志")
        .onClick(() => {
          this.plannedPreview = null;
          this.renderLogsSection();
        });

      const list = this.logContainerEl.createDiv({ cls: "cvs-log-list" });
      if (this.plannedPreview.length === 0) {
        list.createDiv({
          text: "🎉 本地仓库与云端完全一致，无需任何传输！",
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
      text: `📋 最近同步活动日志 (${this.plugin.stateDB.recentLogs.length})`,
      cls: "cvs-card-title",
    });
    if (this.plugin.stateDB.recentLogs.length > 0) {
      new ButtonComponent(logHeader)
        .setButtonText("清空日志")
        .onClick(async () => {
          this.plugin.stateDB.recentLogs = [];
          await this.plugin.saveStateDB();
          this.renderLogsSection();
        });
    }

    const list = this.logContainerEl.createDiv({ cls: "cvs-log-list" });
    if (this.plugin.stateDB.recentLogs.length === 0) {
      list.createDiv({
        text: "暂无同步记录",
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
        return "↑ 上传";
      case "download":
        return "↓ 下载";
      case "merge":
        return "⇄ 智能合并";
      case "conflict":
      case "conflict-copy":
        return "⚠️ 冲突副本";
      case "delete-local":
        return "🗑️ 本地删除";
      case "delete-remote":
        return "🗑️ 云端删除";
      case "update-baseline":
        return "✓ 对齐基线";
      case "error":
        return "❌ 错误";
      default:
        return "ℹ️ 信息";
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
    contentEl.createEl("h2", { text: "🕘 云端版本历史与误删文件恢复" });

    const activeFile = this.app.workspace.getActiveFile();
    const targetPath = this.initialPath || activeFile?.path;

    if (targetPath) {
      const filterTabs = contentEl.createDiv({ cls: "cvs-provider-tabs" });
      const curBtn = filterTabs.createEl("button", {
        text: `📄 当前文件 (${targetPath.split("/").pop()})`,
        cls: `cvs-tab-btn ${this.filterCurrentFileOnly ? "is-active" : ""}`,
      });
      const allBtn = filterTabs.createEl("button", {
        text: "🗂️ 全库历史与已删回收站",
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
        text: "请先完成云盘账号授权后再查询云端历史版本。",
        cls: "cvs-card-sub",
      });
      return;
    }

    const loading = bodyEl.createDiv({
      text: `⏳ 正在从 ${provider.displayName} 加载历史快照与回收站记录...`,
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
        `❌ 加载失败: ${err instanceof Error ? err.message : String(err)}`
      );
      return;
    }

    if (this.items.length === 0) {
      bodyEl.createDiv({
        text: "暂无云端历史快照或已删除文件记录。",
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
        text: item.kind === "deleted" ? "🗑️ 回收站" : "🕒 历史版本",
        cls: `cvs-badge cvs-mr-6 ${
          item.kind === "deleted" ? "cvs-badge-warn" : "cvs-badge-info"
        }`,
      });
      left.createSpan({ text: item.originalPath, cls: "cvs-log-path" });
      left.createDiv({
        text: `设备: ${item.device}  |  大小: ${formatBytes(item.size)}`,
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
      text: "⏳ 正在读取快照内容...",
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
            (text.length > 8000 ? "\n...(预览已截断)" : ""),
          cls: "cvs-history-preview",
        });
      } else {
        card.createDiv({
          text: `二进制文件（大小: ${formatBytes(plainBuf.byteLength)}），支持直接恢复到本地仓库。`,
          cls: "cvs-card-sub",
        });
      }

      const actions = card.createDiv({ cls: "cvs-action-row" });
      new ButtonComponent(actions)
        .setButtonText("♻️ 恢复并覆盖原文件")
        .setCta()
        .onClick(async () => {
          await this.plugin.syncEngine.writeLocalBinary(
            item.originalPath,
            plainBuf,
            Date.now()
          );
          new Notice(`✅ 已恢复文件: ${item.originalPath}`);
          const f = this.app.vault.getAbstractFileByPath(item.originalPath);
          if (f instanceof TFile) {
            await this.app.workspace.getLeaf(false).openFile(f);
          }
          this.close();
        });

      new ButtonComponent(actions)
        .setButtonText("📄 恢复为新副本文件")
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
          new Notice(`✅ 已另存恢复副本: ${copyPath}`);
          this.close();
        });
    } catch (err) {
      status.setText(
        `❌ 快照读取或解密失败: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
