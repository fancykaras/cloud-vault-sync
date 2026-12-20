import type { en } from "./en";

export const zh: typeof en = {
  // main.ts
  ribbonHint: "Cloud Vault Sync：打开同步中心（按住 Shift 点击可立即同步）",
  ready: "☁️ 云同步就绪",
  syncNowCommand: "立即双向同步仓库 (Sync Vault Now)",
  dashboardCommand: "打开云同步控制中心与日志 (Open Sync Dashboard)",
  fileHistoryCommand: "查看当前笔记的云端历史版本 (View Active File Version History)",
  allHistoryCommand: "浏览全部云端历史版本与误删回收站 (Browse Version History & Trash)",
  pairingCommand: "电脑 ↔ 手机一键加密配对码 (Export / Import Pairing Code)",
  switchProviderCommand: "切换激活的云存储服务商 (Google Drive ⇄ 百度网盘)",
  providerChanged: (provider) =>
    `☁️ 已切换同步服务商至：${provider}`,
  syncInProgress: "⏳ 同步正在进行中，请稍候...",
  authorizeFirst: (provider) =>
    `⚠️ 请先在插件设置中完成 ${provider} 账号授权！`,
  syncing: (completed, total) =>
    `🔄 同步中 ${completed}/${total}`,
  errorsStatus: (count) =>
    `⚠️ 同步含 ${count} 项错误`,
  errorsNotice: (count) =>
    `⚠️ 同步完成但有 ${count} 个错误，点击云图标查看详情。`,
  upToDate: (provider) =>
    `✅ ${provider} 已是最新状态，无需更新。`,
  syncComplete: (uploaded, downloaded, merged) =>
    `✅ 同步完成：↑${uploaded} ↓${downloaded} ⇄${merged}`,
  conflictCount: (count) =>
    ` ⚠️冲突${count}`,
  autoSyncComplete: (uploaded, downloaded) =>
    `☁️ 自动同步完成：↑${uploaded} ↓${downloaded}`,
  mergeCount: (count) =>
    ` ⇄合并${count}`,
  syncFailed: "⚠️ 同步失败",
  syncFailedDetail: (message) =>
    `❌ 同步失败: ${message}`,
  signedOutStatus: (provider) =>
    `☁️ ${provider}: 未登录`,
  readyStatus: (provider) =>
    `☁️ ${provider} 就绪`,

  // pairing.ts
  pairingPassphraseLength: "配对保护口令至少需要 4 位字符。",
  invalidPairingCode: "无效的配对码格式（必须以 OCS-PAIR-V1: 开头）。",
  enterPairingPassphrase: "请输入生成配对码时设置的保护口令。",
  damagedPairingCode: "配对码已损坏或不完整。",
  pairingDecryptFailed: "配对码解密失败：保护口令错误或配对码复制不完整。",

  // webcrypto.ts
  passwordMissing: "已开启端到端加密，但尚未填写加密密码。",
  encryptedFilePassword: "云端文件已加密，请在插件设置中输入端到端加密密码。",
  decryptionFailed: "端到端解密失败：加密密码不正确或云端数据已损坏。",

  // baiduNetdiskProvider.ts
  baiduName: "百度网盘",
  baiduCredentialsRequired: "请先填写百度网盘开放平台的 AppKey 与 SecretKey。",
  baiduDeviceCodeFailed: (message) =>
    `获取百度网盘设备码失败: ${message}`,
  baiduDeviceAuthFailed: (message) =>
    `百度设备码授权失败: ${message}`,
  baiduKeyRequired: "请先填写百度网盘开放平台 AppKey。",
  baiduKeysRequired: "请先填写百度网盘 AppKey 与 SecretKey。",
  baiduInvalidCode: "请输入有效的百度网盘授权码 (Authorization Code)。",
  baiduTokenFailed: (message) =>
    `换取百度网盘 Token 失败: ${message}`,
  baiduSignInRequired: "百度网盘尚未授权或凭证已过期，请在设置中完成授权。",
  baiduRefreshFailed: (message) =>
    `刷新百度网盘 Access Token 失败: ${message}`,
  baiduAccountFailed: (code, message) =>
    `查询百度网盘用户信息失败 (errno ${code}): ${message}`,
  baiduUser: "百度网盘用户",
  baiduConnected: (path) =>
    `连接成功！同步路径: ${path}`,
  baiduCreateFolderFailed: (path, code) =>
    `无法在百度网盘创建目录 "${path}" (errno=${code})。请确认「应用目录名称」与百度网盘开放平台控制台注册的名称完全一致！`,
  baiduListFiles: "百度网盘递归列表",
  baiduRateLimited: "百度网盘接口频率限制 (31034)，正在重试...",
  baiduListFailed: (code, path) =>
    `百度网盘读取目录失败 (errno=${code}): ${path}`,
  baiduUpload: (path) =>
    `百度网盘上传 ${path}`,
  baiduPreUploadFailed: (code, message) =>
    `百度网盘预上传失败 (errno=${code}): ${message}`,
  baiduChunkFailed: (index, message) =>
    `百度网盘分片 #${index} 上传失败: ${message}`,
  baiduAssemblyFailed: (code, message) =>
    `百度网盘合并文件失败 (errno=${code}): ${message}`,
  baiduFileMissing: (path) =>
    `百度网盘中找不到文件: ${path}`,
  baiduDownload: (path) =>
    `百度网盘下载 ${path}`,
  baiduDownloadLinkFailed: (code, message) =>
    `获取百度网盘下载链接失败 (errno=${code}): ${message}`,
  baiduIdChanged: "fs_id 已更新，正在重新获取下载直链...",
  baiduNoLink: (path) =>
    `百度网盘未返回 dlink: ${path}`,
  baiduDownloadFailed: (status, message) =>
    `百度网盘下载文件内容失败 (${status}): ${message}`,
  baiduDelete: (path) =>
    `百度网盘删除 ${path}`,
  baiduDeleteFailed: (code, message) =>
    `百度网盘删除失败 (errno=${code}): ${message}`,

  // googleDriveProvider.ts
  desktopOnly: "本地回环监听仅支持桌面端，手机端请使用「设备验证码授权」或「手动粘贴授权码/配对码」。",
  googleClientIdRequired: "请先填写 Google Cloud OAuth Client ID。",
  localCallbackUnavailable: "当前运行环境不支持本地 HTTP 监听，请改用手动粘贴模式或设备码模式。",
  googleAuthFailedPage: "❌ Google 授权被取消或失败。",
  googleWaiting: "正在等待 Google OAuth 回调…",
  googleOAuthError: (message) =>
    `Google OAuth 错误: ${message}`,
  googleConnectedPage: "✅ Google Drive 授权成功！",
  closeBrowserPage: "请关闭此浏览器标签页并返回 Obsidian。",
  tokenFailedPage: "❌ Token 换取失败",
  googleTimeout: "等待浏览器完成 Google 授权超时（3 分钟）。",
  startPkceFirst: "请先点击「打开授权链接」生成 PKCE 会话后再粘贴授权码。",
  pasteRedirectUrl: "请粘贴重定向后的完整网址或 code 参数值。",
  googleTokenFailed: (status, message) =>
    `Google Token 交换失败 (${status}): ${message}`,
  googleMissingToken: (message) =>
    `Google 未返回 access_token: ${message}`,
  googleTvClientRequired: "请先填写 Google OAuth Client ID（客户端类型需选 TVs and Limited-Input devices）。",
  googleDeviceCodeFailed: (status, message) =>
    `Google 设备码获取失败 (${status}): ${message}（提示：设备码模式需在 Google Cloud 创建「电视和输入受限设备」类型的客户端 ID）`,
  deviceAuthFailed: (message) =>
    `设备授权失败: ${message}`,
  googleClientIdMissing: "Google Drive 尚未配置 Client ID。",
  googleSignInRequired: "Google Drive 尚未授权或授权已失效，请在设置中重新登录。",
  googleRefreshFailed: (status, message) =>
    `刷新 Google Access Token 失败 (${status}): ${message}`,
  googleRefreshMissingToken: (message) =>
    `刷新 Google Token 未返回 access_token: ${message}`,
  googleAccountFailed: (status, message) =>
    `查询 Google Drive 账户信息失败 (${status}): ${message}`,
  googleConnected: (folderId) =>
    `连接成功！云端目录 ID: ${folderId}`,
  googleCreateRootFailed: (status, message) =>
    `创建 Google Drive 根目录失败 (${status}): ${message}`,
  googleCreateFolderFailed: (path, status, message) =>
    `创建子目录 "${path}" 失败 (${status}): ${message}`,
  googleListFailed: (status, message) =>
    `Google Drive 列表请求失败 (${status}): ${message}`,
  googleFileMissing: (path) =>
    `Google Drive 中找不到文件: ${path}`,
  downloadFile: (path) =>
    `下载 ${path}`,
  googleDownloadFailed: (status, message) =>
    `下载 Google Drive 文件失败 (${status}): ${message}`,
  uploadFile: (path) =>
    `上传 ${path}`,
  googleUploadFailed: (status, message) =>
    `上传 Google Drive 失败 (${status}): ${message}`,
  googleResumeFailed: (status, message) =>
    `初始化 Google Drive 断点上传失败 (${status}): ${message}`,
  googleMissingLocation: "Google Drive 未返回断点上传会话地址 (Location Header)。",
  uploadChunk: (path) =>
    `分片上传 ${path}`,
  googleChunkFailed: (status, message) =>
    `分片上传失败 (${status}): ${message}`,
  deleteFile: (path) =>
    `删除 ${path}`,
  googleDeleteFailed: (status, message) =>
    `删除 Google Drive 文件失败 (${status}): ${message}`,

  // provider.ts
  retriesFailed: (operation, message) =>
    `${operation} 重试多次后失败: ${message}`,

  // merge3.ts
  localChanges: "本机修改 (Local)",
  remoteChanges: "云端修改 (Remote)",

  // syncEngine.ts
  syncAlreadyRunning: "当前已有同步任务正在进行中，请稍候。",
  signInFirst: (provider) =>
    `${provider} 尚未完成账号授权，请先打开插件设置登录。`,
  connecting: (provider) =>
    `正在连接 ${provider}...`,
  scanningLocal: "正在扫描本地仓库文件...",
  listingRemote: (provider) =>
    `正在获取 ${provider} 云端文件列表...`,
  planning: "正在比对三方状态并生成同步计划...",
  previewComplete: (count) =>
    `预览完成：共发现 ${count} 项待同步变更`,
  processing: (completed, total, path) =>
    `正在处理 (${completed}/${total}): ${path}`,
  processed: (completed, total, path) =>
    `已完成 (${completed}/${total}): ${path}`,
  savingManifest: "正在保存云端同步索引清单...",
  completedWithErrors: (errors, uploaded, downloaded, merged) =>
    `同步完成（含 ${errors} 个错误）：↑${uploaded} ↓${downloaded} ⇄${merged}`,
  completed: (uploaded, downloaded, merged) =>
    `同步成功：上传 ${uploaded}，下载 ${downloaded}，合并 ${merged}`,
  engineLabel: "[同步引擎]",
  syncError: (message) =>
    `同步失败: ${message}`,
  vaultEncrypted: "云端仓库已开启端到端加密 (E2EE)！请在插件设置中开启「端到端加密」并输入正确的加密密码后再同步。",
  passwordMismatch: "端到端加密密码校验失败：您输入的加密密码与云端仓库不一致，已中止同步以保护数据安全。",
  setPasswordFirst: "您开启了端到端加密，但尚未设置加密密码！",
  forceUploadReason: "强制推送本地版本到云端",
  localMissingReason: "强制推送：本地已不存在",
  forceDownloadReason: "强制从云端拉取覆盖本地",
  cloudMissingReason: "强制拉取：云端已不存在",
  identicalReason: "两端内容哈希完全一致，更新同步基线",
  localEditReason: "本地已修改",
  cloudEditReason: "云端已更新",
  mergeReason: "两端同时编辑，执行三路智能合并",
  conflictReason: "两端均发生修改，按冲突策略处理",
  newLocalReason: "本地新增文件",
  modifiedAfterCloudDelete: "云端已删但本地有新修改，保留并重新上传本地修改",
  deletedRemotely: "已在其他设备删除",
  newCloudReason: "云端新增文件",
  modifiedAfterLocalDelete: "本地已删但云端有新修改，恢复云端最新版本",
  deletedLocally: "本地已删除，同步移除云端文件",
  cloudDevice: "云端设备",
  mergeSuccess: "三路智能合并成功（两端非重叠修改已无损融合）",
  conflictSaved: (path) =>
    `已保留冲突副本（源自 ${path}）`,

  // versionHistory.ts
  unknownDevice: "未知设备",

  // modals.ts
  cancel: "取消",
  deviceAuthTitle: (provider) =>
    `${provider} 设备授权登录`,
  deviceAuthHelp: "请通过以下任一方式完成账号授权，授权完成后本窗口会自动检测并完成登录：",
  qrAlt: "扫码授权二维码",
  scanQr: "使用百度网盘 App 扫码直接授权",
  copyCodeHelp: "设备验证码（点击下方按钮复制后在网页中输入）：",
  copyDeviceCode: "📋 复制验证码",
  deviceCodeCopied: "已复制验证码到剪贴板！",
  openVerification: "🌐 打开验证网页",
  waitingForAuth: "⏳ 正在等待您在浏览器或手机 App 中确认授权...",
  codeExpired: "❌ 验证码已过期，请关闭窗口重新发起授权。",
  authComplete: "✅ 授权成功！",
  providerAuthorized: (provider) =>
    `✅ ${provider} 授权登录成功！`,
  authFailed: (message) =>
    `❌ 授权出错: ${message}`,
  pairingTitle: "📱 电脑 ↔ 手机 一键加密配对",
  exportPairing: "📤 生成配对码（本机已授权）",
  importPairing: "📥 导入配对码（配置当前设备）",
  exportHelp:
    "在电脑端完成 Google Drive 或百度网盘授权后，设置一个临时保护口令即可生成加密配对码（AES-256-GCM 加密）。将该配对码发送到手机并在手机端粘贴导入，即可免去在手机上繁琐输入密钥与网页授权！",
  temporaryPassphrase: "设置临时保护口令（至少 4 位，如 8888）",
  pendingCode: "点击下方「生成加密配对码」后将在此显示...",
  generateCode: "🔐 生成加密配对码",
  pairingGenerated: "✅ 已生成并自动复制加密配对码到剪贴板！",
  copyPairingCode: "📋 复制配对码",
  generateFirst: "请先生成配对码。",
  pairingCopied: "已复制配对码！",
  importHelp: "粘贴从另一台设备导出的 OCS-PAIR-V1: 开头配对码，并输入生成时设置的保护口令：",
  pastePairingCode: "在此粘贴 OCS-PAIR-V1:... 配对码",
  pairingPassphrase: "输入生成配对码时设置的保护口令",
  importSettings: "✅ 解密并导入配置",
  pairingImported: "✅ 配对配置导入成功！现在可以直接点击「立即同步」了。",
  neverSynced: "尚未执行过同步",
  dashboardTitle: "☁️ 云端同步控制中心",
  authorized: (provider) =>
    `已授权: ${provider}`,
  unauthorized: (provider) =>
    `未授权: ${provider}`,
  deviceInfo: (device, lastSync, encryption) =>
    `当前设备：${device}  |  上次同步：${lastSync}  |  加密：${encryption}`,
  encrypted: "🔒 E2EE 已开启",
  unencrypted: "🔓 明文同步",
  syncingNow: "🔄 正在同步中...",
  dashboardReady: "就绪：点击下方按钮开始双向增量同步或预览变更",
  runSync: "🔄 立即同步",
  previewChanges: "🔍 预览变更",
  previewFailed: (message) =>
    `❌ 预览失败: ${message}`,
  historyButton: "🕘 历史与恢复",
  pairingButton: "📱 设备配对码",
  advancedActions: "高级操作（强制覆盖推送 / 强制拉取 / 清空本地同步缓存）",
  forceUpload: "⬆️ 强制以本机为准推送到云端",
  forceUploadTitle: "确认强制推送到云端",
  forceUploadWarning: "确认以当前设备的本地文件为准强制覆盖云端吗？（云端多出的文件将被移入回收站或删除）",
  confirmForceUpload: "确认强制推送",
  forceDownload: "⬇️ 强制以云端为准拉取到本地",
  forceDownloadTitle: "确认强制从云端拉取",
  forceDownloadWarning: "确认以云端文件为准强制覆盖本机吗？（本机未上传的新文件将被移入回收站）",
  confirmForceDownload: "确认强制拉取",
  resetBaseline: "🧹 重置本机同步基线",
  baselineReset: "已重置本机同步基线记录（不会删除任何本地或云端文件）。",
  previewTitle: (count) =>
    `🔍 待同步变更预览 (${count} 项)`,
  backToLog: "返回活动日志",
  noChanges: "🎉 本地仓库与云端完全一致，无需任何传输！",
  activityTitle: (count) =>
    `📋 最近同步活动日志 (${count})`,
  clearLog: "清空日志",
  noActivity: "暂无同步记录",
  uploadAction: "↑ 上传",
  downloadAction: "↓ 下载",
  mergeAction: "⇄ 智能合并",
  conflictAction: "⚠️ 冲突副本",
  deleteLocalAction: "🗑️ 本地删除",
  deleteRemoteAction: "🗑️ 云端删除",
  baselineAction: "✓ 对齐基线",
  errorAction: "❌ 错误",
  infoAction: "ℹ️ 信息",
  historyTitle: "🕘 云端版本历史与误删文件恢复",
  currentFile: (name) =>
    `📄 当前文件 (${name})`,
  vaultHistory: "🗂️ 全库历史与已删回收站",
  authorizeForHistory: "请先完成云盘账号授权后再查询云端历史版本。",
  loadingHistory: (provider) =>
    `⏳ 正在从 ${provider} 加载历史快照与回收站记录...`,
  loadFailed: (message) =>
    `❌ 加载失败: ${message}`,
  noHistory: "暂无云端历史快照或已删除文件记录。",
  trash: "🗑️ 回收站",
  history: "🕒 历史版本",
  snapshotInfo: (device, size) =>
    `设备: ${device}  |  大小: ${size}`,
  readingSnapshot: "⏳ 正在读取快照内容...",
  truncated: "\n...(预览已截断)",
  binaryPreview: (size) =>
    `二进制文件（大小: ${size}），支持直接恢复到本地仓库。`,
  restoreOriginal: "♻️ 恢复并覆盖原文件",
  fileRestored: (path) =>
    `✅ 已恢复文件: ${path}`,
  restoreCopy: "📄 恢复为新副本文件",
  copyRestored: (path) =>
    `✅ 已另存恢复副本: ${path}`,
  snapshotFailed: (message) =>
    `❌ 快照读取或解密失败: ${message}`,

  // settingsTab.ts
  quickActions: "快速操作与当前状态",
  connected: (provider) =>
    `当前已连接：${provider}`,
  notConnected: (provider) =>
    `尚未授权：${provider}`,
  overview: (configDir) =>
    `支持桌面端与手机端双向增量同步、三路智能合并、端到端 AES-256-GCM 加密、${configDir} 配置同步与历史版本恢复。`,
  syncNow: "立即同步",
  dashboard: "控制中心",
  devicePairing: "设备配对码",
  historyAndRestore: "历史恢复",
  providerSection: "1. 云存储服务商",
  activeProvider: "激活的云存储服务商",
  providerHelp: "选择使用 Google Drive 官方 API 或百度网盘开放平台 API 进行双向同步。",
  baiduApi: "百度网盘 API",
  googleSetup: "Google Drive API 配置与授权",
  baiduSetup: "百度网盘开放平台 API 配置与授权",
  syncSection: "2. 同步模式、自动同步与冲突处理",
  deviceName: "本设备显示名称",
  deviceNameHelp: (device) =>
    `留空则自动识别为 "${device}"，用于标记历史版本和冲突副本来源。`,
  deviceNamePlaceholder: "例如：我的台式机 / iPhone 16",
  direction: "同步方向",
  directionHelp: "标准多端协作请保持「双向增量同步」。",
  twoWay: "双向同步（推荐）",
  pushOnly: "仅上传（本地→云端）",
  pullOnly: "仅拉取（云端→本地）",
  conflictStrategy: "多端同时修改冲突解决策略",
  conflictHelp: "「三路智能合并」会自动融合同一篇笔记不同段落的修改；若同一行发生重叠冲突则自动保留 .conflict 冲突副本，绝不丢失任何一端文字。",
  smartMerge: "三路智能合并（推荐）",
  keepBoth: "保留双方冲突副本",
  preferNewer: "较新修改优先",
  preferLocal: "本机优先",
  preferRemote: "云端优先",
  syncOnStartup: "启动时自动同步",
  startupHelp: "打开软件或手机 App 就绪后自动拉取最新云端变更。",
  interval: "后台定时自动同步间隔",
  intervalHelp: "定期检查云端新内容并同步。",
  off: "关闭定时同步",
  oneMinute: "每 1 分钟",
  threeMinutes: "每 3 分钟",
  fiveMinutes: "每 5 分钟（推荐）",
  tenMinutes: "每 10 分钟",
  fifteenMinutes: "每 15 分钟",
  thirtyMinutes: "每 30 分钟",
  sixtyMinutes: "每 60 分钟",
  syncOnChange: "编辑笔记后实时自动同步（防抖）",
  changeHelp: "停止输入若干秒后自动在后台增量上传修改。",
  debounce: "编辑防抖等待时间（秒）",
  debounceHelp: "修改文件后静置多少秒触发同步（建议 8 ~ 30 秒）。",
  encryptionSection: "3. 端到端加密 (E2EE - AES-256-GCM)",
  enableEncryption: "开启端到端加密同步",
  encryptionHelp: "开启后所有笔记与附件在本机使用 PBKDF2 + AES-256-GCM 加密后再上传云端。使用百度网盘时强烈建议开启，既保护隐私又可避免网盘内容审查误拦。",
  password: "端到端加密密码",
  passwordHelp: "请牢记此密码！电脑端和手机端必须填写完全相同的加密密码；插件会自动校验云端密钥指纹防止密码输错损坏数据。",
  passwordPlaceholder: "输入端到端加密主密码",
  selectiveSection: (configDir) =>
    `4. 选择性同步与仓库配置 (${configDir}) 同步`,
  excludedFolders: "排除文件夹",
  excludedFoldersHelp: "每行或用逗号分隔一个相对路径（例如：Archive, Private/Drafts）。",
  maxSize: "单文件大小上限 (MB)",
  maxSizeHelp: "超过此体积的大文件将自动跳过同步（填 0 表示不限制）。",
  syncImages: "同步图片文件 (png, jpg, svg, webp 等)",
  syncAudio: "同步音频文件 (mp3, m4a, wav 等)",
  syncVideo: "同步视频文件 (mp4, mov, webm 等)",
  syncPdf: "同步 PDF 文档",
  syncOthers: "同步其他所有类型附件",
  syncConfig: (configDir) =>
    `同步 ${configDir} 仓库配置（主题、快捷键、插件）`,
  syncConfigHelp:
    "已自动排除本插件本地授权凭证与各设备独立的窗口布局 (workspace.json / workspace-mobile.json)，确保电脑端和手机端互不干扰。",
  syncMainSettings: "↳ 同步编辑器、外观与快捷键设置",
  syncCore: "↳ 同步核心插件配置（日记、模板等）",
  syncThemes: "↳ 同步主题与 CSS 代码片段 (themes / snippets)",
  syncPlugins: "↳ 同步已安装的第三方社区插件与配置",
  historySection: "5. 云端版本历史与误删恢复",
  keepVersions: "保留文件修改历史快照",
  keepVersionsHelp: "覆盖更新文件前自动在云端 .cloud-sync/history 中归档旧版本，支持随时预览与一键回滚。",
  maxVersions: "单文件最多保留历史版本数",
  keepDeleted: "删除文件时备份至云端回收站 (.cloud-sync/trash)",
  keepDeletedHelp: "防止多端误删重要笔记，可在「历史恢复」面板中一键找回。",
  googleGuide: "Google Drive API 配置指南",
  googleGuideHelp:
    "Google Cloud Console 新建项目 → 启用 Google Drive API → OAuth 同意屏幕添加自己为测试用户 → 创建「桌面应用」或「电视和输入受限设备」客户端 ID；手机端推荐使用顶部「设备配对码」一键导入。",
  connectedAccount: (account) =>
    `当前已绑定账号：${account}`,
  googleSecret: "桌面应用或电视设备客户端生成的密钥（纯 PKCE 公共客户端可留空）。",
  driveScope: "API 权限范围 (Scope)",
  scopeHelp: "推荐使用 drive.file（仅访问本插件创建的同步目录，安全性更高且支持设备验证码模式）；若需读取您手动上传到云盘的外部文件可选 drive 全盘权限。",
  fileScope: "drive.file（推荐）",
  fullScope: "drive（全盘权限）",
  driveFolder: "Google Drive 云端同步文件夹名称",
  driveFolderHelp: "位于 Google Drive 根目录下的仓库专属文件夹名称（多台设备请保持同名）。",
  googleAuthorization: "Google 账号授权与连接测试",
  googleAuthHelp: "电脑端可一键浏览器回环登录；手机端支持设备验证码登录或配对码导入。",
  browserAuth: "电脑端一键授权",
  openingBrowser: "正在打开系统浏览器进行 Google 授权...",
  googleAuthorized: "✅ Google Drive 授权成功！",
  deviceSignIn: "设备验证码登录",
  testConnection: "测试连接",
  testingDrive: "正在测试 Google Drive 连接...",
  quota: (user, used, total) =>
    `✅ ${user} | 已用 ${used} / ${total}`,
  connectionFailed: (message) =>
    `❌ 连接失败: ${message}`,
  disconnect: "退出授权",
  googleDisconnected: "已清除本机 Google Drive 授权凭证。",
  googleAlternative: "备用方式：PKCE 回调地址 / Code 手动粘贴",
  googleAlternativeHelp: "手机浏览器使用桌面客户端登录并跳转到 127.0.0.1 时，直接复制地址栏完整链接粘贴到输入框提交即可。",
  redirectPlaceholder: "粘贴 http://127.0.0.1/?code=... 或 code",
  openAuth: "打开授权页",
  submit: "提交",
  baiduGuide: "百度网盘开放平台配置指南",
  baiduGuideHelp: (path) =>
    `访问 pan.baidu.com/union 创建应用，获取 AppKey、SecretKey 及应用目录名称。当前完整云端同步路径：${path}`,
  baiduAccount: (account) =>
    `当前已绑定百度账号：${account}`,
  baiduAppKey: "百度网盘 AppKey (Client ID)",
  baiduAppKeyHint: "输入开放平台 AppKey",
  baiduSecret: "百度网盘 SecretKey (Client Secret)",
  baiduSecretHint: "输入开放平台 SecretKey",
  appFolder: "应用目录名称（对应 /apps/<应用名称>）",
  appFolderHelp: "必须与您在百度网盘开放平台控制台注册的应用目录名称完全一致，否则上传会报目录权限错误。",
  appFolderHint: "例如：obsidian_sync",
  vaultSubfolder: "当前仓库子文件夹名称",
  subfolderHelp: (path) =>
    `实际云端路径：${path}（电脑端与手机端同步同一仓库时请保持一致）。`,
  baiduAuthorization: "百度网盘授权与连接测试",
  baiduAuthHelp: "推荐使用扫码 / 设备验证码授权（手机端与电脑端均原生支持自动轮询登录）。",
  qrAuth: "扫码 / 验证码登录",
  testQuota: "测试连接与容量",
  testingBaidu: "正在测试百度网盘连接...",
  baiduDisconnected: "已清除本机百度网盘授权凭证。",
  baiduAlternative: "备用方式：OOB 网页授权码模式登录",
  baiduAlternativeHelp: "打开百度 OOB 授权网页后复制页面上显示的授权码并粘贴提交。",
  baiduCodeHint: "粘贴百度授权码 Code",
  openBaiduAuth: "打开 OOB 授权页",
  baiduAuthorized: "✅ 百度网盘授权成功！",
};
