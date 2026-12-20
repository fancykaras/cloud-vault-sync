import { t } from "../i18n";
import { App, Platform, TFile } from "obsidian";
import {
  CloudVaultSyncSettings,
  INTERNAL_SYNC_DIR,
  PlannedSyncAction,
  REMOTE_MANIFEST_PATH,
  RemoteFileEntry,
  RemoteManifestEntry,
  RemoteVaultManifest,
  SyncedFileRecord,
  SyncLogEntry,
  SyncProgress,
  SyncRunSummary,
  SyncStateDB,
} from "../types";
import { E2EEEngine, sha256Hex, toArrayBuffer } from "../crypto/webcrypto";
import { CloudStorageProvider, normalizeVaultPath } from "../providers/provider";
import { isMergeableTextPath, SyncPathFilter } from "./filter";
import { mergeThreeWay } from "./merge3";
import { VersionHistoryManager } from "./versionHistory";

const MAX_BASE_TEXT_CACHE_BYTES = 192 * 1024; // 192 KB max per file for 3-way merge base cache
const MAX_RECENT_LOGS = 250;

interface LocalFileSnapshot {
  path: string;
  size: number;
  mtime: number;
  sha256: string;
}

export interface SyncRunOptions {
  dryRun?: boolean;
  forceMode?: "normal" | "force-pull" | "force-push";
  onProgress?: (progress: SyncProgress) => void;
}

export class VaultSyncEngine {
  private running = false;
  private suppressedPaths = new Map<string, number>(); // path -> ignore events until timestamp

  constructor(
    private app: App,
    private e2ee: E2EEEngine,
    private historyManager: VersionHistoryManager,
    private getSettings: () => CloudVaultSyncSettings,
    private getProvider: () => CloudStorageProvider,
    private getStateDB: () => SyncStateDB,
    private saveStateDB: () => Promise<void>
  ) {}

  isSyncing(): boolean {
    return this.running;
  }

  /**
   * Used by main plugin file-watcher to ignore self-triggered write/delete events.
   */
  isPathSuppressed(vaultPath: string): boolean {
    const norm = normalizeVaultPath(vaultPath);
    const exp = this.suppressedPaths.get(norm);
    if (!exp) return false;
    if (Date.now() > exp) {
      this.suppressedPaths.delete(norm);
      return false;
    }
    return true;
  }

  private suppressPath(vaultPath: string, durationMs = 6000): void {
    this.suppressedPaths.set(normalizeVaultPath(vaultPath), Date.now() + durationMs);
  }

  getEffectiveDeviceName(): string {
    const s = this.getSettings();
    if (s.deviceName.trim()) return s.deviceName.trim();
    if (Platform.isIosApp) return "iOS";
    if (Platform.isAndroidApp) return "Android";
    if (Platform.isMacOS) return "Mac";
    if (Platform.isWin) return "Windows";
    if (Platform.isLinux) return "Linux";
    return Platform.isMobile ? "Mobile" : "Desktop";
  }

  private appendLog(
    action: SyncLogEntry["action"],
    path: string,
    detail?: string
  ): void {
    const db = this.getStateDB();
    db.recentLogs.unshift({
      timestamp: Date.now(),
      action,
      path,
      provider: this.getSettings().activeProvider,
      detail,
    });
    if (db.recentLogs.length > MAX_RECENT_LOGS) {
      db.recentLogs.length = MAX_RECENT_LOGS;
    }
  }

  /**
   * Previews pending sync actions without modifying local or remote files.
   */
  async previewChanges(
    onProgress?: (progress: SyncProgress) => void
  ): Promise<{ actions: PlannedSyncAction[]; summary: SyncRunSummary }> {
    const actions: PlannedSyncAction[] = [];
    const summary = await this.runSync({
      dryRun: true,
      onProgress,
    }, actions);
    return { actions, summary };
  }

