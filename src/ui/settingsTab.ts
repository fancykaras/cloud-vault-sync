import {
  App,
  Notice,
  Platform,
  PluginSettingTab,
  Setting,
  SettingDefinitionItem,
  SettingGroupItem,
} from "obsidian";
import type CloudVaultSyncPlugin from "../main";
import { formatBytes } from "../providers/provider";
import {
  CloudProviderType,
  ConflictStrategy,
  GoogleScopeMode,
  SyncDirection,
} from "../types";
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

  getControlValue(key: string): unknown {
    const s = this.plugin.settings;
    switch (key) {
      case "activeProvider":
        return s.activeProvider;
      case "deviceName":
        return s.deviceName;
      case "syncDirection":
        return s.syncDirection;
      case "conflictStrategy":
        return s.conflictStrategy;

      // Google Drive
      case "googleDrive.clientId":
        return s.googleDrive.clientId;
      case "googleDrive.scopeMode":
        return s.googleDrive.scopeMode;
      case "googleDrive.rootFolderName":
        return s.googleDrive.rootFolderName;

      // Baidu Netdisk
      case "baiduNetdisk.appKey":
        return s.baiduNetdisk.appKey;
      case "baiduNetdisk.appName":
        return s.baiduNetdisk.appName;
      case "baiduNetdisk.vaultSubfolder":
        return s.baiduNetdisk.vaultSubfolder;

      // Auto sync
      case "autoSync.syncOnStartup":
        return s.autoSync.syncOnStartup;
      case "autoSync.intervalMinutes":
        return String(s.autoSync.intervalMinutes);
      case "autoSync.syncOnFileChange":
        return s.autoSync.syncOnFileChange;
      case "autoSync.debounceSeconds":
        return s.autoSync.debounceSeconds;

      // Encryption
      case "encryption.enabled":
        return s.encryption.enabled;

      // Selective sync
      case "selective.excludedFolders":
        return s.selective.excludedFolders.join("\n");
      case "selective.maxFileSizeMB":
        return s.selective.maxFileSizeMB;
      case "selective.syncImages":
        return s.selective.syncImages;
      case "selective.syncAudio":
        return s.selective.syncAudio;
      case "selective.syncVideo":
        return s.selective.syncVideo;
      case "selective.syncPdf":
        return s.selective.syncPdf;
      case "selective.syncOtherFiles":
        return s.selective.syncOtherFiles;
      case "selective.syncObsidianConfig":
        return s.selective.syncObsidianConfig;
      case "selective.syncMainSettings":
        return s.selective.syncMainSettings;
      case "selective.syncCorePluginSettings":
        return s.selective.syncCorePluginSettings;
      case "selective.syncThemesAndSnippets":
        return s.selective.syncThemesAndSnippets;
      case "selective.syncCommunityPlugins":
        return s.selective.syncCommunityPlugins;

      // Version history
      case "versionHistory.enabled":
        return s.versionHistory.enabled;
      case "versionHistory.maxVersionsPerFile":
        return s.versionHistory.maxVersionsPerFile;
      case "versionHistory.keepDeletedInTrash":
        return s.versionHistory.keepDeletedInTrash;

      default:
        return undefined;
    }
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    const s = this.plugin.settings;
    let shouldRefresh = false;

    switch (key) {
      case "activeProvider":
        s.activeProvider = value as CloudProviderType;
        shouldRefresh = true;
        break;
      case "deviceName":
        s.deviceName = String(value ?? "").trim();
        break;
      case "syncDirection":
        s.syncDirection = value as SyncDirection;
        break;
      case "conflictStrategy":
        s.conflictStrategy = value as ConflictStrategy;
        break;

      // Google Drive
      case "googleDrive.clientId":
        s.googleDrive.clientId = String(value ?? "").trim();
        break;
      case "googleDrive.scopeMode":
        s.googleDrive.scopeMode = value as GoogleScopeMode;
        break;
      case "googleDrive.rootFolderName":
        s.googleDrive.rootFolderName =
          String(value ?? "").trim() || "ObsidianVaultSync";
        s.googleDrive.rootFolderId = "";
        this.plugin.googleDriveProvider.clearFolderCache();
        break;

      // Baidu Netdisk
      case "baiduNetdisk.appKey":
        s.baiduNetdisk.appKey = String(value ?? "").trim();
        break;
      case "baiduNetdisk.appName":
        s.baiduNetdisk.appName = String(value ?? "").trim();
        break;
      case "baiduNetdisk.vaultSubfolder":
        s.baiduNetdisk.vaultSubfolder = String(value ?? "").trim();
        break;

      // Auto sync
      case "autoSync.syncOnStartup":
        s.autoSync.syncOnStartup = Boolean(value);
        break;
      case "autoSync.intervalMinutes":
        s.autoSync.intervalMinutes = Number(value) || 0;
        this.plugin.refreshAutoSyncSchedules();
        break;
      case "autoSync.syncOnFileChange":
        s.autoSync.syncOnFileChange = Boolean(value);
        break;
      case "autoSync.debounceSeconds":
        s.autoSync.debounceSeconds = Number(value) || 10;
        break;

      // Encryption
      case "encryption.enabled":
        s.encryption.enabled = Boolean(value);
        break;

      // Selective sync
      case "selective.excludedFolders":
        s.selective.excludedFolders = String(value ?? "")
          .split(/[\n,]/)
          .map((item) => item.trim())
          .filter(Boolean);
        break;
      case "selective.maxFileSizeMB": {
        const parsed = Number(value);
        if (!Number.isNaN(parsed) && parsed >= 0) {
          s.selective.maxFileSizeMB = parsed;
        }
        break;
      }
      case "selective.syncImages":
        s.selective.syncImages = Boolean(value);
        break;
      case "selective.syncAudio":
        s.selective.syncAudio = Boolean(value);
        break;
      case "selective.syncVideo":
        s.selective.syncVideo = Boolean(value);
        break;
      case "selective.syncPdf":
        s.selective.syncPdf = Boolean(value);
        break;
      case "selective.syncOtherFiles":
        s.selective.syncOtherFiles = Boolean(value);
        break;
      case "selective.syncObsidianConfig":
        s.selective.syncObsidianConfig = Boolean(value);
        shouldRefresh = true;
        break;
      case "selective.syncMainSettings":
        s.selective.syncMainSettings = Boolean(value);
        break;
      case "selective.syncCorePluginSettings":
        s.selective.syncCorePluginSettings = Boolean(value);
        break;
      case "selective.syncThemesAndSnippets":
        s.selective.syncThemesAndSnippets = Boolean(value);
        break;
      case "selective.syncCommunityPlugins":
        s.selective.syncCommunityPlugins = Boolean(value);
        break;

      // Version history
      case "versionHistory.enabled":
        s.versionHistory.enabled = Boolean(value);
        break;
      case "versionHistory.maxVersionsPerFile":
        s.versionHistory.maxVersionsPerFile = Number(value) || 5;
        break;
      case "versionHistory.keepDeletedInTrash":
        s.versionHistory.keepDeletedInTrash = Boolean(value);
        break;
    }

    await this.plugin.saveSettings();
    if (shouldRefresh) {
      this.update();
    }
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const configDirLabel = this.app.vault.configDir;
    const activeProv = this.plugin.getActiveProvider();

    return [
      // =======================================================================
      // Group 0: Quick Status & Actions
      // =======================================================================
      {
        type: "group",
        heading: "快速操作与当前状态",
        cls: "cvs-setting-group",
        items: [
          {
            name: activeProv.isAuthenticated()
              ? `当前已连接：${activeProv.displayName}`
              : `尚未授权：${activeProv.displayName}`,
            desc: `支持桌面端与手机端双向增量同步、三路智能合并、端到端 AES-256-GCM 加密、${configDirLabel} 配置同步与历史版本恢复。`,
            aliases: ["sync now", "dashboard", "pairing", "history", "同步"],
            render: (setting: Setting) => {
              setting.settingEl.addClass("cvs-setting-item-multi");
              setting
                .addButton((btn) =>
                  btn
                    .setButtonText("立即同步")
                    .setCta()
                    .onClick(async () => {
                      await this.plugin.triggerSync("manual");
                      this.update();
                    })
                )
                .addButton((btn) =>
                  btn.setButtonText("控制中心").onClick(() => {
                    new SyncDashboardModal(this.app, this.plugin).open();
                  })
                )
                .addButton((btn) =>
                  btn.setButtonText("设备配对码").onClick(() => {
                    new PairingModal(this.app, this.plugin, "export", () => {
                      this.update();
                    }).open();
                  })
                )
                .addButton((btn) =>
                  btn.setButtonText("历史恢复").onClick(() => {
                    new VersionHistoryModal(this.app, this.plugin).open();
                  })
                );
            },
          },
        ],
      },

      // =======================================================================
      // Group 1: Cloud Provider Selection
      // =======================================================================
      {
        type: "group",
        heading: "1. 云存储服务商",
        cls: "cvs-setting-group",
        items: [
          {
            name: "激活的云存储服务商",
            desc: "选择使用 Google Drive 官方 API 或百度网盘开放平台 API 进行双向同步。",
            aliases: ["provider", "google drive", "baidu netdisk", "百度网盘"],
            control: {
              type: "dropdown",
              key: "activeProvider",
              options: {
                googledrive: "Google Drive API",
                baidunetdisk: "百度网盘 API",
              },
            },
          },
        ],
      },

      // =======================================================================
      // Group 1A: Google Drive Configuration
      // =======================================================================
      {
        type: "group",
        heading: "Google Drive API 配置与授权",
        cls: "cvs-setting-group",
        visible: () => this.plugin.settings.activeProvider === "googledrive",
        items: this.buildGoogleDriveItems(),
      },

      // =======================================================================
      // Group 1B: Baidu Netdisk Configuration
      // =======================================================================
      {
        type: "group",
        heading: "百度网盘开放平台 API 配置与授权",
        cls: "cvs-setting-group",
        visible: () => this.plugin.settings.activeProvider === "baidunetdisk",
        items: this.buildBaiduNetdiskItems(),
      },

      // =======================================================================
      // Group 2: Sync Behavior, Auto-Sync & Conflict Resolution
      // =======================================================================
      {
        type: "group",
        heading: "2. 同步模式、自动同步与冲突处理",
        cls: "cvs-setting-group",
        items: [
          {
            name: "本设备显示名称",
            desc: `留空则自动识别为 "${this.plugin.syncEngine.getEffectiveDeviceName()}"，用于标记历史版本和冲突副本来源。`,
            aliases: ["device name", "设备名"],
            control: {
              type: "text",
              key: "deviceName",
              placeholder: "例如：我的台式机 / iPhone 16",
            },
          },
          {
            name: "同步方向",
            desc: "标准多端协作请保持「双向增量同步」。",
            aliases: ["sync direction", "bidirectional"],
            control: {
              type: "dropdown",
              key: "syncDirection",
              options: {
                bidirectional: "双向同步（推荐）",
                "push-only": "仅上传（本地→云端）",
                "pull-only": "仅拉取（云端→本地）",
              },
            },
          },
          {
            name: "多端同时修改冲突解决策略",
            desc: "「三路智能合并」会自动融合同一篇笔记不同段落的修改；若同一行发生重叠冲突则自动保留 .conflict 冲突副本，绝不丢失任何一端文字。",
            aliases: ["conflict", "merge", "三路合并"],
            control: {
              type: "dropdown",
              key: "conflictStrategy",
              options: {
                "smart-merge": "三路智能合并（推荐）",
                "keep-both": "保留双方冲突副本",
                "newer-wins": "较新修改优先",
                "local-wins": "本机优先",
                "remote-wins": "云端优先",
              },
            },
          },
          {
            name: "启动时自动同步",
            desc: "打开软件或手机 App 就绪后自动拉取最新云端变更。",
            aliases: ["startup sync", "auto sync"],
            control: {
              type: "toggle",
              key: "autoSync.syncOnStartup",
            },
          },
          {
            name: "后台定时自动同步间隔",
            desc: "定期检查云端新内容并同步。",
            aliases: ["interval", "schedule", "定时同步"],
            control: {
              type: "dropdown",
              key: "autoSync.intervalMinutes",
              options: {
                "0": "关闭定时同步",
                "1": "每 1 分钟",
                "3": "每 3 分钟",
                "5": "每 5 分钟（推荐）",
                "10": "每 10 分钟",
                "15": "每 15 分钟",
                "30": "每 30 分钟",
                "60": "每 60 分钟",
              },
            },
          },
          {
            name: "编辑笔记后实时自动同步（防抖）",
            desc: "停止输入若干秒后自动在后台增量上传修改。",
            aliases: ["live sync", "debounce", "实时同步"],
            control: {
              type: "toggle",
              key: "autoSync.syncOnFileChange",
            },
          },
          {
            name: "编辑防抖等待时间（秒）",
            desc: "修改文件后静置多少秒触发同步（建议 8 ~ 30 秒）。",
            aliases: ["debounce seconds"],
            control: {
              type: "slider",
              key: "autoSync.debounceSeconds",
              min: 5,
              max: 60,
              step: 5,
            },
          },
        ],
      },

      // =======================================================================
      // Group 3: End-to-End Encryption (E2EE)
      // =======================================================================
      {
        type: "group",
        heading: "3. 端到端加密 (E2EE - AES-256-GCM)",
        cls: "cvs-setting-group",
        items: [
          {
            name: "开启端到端加密同步",
            desc: "开启后所有笔记与附件在本机使用 PBKDF2 + AES-256-GCM 加密后再上传云端。使用百度网盘时强烈建议开启，既保护隐私又可避免网盘内容审查误拦。",
            aliases: ["e2ee", "encryption", "aes", "加密"],
            control: {
              type: "toggle",
              key: "encryption.enabled",
            },
          },
          {
            name: "端到端加密密码",
            desc: "请牢记此密码！电脑端和手机端必须填写完全相同的加密密码；插件会自动校验云端密钥指纹防止密码输错损坏数据。",
            aliases: ["encryption password", "e2ee password", "加密密码"],
            render: (setting: Setting) => {
              setting.addText((t) => {
                t.inputEl.type = "password";
                t.setPlaceholder("输入端到端加密主密码")
                  .setValue(this.plugin.settings.encryption.password)
                  .onChange(async (v) => {
                    this.plugin.settings.encryption.password = v;
                    await this.plugin.saveSettings();
                  });
              });
            },
          },
        ],
      },

      // =======================================================================
      // Group 4: Selective Sync & Vault Configuration Sync
      // =======================================================================
      {
        type: "group",
        heading: `4. 选择性同步与仓库配置 (${configDirLabel}) 同步`,
        cls: "cvs-setting-group",
        items: [
          {
            name: "排除文件夹",
            desc: "每行或用逗号分隔一个相对路径（例如：Archive, Private/Drafts）。",
            aliases: ["exclude folders", "ignore", "排除目录"],
            control: {
              type: "textarea",
              key: "selective.excludedFolders",
              placeholder: ".git\nnode_modules\n.trash",
              rows: 3,
            },
          },
          {
            name: "单文件大小上限 (MB)",
            desc: "超过此体积的大文件将自动跳过同步（填 0 表示不限制）。",
            aliases: ["max file size", "文件大小"],
            control: {
              type: "number",
              key: "selective.maxFileSizeMB",
              min: 0,
              step: 1,
            },
          },
          {
            name: "同步图片文件 (png, jpg, svg, webp 等)",
            aliases: ["sync images", "图片"],
            control: {
              type: "toggle",
              key: "selective.syncImages",
            },
          },
          {
            name: "同步音频文件 (mp3, m4a, wav 等)",
            aliases: ["sync audio", "音频"],
            control: {
              type: "toggle",
              key: "selective.syncAudio",
            },
          },
          {
            name: "同步视频文件 (mp4, mov, webm 等)",
            aliases: ["sync video", "视频"],
            control: {
              type: "toggle",
              key: "selective.syncVideo",
            },
          },
          {
            name: "同步 PDF 文档",
            aliases: ["sync pdf"],
            control: {
              type: "toggle",
              key: "selective.syncPdf",
            },
          },
          {
            name: "同步其他所有类型附件",
            aliases: ["sync other files", "附件"],
            control: {
              type: "toggle",
              key: "selective.syncOtherFiles",
            },
          },
          {
            name: `同步 ${configDirLabel} 仓库配置（主题、快捷键、插件）`,
            desc: "已自动排除本插件本地授权凭证与各设备独立的窗口布局 (workspace.json / workspace-mobile.json)，确保电脑端和手机端互不干扰。",
            aliases: ["sync config", "themes", "plugins", "配置同步"],
            control: {
              type: "toggle",
              key: "selective.syncObsidianConfig",
            },
          },
          {
            name: "↳ 同步编辑器、外观与快捷键设置",
            visible: () => this.plugin.settings.selective.syncObsidianConfig,
            control: {
              type: "toggle",
              key: "selective.syncMainSettings",
            },
          },
          {
            name: "↳ 同步核心插件配置（日记、模板等）",
            visible: () => this.plugin.settings.selective.syncObsidianConfig,
            control: {
              type: "toggle",
              key: "selective.syncCorePluginSettings",
            },
          },
          {
            name: "↳ 同步主题与 CSS 代码片段 (themes / snippets)",
            visible: () => this.plugin.settings.selective.syncObsidianConfig,
            control: {
              type: "toggle",
              key: "selective.syncThemesAndSnippets",
            },
          },
          {
            name: "↳ 同步已安装的第三方社区插件与配置",
            visible: () => this.plugin.settings.selective.syncObsidianConfig,
            control: {
              type: "toggle",
              key: "selective.syncCommunityPlugins",
            },
          },
        ],
      },

      // =======================================================================
      // Group 5: Version History & Deleted File Trash
      // =======================================================================
      {
        type: "group",
        heading: "5. 云端版本历史与误删恢复",
        cls: "cvs-setting-group",
        items: [
          {
            name: "保留文件修改历史快照",
            desc: "覆盖更新文件前自动在云端 .cloud-sync/history 中归档旧版本，支持随时预览与一键回滚。",
            aliases: ["version history", "snapshots", "版本历史"],
            control: {
              type: "toggle",
              key: "versionHistory.enabled",
            },
          },
          {
            name: "单文件最多保留历史版本数",
            aliases: ["max versions"],
            control: {
              type: "slider",
              key: "versionHistory.maxVersionsPerFile",
              min: 1,
              max: 20,
              step: 1,
            },
          },
          {
            name: "删除文件时备份至云端回收站 (.cloud-sync/trash)",
            desc: "防止多端误删重要笔记，可在「历史恢复」面板中一键找回。",
            aliases: ["trash", "deleted files", "回收站"],
            control: {
              type: "toggle",
              key: "versionHistory.keepDeletedInTrash",
            },
          },
        ],
      },
    ];
  }

  private buildGoogleDriveItems(): SettingGroupItem[] {
    const gd = this.plugin.settings.googleDrive;
    const gdProvider = this.plugin.googleDriveProvider;

    return [
      {
        name: "Google Drive API 配置指南",
        desc: "Google Cloud Console 新建项目 → 启用 Google Drive API → OAuth 同意屏幕添加自己为测试用户 → 创建「桌面应用」或「电视和输入受限设备」客户端 ID；手机端推荐使用顶部「设备配对码」一键导入。",
        searchable: false,
        render: (setting: Setting) => {
          if (gd.userEmail) {
            setting.descEl.createDiv({
              text: `当前已绑定账号：${gd.userEmail}`,
              cls: "cvs-badge cvs-badge-ok cvs-mt-12",
            });
          }
        },
      },
      {
        name: "Google OAuth Client ID",
        aliases: ["google client id"],
        control: {
          type: "text",
          key: "googleDrive.clientId",
          placeholder: "xxxx.apps.googleusercontent.com",
        },
      },
      {
        name: "Google OAuth Client Secret",
        desc: "桌面应用或电视设备客户端生成的密钥（纯 PKCE 公共客户端可留空）。",
        aliases: ["google client secret"],
        render: (setting: Setting) => {
          setting.addText((t) => {
            t.inputEl.type = "password";
            t.setPlaceholder("GOCSPX-...")
              .setValue(gd.clientSecret)
              .onChange(async (v) => {
                gd.clientSecret = v.trim();
                await this.plugin.saveSettings();
              });
          });
        },
      },
      {
        name: "API 权限范围 (Scope)",
        desc: "推荐使用 drive.file（仅访问本插件创建的同步目录，安全性更高且支持设备验证码模式）；若需读取您手动上传到云盘的外部文件可选 drive 全盘权限。",
        aliases: ["drive scope", "drive.file"],
        control: {
          type: "dropdown",
          key: "googleDrive.scopeMode",
          options: {
            "drive.file": "drive.file（推荐）",
            drive: "drive（全盘权限）",
          },
        },
      },
      {
        name: "Google Drive 云端同步文件夹名称",
        desc: "位于 Google Drive 根目录下的仓库专属文件夹名称（多台设备请保持同名）。",
        aliases: ["root folder", "云端目录"],
        control: {
          type: "text",
          key: "googleDrive.rootFolderName",
          placeholder: "ObsidianVaultSync",
        },
      },
      {
        name: "Google 账号授权与连接测试",
        desc: "电脑端可一键浏览器回环登录；手机端支持设备验证码登录或配对码导入。",
        aliases: ["google login", "oauth", "authorize"],
        render: (setting: Setting) => {
          setting.settingEl.addClass("cvs-setting-item-multi");
          if (Platform.isDesktopApp) {
            setting.addButton((btn) =>
              btn
                .setButtonText("电脑端一键授权")
                .setCta()
                .onClick(async () => {
                  try {
                    new Notice("正在打开系统浏览器进行 Google 授权...");
                    await gdProvider.authorizeDesktopLoopback();
                    new Notice("✅ Google Drive 授权成功！");
                    this.update();
                  } catch (err) {
                    new Notice(
                      `❌ ${err instanceof Error ? err.message : String(err)}`
                    );
                  }
                })
            );
          }

          setting.addButton((btn) =>
            btn.setButtonText("设备验证码登录").onClick(async () => {
              try {
                const session = await gdProvider.startDeviceCodeFlow();
                new DeviceAuthModal(
                  this.app,
                  "Google Drive",
                  session,
                  (code) => gdProvider.pollDeviceCodeToken(code),
                  () => this.update()
                ).open();
              } catch (err) {
                new Notice(
                  `❌ ${err instanceof Error ? err.message : String(err)}`
                );
              }
            })
          );

          setting.addButton((btn) =>
            btn.setButtonText("测试连接").onClick(async () => {
              new Notice("正在测试 Google Drive 连接...");
              const res = await gdProvider.testConnection();
              if (res.ok) {
                new Notice(
                  `✅ ${res.userDisplay} | 已用 ${formatBytes(
                    res.quotaUsedBytes
                  )} / ${formatBytes(res.quotaTotalBytes)}`
                );
                this.update();
              } else {
                new Notice(`❌ 连接失败: ${res.message}`);
              }
            })
          );

          if (gdProvider.isAuthenticated()) {
            setting.addButton((btn) =>
              btn.setButtonText("退出授权").onClick(async () => {
                gd.accessToken = "";
                gd.refreshToken = "";
                gd.expiresAt = 0;
                gd.userEmail = "";
                await this.plugin.saveSettings();
                new Notice("已清除本机 Google Drive 授权凭证。");
                this.update();
              })
            );
          }
        },
      },
      {
        name: "备用方式：PKCE 回调地址 / Code 手动粘贴",
        desc: "手机浏览器使用桌面客户端登录并跳转到 127.0.0.1 时，直接复制地址栏完整链接粘贴到输入框提交即可。",
        searchable: false,
        render: (setting: Setting) => {
          setting.settingEl.addClass("cvs-setting-item-inline-form");
          let pastedValue = "";
          setting
            .addText((t) =>
              t
                .setPlaceholder("粘贴 http://127.0.0.1/?code=... 或 code")
                .onChange((v) => {
                  pastedValue = v;
                })
            )
            .addButton((btn) =>
              btn.setButtonText("打开授权页").onClick(async () => {
                try {
                  const url = await gdProvider.startManualPkceAuth();
                  window.open(url, "_blank");
                } catch (err) {
                  new Notice(
                    `❌ ${err instanceof Error ? err.message : String(err)}`
                  );
                }
              })
            )
            .addButton((btn) =>
              btn
                .setButtonText("提交")
                .setCta()
                .onClick(async () => {
                  try {
                    await gdProvider.finishManualPkceAuth(pastedValue);
                    new Notice("✅ Google Drive 授权成功！");
                    this.update();
                  } catch (err) {
                    new Notice(
                      `❌ ${err instanceof Error ? err.message : String(err)}`
                    );
                  }
                })
            );
        },
      },
    ];
  }

  private buildBaiduNetdiskItems(): SettingGroupItem[] {
    const bd = this.plugin.settings.baiduNetdisk;
    const bdProvider = this.plugin.baiduNetdiskProvider;

    return [
      {
        name: "百度网盘开放平台配置指南",
        desc: `访问 pan.baidu.com/union 创建应用，获取 AppKey、SecretKey 及应用目录名称。当前完整云端同步路径：${bdProvider.getRemoteBasePath()}`,
        searchable: false,
        render: (setting: Setting) => {
          if (bd.userName) {
            setting.descEl.createDiv({
              text: `当前已绑定百度账号：${bd.userName}`,
              cls: "cvs-badge cvs-badge-ok cvs-mt-12",
            });
          }
        },
      },
      {
        name: "百度网盘 AppKey (Client ID)",
        aliases: ["baidu appkey"],
        control: {
          type: "text",
          key: "baiduNetdisk.appKey",
          placeholder: "输入开放平台 AppKey",
        },
      },
      {
        name: "百度网盘 SecretKey (Client Secret)",
        aliases: ["baidu secretkey"],
        render: (setting: Setting) => {
          setting.addText((t) => {
            t.inputEl.type = "password";
            t.setPlaceholder("输入开放平台 SecretKey")
              .setValue(bd.secretKey)
              .onChange(async (v) => {
                bd.secretKey = v.trim();
                await this.plugin.saveSettings();
              });
          });
        },
      },
      {
        name: "应用目录名称（对应 /apps/<应用名称>）",
        desc: "必须与您在百度网盘开放平台控制台注册的应用目录名称完全一致，否则上传会报目录权限错误。",
        aliases: ["baidu app name", "apps"],
        control: {
          type: "text",
          key: "baiduNetdisk.appName",
          placeholder: "例如：obsidian_sync",
        },
      },
      {
        name: "当前仓库子文件夹名称",
        desc: `实际云端路径：${bdProvider.getRemoteBasePath()}（电脑端与手机端同步同一仓库时请保持一致）。`,
        aliases: ["vault subfolder"],
        control: {
          type: "text",
          key: "baiduNetdisk.vaultSubfolder",
          placeholder: "default_vault",
        },
      },
      {
        name: "百度网盘授权与连接测试",
        desc: "推荐使用扫码 / 设备验证码授权（手机端与电脑端均原生支持自动轮询登录）。",
        aliases: ["baidu login", "qrcode", "oauth"],
        render: (setting: Setting) => {
          setting.settingEl.addClass("cvs-setting-item-multi");
          setting.addButton((btn) =>
            btn
              .setButtonText("扫码 / 验证码登录")
              .setCta()
              .onClick(async () => {
                try {
                  const session = await bdProvider.startDeviceCodeFlow();
                  new DeviceAuthModal(
                    this.app,
                    "百度网盘",
                    session,
                    (code) => bdProvider.pollDeviceCodeToken(code),
                    () => this.update()
                  ).open();
                } catch (err) {
                  new Notice(
                    `❌ ${err instanceof Error ? err.message : String(err)}`
                  );
                }
              })
          );

          setting.addButton((btn) =>
            btn.setButtonText("测试连接与容量").onClick(async () => {
              new Notice("正在测试百度网盘连接...");
              const res = await bdProvider.testConnection();
              if (res.ok) {
                new Notice(
                  `✅ ${res.userDisplay} | 已用 ${formatBytes(
                    res.quotaUsedBytes
                  )} / ${formatBytes(res.quotaTotalBytes)}`
                );
                this.update();
              } else {
                new Notice(`❌ 连接失败: ${res.message}`);
              }
            })
          );

          if (bdProvider.isAuthenticated()) {
            setting.addButton((btn) =>
              btn.setButtonText("退出授权").onClick(async () => {
                bd.accessToken = "";
                bd.refreshToken = "";
                bd.expiresAt = 0;
                bd.userName = "";
                await this.plugin.saveSettings();
                new Notice("已清除本机百度网盘授权凭证。");
                this.update();
              })
            );
          }
        },
      },
      {
        name: "备用方式：OOB 网页授权码模式登录",
        desc: "打开百度 OOB 授权网页后复制页面上显示的授权码并粘贴提交。",
        searchable: false,
        render: (setting: Setting) => {
          setting.settingEl.addClass("cvs-setting-item-inline-form");
          let oobCode = "";
          setting
            .addText((t) =>
              t.setPlaceholder("粘贴百度授权码 Code").onChange((v) => {
                oobCode = v;
              })
            )
            .addButton((btn) =>
              btn.setButtonText("打开 OOB 授权页").onClick(() => {
                try {
                  window.open(bdProvider.getOobAuthorizeUrl(), "_blank");
                } catch (err) {
                  new Notice(
                    `❌ ${err instanceof Error ? err.message : String(err)}`
                  );
                }
              })
            )
            .addButton((btn) =>
              btn
                .setButtonText("提交")
                .setCta()
                .onClick(async () => {
                  try {
                    await bdProvider.exchangeOobCode(oobCode);
                    new Notice("✅ 百度网盘授权成功！");
                    this.update();
                  } catch (err) {
                    new Notice(
                      `❌ ${err instanceof Error ? err.message : String(err)}`
                    );
                  }
                })
            );
        },
      },
    ];
  }
}
