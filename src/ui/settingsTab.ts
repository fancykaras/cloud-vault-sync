import { t } from "../i18n";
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
        heading: t.quickActions,
        cls: "cvs-setting-group",
        items: [
          {
            name: activeProv.isAuthenticated()
              ? t.connected(activeProv.displayName)
              : t.notConnected(activeProv.displayName),
            desc: t.overview(configDirLabel),
            aliases: ["sync now", "dashboard", "pairing", "history", "同步"],
            render: (setting: Setting) => {
              setting.settingEl.addClass("cvs-setting-item-multi");
              setting
                .addButton((btn) =>
                  btn
                    .setButtonText(t.syncNow)
                    .setCta()
                    .onClick(async () => {
                      await this.plugin.triggerSync("manual");
                      this.update();
                    })
                )
                .addButton((btn) =>
                  btn.setButtonText(t.dashboard).onClick(() => {
                    new SyncDashboardModal(this.app, this.plugin).open();
                  })
                )
                .addButton((btn) =>
                  btn.setButtonText(t.devicePairing).onClick(() => {
                    new PairingModal(this.app, this.plugin, "export", () => {
                      this.update();
                    }).open();
                  })
                )
                .addButton((btn) =>
                  btn.setButtonText(t.historyAndRestore).onClick(() => {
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
        heading: t.providerSection,
        cls: "cvs-setting-group",
        items: [
          {
            name: t.activeProvider,
            desc: t.providerHelp,
            aliases: ["provider", "google drive", "baidu netdisk", "百度网盘"],
            control: {
              type: "dropdown",
              key: "activeProvider",
              options: {
                googledrive: "Google Drive API",
                baidunetdisk: t.baiduApi,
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
        heading: t.googleSetup,
        cls: "cvs-setting-group",
        visible: () => this.plugin.settings.activeProvider === "googledrive",
        items: this.buildGoogleDriveItems(),
      },

      // =======================================================================
      // Group 1B: Baidu Netdisk Configuration
      // =======================================================================
      {
        type: "group",
        heading: t.baiduSetup,
        cls: "cvs-setting-group",
        visible: () => this.plugin.settings.activeProvider === "baidunetdisk",
        items: this.buildBaiduNetdiskItems(),
      },

      // =======================================================================
      // Group 2: Sync Behavior, Auto-Sync & Conflict Resolution
      // =======================================================================
      {
        type: "group",
        heading: t.syncSection,
        cls: "cvs-setting-group",
        items: [
          {
            name: t.deviceName,
            desc: t.deviceNameHelp(this.plugin.syncEngine.getEffectiveDeviceName()),
            aliases: ["device name", "设备名"],
            control: {
              type: "text",
              key: "deviceName",
              placeholder: t.deviceNamePlaceholder,
            },
          },
          {
            name: t.direction,
            desc: t.directionHelp,
            aliases: ["sync direction", "bidirectional"],
            control: {
              type: "dropdown",
              key: "syncDirection",
              options: {
                bidirectional: t.twoWay,
                "push-only": t.pushOnly,
                "pull-only": t.pullOnly,
              },
            },
          },
          {
            name: t.conflictStrategy,
            desc: t.conflictHelp,
            aliases: ["conflict", "merge", "三路合并"],
            control: {
              type: "dropdown",
              key: "conflictStrategy",
              options: {
                "smart-merge": t.smartMerge,
                "keep-both": t.keepBoth,
                "newer-wins": t.preferNewer,
                "local-wins": t.preferLocal,
                "remote-wins": t.preferRemote,
              },
            },
          },
          {
            name: t.syncOnStartup,
            desc: t.startupHelp,
            aliases: ["startup sync", "auto sync"],
            control: {
              type: "toggle",
              key: "autoSync.syncOnStartup",
            },
          },
          {
            name: t.interval,
            desc: t.intervalHelp,
            aliases: ["interval", "schedule", "定时同步"],
            control: {
              type: "dropdown",
              key: "autoSync.intervalMinutes",
              options: {
                "0": t.off,
                "1": t.oneMinute,
                "3": t.threeMinutes,
                "5": t.fiveMinutes,
                "10": t.tenMinutes,
                "15": t.fifteenMinutes,
                "30": t.thirtyMinutes,
                "60": t.sixtyMinutes,
              },
            },
          },
          {
            name: t.syncOnChange,
            desc: t.changeHelp,
            aliases: ["live sync", "debounce", "实时同步"],
            control: {
              type: "toggle",
              key: "autoSync.syncOnFileChange",
            },
          },
          {
            name: t.debounce,
            desc: t.debounceHelp,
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
        heading: t.encryptionSection,
        cls: "cvs-setting-group",
        items: [
          {
            name: t.enableEncryption,
            desc: t.encryptionHelp,
            aliases: ["e2ee", "encryption", "aes", "加密"],
            control: {
              type: "toggle",
              key: "encryption.enabled",
            },
          },
          {
            name: t.password,
            desc: t.passwordHelp,
            aliases: ["encryption password", "e2ee password", "加密密码"],
            render: (setting: Setting) => {
              setting.addText((field) => {
                field.inputEl.type = "password";
                field.setPlaceholder(t.passwordPlaceholder)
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
        heading: t.selectiveSection(configDirLabel),
        cls: "cvs-setting-group",
        items: [
          {
            name: t.excludedFolders,
            desc: t.excludedFoldersHelp,
            aliases: ["exclude folders", "ignore", "排除目录"],
            control: {
              type: "textarea",
              key: "selective.excludedFolders",
              placeholder: ".git\nnode_modules\n.trash",
              rows: 3,
            },
          },
          {
            name: t.maxSize,
            desc: t.maxSizeHelp,
            aliases: ["max file size", "文件大小"],
            control: {
              type: "number",
              key: "selective.maxFileSizeMB",
              min: 0,
              step: 1,
            },
          },
          {
            name: t.syncImages,
            aliases: ["sync images", "图片"],
            control: {
              type: "toggle",
              key: "selective.syncImages",
            },
          },
          {
            name: t.syncAudio,
            aliases: ["sync audio", "音频"],
            control: {
              type: "toggle",
              key: "selective.syncAudio",
            },
          },
          {
            name: t.syncVideo,
            aliases: ["sync video", "视频"],
            control: {
              type: "toggle",
              key: "selective.syncVideo",
            },
          },
          {
            name: t.syncPdf,
            aliases: ["sync pdf"],
            control: {
              type: "toggle",
              key: "selective.syncPdf",
            },
          },
          {
            name: t.syncOthers,
            aliases: ["sync other files", "附件"],
            control: {
              type: "toggle",
              key: "selective.syncOtherFiles",
            },
          },
          {
            name: t.syncConfig(configDirLabel),
            desc: t.syncConfigHelp,
            aliases: ["sync config", "themes", "plugins", "配置同步"],
            control: {
              type: "toggle",
              key: "selective.syncObsidianConfig",
            },
          },
          {
            name: t.syncMainSettings,
            visible: () => this.plugin.settings.selective.syncObsidianConfig,
            control: {
              type: "toggle",
              key: "selective.syncMainSettings",
            },
          },
          {
            name: t.syncCore,
            visible: () => this.plugin.settings.selective.syncObsidianConfig,
            control: {
              type: "toggle",
              key: "selective.syncCorePluginSettings",
            },
          },
          {
            name: t.syncThemes,
            visible: () => this.plugin.settings.selective.syncObsidianConfig,
            control: {
              type: "toggle",
              key: "selective.syncThemesAndSnippets",
            },
          },
          {
            name: t.syncPlugins,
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
        heading: t.historySection,
        cls: "cvs-setting-group",
        items: [
          {
            name: t.keepVersions,
            desc: t.keepVersionsHelp,
            aliases: ["version history", "snapshots", "版本历史"],
            control: {
              type: "toggle",
              key: "versionHistory.enabled",
            },
          },
          {
            name: t.maxVersions,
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
            name: t.keepDeleted,
            desc: t.keepDeletedHelp,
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
        name: t.googleGuide,
        desc: t.googleGuideHelp,
        searchable: false,
        render: (setting: Setting) => {
          if (gd.userEmail) {
            setting.descEl.createDiv({
              text: t.connectedAccount(gd.userEmail),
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
        desc: t.googleSecret,
        aliases: ["google client secret"],
        render: (setting: Setting) => {
          setting.addText((field) => {
            field.inputEl.type = "password";
            field.setPlaceholder("GOCSPX-...")
              .setValue(gd.clientSecret)
              .onChange(async (v) => {
                gd.clientSecret = v.trim();
                await this.plugin.saveSettings();
              });
          });
        },
      },
      {
        name: t.driveScope,
        desc: t.scopeHelp,
        aliases: ["drive scope", "drive.file"],
        control: {
          type: "dropdown",
          key: "googleDrive.scopeMode",
          options: {
            "drive.file": t.fileScope,
            drive: t.fullScope,
          },
        },
      },
      {
        name: t.driveFolder,
        desc: t.driveFolderHelp,
        aliases: ["root folder", "云端目录"],
        control: {
          type: "text",
          key: "googleDrive.rootFolderName",
          placeholder: "ObsidianVaultSync",
        },
      },
      {
        name: t.googleAuthorization,
        desc: t.googleAuthHelp,
        aliases: ["google login", "oauth", "authorize"],
        render: (setting: Setting) => {
          setting.settingEl.addClass("cvs-setting-item-multi");
          if (Platform.isDesktopApp) {
            setting.addButton((btn) =>
              btn
                .setButtonText(t.browserAuth)
                .setCta()
                .onClick(async () => {
                  try {
                    new Notice(t.openingBrowser);
                    await gdProvider.authorizeDesktopLoopback();
                    new Notice(t.googleAuthorized);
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
            btn.setButtonText(t.deviceSignIn).onClick(async () => {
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
            btn.setButtonText(t.testConnection).onClick(async () => {
              new Notice(t.testingDrive);
              const res = await gdProvider.testConnection();
              if (res.ok) {
                new Notice(
                  t.quota(
                    res.userDisplay,
                    formatBytes(res.quotaUsedBytes),
                    formatBytes(res.quotaTotalBytes)
                  )
                );
                this.update();
              } else {
                new Notice(t.connectionFailed(res.message));
              }
            })
          );

          if (gdProvider.isAuthenticated()) {
            setting.addButton((btn) =>
              btn.setButtonText(t.disconnect).onClick(async () => {
                gd.accessToken = "";
                gd.refreshToken = "";
                gd.expiresAt = 0;
                gd.userEmail = "";
                await this.plugin.saveSettings();
                new Notice(t.googleDisconnected);
                this.update();
              })
            );
          }
        },
      },
      {
        name: t.googleAlternative,
        desc: t.googleAlternativeHelp,
        searchable: false,
        render: (setting: Setting) => {
          setting.settingEl.addClass("cvs-setting-item-inline-form");
          let pastedValue = "";
          setting
            .addText((field) =>
              field
                .setPlaceholder(t.redirectPlaceholder)
                .onChange((v) => {
                  pastedValue = v;
                })
            )
            .addButton((btn) =>
              btn.setButtonText(t.openAuth).onClick(async () => {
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
                .setButtonText(t.submit)
                .setCta()
                .onClick(async () => {
                  try {
                    await gdProvider.finishManualPkceAuth(pastedValue);
                    new Notice(t.googleAuthorized);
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
        name: t.baiduGuide,
        desc: t.baiduGuideHelp(bdProvider.getRemoteBasePath()),
        searchable: false,
        render: (setting: Setting) => {
          if (bd.userName) {
            setting.descEl.createDiv({
              text: t.baiduAccount(bd.userName),
              cls: "cvs-badge cvs-badge-ok cvs-mt-12",
            });
          }
        },
      },
      {
        name: t.baiduAppKey,
        aliases: ["baidu appkey"],
        control: {
          type: "text",
          key: "baiduNetdisk.appKey",
          placeholder: t.baiduAppKeyHint,
        },
      },
      {
        name: t.baiduSecret,
        aliases: ["baidu secretkey"],
        render: (setting: Setting) => {
          setting.addText((field) => {
            field.inputEl.type = "password";
            field.setPlaceholder(t.baiduSecretHint)
              .setValue(bd.secretKey)
              .onChange(async (v) => {
                bd.secretKey = v.trim();
                await this.plugin.saveSettings();
              });
          });
        },
      },
      {
        name: t.appFolder,
        desc: t.appFolderHelp,
        aliases: ["baidu app name", "apps"],
        control: {
          type: "text",
          key: "baiduNetdisk.appName",
          placeholder: t.appFolderHint,
        },
      },
      {
        name: t.vaultSubfolder,
        desc: t.subfolderHelp(bdProvider.getRemoteBasePath()),
        aliases: ["vault subfolder"],
        control: {
          type: "text",
          key: "baiduNetdisk.vaultSubfolder",
          placeholder: "default_vault",
        },
      },
      {
        name: t.baiduAuthorization,
        desc: t.baiduAuthHelp,
        aliases: ["baidu login", "qrcode", "oauth"],
        render: (setting: Setting) => {
          setting.settingEl.addClass("cvs-setting-item-multi");
          setting.addButton((btn) =>
            btn
              .setButtonText(t.qrAuth)
              .setCta()
              .onClick(async () => {
                try {
                  const session = await bdProvider.startDeviceCodeFlow();
                  new DeviceAuthModal(
                    this.app,
                    t.baiduName,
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
            btn.setButtonText(t.testQuota).onClick(async () => {
              new Notice(t.testingBaidu);
              const res = await bdProvider.testConnection();
              if (res.ok) {
                new Notice(
                  t.quota(
                    res.userDisplay,
                    formatBytes(res.quotaUsedBytes),
                    formatBytes(res.quotaTotalBytes)
                  )
                );
                this.update();
              } else {
                new Notice(t.connectionFailed(res.message));
              }
            })
          );

          if (bdProvider.isAuthenticated()) {
            setting.addButton((btn) =>
              btn.setButtonText(t.disconnect).onClick(async () => {
                bd.accessToken = "";
                bd.refreshToken = "";
                bd.expiresAt = 0;
                bd.userName = "";
                await this.plugin.saveSettings();
                new Notice(t.baiduDisconnected);
                this.update();
              })
            );
          }
        },
      },
      {
        name: t.baiduAlternative,
        desc: t.baiduAlternativeHelp,
        searchable: false,
        render: (setting: Setting) => {
          setting.settingEl.addClass("cvs-setting-item-inline-form");
          let oobCode = "";
          setting
            .addText((field) =>
              field.setPlaceholder(t.baiduCodeHint).onChange((v) => {
                oobCode = v;
              })
            )
            .addButton((btn) =>
              btn.setButtonText(t.openBaiduAuth).onClick(() => {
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
                .setButtonText(t.submit)
                .setCta()
                .onClick(async () => {
                  try {
                    await bdProvider.exchangeOobCode(oobCode);
                    new Notice(t.baiduAuthorized);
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
