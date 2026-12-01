import {
  App,
  ButtonComponent,
  Notice,
  Platform,
  PluginSettingTab,
  Setting,
} from "obsidian";
import type CloudVaultSyncPlugin from "../main";
import { formatBytes } from "../providers/provider";
import { ConflictStrategy, SyncDirection } from "../types";
import {
  DeviceAuthModal,
  PairingModal,
  SyncDashboardModal,
  VersionHistoryModal,
} from "./modals";

export class CloudVaultSyncSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: CloudVaultSyncPlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    // =========================================================================
    // Header & Quick Toolbar
    // =========================================================================
    const hero = containerEl.createDiv({ cls: "cvs-card" });
    const heroHeader = hero.createDiv({ cls: "cvs-card-header" });
    heroHeader.createEl("h2", {
      text: "☁️ Cloud Vault Sync (Google Drive & 百度网盘)",
      attr: { style: "margin:0;" },
    });

    const activeProv = this.plugin.getActiveProvider();
    heroHeader.createSpan({
      text: activeProv.isAuthenticated()
        ? `✅ 当前激活: ${activeProv.displayName}`
        : `⚠️ 未授权: ${activeProv.displayName}`,
      cls: `cvs-badge ${
        activeProv.isAuthenticated() ? "cvs-badge-ok" : "cvs-badge-warn"
      }`,
    });

    hero.createDiv({
      text: "支持桌面端 (Windows/macOS/Linux) 与手机端 (iOS/Android) 双向增量同步、三路智能合并、端到端 AES-256-GCM 加密、.obsidian 配置同步与历史版本恢复。",
      cls: "cvs-card-sub",
    });

    const quickRow = hero.createDiv({ cls: "cvs-action-row" });
    new ButtonComponent(quickRow)
      .setButtonText("🔄 立即同步")
      .setCta()
      .onClick(async () => {
        await this.plugin.triggerSync("manual");
      });

    new ButtonComponent(quickRow)
      .setButtonText("📊 打开同步控制中心")
      .onClick(() => {
        new SyncDashboardModal(this.app, this.plugin).open();
      });

    new ButtonComponent(quickRow)
      .setButtonText("📱 电脑↔手机一键配对码")
      .onClick(() => {
        new PairingModal(this.app, this.plugin, "export", () =>
          this.display()
        ).open();
      });

    new ButtonComponent(quickRow)
      .setButtonText("🕘 历史版本与误删恢复")
      .onClick(() => {
        new VersionHistoryModal(this.app, this.plugin).open();
      });

    // =========================================================================
    // Section 1: Cloud Storage Provider Selection & OAuth Setup
    // =========================================================================
    containerEl.createEl("h3", { text: "1. 云存储服务商与账号授权" });

    const tabs = containerEl.createDiv({ cls: "cvs-provider-tabs" });
    const gdBtn = tabs.createEl("button", {
      text: "🌐 Google Drive 官方 API",
      cls: `cvs-tab-btn ${
        this.plugin.settings.activeProvider === "googledrive" ? "is-active" : ""
      }`,
    });
    const bdBtn = tabs.createEl("button", {
      text: "🐾 百度网盘开放平台 API",
      cls: `cvs-tab-btn ${
        this.plugin.settings.activeProvider === "baidunetdisk" ? "is-active" : ""
      }`,
    });

    gdBtn.onclick = async () => {
      this.plugin.settings.activeProvider = "googledrive";
      await this.plugin.saveSettings();
      this.display();
    };
    bdBtn.onclick = async () => {
      this.plugin.settings.activeProvider = "baidunetdisk";
      await this.plugin.saveSettings();
      this.display();
    };

    if (this.plugin.settings.activeProvider === "googledrive") {
      this.renderGoogleDriveSection(containerEl);
    } else {
      this.renderBaiduNetdiskSection(containerEl);
    }

    // =========================================================================
    // Section 2: Sync Behavior, Auto-Sync & Conflict Resolution
    // =========================================================================
    containerEl.createEl("h3", { text: "2. 同步模式、自动同步与冲突处理" });
    const syncCard = containerEl.createDiv({ cls: "cvs-card" });

    new Setting(syncCard)
      .setName("本设备显示名称")
      .setDesc(
        `留空则自动识别为 "${this.plugin.syncEngine.getEffectiveDeviceName()}"，用于标记历史版本和冲突副本来源。`
      )
      .addText((t) =>
        t
          .setPlaceholder("例如：我的台式机 / iPhone 16")
          .setValue(this.plugin.settings.deviceName)
          .onChange(async (v) => {
            this.plugin.settings.deviceName = v.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(syncCard)
      .setName("同步方向")
      .setDesc("标准多端协作请保持「双向增量同步」。")
      .addDropdown((d) =>
        d
          .addOption("bidirectional", "双向增量同步（同 Obsidian Sync，推荐）")
          .addOption("push-only", "仅单向上传（本机 → 云端）")
          .addOption("pull-only", "仅单向拉取（云端 → 本机）")
          .setValue(this.plugin.settings.syncDirection)
          .onChange(async (v) => {
            this.plugin.settings.syncDirection = v as SyncDirection;
            await this.plugin.saveSettings();
          })
      );

    new Setting(syncCard)
      .setName("多端同时修改冲突解决策略")
      .setDesc(
        "「三路智能合并」会自动融合同一篇笔记不同段落的修改；若同一行发生重叠冲突则自动保留冲突副本，绝不丢失任何一端文字。"
      )
      .addDropdown((d) =>
        d
          .addOption("smart-merge", "三路智能合并 + 重叠时保留冲突副本（强烈推荐）")
          .addOption("keep-both", "始终保留双方版本（生成 .conflict 副本）")
          .addOption("newer-wins", "按修改时间较新者覆盖")
          .addOption("local-wins", "始终以本机修改为准")
          .addOption("remote-wins", "始终以云端版本为准")
          .setValue(this.plugin.settings.conflictStrategy)
          .onChange(async (v) => {
            this.plugin.settings.conflictStrategy = v as ConflictStrategy;
            await this.plugin.saveSettings();
          })
      );

    new Setting(syncCard)
      .setName("启动 Obsidian 时自动同步")
      .setDesc("打开软件或手机 App 就绪后自动拉取最新云端变更。")
      .addToggle((tg) =>
        tg
          .setValue(this.plugin.settings.autoSync.syncOnStartup)
          .onChange(async (v) => {
            this.plugin.settings.autoSync.syncOnStartup = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(syncCard)
      .setName("后台定时自动同步间隔")
      .setDesc("定期检查云端新内容并同步。")
      .addDropdown((d) =>
        d
          .addOption("0", "关闭定时同步")
          .addOption("1", "每 1 分钟")
          .addOption("3", "每 3 分钟")
          .addOption("5", "每 5 分钟（推荐）")
          .addOption("10", "每 10 分钟")
          .addOption("15", "每 15 分钟")
          .addOption("30", "每 30 分钟")
          .addOption("60", "每 60 分钟")
          .setValue(String(this.plugin.settings.autoSync.intervalMinutes))
          .onChange(async (v) => {
            this.plugin.settings.autoSync.intervalMinutes = Number(v);
            await this.plugin.saveSettings();
            this.plugin.refreshAutoSyncSchedules();
          })
      );

    new Setting(syncCard)
      .setName("编辑笔记后实时自动同步（防抖）")
      .setDesc("停止输入若干秒后自动在后台增量上传修改。")
      .addToggle((tg) =>
        tg
          .setValue(this.plugin.settings.autoSync.syncOnFileChange)
          .onChange(async (v) => {
            this.plugin.settings.autoSync.syncOnFileChange = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(syncCard)
      .setName("编辑防抖等待时间（秒）")
      .setDesc("修改文件后静置多少秒触发同步（建议 8 ~ 30 秒）。")
      .addSlider((s) =>
        s
          .setLimits(5, 60, 5)
          .setValue(this.plugin.settings.autoSync.debounceSeconds)
          .setDynamicTooltip()
          .onChange(async (v) => {
            this.plugin.settings.autoSync.debounceSeconds = v;
            await this.plugin.saveSettings();
          })
      );

    // =========================================================================
    // Section 3: End-to-End Encryption (E2EE)
    // =========================================================================
    containerEl.createEl("h3", { text: "3. 端到端加密 (E2EE - AES-256-GCM)" });
    const e2eeCard = containerEl.createDiv({ cls: "cvs-card" });

    new Setting(e2eeCard)
      .setName("开启端到端加密同步")
      .setDesc(
        "开启后所有笔记与附件在本机使用 PBKDF2 + AES-256-GCM 加密后再上传云端。使用百度网盘时强烈建议开启，既保护隐私又可避免网盘内容审查误拦！"
      )
      .addToggle((tg) =>
        tg
          .setValue(this.plugin.settings.encryption.enabled)
          .onChange(async (v) => {
            this.plugin.settings.encryption.enabled = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(e2eeCard)
      .setName("端到端加密密码")
      .setDesc(
        "⚠️ 请牢记此密码！电脑端和手机端必须填写完全相同的加密密码；插件会自动校验云端密钥指纹防止密码输错损坏数据。"
      )
      .addText((t) => {
        t.inputEl.type = "password";
        t.setPlaceholder("输入端到端加密主密码")
          .setValue(this.plugin.settings.encryption.password)
          .onChange(async (v) => {
            this.plugin.settings.encryption.password = v;
            await this.plugin.saveSettings();
          });
      });

    // =========================================================================
    // Section 4: Selective Sync & `.obsidian` Config Sync
    // =========================================================================
    containerEl.createEl("h3", {
      text: "4. 选择性同步与仓库配置 (.obsidian) 同步",
    });
    const selCard = containerEl.createDiv({ cls: "cvs-card" });

    new Setting(selCard)
      .setName("排除文件夹")
      .setDesc("每行或用逗号分隔一个相对路径（例如：Archive, Private/Drafts）。")
      .addTextArea((ta) =>
        ta
          .setPlaceholder(".git\nnode_modules\n.trash")
          .setValue(this.plugin.settings.selective.excludedFolders.join("\n"))
          .onChange(async (v) => {
            this.plugin.settings.selective.excludedFolders = v
              .split(/[\n,]/)
              .map((s) => s.trim())
              .filter(Boolean);
            await this.plugin.saveSettings();
          })
      );

    new Setting(selCard)
      .setName("单文件大小上限 (MB)")
      .setDesc("超过此体积的大文件将自动跳过同步（填 0 表示不限制）。")
      .addText((t) =>
        t
          .setValue(String(this.plugin.settings.selective.maxFileSizeMB))
          .onChange(async (v) => {
            const num = Number(v);
            if (!isNaN(num) && num >= 0) {
              this.plugin.settings.selective.maxFileSizeMB = num;
              await this.plugin.saveSettings();
            }
          })
      );

    new Setting(selCard)
      .setName("同步图片文件 (png, jpg, svg, webp 等)")
      .addToggle((tg) =>
        tg
          .setValue(this.plugin.settings.selective.syncImages)
          .onChange(async (v) => {
            this.plugin.settings.selective.syncImages = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(selCard)
      .setName("同步音频文件 (mp3, m4a, wav 等)")
      .addToggle((tg) =>
        tg
          .setValue(this.plugin.settings.selective.syncAudio)
          .onChange(async (v) => {
            this.plugin.settings.selective.syncAudio = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(selCard)
      .setName("同步视频文件 (mp4, mov, webm 等)")
      .addToggle((tg) =>
        tg
          .setValue(this.plugin.settings.selective.syncVideo)
          .onChange(async (v) => {
            this.plugin.settings.selective.syncVideo = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(selCard).setName("同步 PDF 文档").addToggle((tg) =>
      tg
        .setValue(this.plugin.settings.selective.syncPdf)
        .onChange(async (v) => {
          this.plugin.settings.selective.syncPdf = v;
          await this.plugin.saveSettings();
        })
    );

    new Setting(selCard).setName("同步其他所有类型附件").addToggle((tg) =>
      tg
        .setValue(this.plugin.settings.selective.syncOtherFiles)
        .onChange(async (v) => {
          this.plugin.settings.selective.syncOtherFiles = v;
          await this.plugin.saveSettings();
        })
    );

    new Setting(selCard)
      .setName("⚙️ 同步 .obsidian 仓库配置（主题、快捷键、插件）")
      .setDesc(
        "已自动排除本插件本地授权凭证与各设备独立的窗口布局 (workspace.json / workspace-mobile.json)，确保电脑端和手机端互不干扰。"
      )
      .addToggle((tg) =>
        tg
          .setValue(this.plugin.settings.selective.syncObsidianConfig)
          .onChange(async (v) => {
            this.plugin.settings.selective.syncObsidianConfig = v;
            await this.plugin.saveSettings();
            this.display();
          })
      );

    if (this.plugin.settings.selective.syncObsidianConfig) {
      new Setting(selCard)
        .setName("↳ 同步编辑器、外观与快捷键设置")
        .addToggle((tg) =>
          tg
            .setValue(this.plugin.settings.selective.syncMainSettings)
            .onChange(async (v) => {
              this.plugin.settings.selective.syncMainSettings = v;
              await this.plugin.saveSettings();
            })
        );

      new Setting(selCard)
        .setName("↳ 同步核心插件配置（日记、模板等）")
        .addToggle((tg) =>
          tg
            .setValue(this.plugin.settings.selective.syncCorePluginSettings)
            .onChange(async (v) => {
              this.plugin.settings.selective.syncCorePluginSettings = v;
              await this.plugin.saveSettings();
            })
        );

      new Setting(selCard)
        .setName("↳ 同步主题与 CSS 代码片段 (themes / snippets)")
        .addToggle((tg) =>
          tg
            .setValue(this.plugin.settings.selective.syncThemesAndSnippets)
            .onChange(async (v) => {
              this.plugin.settings.selective.syncThemesAndSnippets = v;
              await this.plugin.saveSettings();
            })
        );

      new Setting(selCard)
        .setName("↳ 同步已安装的第三方社区插件与配置")
        .addToggle((tg) =>
          tg
            .setValue(this.plugin.settings.selective.syncCommunityPlugins)
            .onChange(async (v) => {
              this.plugin.settings.selective.syncCommunityPlugins = v;
              await this.plugin.saveSettings();
            })
        );
    }

    // =========================================================================
    // Section 5: Version History & Deleted File Trash
    // =========================================================================
    containerEl.createEl("h3", { text: "5. 云端版本历史与误删恢复" });
    const histCard = containerEl.createDiv({ cls: "cvs-card" });

    new Setting(histCard)
      .setName("保留文件修改历史快照")
      .setDesc("覆盖更新文件前自动在云端 .cloud-sync/history 中归档旧版本，支持随时预览与一键回滚。")
      .addToggle((tg) =>
        tg
          .setValue(this.plugin.settings.versionHistory.enabled)
          .onChange(async (v) => {
            this.plugin.settings.versionHistory.enabled = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(histCard)
      .setName("单文件最多保留历史版本数")
      .addSlider((s) =>
        s
          .setLimits(1, 20, 1)
          .setValue(this.plugin.settings.versionHistory.maxVersionsPerFile)
          .setDynamicTooltip()
          .onChange(async (v) => {
            this.plugin.settings.versionHistory.maxVersionsPerFile = v;
            await this.plugin.saveSettings();
          })
      );

    new Setting(histCard)
      .setName("删除文件时备份至云端回收站 (.cloud-sync/trash)")
      .setDesc("防止多端误删重要笔记，可在「历史版本与误删恢复」面板中一键找回。")
      .addToggle((tg) =>
        tg
          .setValue(this.plugin.settings.versionHistory.keepDeletedInTrash)
          .onChange(async (v) => {
            this.plugin.settings.versionHistory.keepDeletedInTrash = v;
            await this.plugin.saveSettings();
          })
      );
  }

  // ===========================================================================
  // Google Drive Provider Configuration UI
  // ===========================================================================
  private renderGoogleDriveSection(containerEl: HTMLElement): void {
    const card = containerEl.createDiv({ cls: "cvs-card" });
    const gd = this.plugin.settings.googleDrive;
    const gdProvider = this.plugin.googleDriveProvider;

    const guide = card.createEl("details", { cls: "cvs-guide" });
    guide.createEl("summary", {
      text: "📖 点击查看：Google Drive API 免费申请与电脑/手机配置教程",
    });
    const ol = guide.createEl("ol");
    ol.createEl("li", {
      text: "打开 Google Cloud Console (console.cloud.google.com)，新建项目并在「API 和服务 → 库」中搜索启用 Google Drive API。",
    });
    ol.createEl("li", {
      text: "在「OAuth 同意屏幕」中选择 External（外部），将你自己的 Gmail 添加到「测试用户 (Test users)」列表中。",
    });
    ol.createEl("li", {
      text: "在「凭据 → 创建凭据 → OAuth 客户端 ID」中：推荐选择「桌面应用 (Desktop app)」获取 Client ID 和 Client Secret。",
    });
    ol.createEl("li", {
      text: "【电脑端】点击下方「🖥️ 电脑端一键浏览器授权」即可完成登录；【手机端】无需重复折腾，直接在电脑端点击顶部「📱 电脑↔手机一键配对码」把加密配对码发到手机粘贴导入即可秒连！（或者在 Google Cloud 创建「电视和输入受限设备」客户端，直接在手机端使用设备验证码登录）。",
    });

    if (gd.userEmail) {
      card.createDiv({
        text: `👤 当前已绑定 Google 账号：${gd.userEmail}`,
        cls: "cvs-badge cvs-badge-ok",
        attr: { style: "margin-bottom:10px;" },
      });
    }

    new Setting(card)
      .setName("Google OAuth Client ID")
      .addText((t) =>
        t
          .setPlaceholder("xxxx.apps.googleusercontent.com")
          .setValue(gd.clientId)
          .onChange(async (v) => {
            gd.clientId = v.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(card)
      .setName("Google OAuth Client Secret")
      .setDesc("桌面应用或电视设备客户端生成的密钥（纯 PKCE 公共客户端可留空）。")
      .addText((t) => {
        t.inputEl.type = "password";
        t.setPlaceholder("GOCSPX-...")
          .setValue(gd.clientSecret)
          .onChange(async (v) => {
            gd.clientSecret = v.trim();
            await this.plugin.saveSettings();
          });
      });

    new Setting(card)
      .setName("API 权限范围 (Scope)")
      .setDesc(
        "推荐使用 drive.file（仅访问本插件创建的同步目录，安全性更高且支持电视/受限设备验证码模式）；若需读取您手动上传到云盘的外部文件可选 drive 全盘权限。"
      )
      .addDropdown((d) =>
        d
          .addOption("drive.file", "drive.file（专属应用文件权限，推荐）")
          .addOption("drive", "drive（完整云盘读写权限）")
          .setValue(gd.scopeMode)
          .onChange(async (v) => {
            gd.scopeMode = v as "drive.file" | "drive";
            await this.plugin.saveSettings();
          })
      );

    new Setting(card)
      .setName("Google Drive 云端同步文件夹名称")
      .setDesc("位于 Google Drive 根目录下的仓库专属文件夹名称（多台设备请保持同名）。")
      .addText((t) =>
        t
          .setPlaceholder("ObsidianVaultSync")
          .setValue(gd.rootFolderName)
          .onChange(async (v) => {
            gd.rootFolderName = v.trim() || "ObsidianVaultSync";
            gd.rootFolderId = "";
            gdProvider.clearFolderCache();
            await this.plugin.saveSettings();
          })
      );

    const authRow = card.createDiv({ cls: "cvs-action-row" });

    if (Platform.isDesktopApp) {
      new ButtonComponent(authRow)
        .setButtonText("🖥️ 电脑端一键浏览器授权")
        .setCta()
        .onClick(async () => {
          try {
            new Notice("正在打开系统浏览器进行 Google 授权...");
            await gdProvider.authorizeDesktopLoopback();
            new Notice("✅ Google Drive 授权成功！");
            this.display();
          } catch (err) {
            new Notice(`❌ ${err instanceof Error ? err.message : String(err)}`);
          }
        });
    }

    new ButtonComponent(authRow)
      .setButtonText("📱 设备验证码授权（手机/电脑通用）")
      .onClick(async () => {
        try {
          const session = await gdProvider.startDeviceCodeFlow();
          new DeviceAuthModal(
            this.app,
            "Google Drive",
            session,
            (code) => gdProvider.pollDeviceCodeToken(code),
            () => this.display()
          ).open();
        } catch (err) {
          new Notice(`❌ ${err instanceof Error ? err.message : String(err)}`);
        }
      });

    new ButtonComponent(authRow)
      .setButtonText("🔌 测试连接与空间")
      .onClick(async () => {
        new Notice("正在测试 Google Drive 连接...");
        const res = await gdProvider.testConnection();
        if (res.ok) {
          new Notice(
            `✅ ${res.userDisplay} | 已用 ${formatBytes(
              res.quotaUsedBytes
            )} / ${formatBytes(res.quotaTotalBytes)}`
          );
          this.display();
        } else {
          new Notice(`❌ 连接失败: ${res.message}`);
        }
      });

    if (gdProvider.isAuthenticated()) {
      new ButtonComponent(authRow)
        .setButtonText("退出授权")
        .onClick(async () => {
          gd.accessToken = "";
          gd.refreshToken = "";
          gd.expiresAt = 0;
          gd.userEmail = "";
          await this.plugin.saveSettings();
          new Notice("已清除本机 Google Drive 授权凭证。");
          this.display();
        });
    }

    // Fallback manual PKCE URL paste (works on Mobile with standard Desktop App client ID!)
    const manualDetails = card.createEl("details", { cls: "cvs-guide" });
    manualDetails.createEl("summary", {
      text: "🔗 备用方式：手动打开授权链接并粘贴回调地址 / Code（适合手机端无配对码时使用）",
    });
    manualDetails.createDiv({
      text: "提示：若使用「桌面应用」Client ID 在手机浏览器登录，点击允许后浏览器跳转到 127.0.0.1 显示无法访问属于正常现象！直接全选复制浏览器地址栏中的 http://127.0.0.1/?code=... 完整链接粘贴到下方即可完成登录！",
      cls: "cvs-card-sub",
    });

    const manualRow = manualDetails.createDiv({ cls: "cvs-action-row" });
    const pastedInput = manualDetails.createEl("input", {
      type: "text",
      placeholder: "在此粘贴重定向后的完整 http://127.0.0.1/?code=... 网址或 code 值",
      attr: { style: "width:100%;margin-top:8px;" },
    });

    new ButtonComponent(manualRow)
      .setButtonText("1. 打开 Google 授权页面")
      .onClick(async () => {
        try {
          const url = await gdProvider.startManualPkceAuth();
          window.open(url, "_blank");
        } catch (err) {
          new Notice(`❌ ${err instanceof Error ? err.message : String(err)}`);
        }
      });

    new ButtonComponent(manualRow)
      .setButtonText("2. 提交粘贴的回调网址/Code")
      .setCta()
      .onClick(async () => {
        try {
          await gdProvider.finishManualPkceAuth(pastedInput.value);
          new Notice("✅ Google Drive 授权成功！");
          this.display();
        } catch (err) {
          new Notice(`❌ ${err instanceof Error ? err.message : String(err)}`);
        }
      });
  }

  // ===========================================================================
  // Baidu Netdisk Provider Configuration UI
  // ===========================================================================
  private renderBaiduNetdiskSection(containerEl: HTMLElement): void {
    const card = containerEl.createDiv({ cls: "cvs-card" });
    const bd = this.plugin.settings.baiduNetdisk;
    const bdProvider = this.plugin.baiduNetdiskProvider;

    const guide = card.createEl("details", { cls: "cvs-guide" });
    guide.createEl("summary", {
      text: "📖 点击查看：百度网盘开放平台 API 免费申请与配置教程",
    });
    const ol = guide.createEl("ol");
    ol.createEl("li", {
      text: "访问百度网盘开放平台控制台 (pan.baidu.com/union)，登录并完成个人开发者认证后点击「创建应用」（选择软件/移动或个人工具类应用）。",
    });
    ol.createEl("li", {
      text: "记下应用的 AppKey、SecretKey 以及您填写的「应用名称」（百度网盘规定第三方 API 文件统一存放在「我的应用数据 /apps/<您的应用名称>/」目录下）。",
    });
    ol.createEl("li", {
      text: "在下方填入 AppKey、SecretKey 与应用目录名称，点击「📲 扫码 / 设备验证码授权」（手机端和电脑端均直接支持扫码或验证码自动登录，也可使用顶部「配对码」一键同步配置到手机！）。",
    });

    if (bd.userName) {
      card.createDiv({
        text: `👤 当前已绑定百度网盘账号：${bd.userName}  |  云端路径：${bdProvider.getRemoteBasePath()}`,
        cls: "cvs-badge cvs-badge-ok",
        attr: { style: "margin-bottom:10px;" },
      });
    }

    new Setting(card)
      .setName("百度网盘 AppKey (Client ID)")
      .addText((t) =>
        t
          .setPlaceholder("输入开放平台 AppKey")
          .setValue(bd.appKey)
          .onChange(async (v) => {
            bd.appKey = v.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(card)
      .setName("百度网盘 SecretKey (Client Secret)")
      .addText((t) => {
        t.inputEl.type = "password";
        t.setPlaceholder("输入开放平台 SecretKey")
          .setValue(bd.secretKey)
          .onChange(async (v) => {
            bd.secretKey = v.trim();
            await this.plugin.saveSettings();
          });
      });

    new Setting(card)
      .setName("应用目录名称（对应 /apps/<应用名称>）")
      .setDesc(
        "⚠️ 必须与您在百度网盘开放平台创建应用时注册的应用文件夹名称完全一致，否则上传会报目录权限错误！"
      )
      .addText((t) =>
        t
          .setPlaceholder("例如：obsidian_sync")
          .setValue(bd.appName)
          .onChange(async (v) => {
            bd.appName = v.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(card)
      .setName("当前仓库子文件夹名称")
      .setDesc(
        `实际云端完整路径为：${bdProvider.getRemoteBasePath()}（电脑端与手机端同步同一仓库时请保持一致）。`
      )
      .addText((t) =>
        t
          .setPlaceholder("fyc_vault")
          .setValue(bd.vaultSubfolder)
          .onChange(async (v) => {
            bd.vaultSubfolder = v.trim();
            await this.plugin.saveSettings();
          })
      );

    const authRow = card.createDiv({ cls: "cvs-action-row" });

    new ButtonComponent(authRow)
      .setButtonText("📲 扫码 / 设备验证码授权（手机电脑通用，推荐）")
      .setCta()
      .onClick(async () => {
        try {
          const session = await bdProvider.startDeviceCodeFlow();
          new DeviceAuthModal(
            this.app,
            "百度网盘",
            session,
            (code) => bdProvider.pollDeviceCodeToken(code),
            () => this.display()
          ).open();
        } catch (err) {
          new Notice(`❌ ${err instanceof Error ? err.message : String(err)}`);
        }
      });

    new ButtonComponent(authRow)
      .setButtonText("🔌 测试百度网盘连接与容量")
      .onClick(async () => {
        new Notice("正在测试百度网盘连接...");
        const res = await bdProvider.testConnection();
        if (res.ok) {
          new Notice(
            `✅ ${res.userDisplay} | 已用 ${formatBytes(
              res.quotaUsedBytes
            )} / ${formatBytes(res.quotaTotalBytes)}`
          );
          this.display();
        } else {
          new Notice(`❌ 连接失败: ${res.message}`);
        }
      });

    if (bdProvider.isAuthenticated()) {
      new ButtonComponent(authRow)
        .setButtonText("退出授权")
        .onClick(async () => {
          bd.accessToken = "";
          bd.refreshToken = "";
          bd.expiresAt = 0;
          bd.userName = "";
          await this.plugin.saveSettings();
          new Notice("已清除本机百度网盘授权凭证。");
          this.display();
        });
    }

    // OOB Authorization Code Flow (Alternative)
    const oobDetails = card.createEl("details", { cls: "cvs-guide" });
    oobDetails.createEl("summary", {
      text: "🔑 备用方式：OOB 网页授权码模式登录（打开链接复制授权码粘贴）",
    });

    const oobRow = oobDetails.createDiv({ cls: "cvs-action-row" });
    const oobInput = oobDetails.createEl("input", {
      type: "text",
      placeholder: "在此粘贴网页上显示的百度授权码 (Authorization Code)",
      attr: { style: "width:100%;margin-top:8px;" },
    });

    new ButtonComponent(oobRow)
      .setButtonText("1. 打开百度 OOB 授权网页")
      .onClick(() => {
        try {
          window.open(bdProvider.getOobAuthorizeUrl(), "_blank");
        } catch (err) {
          new Notice(`❌ ${err instanceof Error ? err.message : String(err)}`);
        }
      });

    new ButtonComponent(oobRow)
      .setButtonText("2. 提交授权码完成登录")
      .setCta()
      .onClick(async () => {
        try {
          await bdProvider.exchangeOobCode(oobInput.value);
          new Notice("✅ 百度网盘授权成功！");
          this.display();
        } catch (err) {
          new Notice(`❌ ${err instanceof Error ? err.message : String(err)}`);
        }
      });
  }
}
