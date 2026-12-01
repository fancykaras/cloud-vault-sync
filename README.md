# Cloud Vault Sync (Google Drive & 百度网盘)

一款媲美官方 **Obsidian Sync** 的开源跨平台云端同步插件，原生支持 **Google Drive 官方 API** 与 **百度网盘开放平台 API**，可在 **电脑端 (Windows / macOS / Linux)** 与 **手机端 (iOS / Android)** 无缝双向增量同步你的 Obsidian 仓库。

---

## ✨ 核心特性

- **双云官方 API 原生驱动**
  - **Google Drive REST API v3**：支持目录批量扫描、小文件 Multipart 上传、`>5MB` 大文件 `4MB` 分片断点续传 (`resumable`)。
  - **百度网盘开放平台 (`xpan`) API**：完整实现 `precreate`（秒传检测）→ `superfile2`（`4MB` 分片纯前端 MD5 上传）→ `create`（覆盖合并）、0 字节空文件透明兼容及大文件 `dlink` 直链下载。
- **全平台原生兼容（桌面端 + 手机端）**
  - `isDesktopOnly: false`，全部 HTTP 请求基于 Obsidian 原生 `requestUrl`（无 CORS 限制），加密与 MD5 哈希完全由 WebCrypto + 纯 TypeScript 实现，零 Node.js 硬依赖，iOS / Android 原生流畅运行。
- **三方基线双向增量同步 & 三路智能合并 (3-Way Merge)**
  - 精确识别本地与云端的新增、修改、删除及并发编辑，利用 `size + mtime` 缓存加速大仓库扫描。
  - 电脑和手机离线编辑同一篇 Markdown 笔记的不同段落时，自动无损融合双方修改（自动兼容 Windows `CRLF` 与手机 `LF` 换行符）；同一行发生重叠冲突时自动保留 `.conflict` 冲突副本，**绝不丢失任何一端内容**。
- **端到端加密 (E2EE, AES-256-GCM)**
  - 基于 `PBKDF2-SHA256 + AES-256-GCM` 在本机加密后再上传云端，云端仅保存密文，并内置密钥指纹校验防止多端输错密码。**使用百度网盘时强烈建议开启**，既保护隐私又可避免网盘内容审查误拦。
- **选择性同步与 `.obsidian` 仓库配置同步**
  - 支持排除文件夹、正则过滤、单文件体积上限及按附件类型（图片/音频/视频/PDF/其他）开关同步。
  - 支持细分同步 `.obsidian` 外观、快捷键、核心插件、主题/CSS 片段与第三方插件，并**自动隔离保护**各端 `workspace.json` / `workspace-mobile.json` 及本插件本地授权凭证。
- **云端版本历史与误删回收站**
  - 文件被覆盖或删除前自动归档快照至云端 `.cloud-sync/history` 与 `.cloud-sync/trash`，支持在 Obsidian 内在线预览历史内容并一键恢复。
- **电脑 ↔ 手机一键加密配对码**
  - 在电脑端完成一次授权后，一键导出 AES-256-GCM 加密配对码发给手机粘贴，3 秒完成手机端全部密钥、Token 与加密配置导入。

---

## 📦 安装指南

### 方式一：电脑端安装（Windows / macOS / Linux）

1. 打开你的 Obsidian 仓库目录下的 `.obsidian/plugins/` 文件夹（若不存在 `plugins` 文件夹请手动新建）。
2. 新建文件夹 `cloud-vault-sync`，并将仓库中的以下 **3 个核心运行文件** 复制进去：
   - `main.js`
   - `manifest.json`
   - `styles.css`
3. 打开 Obsidian **设置 → 第三方插件 (Community plugins)**，关闭安全模式，点击右上角刷新图标，找到 **Cloud Vault Sync (Google Drive & 百度网盘)** 并开启。

### 方式二：手机端安装（iOS / Android）

1. 在手机端 Obsidian 新建或打开本地仓库。
2. 通过文件管理器（iOS「文件」App / Android 文件管理 / LocalSend / USB）进入手机仓库的 `.obsidian/plugins/cloud-vault-sync/` 目录（注意 `.obsidian` 是隐藏目录，需在文件管理器中开启「显示隐藏文件」）。
3. 将 `main.js`、`manifest.json`、`styles.css` 这 **3 个文件** 放入该目录。
4. 打开手机端 Obsidian **设置 → 第三方插件**，刷新并启用 **Cloud Vault Sync**。

