export type CloudProviderType = "googledrive" | "baidunetdisk";

export type SyncDirection = "bidirectional" | "push-only" | "pull-only";

export type ConflictStrategy =
  | "smart-merge"
  | "keep-both"
  | "newer-wins"
  | "local-wins"
  | "remote-wins";

export type GoogleScopeMode = "drive.file" | "drive";

export interface GoogleDriveAuthConfig {
  clientId: string;
  clientSecret: string;
  scopeMode: GoogleScopeMode;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  rootFolderName: string;
  rootFolderId: string;
  customRedirectUri: string;
  userEmail: string;
}

export interface BaiduNetdiskAuthConfig {
  appKey: string;
  secretKey: string;
  /** Must match the app folder name under /apps/<appName> on Baidu Netdisk Open Platform */
  appName: string;
  vaultSubfolder: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  userName: string;
}

export interface EncryptionConfig {
  enabled: boolean;
  /** Stored locally per device; never uploaded in plaintext */
  password: string;
}

export interface SelectiveSyncConfig {
  excludedFolders: string[];
  excludedPatterns: string[];
  maxFileSizeMB: number;
  syncImages: boolean;
  syncAudio: boolean;
  syncVideo: boolean;
  syncPdf: boolean;
  syncOtherFiles: boolean;
  /** Master switch for .obsidian vault configuration sync */
  syncObsidianConfig: boolean;
  syncMainSettings: boolean;
  syncCorePluginSettings: boolean;
  syncThemesAndSnippets: boolean;
  syncCommunityPlugins: boolean;
}

export interface AutoSyncConfig {
  syncOnStartup: boolean;
  startupDelaySec: number;
  intervalMinutes: number;
  syncOnFileChange: boolean;
  debounceSeconds: number;
}

export interface VersionHistoryConfig {
  enabled: boolean;
  maxVersionsPerFile: number;
  keepDeletedInTrash: boolean;
}

export interface CloudVaultSyncSettings {
  activeProvider: CloudProviderType;
  deviceName: string;
  syncDirection: SyncDirection;
  conflictStrategy: ConflictStrategy;
  concurrency: number;
  googleDrive: GoogleDriveAuthConfig;
  baiduNetdisk: BaiduNetdiskAuthConfig;
  encryption: EncryptionConfig;
  selective: SelectiveSyncConfig;
  autoSync: AutoSyncConfig;
  versionHistory: VersionHistoryConfig;
}

export interface SyncedFileRecord {
  path: string;
  localHash: string;
  localMtime: number;
  localSize: number;
  remoteHash: string;
  remoteMtime: number;
  remoteId?: string;
  syncedAt: number;
  /** Cached plaintext base (< 192KB text files) for 3-way line-level smart merge */
  baseText?: string;
}

export interface SyncLogEntry {
  timestamp: number;
  action:
    | "upload"
    | "download"
    | "merge"
    | "conflict-copy"
    | "delete-local"
    | "delete-remote"
    | "skip"
    | "error"
    | "info";
  path: string;
  provider: CloudProviderType;
  detail?: string;
}

export interface SyncStateDB {
  schemaVersion: number;
  deviceId: string;
  providerStates: {
    [K in CloudProviderType]?: {
      lastSyncAt: number;
      files: Record<string, SyncedFileRecord>;
    };
  };
  recentLogs: SyncLogEntry[];
}

export interface RemoteFileEntry {
  /** Vault-relative normalized path (using forward slashes, e.g. "Notes/Daily.md") */
  path: string;
  remoteId: string;
  size: number;
  mtime: number;
  checksum?: string;
}

export interface RemoteManifestEntry {
  path: string;
  /** Plaintext SHA-256 hash */
  sha256: string;
  /** Original plaintext size (handles 0-byte files & E2EE accurately) */
  size: number;
  /** Client file modification timestamp (ms) */
  mtime: number;
  updatedByDevice: string;
  updatedAt: number;
  encrypted: boolean;
  remoteId?: string;
}

export interface RemoteVaultManifest {
  version: number;
  updatedAt: number;
  updatedByDevice: string;
  e2ee?: {
    enabled: boolean;
    saltBase64: string;
    verifierBase64: string;
  };
  files: Record<string, RemoteManifestEntry>;
}

export interface RemoteHistoryItem {
  /** History storage path inside .cloud-sync/history/... or .cloud-sync/trash/... */
  historyRemotePath: string;
  remoteId?: string;
  originalPath: string;
  timestamp: number;
  device: string;
  kind: "version" | "deleted";
  size: number;
}

export interface SyncProgress {
  phase:
    | "idle"
    | "authenticating"
    | "scanning-local"
    | "scanning-remote"
    | "planning"
    | "transferring"
    | "saving-manifest"
    | "done"
    | "error";
  message: string;
  completed: number;
  total: number;
  currentPath?: string;
}

export interface SyncRunSummary {
  startedAt: number;
  finishedAt: number;
  uploaded: number;
  downloaded: number;
  merged: number;
  conflicts: number;
  deletedLocal: number;
  deletedRemote: number;
  skipped: number;
  errors: string[];
  dryRun: boolean;
}

export interface PlannedSyncAction {
  path: string;
  type:
    | "upload"
    | "download"
    | "merge"
    | "conflict"
    | "delete-remote"
    | "delete-local"
    | "update-baseline";
  reason: string;
}

export const PLUGIN_ID = "cloud-vault-sync";
export const INTERNAL_SYNC_DIR = ".cloud-sync";
export const REMOTE_MANIFEST_PATH = ".cloud-sync/manifest.json";
export const REMOTE_HISTORY_PREFIX = ".cloud-sync/history/";
export const REMOTE_TRASH_PREFIX = ".cloud-sync/trash/";

export const DEFAULT_SETTINGS: CloudVaultSyncSettings = {
  activeProvider: "googledrive",
  deviceName: "",
  syncDirection: "bidirectional",
  conflictStrategy: "smart-merge",
  concurrency: 2,
  googleDrive: {
    clientId: "",
    clientSecret: "",
    scopeMode: "drive.file",
    accessToken: "",
    refreshToken: "",
    expiresAt: 0,
    rootFolderName: "ObsidianVaultSync",
    rootFolderId: "",
    customRedirectUri: "",
    userEmail: "",
  },
  baiduNetdisk: {
    appKey: "",
    secretKey: "",
    appName: "obsidian_sync",
    vaultSubfolder: "default_vault",
    accessToken: "",
    refreshToken: "",
    expiresAt: 0,
    userName: "",
  },
  encryption: {
    enabled: false,
    password: "",
  },
  selective: {
    excludedFolders: [".git", "node_modules", ".trash"],
    excludedPatterns: ["\\.DS_Store$", "^Thumbs\\.db$", "\\.tmp$"],
    maxFileSizeMB: 100,
    syncImages: true,
    syncAudio: true,
    syncVideo: true,
    syncPdf: true,
    syncOtherFiles: true,
    syncObsidianConfig: false,
    syncMainSettings: true,
    syncCorePluginSettings: true,
    syncThemesAndSnippets: true,
    syncCommunityPlugins: false,
  },
  autoSync: {
    syncOnStartup: false,
    startupDelaySec: 4,
    intervalMinutes: 5,
    syncOnFileChange: true,
    debounceSeconds: 10,
  },
  versionHistory: {
    enabled: true,
    maxVersionsPerFile: 5,
    keepDeletedInTrash: true,
  },
};
