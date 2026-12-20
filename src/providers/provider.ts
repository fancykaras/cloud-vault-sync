import { t } from "../i18n";
import { NonRetryableError } from "../errors";
import { CloudProviderType, RemoteFileEntry } from "../types";
import { toArrayBuffer } from "../crypto/webcrypto";

export interface ConnectionTestResult {
  ok: boolean;
  userDisplay?: string;
  quotaUsedBytes?: number;
  quotaTotalBytes?: number;
  message: string;
}

export interface DeviceCodeSession {
  deviceCode: string;
  userCode: string;
  verificationUrl: string;
  qrCodeUrl?: string;
  expiresIn: number;
  intervalSec: number;
}

export interface CloudStorageProvider {
  readonly id: CloudProviderType;
  readonly displayName: string;

  isAuthenticated(): boolean;
  ensureValidToken(): Promise<string>;
  testConnection(): Promise<ConnectionTestResult>;

  /** Lists all files recursively inside the configured remote vault root */
  listRemoteFiles(): Promise<Map<string, RemoteFileEntry>>;

  /** Downloads raw bytes of a remote vault-relative file */
  downloadFile(remotePath: string, remoteId?: string): Promise<ArrayBuffer>;

  /** Uploads (creates or overwrites) raw bytes to a remote vault-relative path */
  uploadFile(
    remotePath: string,
    data: ArrayBuffer,
    mtime: number,
    existingRemoteId?: string
  ): Promise<RemoteFileEntry>;

  /** Deletes a remote vault-relative file */
  deleteFile(remotePath: string, remoteId?: string): Promise<void>;
}

/**
 * Simple async mutex to serialize token refreshes and folder-creation races.
 */
export class AsyncMutex {
  private chain: Promise<void> = Promise.resolve();

  async runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = this.chain;
    this.chain = prev.then(() => next);
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

export function concatUint8Arrays(chunks: Uint8Array[]): ArrayBuffer {
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return toArrayBuffer(out);
}

export function normalizeVaultPath(p: string): string {
  return p
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+/g, "/")
    .trim();
}

export async function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function withRetry<T>(
  opName: string,
  fn: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 800
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Do not retry permanent auth/password errors
      if (
        err instanceof NonRetryableError ||
        msg.includes("invalid_grant") ||
        msg.includes("invalid_client")
      ) {
        throw err;
      }
      if (attempt < maxAttempts) {
        await sleepMs(baseDelayMs * Math.pow(2, attempt - 1));
      }
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error(t.retriesFailed(opName, String(lastErr)));
}

export function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes === null || isNaN(bytes)) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
