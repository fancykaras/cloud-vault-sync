# Cloud Vault Sync

A cross-platform cloud synchronization plugin for Obsidian **Desktop (Windows / macOS / Linux)** and **Mobile (iOS / Android)** powered by official **Google Drive** and **Baidu Netdisk** APIs.

The interface follows Obsidian’s language setting. Chinese locales use Chinese. All other locales use English.

> [中文详细使用说明请向下滚动查看](#中文使用说明)

---

## Key Features

- **Dual Official Cloud Storage Providers**
  - **Google Drive REST API v3**: Batched folder tree scanning, multipart uploads for regular files, and 4 MB chunked resumable uploads for files over 5 MB.
  - **Baidu Netdisk Open Platform (`xpan`) API**: Full 3-stage `precreate` (with rapid-upload detection), `superfile2` 4 MB chunk uploads (pure TypeScript RFC 1321 MD5), `create` overwrite merging, transparent 0-byte file support, and `dlink` downloads.
- **Desktop & Mobile Compatible (`isDesktopOnly: false`)**
  - All HTTP requests use `requestUrl` (no CORS issues) and all hashing/encryption uses WebCrypto (`window.crypto.subtle`) and pure TypeScript MD5 with zero static Node.js dependencies.
- **Bidirectional Incremental Sync & 3-Way Smart Merge**
  - Reconciles Local, Remote Manifest, and Baseline states to accurately handle creations, edits, deletions, and concurrent offline edits.
  - Non-overlapping edits to the same Markdown note on Desktop and Mobile are merged cleanly (normalizing CRLF/LF); overlapping line collisions automatically preserve `.conflict` copies to prevent data loss.
- **End-to-End Encryption (E2EE)**
  - Optional local `PBKDF2-SHA256 + AES-256-GCM` encryption before upload, with remote key-fingerprint verification so mismatched passwords never corrupt a vault.
- **Selective Sync & Configuration Sync**
  - Filter by excluded folders, regex patterns, max file size, and attachment types (images, audio, video, PDF, other).
  - Granular configuration directory sync (themes, snippets, appearance, hotkeys, plugins) while safely excluding per-device workspace layouts (`workspace.json`, `workspace-mobile.json`) and this plugin's local tokens/state.
- **Cloud Version History & Deleted File Recovery**
  - Snapshots overwritten and deleted files to `.cloud-sync/history` and `.cloud-sync/trash` with in-app preview and one-click restore.
- **One-Click Desktop ↔ Mobile Encrypted Pairing Code**
  - Authorize once on desktop, export an AES-256-GCM PIN-protected pairing string, and paste it on mobile to transfer credentials and settings in seconds.

## Installation

### From Community Plugins (once approved)
1. Open **Settings → Community plugins → Browse**.
2. Search for **Cloud Vault Sync**, install, and enable.

### Manual Installation (Desktop & Mobile)
1. Download `main.js`, `manifest.json`, and `styles.css` from the latest GitHub Release.
2. Copy all three files into `<your-vault>/<config-dir>/plugins/cloud-vault-sync/`.
3. Reload Community Plugins in Settings and enable **Cloud Vault Sync**.

## Quick Setup

1. **Google Drive**:
   - Create a project in [Google Cloud Console](https://console.cloud.google.com/), enable **Google Drive API**, add your email as a **Test User** on the OAuth consent screen, and create an OAuth Client ID (**Desktop app** for 1-click desktop loopback login + mobile pairing code, or **TVs and Limited-Input devices** for device-code login with `drive.file`).
   - Enter your Client ID / Secret in plugin settings and authorize.
2. **Baidu Netdisk**:
   - Create an app in the [Baidu Netdisk Open Platform](https://pan.baidu.com/union) console and note your `AppKey`, `SecretKey`, and registered app folder name under `/apps/<appName>/`.
   - Enter them in plugin settings and log in via **QR / Device Code** or **OOB Code**.
3. **Sync to Mobile**:
   - Use **Export Pairing Code** on desktop and **Import Pairing Code** on mobile, then click **Sync Now**.

## Development & Build

```bash
npm ci
npm run build
npm test
```

---

<a id="中文使用说明"></a>

# 中文使用说明 (Google Drive & 百度网盘)

一款跨平台云端同步插件，原生支持 **Google Drive 官方 API** 与 **百度网盘开放平台 API**，可在 **电脑端 (Windows / macOS / Linux)** 与 **手机端 (iOS / Android)** 无缝双向增量同步你的仓库内容。

## ✨ 核心特性

- **双云官方 API 原生驱动**
  - **Google Drive REST API v3**：支持目录批量扫描、小文件 Multipart 上传、`>5MB` 大文件 `4MB` 分片断点续传 (`resumable`)。
  - **百度网盘开放平台 (`xpan`) API**：完整实现 `precreate`（秒传检测）→ `superfile2`（`4MB` 分片纯前端 MD5 上传）→ `create`（覆盖合并）、0 字节空文件透明兼容及大文件 `dlink` 直链下载。
- **全平台原生兼容（桌面端 + 手机端）**
  - `isDesktopOnly: false`，全部 HTTP 请求基于原生 `requestUrl`（无 CORS 限制），加密与 MD5 哈希完全由 WebCrypto + 纯 TypeScript 实现，零 Node.js 硬依赖，iOS / Android 原生流畅运行。
- **三方基线双向增量同步 & 三路智能合并 (3-Way Merge)**
  - 精确识别本地与云端的新增、修改、删除及并发编辑，利用 `size + mtime` 缓存加速大仓库扫描。
  - 电脑和手机离线编辑同一篇 Markdown 笔记的不同段落时，自动无损融合双方修改（自动兼容 Windows `CRLF` 与手机 `LF` 换行符）；同一行发生重叠冲突时自动保留 `.conflict` 冲突副本，**绝不丢失任何一端内容**。
- **端到端加密 (E2EE, AES-256-GCM)**
  - 基于 `PBKDF2-SHA256 + AES-256-GCM` 在本机加密后再上传云端，云端仅保存密文，并内置密钥指纹校验防止多端输错密码。**使用百度网盘时强烈建议开启**，既保护隐私又可避免网盘内容审查误拦。
- **选择性同步与仓库配置同步**
  - 支持排除文件夹、正则过滤、单文件体积上限及按附件类型（图片/音频/视频/PDF/其他）开关同步。
  - 支持细分同步外观、快捷键、核心插件、主题/CSS 片段与第三方插件，并**自动隔离保护**各端 `workspace.json` / `workspace-mobile.json` 及本插件本地授权凭证。
- **云端版本历史与误删回收站**
  - 文件被覆盖或删除前自动归档快照至云端 `.cloud-sync/history` 与 `.cloud-sync/trash`，支持在线预览历史内容并一键恢复。
- **电脑 ↔ 手机一键加密配对码**
  - 在电脑端完成一次授权后，一键导出 AES-256-GCM 加密配对码发给手机粘贴，3 秒完成手机端全部密钥、Token 与加密配置导入。

## 📦 安装指南

### 电脑端 / 手机端手动安装
1. 从本仓库 GitHub **Releases** 下载 `main.js`、`manifest.json`、`styles.css` 三个文件。
2. 放入本地仓库配置目录下的 `plugins/cloud-vault-sync/` 文件夹中（注意手机端文件管理器需开启「显示隐藏文件」）。
3. 在 **设置 → 第三方插件** 中刷新并开启 **Cloud Vault Sync**。

## 🔧 云盘 API 申请与授权教程

> **推荐多端配置技巧**：只需在 **电脑端** 完成一次下方任意云盘的授权，之后直接使用插件顶部的 **「📱 电脑↔手机一键配对码」** 导入到手机端即可，无需在手机上重复填写密钥！

### A. Google Drive API 配置步骤

1. 访问 [Google Cloud Console](https://console.cloud.google.com/)，新建项目并在 **API 和服务 → 库 (Library)** 中搜索启用 **Google Drive API**。
2. 进入 **API 和服务 → OAuth 同意屏幕 (OAuth consent screen)**，选择 **外部 (External)**，并将你自己的 Gmail 添加到 **测试用户 (Test users)** 列表中。
3. 进入 **凭据 (Credentials) → 创建凭据 → OAuth 客户端 ID**：
   - **方案 1（推荐，电脑一键登录 + 手机配对码）**：选择 **桌面应用 (Desktop app)**，记下 `Client ID` 和 `Client Secret`。
   - **方案 2（手机端免回调直连）**：选择 **电视和输入受限设备 (TVs and Limited-Input devices)**，直接在手机端使用「设备验证码授权」（需使用 `drive.file` 权限）。
4. 在插件设置中填入 `Client ID` 与 `Client Secret`，点击授权按钮并执行 **「🔌 测试连接与空间」**。

### B. 百度网盘开放平台 API 配置步骤

1. 访问 [百度网盘开放平台](https://pan.baidu.com/union) 完成个人开发者认证并 **创建应用**，记下 **AppKey**、**SecretKey** 以及控制台注册的 **应用名称**（文件存放在 `/apps/<应用名称>/`）。
2. 在插件设置中填入 `AppKey`、`SecretKey`、应用目录名称与仓库子文件夹名。
3. 点击 **「📲 扫码 / 设备验证码授权」**，使用手机百度网盘 App 扫码或打开网页输入验证码，插件将自动轮询完成登录。
4. 点击 **「🔌 测试百度网盘连接与容量」** 确认目录读写正常。

## 📱 电脑 ↔ 手机快速配对与双端同步

1. **电脑端**：完成云盘授权并点击一次 **「🔄 立即同步」**；然后点击 **「📱 电脑↔手机一键配对码 → 生成配对码」**，设置 4 位以上临时口令并复制 `OCS-PAIR-V1:...`。
2. **手机端**：在插件设置中打开 **「导入配对码」**，粘贴配对码并输入相同口令解密导入，再点 **「🔄 立即同步」** 即可完成双端互通。

## ❓ 常见问题排查 (FAQ)

- **百度网盘上传报错 / 目录无权限**：请确认「应用目录名称」与百度网盘开放平台控制台注册的名称完全一致（区分大小写）。
- **Google Drive 授权报 `403: access_denied`**：请检查是否已在 Google Cloud OAuth 同意屏幕的 **Test users** 中添加了你的 Gmail。
- **Google 设备验证码报 `invalid_scope`**：设备码授权仅支持 `drive.file` 且客户端类型须为「电视和输入受限设备」；桌面应用客户端请在电脑端一键授权后用配对码导入手机。
- **端到端加密密码校验失败**：请确保所有设备填写完全一致的 E2EE 主密码。

## 📄 License

MIT