### 方式三：源码编译安装

```bash
git clone https://github.com/fancykaras/cloud-vault-sync.git
cd cloud-vault-sync
npm install
npm run build
```

编译后会生成最新的 `main.js`，将 `main.js`、`manifest.json`、`styles.css` 复制到 `.obsidian/plugins/cloud-vault-sync/` 即可。

---

## 🔧 云盘 API 申请与授权教程

> **推荐多端配置技巧**：只需在 **电脑端** 完成一次下方任意云盘的授权，之后直接使用插件顶部的 **「📱 电脑↔手机一键配对码」** 导入到手机端即可，无需在手机上重复填写密钥！

### A. Google Drive API 配置步骤

1. 访问 [Google Cloud Console](https://console.cloud.google.com/)，创建一个新项目（例如 `ObsidianSync`）。
2. 在左侧菜单进入 **API 和服务 → 库 (Library)**，搜索 **Google Drive API** 并点击 **启用 (Enable)**。
3. 进入 **API 和服务 → OAuth 同意屏幕 (OAuth consent screen)**：
   - 用户类型选择 **外部 (External)**，填写应用名称和联系邮箱后保存。
   - 在 **测试用户 (Test users)** 中添加你自己的 Gmail 邮箱（非常重要，否则授权时会提示无权访问）。
4. 进入 **API 和服务 → 凭据 (Credentials) → 创建凭据 → OAuth 客户端 ID**：
   - **方案 1（推荐，电脑一键登录 + 手机配对码）**：应用类型选择 **桌面应用 (Desktop app)**，记下生成的 `Client ID` 和 `Client Secret`。
   - **方案 2（手机端免回调直连）**：应用类型选择 **电视和输入受限设备 (TVs and Limited-Input devices)**，适合直接在手机端使用「设备验证码授权」（需使用 `drive.file` 权限范围）。
5. 打开 Obsidian 插件设置 → 选择 **Google Drive**：
   - 填入 `Client ID`、`Client Secret` 与云端同步文件夹名称（默认 `ObsidianVaultSync`）。
   - 电脑端直接点击 **「🖥️ 电脑端一键浏览器授权」**，在浏览器允许授权后自动完成绑定。
   - 点击 **「🔌 测试连接与空间」** 确认连接成功。

### B. 百度网盘开放平台 API 配置步骤

1. 访问 [百度网盘开放平台](https://pan.baidu.com/union)，登录百度账号并完成个人开发者认证。
2. 进入控制台点击 **创建应用**（类型可选择软件/个人工具类），记下：
   - **AppKey**（即 Client ID）
   - **SecretKey**（即 Client Secret）
   - **应用名称**（百度网盘官方规定第三方应用的数据统一存放在网盘 `/apps/<你的应用名称>/` 沙箱目录中）
3. 打开 Obsidian 插件设置 → 选择 **百度网盘开放平台 API**：
   - 填入 `AppKey`、`SecretKey`。
   - 在 **应用目录名称** 中填入与控制台完全一致的应用名称。
   - 在 **当前仓库子文件夹名称** 中填入本仓库的专属目录名（如 `my_vault`，电脑端与手机端保持一致即可隔离多个仓库）。
4. 点击 **「📲 扫码 / 设备验证码授权」**：
   - 弹窗会直接显示二维码与设备验证码，使用手机百度网盘 App 扫码确认（或点击打开网页输入验证码），插件会自动轮询并在几秒内完成登录。
   - （备用）也可展开下方 **OOB 网页授权码模式**，打开网页复制授权码粘贴完成登录。
5. 点击 **「🔌 测试百度网盘连接与容量」** 验证目录可读写。

---

## 📱 电脑 ↔ 手机快速配对与双端同步

1. **在电脑端**：
   - 完成云盘授权，按需开启 **端到端加密 (E2EE)** 并设置加密密码，先点击一次 **「🔄 立即同步」** 将仓库上传到云端。
   - 在插件设置顶部点击 **「📱 电脑↔手机一键配对码」** → **「📤 生成配对码」**，输入一个 4 位以上临时保护口令（如 `8888`），点击生成并复制 `OCS-PAIR-V1:...` 配对码。
2. **在手机端**：
   - 将配对码发送到手机（如微信文件传输助手 / 备忘录）。
   - 打开手机端 Obsidian 的 **Cloud Vault Sync** 设置 → 点击 **「📱 电脑↔手机一键配对码」** → 切换到 **「📥 导入配对码」**。
   - 粘贴配对码并输入刚才设置的保护口令，点击 **「✅ 解密并导入配置」**。
   - 返回点击 **「🔄 立即同步」**，即可把电脑端所有笔记、附件与配置完整同步到手机！

---

## 🚀 日常使用说明

### 1. 快捷入口与命令面板

- **左侧功能区云朵图标**：点击打开 **同步控制中心**；电脑端按住 `Shift + 点击` 可直接触发立即同步；同步进行中图标会自动旋转。
- **底部状态栏（桌面端）**：实时显示当前激活云盘、同步进度与上次同步时间，点击可打开同步控制中心。
- **命令面板 (`Ctrl/Cmd + P`，手机端下拉命令面板同样可用)**：
  - `立即双向同步仓库 (Sync Vault Now)`
  - `打开云同步控制中心与日志 (Open Sync Dashboard)`
  - `查看当前笔记的云端历史版本 (View Active File Version History)`
  - `浏览全部云端历史版本与误删回收站 (Browse Version History & Trash)`
  - `电脑 ↔ 手机一键加密配对码 (Export / Import Pairing Code)`
  - `切换激活的云存储服务商 (Google Drive ⇄ 百度网盘)`

### 2. 自动同步配置建议

- **启动自动同步**：建议开启（手机端打开 App 后自动拉取电脑端最新笔记）。
- **后台定时同步**：建议设为 `5 分钟`。
- **编辑防抖实时同步**：建议开启，防抖等待 `10 ~ 15 秒`（停止打字后自动后台增量上传）。

### 3. 预览变更与历史版本恢复

- **预览变更 (Dry Run)**：在同步控制中心点击 **「🔍 预览变更」**，可在不改动任何本地或云端文件的前提下查看即将上传、下载、合并或删除的文件清单。
- **历史版本与误删恢复**：点击 **「🕘 历史与恢复」**，可按「当前笔记」或「全库历史与回收站」浏览历次快照，支持在线预览文本内容并选择 **恢复覆盖原文件** 或 **恢复为新副本**。

---

## ❓ 常见问题排查 (FAQ)

- **Q：百度网盘测试连接或上传时报目录权限错误 / `errno` 报错？**
  - A：请检查插件设置中的 **「应用目录名称」** 是否与百度网盘开放平台控制台注册的应用目录名**完全一致**（区分大小写），第三方 API 只能读写 `/apps/<你的应用名称>/` 下的文件。
- **Q：Google Drive 授权时提示「此应用未经 Google 验证」或「错误 403: access_denied」？**
  - A：在 Google Cloud Console 的「OAuth 同意屏幕」中，将你登录用的 Gmail 账号添加到 **测试用户 (Test users)** 列表即可；授权弹窗提示未验证时点击左下角「高级 → 转至应用」继续即可（因为是你自己创建的个人私用应用）。
- **Q：Google 设备验证码模式提示 `invalid_scope`？**
  - A：Google 设备码授权仅允许 `drive.file` 权限范围且客户端类型需为「电视和输入受限设备」；若你创建的是「桌面应用」客户端，电脑端请用一键浏览器授权，手机端请直接用「配对码」或「备用手动粘贴回调地址」方式。
- **Q：同步时提示「端到端加密密码校验失败」？**
  - A：云端仓库已开启 E2EE 加密，但当前设备未开启加密或输入的密码与首次加密时不一致。请核对两台设备的端到端加密密码是否完全一致。
- **Q：同步 `.obsidian` 配置时，电脑和手机的窗口分屏会互相覆盖吗？**
  - A：不会。插件已强制排除 `workspace.json`、`workspace-mobile.json`、缓存目录以及本插件自身的 `data.json` 和 `sync-state.json`，确保两端的登录态与界面布局互不干扰。

---

## 🛠️ 开发与测试

```bash
# 安装开发依赖
npm install

# 监听模式开发编译
npm run dev

# 生产环境类型检查 + 打包 main.js
npm run build

# 运行全套自动化测试（MD5 / WebCrypto E2EE / 配对码 / 三路合并 / 双端同步仿真 / 移动端打包校验）
npm test
```

## 📄 License

MIT
