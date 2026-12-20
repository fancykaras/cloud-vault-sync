export const en = {
  // main.ts
  ribbonHint: "Open the sync dashboard. Shift-click to sync now.",
  ready: "☁️ Cloud sync ready",
  syncNowCommand: "Sync vault now",
  dashboardCommand: "Open sync dashboard",
  fileHistoryCommand: "View active file version history",
  allHistoryCommand: "Browse version history and trash",
  pairingCommand: "Export or import an encrypted pairing code",
  switchProviderCommand: "Switch between Google Drive and Baidu Netdisk",
  providerChanged: (provider: string) =>
    `☁️ Sync provider switched to ${provider}`,
  syncInProgress: "⏳ Sync is already in progress.",
  authorizeFirst: (provider: string) =>
    `⚠️ Authorize your ${provider} account in plugin settings first.`,
  syncing: (completed: number, total: number) =>
    `🔄 Syncing ${completed}/${total}`,
  errorsStatus: (count: number) =>
    `⚠️ Sync errors: ${count}`,
  errorsNotice: (count: number) =>
    `⚠️ Sync finished with errors (${count}). Select the cloud icon for details.`,
  upToDate: (provider: string) =>
    `✅ ${provider} is up to date.`,
  syncComplete: (uploaded: number, downloaded: number, merged: number) =>
    `✅ Sync complete: ↑${uploaded} ↓${downloaded} ⇄${merged}`,
  conflictCount: (count: number) =>
    ` ⚠️ Conflicts: ${count}`,
  autoSyncComplete: (uploaded: number, downloaded: number) =>
    `☁️ Auto-sync complete: ↑${uploaded} ↓${downloaded}`,
  mergeCount: (count: number) =>
    ` ⇄ Merged: ${count}`,
  syncFailed: "⚠️ Sync failed",
  syncFailedDetail: (message: string) =>
    `❌ Sync failed: ${message}`,
  signedOutStatus: (provider: string) =>
    `☁️ ${provider}: Not authorized`,
  readyStatus: (provider: string) =>
    `☁️ ${provider} ready`,

  // pairing.ts
  pairingPassphraseLength: "The pairing passphrase must be at least 4 characters.",
  invalidPairingCode: "Invalid pairing code. It must start with “OCS-PAIR-V1:”.",
  enterPairingPassphrase: "Enter the passphrase used to generate the pairing code.",
  damagedPairingCode: "The pairing code is damaged or incomplete.",
  pairingDecryptFailed:
    "Could not decrypt the pairing code. Check the passphrase and make sure you copied the whole code.",

  // webcrypto.ts
  passwordMissing: "End-to-end encryption is enabled. Enter an encryption password first.",
  encryptedFilePassword:
    "Cloud files are encrypted. Enter the end-to-end encryption password in plugin settings.",
  decryptionFailed:
    "Decryption failed. The encryption password is incorrect or the cloud data is damaged.",

  // baiduNetdiskProvider.ts
  baiduName: "Baidu Netdisk",
  baiduCredentialsRequired: "Enter the AppKey and SecretKey from the Baidu Netdisk Open Platform first.",
  baiduDeviceCodeFailed: (message: string) =>
    `Could not get a Baidu Netdisk device code: ${message}`,
  baiduDeviceAuthFailed: (message: string) =>
    `Baidu device code authorization failed: ${message}`,
  baiduKeyRequired: "Enter the Baidu Netdisk Open Platform AppKey first.",
  baiduKeysRequired: "Enter the Baidu Netdisk AppKey and SecretKey first.",
  baiduInvalidCode: "Enter a valid Baidu Netdisk authorization code.",
  baiduTokenFailed: (message: string) =>
    `Baidu Netdisk token exchange failed: ${message}`,
  baiduSignInRequired:
    "Baidu Netdisk is not authorized or its credentials have expired. Authorize it in settings.",
  baiduRefreshFailed: (message: string) =>
    `Could not refresh the Baidu Netdisk access token: ${message}`,
  baiduAccountFailed: (code: number | undefined, message: string) =>
    `Could not get Baidu Netdisk account information (errno ${code}): ${message}`,
  baiduUser: "Baidu Netdisk user",
  baiduConnected: (path: string) =>
    `Connected. Sync path: ${path}`,
  baiduCreateFolderFailed: (path: string, code: number | undefined) =>
    `Could not create the Baidu Netdisk folder "${path}" (errno=${code}). Check that the app folder name exactly matches the name registered in the Baidu Netdisk Open Platform console.`,
  baiduListFiles: "List Baidu Netdisk files recursively",
  baiduRateLimited: "Baidu Netdisk API rate limit reached (31034). Retrying…",
  baiduListFailed: (code: number | undefined, path: string) =>
    `Could not list the Baidu Netdisk folder (errno=${code}): ${path}`,
  baiduUpload: (path: string) =>
    `Upload ${path} to Baidu Netdisk`,
  baiduPreUploadFailed: (code: number | undefined, message: string) =>
    `Baidu Netdisk pre-upload failed (errno=${code}): ${message}`,
  baiduChunkFailed: (index: number, message: string) =>
    `Baidu Netdisk chunk #${index} upload failed: ${message}`,
  baiduAssemblyFailed: (code: number | undefined, message: string) =>
    `Baidu Netdisk file assembly failed (errno=${code}): ${message}`,
  baiduFileMissing: (path: string) =>
    `File not found on Baidu Netdisk: ${path}`,
  baiduDownload: (path: string) =>
    `Download ${path} from Baidu Netdisk`,
  baiduDownloadLinkFailed: (code: number | undefined, message: string) =>
    `Could not get the Baidu Netdisk download link (errno=${code}): ${message}`,
  baiduIdChanged: "The file ID changed. Fetching a new download link…",
  baiduNoLink: (path: string) =>
    `Baidu Netdisk returned no download link: ${path}`,
  baiduDownloadFailed: (status: number, message: string) =>
    `Could not download the Baidu Netdisk file (${status}): ${message}`,
  baiduDelete: (path: string) =>
    `Delete ${path} from Baidu Netdisk`,
  baiduDeleteFailed: (code: number | undefined, message: string) =>
    `Baidu Netdisk deletion failed (errno=${code}): ${message}`,

  // googleDriveProvider.ts
  desktopOnly:
    "Local browser callbacks work on desktop only. On mobile, use a device code or paste an authorization code or pairing code.",
  googleClientIdRequired: "Enter the Google Cloud OAuth client ID first.",
  localCallbackUnavailable:
    "This environment cannot listen for local HTTP callbacks. Use a device code or paste an authorization code.",
  googleAuthFailedPage: "❌ Google authorization was canceled or failed.",
  googleWaiting: "Waiting for Google OAuth callback…",
  googleOAuthError: (message: string) =>
    `Google OAuth error: ${message}`,
  googleConnectedPage: "✅ Google Drive connected",
  closeBrowserPage: "Close this tab and return to Obsidian.",
  tokenFailedPage: "❌ Token exchange failed",
  googleTimeout: "Google authorization timed out after 3 minutes.",
  startPkceFirst:
    "Select Open authorization page to start a PKCE session before pasting the code.",
  pasteRedirectUrl: "Paste the full redirect URL or the value of its code parameter.",
  googleTokenFailed: (status: number, message: string) =>
    `Google token exchange failed (${status}): ${message}`,
  googleMissingToken: (message: string) =>
    `Google did not return an access token: ${message}`,
  googleTvClientRequired: "Enter a Google OAuth client ID of type TVs and Limited Input devices.",
  googleDeviceCodeFailed: (status: number, message: string) =>
    `Google device code request failed (${status}): ${message}. Device authorization requires a client of type TVs and Limited Input devices.`,
  deviceAuthFailed: (message: string) =>
    `Device authorization failed: ${message}`,
  googleClientIdMissing: "A Google Drive client ID is required.",
  googleSignInRequired:
    "Google Drive is not authorized or the authorization has expired. Sign in again in settings.",
  googleRefreshFailed: (status: number, message: string) =>
    `Could not refresh the Google access token (${status}): ${message}`,
  googleRefreshMissingToken: (message: string) =>
    `The Google token refresh returned no access token: ${message}`,
  googleAccountFailed: (status: number, message: string) =>
    `Could not get Google Drive account information (${status}): ${message}`,
  googleConnected: (folderId: string) =>
    `Connected. Cloud folder ID: ${folderId}`,
  googleCreateRootFailed: (status: number, message: string) =>
    `Could not create the Google Drive root folder (${status}): ${message}`,
  googleCreateFolderFailed: (path: string, status: number, message: string) =>
    `Could not create subfolder "${path}" (${status}): ${message}`,
  googleListFailed: (status: number, message: string) =>
    `Could not list Google Drive files (${status}): ${message}`,
  googleFileMissing: (path: string) =>
    `File not found on Google Drive: ${path}`,
  downloadFile: (path: string) =>
    `Download ${path}`,
  googleDownloadFailed: (status: number, message: string) =>
    `Could not download the Google Drive file (${status}): ${message}`,
  uploadFile: (path: string) =>
    `Upload ${path}`,
  googleUploadFailed: (status: number, message: string) =>
    `Google Drive upload failed (${status}): ${message}`,
  googleResumeFailed: (status: number, message: string) =>
    `Could not start a resumable Google Drive upload (${status}): ${message}`,
  googleMissingLocation: "Google Drive did not return a resumable upload URL in the Location header.",
  uploadChunk: (path: string) =>
    `Upload chunk for ${path}`,
  googleChunkFailed: (status: number, message: string) =>
    `Chunk upload failed (${status}): ${message}`,
  deleteFile: (path: string) =>
    `Delete ${path}`,
  googleDeleteFailed: (status: number, message: string) =>
    `Could not delete the Google Drive file (${status}): ${message}`,

  // provider.ts
  retriesFailed: (operation: string, message: string) =>
    `${operation} failed after several attempts: ${message}`,

  // merge3.ts
  localChanges: "Local changes",
  remoteChanges: "Cloud changes",

  // syncEngine.ts
  syncAlreadyRunning: "A sync is already in progress.",
  signInFirst: (provider: string) =>
    `${provider} is not authorized. Sign in in plugin settings first.`,
  connecting: (provider: string) =>
    `Connecting to ${provider}…`,
  scanningLocal: "Scanning local vault files…",
  listingRemote: (provider: string) =>
    `Listing files in ${provider}…`,
  planning: "Comparing local, cloud, and baseline files to plan the sync…",
  previewComplete: (count: number) =>
    `Preview complete. Pending changes: ${count}`,
  processing: (completed: number, total: number, path: string) =>
    `Processing (${completed}/${total}): ${path}`,
  processed: (completed: number, total: number, path: string) =>
    `Completed (${completed}/${total}): ${path}`,
  savingManifest: "Saving the cloud sync index…",
  completedWithErrors: (errors: number, uploaded: number, downloaded: number, merged: number) =>
    `Sync errors: ${errors}. Uploaded ${uploaded}, downloaded ${downloaded}, merged ${merged}.`,
  completed: (uploaded: number, downloaded: number, merged: number) =>
    `Sync complete. Uploaded ${uploaded}, downloaded ${downloaded}, merged ${merged}.`,
  engineLabel: "[Sync engine]",
  syncError: (message: string) =>
    `Sync failed: ${message}`,
  vaultEncrypted:
    "The cloud vault uses end-to-end encryption. Enable it in plugin settings and enter the correct password before syncing.",
  passwordMismatch: "Sync stopped because the encryption password does not match the cloud vault.",
  setPasswordFirst: "End-to-end encryption is enabled. Set an encryption password first.",
  forceUploadReason: "Force upload the local version",
  localMissingReason: "Force upload: the local file no longer exists",
  forceDownloadReason: "Force download and overwrite the local file",
  cloudMissingReason: "Force download: the cloud file no longer exists",
  identicalReason: "Both copies are identical. Update the sync baseline.",
  localEditReason: "Modified locally",
  cloudEditReason: "Modified in the cloud",
  mergeReason: "Edited on both devices. Attempt a three-way merge.",
  conflictReason: "Modified on both devices. Apply the conflict policy.",
  newLocalReason: "New local file",
  modifiedAfterCloudDelete: "Deleted in the cloud and edited locally. Keep and upload the local edits.",
  deletedRemotely: "Deleted on another device",
  newCloudReason: "New cloud file",
  modifiedAfterLocalDelete: "Deleted locally and edited in the cloud. Restore the latest cloud version.",
  deletedLocally: "Deleted locally. Remove the cloud copy.",
  cloudDevice: "Cloud device",
  mergeSuccess: "Three-way merge complete. Combined the non-overlapping edits from both copies.",
  conflictSaved: (path: string) =>
    `Kept a conflict copy from ${path}`,

  // versionHistory.ts
  unknownDevice: "Unknown device",

  // modals.ts
  cancel: "Cancel",
  deviceAuthTitle: (provider: string) =>
    `${provider} device authorization`,
  deviceAuthHelp:
    "Authorize your account using either method below. This window will detect when you finish signing in.",
  qrAlt: "Authorization QR code",
  scanQr: "Scan the QR code in the Baidu Netdisk app to authorize.",
  copyCodeHelp: "Copy the device code below and enter it on the verification page.",
  copyDeviceCode: "📋 Copy device code",
  deviceCodeCopied: "Device code copied.",
  openVerification: "🌐 Open verification page",
  waitingForAuth: "⏳ Waiting for you to confirm authorization in your browser or mobile app…",
  codeExpired: "❌ The code expired. Close this window and start authorization again.",
  authComplete: "✅ Authorization complete",
  providerAuthorized: (provider: string) =>
    `✅ ${provider} authorized`,
  authFailed: (message: string) =>
    `❌ Authorization failed: ${message}`,
  pairingTitle: "📱 Encrypted device pairing",
  exportPairing: "📤 Generate pairing code on this authorized device",
  importPairing: "📥 Import a pairing code to set up this device",
  exportHelp:
    "After authorizing Google Drive or Baidu Netdisk on your computer, set a temporary passphrase to generate an AES-256-GCM encrypted pairing code. Paste the code on your phone to import the configuration.",
  temporaryPassphrase: "Set a temporary passphrase of at least 4 characters",
  pendingCode: "Your code will appear here after you generate it.",
  generateCode: "🔐 Generate encrypted pairing code",
  pairingGenerated: "✅ Encrypted pairing code generated and copied.",
  copyPairingCode: "📋 Copy pairing code",
  generateFirst: "Generate a pairing code first.",
  pairingCopied: "Pairing code copied.",
  importHelp:
    "Paste the OCS-PAIR-V1: code from another device and enter the passphrase used to generate it.",
  pastePairingCode: "Paste the OCS-PAIR-V1: pairing code here",
  pairingPassphrase: "Enter the pairing passphrase",
  importSettings: "✅ Decrypt and import settings",
  pairingImported: "✅ Settings imported. Select “Sync now” to start.",
  neverSynced: "No sync yet",
  dashboardTitle: "☁️ Cloud sync dashboard",
  authorized: (provider: string) =>
    `Authorized: ${provider}`,
  unauthorized: (provider: string) =>
    `Not authorized: ${provider}`,
  deviceInfo: (device: string, lastSync: string, encryption: string) =>
    `Device: ${device}  |  Last sync: ${lastSync}  |  ${encryption}`,
  encrypted: "🔒 End-to-end encryption on",
  unencrypted: "🔓 Encryption off",
  syncingNow: "🔄 Syncing…",
  dashboardReady: "Ready. Start a two-way sync or preview pending changes.",
  runSync: "🔄 Sync now",
  previewChanges: "🔍 Preview changes",
  previewFailed: (message: string) =>
    `❌ Preview failed: ${message}`,
  historyButton: "🕘 History and restore",
  pairingButton: "📱 Device pairing",
  advancedActions: "Advanced operations (force upload, force download, reset local sync baseline)",
  forceUpload: "⬆️ Force upload from this device",
  forceUploadTitle: "Confirm force upload",
  forceUploadWarning:
    "Overwrite cloud files with local copies? Cloud-only files will be moved to trash or deleted.",
  confirmForceUpload: "Confirm force upload",
  forceDownload: "⬇️ Force download from the cloud",
  forceDownloadTitle: "Confirm force download",
  forceDownloadWarning:
    "Overwrite local files with the cloud copies? New local files that have not been uploaded will be moved to trash.",
  confirmForceDownload: "Confirm force download",
  resetBaseline: "🧹 Reset local sync baseline",
  baselineReset: "Local sync baseline reset. Local and cloud files were preserved.",
  previewTitle: (count: number) =>
    `🔍 Preview pending changes (${count})`,
  backToLog: "Back to activity log",
  noChanges: "🎉 The local vault and cloud are already in sync.",
  activityTitle: (count: number) =>
    `📋 Recent sync activity (${count})`,
  clearLog: "Clear log",
  noActivity: "No sync activity yet",
  uploadAction: "↑ Upload",
  downloadAction: "↓ Download",
  mergeAction: "⇄ Smart merge",
  conflictAction: "⚠️ Conflict copy",
  deleteLocalAction: "🗑️ Delete locally",
  deleteRemoteAction: "🗑️ Delete in cloud",
  baselineAction: "✓ Update baseline",
  errorAction: "❌ Error",
  infoAction: "ℹ️ Info",
  historyTitle: "🕘 Cloud version history and deleted files",
  currentFile: (name: string | undefined) =>
    `📄 Current file (${name})`,
  vaultHistory: "🗂️ Vault history and trash",
  authorizeForHistory: "Authorize your cloud account before opening cloud version history.",
  loadingHistory: (provider: string) =>
    `⏳ Loading versions and deleted files from ${provider}…`,
  loadFailed: (message: string) =>
    `❌ Could not load: ${message}`,
  noHistory: "No cloud versions or deleted files yet.",
  trash: "🗑️ Trash",
  history: "🕒 Version history",
  snapshotInfo: (device: string, size: string) =>
    `Device: ${device}  |  Size: ${size}`,
  readingSnapshot: "⏳ Reading the saved version…",
  truncated: "\n...(preview truncated)",
  binaryPreview: (size: string) =>
    `Binary file (${size}). You can restore it to the local vault.`,
  restoreOriginal: "♻️ Restore and overwrite original",
  fileRestored: (path: string) =>
    `✅ Restored file: ${path}`,
  restoreCopy: "📄 Restore as a new copy",
  copyRestored: (path: string) =>
    `✅ Saved a restored copy: ${path}`,
  snapshotFailed: (message: string) =>
    `❌ Could not read or decrypt the saved version: ${message}`,

  // settingsTab.ts
  quickActions: "Quick actions and status",
  connected: (provider: string) =>
    `Connected: ${provider}`,
  notConnected: (provider: string) =>
    `Not authorized: ${provider}`,
  overview: (configDir: string) =>
    `Two-way sync across desktop and mobile, three-way merge, AES-256-GCM end-to-end encryption, ${configDir} settings sync, and version recovery.`,
  syncNow: "Sync now",
  dashboard: "Dashboard",
  devicePairing: "Device pairing",
  historyAndRestore: "History and restore",
  providerSection: "1. Cloud storage provider",
  activeProvider: "Active cloud provider",
  providerHelp: "Choose Google Drive or Baidu Netdisk for two-way sync.",
  baiduApi: "Baidu Netdisk API",
  googleSetup: "Google Drive setup and authorization",
  baiduSetup: "Baidu Netdisk setup and authorization",
  syncSection: "2. Sync mode, automatic sync, and conflicts",
  deviceName: "Device display name",
  deviceNameHelp: (device: string) =>
    `Leave blank to use "${device}". This name identifies the source of versions and conflict copies.`,
  deviceNamePlaceholder: "Example: My desktop or iPhone 16",
  direction: "Sync direction",
  directionHelp: "Use two-way sync to keep multiple devices current.",
  twoWay: "Two-way sync (recommended)",
  pushOnly: "Upload only (device to cloud)",
  pullOnly: "Download only (cloud to device)",
  conflictStrategy: "Conflict resolution",
  conflictHelp:
    "Three-way merge combines edits to different lines. Overlapping edits are kept in a .conflict copy.",
  smartMerge: "Three-way merge (recommended)",
  keepBoth: "Keep both versions",
  preferNewer: "Prefer the newer edit",
  preferLocal: "Prefer local changes",
  preferRemote: "Prefer cloud changes",
  syncOnStartup: "Sync on startup",
  startupHelp: "Check for cloud changes when Obsidian starts on this device.",
  interval: "Automatic sync interval",
  intervalHelp: "Check periodically for new cloud changes and sync.",
  off: "Off",
  oneMinute: "Every minute",
  threeMinutes: "Every 3 minutes",
  fiveMinutes: "Every 5 minutes (recommended)",
  tenMinutes: "Every 10 minutes",
  fifteenMinutes: "Every 15 minutes",
  thirtyMinutes: "Every 30 minutes",
  sixtyMinutes: "Every 60 minutes",
  syncOnChange: "Sync after editing",
  changeHelp: "Upload local changes in the background after you stop editing.",
  debounce: "Delay after editing (seconds)",
  debounceHelp:
    "Time to wait after a file changes before syncing. The recommended range is 8–30 seconds.",
  encryptionSection: "3. End-to-end encryption (AES-256-GCM)",
  enableEncryption: "Enable end-to-end encryption",
  encryptionHelp:
    "Encrypt notes and attachments on this device with PBKDF2 and AES-256-GCM before uploading.",
  password: "Encryption password",
  passwordHelp:
    "Use the same password on all devices. The plugin checks the cloud key fingerprint before syncing.",
  passwordPlaceholder: "Enter the end-to-end encryption password",
  selectiveSection: (configDir: string) =>
    `4. Selective sync and vault settings (${configDir})`,
  excludedFolders: "Excluded folders",
  excludedFoldersHelp:
    "Enter one relative path per line or separate paths with commas. Example: Archive, Private/Drafts.",
  maxSize: "Maximum file size (MB)",
  maxSizeHelp: "Files above this limit are skipped. Enter 0 for no limit.",
  syncImages: "Sync images (PNG, JPG, SVG, WebP, and others)",
  syncAudio: "Sync audio (MP3, M4A, WAV, and others)",
  syncVideo: "Sync video (MP4, MOV, WebM, and others)",
  syncPdf: "Sync PDF documents",
  syncOthers: "Sync other attachments",
  syncConfig: (configDir: string) =>
    `Sync ${configDir} vault settings, themes, hotkeys, and plugins`,
  syncConfigHelp:
    "Cloud Vault Sync skips its own credentials and device layouts (workspace.json and workspace-mobile.json).",
  syncMainSettings: "↳ Sync editor settings, appearance, and hotkeys",
  syncCore: "↳ Sync core plugin settings, such as Daily Notes and Templates",
  syncThemes: "↳ Sync themes and CSS snippets",
  syncPlugins: "↳ Sync installed community plugins and their settings",
  historySection: "5. Cloud version history and recovery",
  keepVersions: "Keep earlier versions",
  keepVersionsHelp:
    "Before overwriting a file, save its previous version to .cloud-sync/history for preview and recovery.",
  maxVersions: "Maximum versions per file",
  keepDeleted: "Back up deleted files to cloud trash (.cloud-sync/trash)",
  keepDeletedHelp: "Restore accidentally deleted files from History and restore.",
  googleGuide: "Google Drive setup guide",
  googleGuideHelp:
    "In Google Cloud Console, create a project, enable the Google Drive API, and add yourself as a test user on the OAuth consent screen. Then create a Desktop app or TVs and Limited Input devices client ID. On mobile, you can import a device pairing code.",
  connectedAccount: (account: string) =>
    `Connected account: ${account}`,
  googleSecret:
    "Client secret for the desktop or TV client. Leave blank for a public client using PKCE.",
  driveScope: "Drive API scope",
  scopeHelp:
    "Use drive.file for access to files managed by this app and for device authorization. The drive scope grants access to the full Google Drive account.",
  fileScope: "drive.file (recommended)",
  fullScope: "drive (full access)",
  driveFolder: "Google Drive sync folder name",
  driveFolderHelp: "Name of this vault's folder in Google Drive. Use the same name on all devices.",
  googleAuthorization: "Google authorization and connection test",
  googleAuthHelp:
    "On desktop, authorize in your browser. On mobile, use a device code or import a pairing code.",
  browserAuth: "Authorize in desktop browser",
  openingBrowser: "Opening your browser to authorize Google Drive…",
  googleAuthorized: "✅ Google Drive authorized",
  deviceSignIn: "Sign in with a device code",
  testConnection: "Test connection",
  testingDrive: "Testing the Google Drive connection…",
  quota: (user: string | undefined, used: string, total: string) =>
    `✅ ${user} | Used ${used} of ${total}`,
  connectionFailed: (message: string) =>
    `❌ Connection failed: ${message}`,
  disconnect: "Disconnect account",
  googleDisconnected: "Removed local Google Drive authorization credentials.",
  googleAlternative: "Alternative: Paste a PKCE callback URL or code",
  googleAlternativeHelp:
    "After your browser redirects to 127.0.0.1, copy the full address and paste it here.",
  redirectPlaceholder: "Paste http://127.0.0.1/?code=... or the code",
  openAuth: "Open authorization page",
  submit: "Submit",
  baiduGuide: "Baidu Netdisk Open Platform setup guide",
  baiduGuideHelp: (path: string) =>
    `Create an app at pan.baidu.com/union to get its AppKey, SecretKey, and app folder name. Current cloud path: ${path}`,
  baiduAccount: (account: string) =>
    `Connected Baidu account: ${account}`,
  baiduAppKey: "Baidu Netdisk AppKey (client ID)",
  baiduAppKeyHint: "Enter the Open Platform AppKey",
  baiduSecret: "Baidu Netdisk SecretKey (client secret)",
  baiduSecretHint: "Enter the Open Platform SecretKey",
  appFolder: "App folder name (/apps/<app name>)",
  appFolderHelp:
    "Use the exact app folder name registered in the Baidu Netdisk Open Platform console. A mismatch causes upload permission errors.",
  appFolderHint: "Example: obsidian_sync",
  vaultSubfolder: "Vault subfolder name",
  subfolderHelp: (path: string) =>
    `Cloud path: ${path}. Use the same path on all devices that sync this vault.`,
  baiduAuthorization: "Baidu Netdisk authorization and connection test",
  baiduAuthHelp:
    "Authorize with a QR code or device code. Desktop and mobile both detect when you finish signing in.",
  qrAuth: "Sign in with a QR or device code",
  testQuota: "Test connection and storage quota",
  testingBaidu: "Testing the Baidu Netdisk connection…",
  baiduDisconnected: "Removed local Baidu Netdisk authorization credentials.",
  baiduAlternative: "Alternative: Sign in with a browser authorization code (OOB)",
  baiduAlternativeHelp:
    "Open the Baidu OOB authorization page, copy the code it displays, and paste it here.",
  baiduCodeHint: "Paste the Baidu authorization code",
  openBaiduAuth: "Open OOB authorization page",
  baiduAuthorized: "✅ Baidu Netdisk authorized",
};