  /**
   * Executes full stateful 3-way reconciliation sync between local vault and active cloud provider.
   */
  async runSync(
    options: SyncRunOptions = {},
    outPlannedActions?: PlannedSyncAction[]
  ): Promise<SyncRunSummary> {
    if (this.running) {
      throw new Error(t.syncAlreadyRunning);
    }

    this.running = true;
    const startedAt = Date.now();
    const summary: SyncRunSummary = {
      startedAt,
      finishedAt: startedAt,
      uploaded: 0,
      downloaded: 0,
      merged: 0,
      conflicts: 0,
      deletedLocal: 0,
      deletedRemote: 0,
      skipped: 0,
      errors: [],
      dryRun: Boolean(options.dryRun),
    };

    const emit = (
      phase: SyncProgress["phase"],
      message: string,
      completed = 0,
      total = 0,
      currentPath?: string
    ) => {
      options.onProgress?.({ phase, message, completed, total, currentPath });
    };

    try {
      const settings = this.getSettings();
      const provider = this.getProvider();

      if (!provider.isAuthenticated()) {
        throw new Error(t.signInFirst(provider.displayName));
      }

      emit("authenticating", t.connecting(provider.displayName));
      await provider.ensureValidToken();

      const stateDB = this.getStateDB();
      if (!stateDB.providerStates[provider.id]) {
        stateDB.providerStates[provider.id] = {
          lastSyncAt: 0,
          files: {},
        };
      }
      const providerState = stateDB.providerStates[provider.id]!;
      const baselineMap = providerState.files;

      const filter = new SyncPathFilter(
        settings.selective,
        this.app.vault.configDir
      );

      // 1. Scan local vault (including `.obsidian` if enabled)
      emit("scanning-local", t.scanningLocal);
      const localMap = await this.scanLocalFiles(filter, baselineMap);

      // 2. Scan remote files + remote manifest
      emit("scanning-remote", t.listingRemote(provider.displayName));
      const rawRemoteMap = await provider.listRemoteFiles();
      const { manifest, saltBase64 } = await this.loadAndVerifyRemoteManifest(
        provider,
        rawRemoteMap,
        settings
      );

      // Reconcile remote manifest with live rawRemoteMap
      const effectiveRemote = await this.reconcileRemoteView(
        rawRemoteMap,
        manifest,
        filter
      );

      // 3. Plan actions across union of all paths (Local ∪ Remote ∪ Baseline)
      emit("planning", t.planning);
      const allPaths = new Set<string>([
        ...localMap.keys(),
        ...effectiveRemote.keys(),
        ...Object.keys(baselineMap),
      ]);

      const planned = this.planReconciliation(
        allPaths,
        localMap,
        effectiveRemote,
        baselineMap,
        filter,
        settings,
        options.forceMode || "normal"
      );

      if (outPlannedActions) {
        outPlannedActions.push(...planned);
      }

      if (options.dryRun) {
        for (const act of planned) {
          if (act.type === "upload") summary.uploaded++;
          else if (act.type === "download") summary.downloaded++;
          else if (act.type === "merge") summary.merged++;
          else if (act.type === "conflict") summary.conflicts++;
          else if (act.type === "delete-local") summary.deletedLocal++;
          else if (act.type === "delete-remote") summary.deletedRemote++;
        }
        summary.finishedAt = Date.now();
        emit("done", t.previewComplete(planned.length), planned.length, planned.length);
        return summary;
      }

      // 4. Execute planned transfers with bounded concurrency
      const actionable = planned.filter((p) => p.type !== "update-baseline");
      // Apply baseline-only updates immediately
      for (const p of planned) {
        if (p.type === "update-baseline") {
          const loc = localMap.get(p.path);
          const rem = effectiveRemote.get(p.path);
          if (loc && rem) {
            baselineMap[p.path] = {
              path: p.path,
              localHash: loc.sha256,
              localMtime: loc.mtime,
              localSize: loc.size,
              remoteHash: rem.sha256,
              remoteMtime: rem.mtime,
              remoteId: rem.remoteId,
              syncedAt: Date.now(),
              baseText: baselineMap[p.path]?.baseText,
            };
            manifest.files[p.path] = rem;
          }
        }
      }

      const totalTasks = actionable.length;
      let completedTasks = 0;
      let manifestDirty = false;

      // Baidu Netdisk enforces stricter QPS limits than Google Drive
      const concurrency = Math.max(
        1,
        Math.min(
          provider.id === "baidunetdisk" ? 2 : 4,
          settings.concurrency || 2
        )
      );

      let cursor = 0;
      const worker = async () => {
        while (cursor < actionable.length) {
          const idx = cursor++;
          const task = actionable[idx];
          emit(
            "transferring",
            t.processing(completedTasks + 1, totalTasks, task.path),
            completedTasks,
            totalTasks,
            task.path
          );

          try {
            const changedManifest = await this.executeSingleAction(
              task,
              provider,
              settings,
              saltBase64,
              localMap,
              effectiveRemote,
              rawRemoteMap,
              baselineMap,
              manifest,
              summary
            );
            if (changedManifest) manifestDirty = true;
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : String(err);
            summary.errors.push(`${task.path}: ${errMsg}`);
            this.appendLog("error", task.path, errMsg);
          } finally {
            completedTasks++;
            emit(
              "transferring",
              t.processed(completedTasks, totalTasks, task.path),
              completedTasks,
              totalTasks,
              task.path
            );
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, Math.max(1, totalTasks)) }, () =>
          worker()
        )
      );

      // 5. Upload updated remote manifest if anything changed on cloud
      if (manifestDirty || (!rawRemoteMap.has(REMOTE_MANIFEST_PATH) && Object.keys(manifest.files).length > 0)) {
        emit("saving-manifest", t.savingManifest);
        manifest.updatedAt = Date.now();
        manifest.updatedByDevice = this.getEffectiveDeviceName();
        await this.saveRemoteManifest(
          provider,
          manifest,
          rawRemoteMap.get(REMOTE_MANIFEST_PATH)?.remoteId
        );
      }

      providerState.lastSyncAt = Date.now();
      await this.saveStateDB();

      summary.finishedAt = Date.now();
      const doneMsg =
        summary.errors.length > 0
          ? t.completedWithErrors(
            summary.errors.length,
            summary.uploaded,
            summary.downloaded,
            summary.merged
          )
          : t.completed(summary.uploaded, summary.downloaded, summary.merged);
      emit("done", doneMsg, totalTasks, totalTasks);
      return summary;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      summary.errors.push(msg);
      summary.finishedAt = Date.now();
      this.appendLog("error", t.engineLabel, msg);
      await this.saveStateDB().catch(() => undefined);
      emit("error", t.syncError(msg));
      throw err;
    } finally {
      this.running = false;
    }
  }

  // ===========================================================================
  // Step 1: Local Vault Scanner (with mtime+size SHA-256 fast-path cache)
  // ===========================================================================
  private async scanLocalFiles(
    filter: SyncPathFilter,
    baselineMap: Record<string, SyncedFileRecord>
  ): Promise<Map<string, LocalFileSnapshot>> {
    const out = new Map<string, LocalFileSnapshot>();
    const adapter = this.app.vault.adapter;

    // Scan regular vault files via Obsidian's cached TFile list
    const vaultFiles = this.app.vault.getFiles();
    for (const file of vaultFiles) {
      const norm = normalizeVaultPath(file.path);
      if (!filter.shouldSyncPath(norm, file.stat.size)) continue;

      const prev = baselineMap[norm];
      let sha256: string;
      if (
        prev &&
        prev.localHash &&
        prev.localSize === file.stat.size &&
        Math.abs(prev.localMtime - file.stat.mtime) < 1000
      ) {
        sha256 = prev.localHash;
      } else {
        const buf = await this.app.vault.readBinary(file);
        sha256 = await sha256Hex(buf);
      }

      out.set(norm, {
        path: norm,
        size: file.stat.size,
        mtime: file.stat.mtime,
        sha256,
      });
    }

    // If `.obsidian` configuration sync is enabled, walk `configDir` via DataAdapter
    if (this.getSettings().selective.syncObsidianConfig) {
      const configDir = normalizeVaultPath(this.app.vault.configDir);
      const dirQueue: string[] = [configDir];

      while (dirQueue.length > 0) {
        const currentDir = dirQueue.shift()!;
        let listed: { files: string[]; folders: string[] };
        try {
          listed = await adapter.list(currentDir);
        } catch {
          continue;
        }

        for (const subFolder of listed.folders) {
          const normFolder = normalizeVaultPath(subFolder);
          if (normFolder.endsWith("/cache")) continue;
          dirQueue.push(normFolder);
        }

        for (const fPath of listed.files) {
          const normFile = normalizeVaultPath(fPath);
          if (!filter.shouldSyncPath(normFile)) continue;

          try {
            const st = await adapter.stat(normFile);
            if (!st || st.type !== "file") continue;
            if (!filter.shouldSyncPath(normFile, st.size)) continue;

            const prev = baselineMap[normFile];
            let sha256: string;
            if (
              prev &&
              prev.localHash &&
              prev.localSize === st.size &&
              Math.abs(prev.localMtime - st.mtime) < 1000
            ) {
              sha256 = prev.localHash;
            } else {
              const buf = await adapter.readBinary(normFile);
              sha256 = await sha256Hex(buf);
            }

            out.set(normFile, {
              path: normFile,
              size: st.size,
              mtime: st.mtime,
              sha256,
            });
          } catch {
            // Skip unreadable transient files
          }
        }
      }
    }

    return out;
  }

  // ===========================================================================
  // Step 2: Remote Manifest + E2EE Password Verification + Live Tree Reconciliation
  // ===========================================================================
  private async loadAndVerifyRemoteManifest(
    provider: CloudStorageProvider,
    rawRemoteMap: Map<string, RemoteFileEntry>,
    settings: CloudVaultSyncSettings
  ): Promise<{ manifest: RemoteVaultManifest; saltBase64: string }> {
    const manifestEntry = rawRemoteMap.get(REMOTE_MANIFEST_PATH);
    let manifest: RemoteVaultManifest | undefined;

    if (manifestEntry) {
      try {
        const buf = await provider.downloadFile(
          REMOTE_MANIFEST_PATH,
          manifestEntry.remoteId
        );
        const text = new TextDecoder().decode(buf);
        manifest = JSON.parse(text) as RemoteVaultManifest;
      } catch {
        manifest = undefined;
      }
    }

    if (!manifest || typeof manifest !== "object" || !manifest.files) {
      manifest = {
        version: 1,
        updatedAt: Date.now(),
        updatedByDevice: this.getEffectiveDeviceName(),
        files: {},
      };
    }

    let saltBase64 = manifest.e2ee?.saltBase64 || "";

    if (manifest.e2ee?.enabled) {
      if (!settings.encryption.enabled || !settings.encryption.password) {
        throw new Error(
          t.vaultEncrypted
        );
      }
      const valid = await this.e2ee.verifyVaultPassword(
        settings.encryption.password,
        manifest.e2ee.saltBase64,
        manifest.e2ee.verifierBase64
      );
      if (!valid) {
        throw new Error(
          t.passwordMismatch
        );
      }
      saltBase64 = manifest.e2ee.saltBase64;
    } else if (settings.encryption.enabled) {
      if (!settings.encryption.password.trim()) {
        throw new Error(t.setPasswordFirst);
      }
      const created = await this.e2ee.createVaultVerifier(
        settings.encryption.password
      );
      manifest.e2ee = {
        enabled: true,
        saltBase64: created.saltBase64,
        verifierBase64: created.verifierBase64,
      };
      saltBase64 = created.saltBase64;
    }

    return { manifest, saltBase64 };
  }

  private async saveRemoteManifest(
    provider: CloudStorageProvider,
    manifest: RemoteVaultManifest,
    existingRemoteId?: string
  ): Promise<void> {
    const jsonBytes = new TextEncoder().encode(JSON.stringify(manifest, null, 2));
    await provider.uploadFile(
      REMOTE_MANIFEST_PATH,
      toArrayBuffer(jsonBytes),
      Date.now(),
      existingRemoteId
    );
  }

  private async reconcileRemoteView(
    rawRemoteMap: Map<string, RemoteFileEntry>,
    manifest: RemoteVaultManifest,
    filter: SyncPathFilter
  ): Promise<Map<string, RemoteManifestEntry>> {
    const effective = new Map<string, RemoteManifestEntry>();

    // 1. Keep manifest entries that still exist in rawRemoteMap
    for (const [p, mEntry] of Object.entries(manifest.files)) {
      const norm = normalizeVaultPath(p);
      if (!filter.shouldSyncPath(norm, mEntry.size)) continue;
      const raw = rawRemoteMap.get(norm);
      if (!raw) {
        // Removed directly on cloud drive -> omit from effectiveRemote so deletion propagates
        delete manifest.files[p];
        continue;
      }
      effective.set(norm, {
        ...mEntry,
        path: norm,
        remoteId: raw.remoteId,
      });
    }

    // 2. Discover files dropped directly into cloud folder outside Obsidian (when E2EE is off)
    for (const [rawPath, rawEntry] of rawRemoteMap.entries()) {
      if (
        rawPath === INTERNAL_SYNC_DIR ||
        rawPath.startsWith(`${INTERNAL_SYNC_DIR}/`)
      ) {
        continue;
      }
      if (effective.has(rawPath)) continue;
      if (!filter.shouldSyncPath(rawPath, rawEntry.size)) continue;

      // Synthetic manifest entry using remote checksum/mtime; real sha256 will be recorded on download
      effective.set(rawPath, {
        path: rawPath,
        sha256: `external:${rawEntry.checksum || rawEntry.remoteId}:${rawEntry.size}`,
        size: rawEntry.size,
        mtime: rawEntry.mtime || Date.now(),
        updatedByDevice: "CloudExternal",
        updatedAt: rawEntry.mtime || Date.now(),
        encrypted: false,
        remoteId: rawEntry.remoteId,
      });
    }

    return effective;
  }

  // ===========================================================================
  // Step 3: 3-State Reconciliation Planner (All 9 State Transitions)
  // ===========================================================================
  private planReconciliation(
    allPaths: Set<string>,
    localMap: Map<string, LocalFileSnapshot>,
    remoteMap: Map<string, RemoteManifestEntry>,
    baselineMap: Record<string, SyncedFileRecord>,
    filter: SyncPathFilter,
    settings: CloudVaultSyncSettings,
    forceMode: "normal" | "force-pull" | "force-push"
  ): PlannedSyncAction[] {
    const actions: PlannedSyncAction[] = [];
    const dir = settings.syncDirection;

    const sortedPaths = Array.from(allPaths).sort((a, b) => a.localeCompare(b));

    for (const path of sortedPaths) {
      const loc = localMap.get(path);
      const rem = remoteMap.get(path);
      const base = baselineMap[path];

      if (!loc && !rem) {
        if (base) delete baselineMap[path];
        continue;
      }

      // Check path eligibility
      if (!filter.shouldSyncPath(path, loc?.size ?? rem?.size)) {
        continue;
      }

      // Force modes override normal incremental decisions
      if (forceMode === "force-push") {
        if (loc && (!rem || loc.sha256 !== rem.sha256)) {
          actions.push({ path, type: "upload", reason: t.forceUploadReason });
        } else if (!loc && rem) {
          actions.push({ path, type: "delete-remote", reason: t.localMissingReason });
        }
        continue;
      }
      if (forceMode === "force-pull") {
        if (rem && (!loc || loc.sha256 !== rem.sha256)) {
          actions.push({ path, type: "download", reason: t.forceDownloadReason });
        } else if (!rem && loc) {
          actions.push({ path, type: "delete-local", reason: t.cloudMissingReason });
        }
        continue;
      }

      // Case A: Present on BOTH Local and Remote
      if (loc && rem) {
        if (loc.sha256 === rem.sha256) {
          if (
            !base ||
            base.localHash !== loc.sha256 ||
            base.remoteHash !== rem.sha256
          ) {
            actions.push({
              path,
              type: "update-baseline",
              reason: t.identicalReason,
            });
          }
          continue;
        }

        const localChanged = !base || loc.sha256 !== base.localHash;
        const remoteChanged = !base || rem.sha256 !== base.remoteHash;

        if (localChanged && !remoteChanged) {
          if (dir !== "pull-only") {
            actions.push({ path, type: "upload", reason: t.localEditReason });
          }
        } else if (!localChanged && remoteChanged) {
          if (dir !== "push-only") {
            actions.push({ path, type: "download", reason: t.cloudEditReason });
          }
        } else {
          // Both changed (or both existed before first sync with different content)
          if (
            settings.conflictStrategy === "smart-merge" &&
            isMergeableTextPath(path) &&
            base?.baseText !== undefined
          ) {
            actions.push({
              path,
              type: "merge",
              reason: t.mergeReason,
            });
          } else {
            actions.push({
              path,
              type: "conflict",
              reason: t.conflictReason,
            });
          }
        }
        continue;
      }

      // Case B: Only on Local (`loc && !rem`)
      if (loc && !rem) {
        if (!base) {
          // Brand-new local file
          if (dir !== "pull-only") {
            actions.push({ path, type: "upload", reason: t.newLocalReason });
          }
        } else {
          // Existed in baseline, now missing on remote!
          const localModifiedSinceSync = loc.sha256 !== base.localHash;
          if (localModifiedSinceSync) {
            // Modified locally while deleted remotely -> NEVER delete user's new edits! Re-upload!
            if (dir !== "pull-only") {
              actions.push({
                path,
                type: "upload",
                reason: t.modifiedAfterCloudDelete,
              });
            }
          } else if (dir !== "push-only") {
            actions.push({
              path,
              type: "delete-local",
              reason: t.deletedRemotely,
            });
          }
        }
        continue;
      }

      // Case C: Only on Remote (`!loc && rem`)
      if (!loc && rem) {
        if (!base) {
          // Brand-new remote file
          if (dir !== "push-only") {
            actions.push({ path, type: "download", reason: t.newCloudReason });
          }
        } else {
          // Existed in baseline, now deleted locally!
          const remoteModifiedSinceSync = rem.sha256 !== base.remoteHash;
          if (remoteModifiedSinceSync) {
            // Deleted locally while modified on another device -> keep remote edits!
            if (dir !== "push-only") {
              actions.push({
                path,
                type: "download",
                reason: t.modifiedAfterLocalDelete,
              });
            }
          } else if (dir !== "pull-only") {
            actions.push({
              path,
              type: "delete-remote",
              reason: t.deletedLocally,
            });
          }
        }
      }
    }

    return actions;
  }

  // ===========================================================================
  // Step 4: Action Executor (Upload, Download, 3-Way Merge, Conflict, Delete)
  // ===========================================================================
  private async executeSingleAction(
    action: PlannedSyncAction,
    provider: CloudStorageProvider,
    settings: CloudVaultSyncSettings,
    saltBase64: string,
    localMap: Map<string, LocalFileSnapshot>,
    remoteMap: Map<string, RemoteManifestEntry>,
    rawRemoteMap: Map<string, RemoteFileEntry>,
    baselineMap: Record<string, SyncedFileRecord>,
    manifest: RemoteVaultManifest,
    summary: SyncRunSummary
  ): Promise<boolean> {
    const path = action.path;
    const e2eeCtx = {
      enabled: settings.encryption.enabled,
      password: settings.encryption.password,
      saltBase64,
    };

    switch (action.type) {
      case "upload": {
        const plainBuf = await this.readLocalBinary(path);
        const sha256 = await sha256Hex(plainBuf);
        const locMeta = localMap.get(path);
        const mtime = locMeta?.mtime || Date.now();
        const existingRem = remoteMap.get(path);

        // Snapshot previous remote version to history before overwriting
        if (existingRem && settings.versionHistory.enabled) {
          try {
            const oldPlain = await this.downloadAndDecrypt(
              provider,
              path,
              existingRem.remoteId,
              e2eeCtx
            );
            await this.historyManager.archiveSnapshot(
              provider,
              path,
              oldPlain,
              "version",
              e2eeCtx,
              rawRemoteMap
            );
          } catch {
            // Non-fatal if old remote version couldn't be snapshotted
          }
        }

        const uploadPayload = e2eeCtx.enabled
          ? await this.e2ee.encryptBuffer(plainBuf, e2eeCtx.password, saltBase64)
          : plainBuf;

        const uploaded = await provider.uploadFile(
          path,
          uploadPayload,
          mtime,
          existingRem?.remoteId
        );

        const baseText = this.extractCacheableBaseText(path, plainBuf);
        baselineMap[path] = {
          path,
          localHash: sha256,
          localMtime: mtime,
          localSize: plainBuf.byteLength,
          remoteHash: sha256,
          remoteMtime: mtime,
          remoteId: uploaded.remoteId,
          syncedAt: Date.now(),
          baseText,
        };

        manifest.files[path] = {
          path,
          sha256,
          size: plainBuf.byteLength,
          mtime,
          updatedByDevice: this.getEffectiveDeviceName(),
          updatedAt: Date.now(),
          encrypted: e2eeCtx.enabled,
          remoteId: uploaded.remoteId,
        };

        summary.uploaded++;
        this.appendLog("upload", path, action.reason);
        return true;
      }

      case "download": {
        const rem = remoteMap.get(path)!;
        const plainBuf = await this.downloadAndDecrypt(
          provider,
          path,
          rem.remoteId,
          e2eeCtx
        );

        // Snapshot displaced local file to version history if overwriting
        if (localMap.has(path) && settings.versionHistory.enabled) {
          try {
            const oldLocal = await this.readLocalBinary(path);
            await this.historyManager.archiveSnapshot(
              provider,
              path,
              oldLocal,
              "version",
              e2eeCtx,
              rawRemoteMap
            );
          } catch {
            // Ignore snapshot failure
          }
        }

        const writtenStat = await this.writeLocalBinary(
          path,
          plainBuf,
          rem.mtime
        );
        const sha256 = await sha256Hex(plainBuf);
        const baseText = this.extractCacheableBaseText(path, plainBuf);

        baselineMap[path] = {
          path,
          localHash: sha256,
          localMtime: writtenStat.mtime,
          localSize: plainBuf.byteLength,
          remoteHash: sha256,
          remoteMtime: rem.mtime,
          remoteId: rem.remoteId,
          syncedAt: Date.now(),
          baseText,
        };

        // Ensure external unindexed files get recorded into manifest with true sha256
        let updatedManifest = false;
        if (rem.sha256 !== sha256) {
          manifest.files[path] = {
            path,
            sha256,
            size: plainBuf.byteLength,
            mtime: rem.mtime,
            updatedByDevice: rem.updatedByDevice,
            updatedAt: Date.now(),
            encrypted: e2eeCtx.enabled,
            remoteId: rem.remoteId,
          };
          updatedManifest = true;
        }

        summary.downloaded++;
        this.appendLog("download", path, action.reason);
        return updatedManifest;
      }

      case "merge": {
        const baseRecord = baselineMap[path];
        const rem = remoteMap.get(path)!;
        const localBuf = await this.readLocalBinary(path);
        const remoteBuf = await this.downloadAndDecrypt(
          provider,
          path,
          rem.remoteId,
          e2eeCtx
        );

        const localText = new TextDecoder().decode(localBuf);
        const remoteText = new TextDecoder().decode(remoteBuf);
        const baseText = baseRecord?.baseText ?? "";

        const merged = mergeThreeWay(
          baseText,
          localText,
          remoteText,
          this.getEffectiveDeviceName(),
          rem.updatedByDevice || t.cloudDevice
        );

        if (!merged.hasConflict) {
          // Clean 3-way merge! Save locally and upload merged version to cloud!
          const mergedBytes = toArrayBuffer(
            new TextEncoder().encode(merged.mergedText)
          );
          const now = Date.now();
          const st = await this.writeLocalBinary(path, mergedBytes, now);
          const mergedHash = await sha256Hex(mergedBytes);

          const uploadPayload = e2eeCtx.enabled
            ? await this.e2ee.encryptBuffer(
                mergedBytes,
                e2eeCtx.password,
                saltBase64
              )
            : mergedBytes;

          const uploaded = await provider.uploadFile(
            path,
            uploadPayload,
            now,
            rem.remoteId
          );

          baselineMap[path] = {
            path,
            localHash: mergedHash,
            localMtime: st.mtime,
            localSize: mergedBytes.byteLength,
            remoteHash: mergedHash,
            remoteMtime: now,
            remoteId: uploaded.remoteId,
            syncedAt: now,
            baseText: this.extractCacheableBaseText(path, mergedBytes),
          };

          manifest.files[path] = {
            path,
            sha256: mergedHash,
            size: mergedBytes.byteLength,
            mtime: now,
            updatedByDevice: this.getEffectiveDeviceName(),
            updatedAt: now,
            encrypted: e2eeCtx.enabled,
            remoteId: uploaded.remoteId,
          };

          summary.merged++;
          this.appendLog("merge", path, t.mergeSuccess);
          return true;
        }

        // Overlapping conflict lines -> fall through to safe conflict copy handling!
        return this.resolveConflict(
          path,
          localBuf,
          remoteBuf,
          localMap.get(path)!,
          rem,
          provider,
          settings,
          e2eeCtx,
          baselineMap,
          manifest,
          summary
        );
      }

      case "conflict": {
        const rem = remoteMap.get(path)!;
        const localBuf = await this.readLocalBinary(path);
        const remoteBuf = await this.downloadAndDecrypt(
          provider,
          path,
          rem.remoteId,
          e2eeCtx
        );

        // Double check if decoded bytes are actually identical
        const lHash = await sha256Hex(localBuf);
        const rHash = await sha256Hex(remoteBuf);
        if (lHash === rHash) {
          baselineMap[path] = {
            path,
            localHash: lHash,
            localMtime: localMap.get(path)?.mtime || Date.now(),
            localSize: localBuf.byteLength,
            remoteHash: rHash,
            remoteMtime: rem.mtime,
            remoteId: rem.remoteId,
            syncedAt: Date.now(),
            baseText: this.extractCacheableBaseText(path, localBuf),
          };
          manifest.files[path] = {
            ...rem,
            sha256: rHash,
          };
          return true;
        }

        return this.resolveConflict(
          path,
          localBuf,
          remoteBuf,
          localMap.get(path)!,
          rem,
          provider,
          settings,
          e2eeCtx,
          baselineMap,
          manifest,
          summary
        );
      }

      case "delete-remote": {
        const rem = remoteMap.get(path);
        if (rem) {
          if (settings.versionHistory.keepDeletedInTrash) {
            try {
              const oldPlain = await this.downloadAndDecrypt(
                provider,
                path,
                rem.remoteId,
                e2eeCtx
              );
              await this.historyManager.archiveSnapshot(
                provider,
                path,
                oldPlain,
                "deleted",
                e2eeCtx,
                rawRemoteMap
              );
            } catch {
              // Ignore snapshot failure
            }
          }
          await provider.deleteFile(path, rem.remoteId);
        }
        delete baselineMap[path];
        delete manifest.files[path];
        summary.deletedRemote++;
        this.appendLog("delete-remote", path, action.reason);
        return true;
      }

      case "delete-local": {
        if (settings.versionHistory.keepDeletedInTrash) {
          try {
            const oldLocal = await this.readLocalBinary(path);
            await this.historyManager.archiveSnapshot(
              provider,
              path,
              oldLocal,
              "deleted",
              e2eeCtx,
              rawRemoteMap
            );
          } catch {
            // Ignore snapshot failure
          }
        }
        await this.deleteLocalFileSafe(path);
        delete baselineMap[path];
        summary.deletedLocal++;
        this.appendLog("delete-local", path, action.reason);
        return false;
      }

      default:
        return false;
    }
  }

  private async resolveConflict(
    path: string,
    localBuf: ArrayBuffer,
    remoteBuf: ArrayBuffer,
    locMeta: LocalFileSnapshot,
    remMeta: RemoteManifestEntry,
    provider: CloudStorageProvider,
    settings: CloudVaultSyncSettings,
    e2eeCtx: { enabled: boolean; password: string; saltBase64: string },
    baselineMap: Record<string, SyncedFileRecord>,
    manifest: RemoteVaultManifest,
    summary: SyncRunSummary
  ): Promise<boolean> {
    const strategy = settings.conflictStrategy;

    let winner: "local" | "remote";
    let saveLoserCopy = false;

    if (strategy === "local-wins") {
      winner = "local";
    } else if (strategy === "remote-wins") {
      winner = "remote";
    } else if (strategy === "newer-wins") {
      winner = locMeta.mtime >= remMeta.mtime ? "local" : "remote";
    } else {
      // "smart-merge" fallback or "keep-both": NEVER lose either version!
      winner = locMeta.mtime >= remMeta.mtime ? "local" : "remote";
      saveLoserCopy = true;
    }

    if (saveLoserCopy) {
      const loserBuf = winner === "local" ? remoteBuf : localBuf;
      const loserDev =
        winner === "local"
          ? remMeta.updatedByDevice || "Remote"
          : this.getEffectiveDeviceName();
      const conflictPath = this.buildConflictCopyPath(path, loserDev);

      const loserStat = await this.writeLocalBinary(
        conflictPath,
        loserBuf,
        Date.now()
      );
      const loserHash = await sha256Hex(loserBuf);
      const loserPayload = e2eeCtx.enabled
        ? await this.e2ee.encryptBuffer(
            loserBuf,
            e2eeCtx.password,
            e2eeCtx.saltBase64
          )
        : loserBuf;
      const uploadedCopy = await provider.uploadFile(
        conflictPath,
        loserPayload,
        loserStat.mtime
      );

      baselineMap[conflictPath] = {
        path: conflictPath,
        localHash: loserHash,
        localMtime: loserStat.mtime,
        localSize: loserBuf.byteLength,
        remoteHash: loserHash,
        remoteMtime: loserStat.mtime,
        remoteId: uploadedCopy.remoteId,
        syncedAt: Date.now(),
        baseText: this.extractCacheableBaseText(conflictPath, loserBuf),
      };
      manifest.files[conflictPath] = {
        path: conflictPath,
        sha256: loserHash,
        size: loserBuf.byteLength,
        mtime: loserStat.mtime,
        updatedByDevice: this.getEffectiveDeviceName(),
        updatedAt: Date.now(),
        encrypted: e2eeCtx.enabled,
        remoteId: uploadedCopy.remoteId,
      };
      this.appendLog(
        "conflict-copy",
        conflictPath,
        t.conflictSaved(path)
      );
    }

    const finalBuf = winner === "local" ? localBuf : remoteBuf;
    const finalMtime = winner === "local" ? locMeta.mtime : remMeta.mtime;
    const finalHash = await sha256Hex(finalBuf);

    if (winner === "remote") {
      const st = await this.writeLocalBinary(path, finalBuf, finalMtime);
      baselineMap[path] = {
        path,
        localHash: finalHash,
        localMtime: st.mtime,
        localSize: finalBuf.byteLength,
        remoteHash: finalHash,
        remoteMtime: remMeta.mtime,
        remoteId: remMeta.remoteId,
        syncedAt: Date.now(),
        baseText: this.extractCacheableBaseText(path, finalBuf),
      };
      manifest.files[path] = {
        ...remMeta,
        sha256: finalHash,
      };
    } else {
      const payload = e2eeCtx.enabled
        ? await this.e2ee.encryptBuffer(
            finalBuf,
            e2eeCtx.password,
            e2eeCtx.saltBase64
          )
        : finalBuf;
      const uploaded = await provider.uploadFile(
        path,
        payload,
        finalMtime,
        remMeta.remoteId
      );
      baselineMap[path] = {
        path,
        localHash: finalHash,
        localMtime: locMeta.mtime,
        localSize: finalBuf.byteLength,
        remoteHash: finalHash,
        remoteMtime: finalMtime,
        remoteId: uploaded.remoteId,
        syncedAt: Date.now(),
        baseText: this.extractCacheableBaseText(path, finalBuf),
      };
      manifest.files[path] = {
        path,
        sha256: finalHash,
        size: finalBuf.byteLength,
        mtime: finalMtime,
        updatedByDevice: this.getEffectiveDeviceName(),
        updatedAt: Date.now(),
        encrypted: e2eeCtx.enabled,
        remoteId: uploaded.remoteId,
      };
    }

    summary.conflicts++;
    return true;
  }

  private buildConflictCopyPath(originalPath: string, sourceDevice: string): string {
    const dt = new Date();
    const stamp =
      `${dt.getFullYear()}` +
      `${String(dt.getMonth() + 1).padStart(2, "0")}` +
      `${String(dt.getDate()).padStart(2, "0")}-` +
      `${String(dt.getHours()).padStart(2, "0")}` +
      `${String(dt.getMinutes()).padStart(2, "0")}` +
      `${String(dt.getSeconds()).padStart(2, "0")}`;
    const safeDev = sourceDevice.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, "").slice(0, 16) || "Dev";
    const lastDot = originalPath.lastIndexOf(".");
    const lastSlash = originalPath.lastIndexOf("/");

    if (lastDot > lastSlash + 1) {
      return `${originalPath.slice(0, lastDot)}.conflict-${stamp}-${safeDev}${originalPath.slice(lastDot)}`;
    }
    return `${originalPath}.conflict-${stamp}-${safeDev}`;
  }

  private extractCacheableBaseText(
    path: string,
    plainBuf: ArrayBuffer
  ): string | undefined {
    if (!isMergeableTextPath(path)) return undefined;
    if (plainBuf.byteLength > MAX_BASE_TEXT_CACHE_BYTES) return undefined;
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(plainBuf);
    } catch {
      return undefined;
    }
  }

  private async downloadAndDecrypt(
    provider: CloudStorageProvider,
    path: string,
    remoteId: string | undefined,
    e2eeCtx: { enabled: boolean; password: string; saltBase64: string }
  ): Promise<ArrayBuffer> {
    const raw = await provider.downloadFile(path, remoteId);
    if (e2eeCtx.saltBase64 && e2eeCtx.password) {
      return this.e2ee.decryptBuffer(raw, e2eeCtx.password, e2eeCtx.saltBase64);
    }
    return raw;
  }

  // ===========================================================================
  // Safe Cross-Platform Local File Read / Write / Delete (Vault + `.obsidian`)
  // ===========================================================================
  private async readLocalBinary(vaultPath: string): Promise<ArrayBuffer> {
    const norm = normalizeVaultPath(vaultPath);
    const abs = this.app.vault.getAbstractFileByPath(norm);
    if (abs instanceof TFile) {
      return this.app.vault.readBinary(abs);
    }
    return this.app.vault.adapter.readBinary(norm);
  }

  async writeLocalBinary(
    vaultPath: string,
    data: ArrayBuffer,
    mtime?: number
  ): Promise<{ mtime: number }> {
    const norm = normalizeVaultPath(vaultPath);
    this.suppressPath(norm);

    // Ensure parent directories exist
    const slashIdx = norm.lastIndexOf("/");
    if (slashIdx > 0) {
      const parentDir = norm.slice(0, slashIdx);
      await this.ensureLocalFolderExists(parentDir);
    }

    const abs = this.app.vault.getAbstractFileByPath(norm);
    if (abs instanceof TFile) {
      await this.app.vault.modifyBinary(
        abs,
        data,
        mtime ? { mtime } : undefined
      );
      return { mtime: abs.stat.mtime };
    }

    await this.app.vault.adapter.writeBinary(
      norm,
      data,
      mtime ? { mtime } : undefined
    );
    const st = await this.app.vault.adapter.stat(norm);
    return { mtime: st?.mtime || mtime || Date.now() };
  }

  private async ensureLocalFolderExists(folderPath: string): Promise<void> {
    const parts = normalizeVaultPath(folderPath).split("/");
    let built = "";
    for (const seg of parts) {
      if (!seg) continue;
      built = built ? `${built}/${seg}` : seg;
      const exists = await this.app.vault.adapter.exists(built);
      if (!exists) {
        this.suppressPath(built);
        await this.app.vault.adapter.mkdir(built).catch(() => undefined);
      }
    }
  }

  private async deleteLocalFileSafe(vaultPath: string): Promise<void> {
    const norm = normalizeVaultPath(vaultPath);
    this.suppressPath(norm);

    const abs = this.app.vault.getAbstractFileByPath(norm);
    if (abs instanceof TFile) {
      // Respect user's Obsidian file deletion preference via FileManager.trashFile
      await this.app.fileManager.trashFile(abs);
      return;
    }

    if (await this.app.vault.adapter.exists(norm)) {
      await this.app.vault.adapter.remove(norm);
    }
  }
}
