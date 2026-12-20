import { t } from "../i18n";
import {
  REMOTE_HISTORY_PREFIX,
  REMOTE_MANIFEST_PATH,
  REMOTE_TRASH_PREFIX,
  RemoteFileEntry,
  RemoteHistoryItem,
  RemoteVaultManifest,
  VersionHistoryConfig,
} from "../types";
import {
  bytesToBase64Url,
  base64ToBytes,
  E2EEEngine,
  toArrayBuffer,
} from "../crypto/webcrypto";
import { CloudStorageProvider, normalizeVaultPath } from "../providers/provider";

function encodePathSegment(vaultPath: string): string {
  const bytes = new TextEncoder().encode(normalizeVaultPath(vaultPath));
  return bytesToBase64Url(bytes);
}

function decodePathSegment(encoded: string): string | null {
  try {
    let b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4 !== 0) b64 += "=";
    const bytes = base64ToBytes(b64);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function sanitizeDeviceSlug(device: string): string {
  return (
    device
      .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, "_")
      .slice(0, 24) || "device"
  );
}

export class VersionHistoryManager {
  constructor(
    private e2ee: E2EEEngine,
    private getHistoryConfig: () => VersionHistoryConfig,
    private getDeviceName: () => string
  ) {}

  async archiveSnapshot(
    provider: CloudStorageProvider,
    originalPath: string,
    plainData: ArrayBuffer,
    kind: "version" | "deleted",
    e2eeContext?: { enabled: boolean; password: string; saltBase64: string },
    existingRemoteFiles?: Map<string, RemoteFileEntry>
  ): Promise<void> {
    const cfg = this.getHistoryConfig();
    if (kind === "version" && !cfg.enabled) return;
    if (kind === "deleted" && !cfg.keepDeletedInTrash) return;

    const encodedPath = encodePathSegment(originalPath);
    const prefix =
      kind === "version"
        ? `${REMOTE_HISTORY_PREFIX}${encodedPath}/`
        : `${REMOTE_TRASH_PREFIX}${encodedPath}/`;

    const ts = Date.now();
    const dev = sanitizeDeviceSlug(this.getDeviceName());
    const snapshotRemotePath = `${prefix}${ts}__${dev}.snap`;

    const payload =
      e2eeContext?.enabled && e2eeContext.password && e2eeContext.saltBase64
        ? await this.e2ee.encryptBuffer(
            plainData,
            e2eeContext.password,
            e2eeContext.saltBase64
          )
        : plainData;

    await provider.uploadFile(snapshotRemotePath, payload, ts);

    // Prune older snapshots if exceeding maxVersionsPerFile
    if (kind === "version" && cfg.maxVersionsPerFile > 0 && existingRemoteFiles) {
      const siblings: RemoteFileEntry[] = [];
      for (const [p, entry] of existingRemoteFiles.entries()) {
        if (p.startsWith(prefix)) {
          siblings.push(entry);
        }
      }
      siblings.sort((a, b) => b.path.localeCompare(a.path));
      // Keep (maxVersionsPerFile - 1) older ones because we just added 1 new snapshot
      const toPrune = siblings.slice(Math.max(0, cfg.maxVersionsPerFile - 1));
      for (const old of toPrune) {
        await provider.deleteFile(old.path, old.remoteId).catch(() => undefined);
      }
    }
  }

  async listSnapshots(
    provider: CloudStorageProvider,
    filterOriginalPath?: string
  ): Promise<RemoteHistoryItem[]> {
    const allRemote = await provider.listRemoteFiles();
    const items: RemoteHistoryItem[] = [];
    const normFilter = filterOriginalPath
      ? normalizeVaultPath(filterOriginalPath)
      : undefined;

    for (const [remotePath, entry] of allRemote.entries()) {
      let kind: "version" | "deleted" | null = null;
      let rest = "";
      if (remotePath.startsWith(REMOTE_HISTORY_PREFIX)) {
        kind = "version";
        rest = remotePath.slice(REMOTE_HISTORY_PREFIX.length);
      } else if (remotePath.startsWith(REMOTE_TRASH_PREFIX)) {
        kind = "deleted";
        rest = remotePath.slice(REMOTE_TRASH_PREFIX.length);
      }
      if (!kind || !rest) continue;

      const slashIdx = rest.indexOf("/");
      if (slashIdx <= 0) continue;
      const encodedOrig = rest.slice(0, slashIdx);
      const filePart = rest.slice(slashIdx + 1).replace(/\.snap$/, "");
      const originalPath = decodePathSegment(encodedOrig);
      if (!originalPath) continue;

      if (normFilter && originalPath !== normFilter) continue;

      const sepIdx = filePart.indexOf("__");
      const ts =
        sepIdx > 0
          ? Number(filePart.slice(0, sepIdx)) || entry.mtime
          : entry.mtime;
      const device = sepIdx > 0 ? filePart.slice(sepIdx + 2) : t.unknownDevice;

      items.push({
        historyRemotePath: remotePath,
        remoteId: entry.remoteId,
        originalPath,
        timestamp: ts,
        device,
        kind,
        size: entry.size,
      });
    }

    items.sort((a, b) => b.timestamp - a.timestamp);
    return items;
  }

  async fetchRemoteSalt(
    provider: CloudStorageProvider
  ): Promise<string | undefined> {
    try {
      const buf = await provider.downloadFile(REMOTE_MANIFEST_PATH);
      const manifest = JSON.parse(
        new TextDecoder().decode(buf)
      ) as RemoteVaultManifest;
      return manifest.e2ee?.saltBase64;
    } catch {
      return undefined;
    }
  }

  async downloadSnapshotPlain(
    provider: CloudStorageProvider,
    item: RemoteHistoryItem,
    e2eePassword: string,
    saltBase64?: string
  ): Promise<ArrayBuffer> {
    const raw = await provider.downloadFile(item.historyRemotePath, item.remoteId);
    if (saltBase64 && e2eePassword) {
      return this.e2ee.decryptBuffer(raw, e2eePassword, saltBase64);
    }
    return toArrayBuffer(new Uint8Array(raw));
  }
}
