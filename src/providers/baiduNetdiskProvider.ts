import { requestUrl } from "obsidian";
import { BaiduNetdiskAuthConfig, RemoteFileEntry } from "../types";
import { BAIDU_SLICE_BYTES, computeBaiduBlockMd5List } from "../crypto/md5";
import { toArrayBuffer } from "../crypto/webcrypto";
import {
  AsyncMutex,
  CloudStorageProvider,
  concatUint8Arrays,
  ConnectionTestResult,
  DeviceCodeSession,
  normalizeVaultPath,
  sleepMs,
  withRetry,
} from "./provider";

/**
 * Baidu Netdisk PCS `superfile2` rejects 0-byte chunk uploads (errno 2 / 31363).
 * We transparently substitute a sentinel payload on upload when byteLength === 0
 * and unwrap back to a 0-byte ArrayBuffer on download.
 */
const EMPTY_FILE_SENTINEL = new TextEncoder().encode(
  "__OBSIDIAN_CLOUD_VAULT_SYNC_EMPTY_FILE_V1__"
);

interface BaiduOAuthErrorResponse {
  error?: string;
  error_description?: string;
}

interface BaiduDeviceCodeResponse extends BaiduOAuthErrorResponse {
  device_code?: string;
  user_code?: string;
  verification_url?: string;
  qrcode_url?: string;
  expires_in?: number | string;
  interval?: number | string;
}

interface BaiduTokenResponse extends BaiduOAuthErrorResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number | string;
}

interface BaiduUserInfoResponse {
  errno?: number;
  netdisk_name?: string;
  baidu_name?: string;
}

interface BaiduQuotaResponse {
  errno?: number;
  used?: number | string;
  total?: number | string;
}

interface BaiduFileEntryRaw {
  fs_id: number | string;
  path: string;
  server_filename?: string;
  size?: number;
  isdir?: number;
  md5?: string;
  server_mtime?: number;
  local_mtime?: number;
}

interface BaiduFileListResponse {
  errno?: number;
  list?: BaiduFileEntryRaw[];
  has_more?: number | boolean;
  cursor?: number | string;
}

interface BaiduPrecreateResponse {
  errno?: number;
  return_type?: number;
  uploadid?: string;
  block_list?: Array<number | string>;
  info?: {
    fs_id?: number | string;
    md5?: string;
  };
}

interface BaiduSuperfileResponse {
  error_code?: number;
  md5?: string;
}

interface BaiduCreateResponse {
  errno?: number;
  fs_id?: number | string;
  md5?: string;
}

interface BaiduFileMetaItem {
  fs_id?: number | string;
  dlink?: string;
}

interface BaiduFileMetasResponse {
  errno?: number;
  list?: BaiduFileMetaItem[];
}

interface BaiduFileManagerResponse {
  errno?: number;
}

export class BaiduNetdiskProvider implements CloudStorageProvider {
  readonly id = "baidunetdisk" as const;
  readonly displayName = "百度网盘";

  private tokenMutex = new AsyncMutex();
  private fsIdCache = new Map<string, string>(); // fullRemotePath -> fs_id

  constructor(
    private getConfig: () => BaiduNetdiskAuthConfig,
    private onSaveConfig: (updated: BaiduNetdiskAuthConfig) => Promise<void>
  ) {}

  isAuthenticated(): boolean {
    const cfg = this.getConfig();
    return Boolean(cfg.appKey && (cfg.accessToken || cfg.refreshToken));
  }

  /**
   * Computes `/apps/<appName>/<vaultSubfolder>` root path required by Baidu Netdisk sandbox.
   */
  getRemoteBasePath(): string {
    const cfg = this.getConfig();
    const appName = (cfg.appName || "obsidian_sync")
      .replace(/^\/+|\/+$/g, "")
      .trim();
    const sub = (cfg.vaultSubfolder || "default_vault")
      .replace(/^\/+|\/+$/g, "")
      .trim();
    return sub ? `/apps/${appName}/${sub}` : `/apps/${appName}`;
  }

  private toFullBaiduPath(vaultRelativePath: string): string {
    const norm = normalizeVaultPath(vaultRelativePath);
    const base = this.getRemoteBasePath();
    return norm ? `${base}/${norm}` : base;
  }

  private toVaultRelativePath(fullBaiduPath: string): string | null {
    const base = this.getRemoteBasePath();
    const prefix = `${base}/`;
    if (fullBaiduPath.startsWith(prefix)) {
      return fullBaiduPath.slice(prefix.length);
    }
    if (fullBaiduPath.toLowerCase().startsWith(prefix.toLowerCase())) {
      return fullBaiduPath.slice(prefix.length);
    }
    return null;
  }

  // ===========================================================================
  // OAuth 2.0 Method 1: Device Code Flow (QR Code + User Code, PC & Mobile!)
  // ===========================================================================
  async startDeviceCodeFlow(): Promise<DeviceCodeSession> {
    const cfg = this.getConfig();
    if (!cfg.appKey.trim() || !cfg.secretKey.trim()) {
      throw new Error("请先填写百度网盘开放平台的 AppKey 与 SecretKey。");
    }

    const params = new URLSearchParams({
      response_type: "device_code",
      client_id: cfg.appKey.trim(),
      scope: "basic,netdisk",
    });

    const resp = await requestUrl({
      url: `https://openapi.baidu.com/oauth/2.0/device/code?${params.toString()}`,
      method: "GET",
      throw: false,
    });

    const data = resp.json as BaiduDeviceCodeResponse | undefined;
    if (resp.status >= 400 || data?.error || !data?.device_code || !data?.user_code) {
      throw new Error(
        `获取百度网盘设备码失败: ${data?.error_description || resp.text}`
      );
    }

    return {
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUrl:
        data.verification_url || "https://openapi.baidu.com/device",
      qrCodeUrl: data.qrcode_url,
      expiresIn: Number(data.expires_in) || 300,
      intervalSec: Number(data.interval) || 5,
    };
  }

  async pollDeviceCodeToken(
    deviceCode: string
  ): Promise<"pending" | "completed"> {
    const cfg = this.getConfig();
    const params = new URLSearchParams({
      grant_type: "device_token",
      code: deviceCode,
      client_id: cfg.appKey.trim(),
      client_secret: cfg.secretKey.trim(),
    });

    const resp = await requestUrl({
      url: `https://openapi.baidu.com/oauth/2.0/token?${params.toString()}`,
      method: "GET",
      throw: false,
    });

    const data = resp.json as BaiduTokenResponse | undefined;
    if (resp.status === 200 && data?.access_token) {
      await this.saveTokens(
        data.access_token,
        data.refresh_token,
        data.expires_in ? Number(data.expires_in) : undefined
      );
      await this.fetchUserInfo().catch(() => undefined);
      return "completed";
    }

    const errCode = data?.error;
    if (errCode === "authorization_pending" || errCode === "slow_down") {
      return "pending";
    }
    throw new Error(
      `百度设备码授权失败: ${data?.error_description || errCode || resp.text}`
    );
  }

  // ===========================================================================
  // OAuth 2.0 Method 2: OOB Authorization Code Flow (PC & Mobile Browser Copy)
  // ===========================================================================
  getOobAuthorizeUrl(): string {
    const cfg = this.getConfig();
    if (!cfg.appKey.trim()) {
      throw new Error("请先填写百度网盘开放平台 AppKey。");
    }
    const params = new URLSearchParams({
      response_type: "code",
      client_id: cfg.appKey.trim(),
      redirect_uri: "oob",
      scope: "basic,netdisk",
    });
    return `https://openapi.baidu.com/oauth/2.0/authorize?${params.toString()}`;
  }

  async exchangeOobCode(rawCode: string): Promise<void> {
    const cfg = this.getConfig();
    if (!cfg.appKey.trim() || !cfg.secretKey.trim()) {
      throw new Error("请先填写百度网盘 AppKey 与 SecretKey。");
    }

    let code = rawCode.trim();
    if (code.includes("code=")) {
      const match = code.match(/[?&]code=([^&#\s]+)/);
      if (match) code = decodeURIComponent(match[1]);
    }
    if (!code) {
      throw new Error("请输入有效的百度网盘授权码 (Authorization Code)。");
    }

    const params = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: cfg.appKey.trim(),
      client_secret: cfg.secretKey.trim(),
      redirect_uri: "oob",
    });

    const resp = await requestUrl({
      url: `https://openapi.baidu.com/oauth/2.0/token?${params.toString()}`,
      method: "GET",
      throw: false,
    });

    const data = resp.json as BaiduTokenResponse | undefined;
    if (resp.status >= 400 || data?.error || !data?.access_token) {
      throw new Error(
        `换取百度网盘 Token 失败: ${data?.error_description || resp.text}`
      );
    }

    await this.saveTokens(
      data.access_token,
      data.refresh_token,
      data.expires_in ? Number(data.expires_in) : undefined
    );
    await this.fetchUserInfo().catch(() => undefined);
  }

  private async saveTokens(
    accessToken: string,
    refreshToken?: string,
    expiresInSec?: number
  ): Promise<void> {
    const cfg = this.getConfig();
    const ttlMs = (Number(expiresInSec) || 2_592_000) * 1000 - 300_000;
    await this.onSaveConfig({
      ...cfg,
      accessToken,
      refreshToken: refreshToken || cfg.refreshToken,
      expiresAt: Date.now() + ttlMs,
    });
  }

  async ensureValidToken(): Promise<string> {
    return this.tokenMutex.runExclusive(async () => {
      const cfg = this.getConfig();
      if (cfg.accessToken && Date.now() < cfg.expiresAt) {
        return cfg.accessToken;
      }
      if (!cfg.refreshToken) {
        if (cfg.accessToken && cfg.expiresAt === 0) {
          return cfg.accessToken;
        }
        throw new Error("百度网盘尚未授权或凭证已过期，请在设置中完成授权。");
      }

      const params = new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: cfg.refreshToken.trim(),
        client_id: cfg.appKey.trim(),
        client_secret: cfg.secretKey.trim(),
      });

      const resp = await requestUrl({
        url: `https://openapi.baidu.com/oauth/2.0/token?${params.toString()}`,
        method: "GET",
        throw: false,
      });

      const data = resp.json as BaiduTokenResponse | undefined;
      if (resp.status >= 400 || data?.error || !data?.access_token) {
        throw new Error(
          `刷新百度网盘 Access Token 失败: ${
            data?.error_description || resp.text
          }`
        );
      }

      await this.saveTokens(
        data.access_token,
        data.refresh_token,
        data.expires_in ? Number(data.expires_in) : undefined
      );
      return data.access_token;
    });
  }

  private async fetchUserInfo(): Promise<{
    name: string;
    used?: number;
    total?: number;
  }> {
    const token = await this.ensureValidToken();
    const uResp = await requestUrl({
      url: `https://pan.baidu.com/rest/2.0/xpan/nas?method=uinfo&access_token=${encodeURIComponent(
        token
      )}`,
      method: "GET",
      throw: false,
    });

    const uData = uResp.json as BaiduUserInfoResponse | undefined;
    if (uResp.status >= 400 || (uData?.errno && uData.errno !== 0)) {
      throw new Error(
        `查询百度网盘用户信息失败 (errno ${uData?.errno}): ${uResp.text}`
      );
    }

    const name = uData?.netdisk_name || uData?.baidu_name || "百度网盘用户";
    const cfg = this.getConfig();
    if (name && name !== cfg.userName) {
      await this.onSaveConfig({ ...cfg, userName: name });
    }

    let used: number | undefined;
    let total: number | undefined;
    const qResp = await requestUrl({
      url: `https://pan.baidu.com/api/quota?access_token=${encodeURIComponent(
        token
      )}&checkfree=1&checkexpire=1`,
      method: "GET",
      throw: false,
    });
    const qData = qResp.json as BaiduQuotaResponse | undefined;
    if (qResp.status === 200 && qData?.errno === 0) {
      used = qData.used !== undefined ? Number(qData.used) : undefined;
      total = qData.total !== undefined ? Number(qData.total) : undefined;
    }

    return { name, used, total };
  }

  async testConnection(): Promise<ConnectionTestResult> {
    try {
      const info = await this.fetchUserInfo();
      await this.ensureDirectoryExists(this.getRemoteBasePath());
      return {
        ok: true,
        userDisplay: info.name,
        quotaUsedBytes: info.used,
        quotaTotalBytes: info.total,
        message: `连接成功！同步路径: ${this.getRemoteBasePath()}`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private async ensureDirectoryExists(fullDirPath: string): Promise<void> {
    const token = await this.ensureValidToken();
    const checkUrl = `https://pan.baidu.com/rest/2.0/xpan/file?method=list&access_token=${encodeURIComponent(
      token
    )}&dir=${encodeURIComponent(fullDirPath)}&limit=1`;
    const checkResp = await requestUrl({
      url: checkUrl,
      method: "GET",
      throw: false,
    });
    const checkData = checkResp.json as BaiduFileListResponse | undefined;
    if (checkResp.status === 200 && checkData?.errno === 0) {
      return;
    }

    const body = new URLSearchParams({
      path: fullDirPath,
      isdir: "1",
      rtype: "0",
    });
    const createResp = await requestUrl({
      url: `https://pan.baidu.com/rest/2.0/xpan/file?method=create&access_token=${encodeURIComponent(
        token
      )}`,
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      throw: false,
    });

    const createData = createResp.json as BaiduCreateResponse | undefined;
    const errno = createData?.errno;
    if (errno !== 0 && errno !== -8) {
      throw new Error(
        `无法在百度网盘创建目录 "${fullDirPath}" (errno=${errno})。请确认「应用目录名称」与百度网盘开放平台控制台注册的名称完全一致！`
      );
    }
  }

  // ===========================================================================
  // Recursive File Listing (`xpan/multimedia?method=listall` + fallback `list`)
  // ===========================================================================
  async listRemoteFiles(): Promise<Map<string, RemoteFileEntry>> {
    const basePath = this.getRemoteBasePath();
    await this.ensureDirectoryExists(basePath);

    const out = new Map<string, RemoteFileEntry>();
    let cursor = 0;
    let hasMore = true;

    while (hasMore) {
      const resp = await withRetry("百度网盘递归列表", async () => {
        const token = await this.ensureValidToken();
        const params = new URLSearchParams({
          method: "listall",
          access_token: token,
          path: basePath,
          recursion: "1",
          web: "1",
          limit: "1000",
          cursor: String(cursor),
        });
        const r = await requestUrl({
          url: `https://pan.baidu.com/rest/2.0/xpan/multimedia?${params.toString()}`,
          method: "GET",
          throw: false,
        });

        const parsed = r.json as BaiduFileListResponse | undefined;
        if (parsed?.errno === 31034) {
          await sleepMs(1500);
          throw new Error("百度网盘接口频率限制 (31034)，正在重试...");
        }
        return r;
      });

      const json = resp.json as BaiduFileListResponse | undefined;
      if (json?.errno === -9 || json?.errno === -7) {
        return out;
      }
      if (json?.errno && json.errno !== 0) {
        return this.listViaDirectoryWalk(basePath);
      }

      const items: BaiduFileEntryRaw[] = json?.list || [];
      for (const item of items) {
        if (item.isdir === 1) continue;
        const rel = this.toVaultRelativePath(item.path);
        if (!rel) continue;
        const fsId = String(item.fs_id);
        this.fsIdCache.set(item.path, fsId);
        const mtimeSec = item.local_mtime || item.server_mtime || 0;
        out.set(rel, {
          path: rel,
          remoteId: fsId,
          size: Number(item.size) || 0,
          mtime: mtimeSec * 1000,
          checksum: item.md5,
        });
      }

      hasMore = Boolean(json?.has_more === 1 || json?.has_more === true);
      cursor = Number(json?.cursor) || 0;
      if (!items.length) hasMore = false;
    }

    return out;
  }

  private async listViaDirectoryWalk(
    rootDir: string
  ): Promise<Map<string, RemoteFileEntry>> {
    const out = new Map<string, RemoteFileEntry>();
    const queue: string[] = [rootDir];

    while (queue.length > 0) {
      const dir = queue.shift() ?? rootDir;
      let start = 0;
      const limit = 1000;

      while (true) {
        const token = await this.ensureValidToken();
        const params = new URLSearchParams({
          method: "list",
          access_token: token,
          dir,
          start: String(start),
          limit: String(limit),
        });
        const resp = await requestUrl({
          url: `https://pan.baidu.com/rest/2.0/xpan/file?${params.toString()}`,
          method: "GET",
          throw: false,
        });

        const data = resp.json as BaiduFileListResponse | undefined;
        const errno = data?.errno;
        if (errno === -9) break;
        if (errno && errno !== 0) {
          throw new Error(`百度网盘读取目录失败 (errno=${errno}): ${dir}`);
        }

        const list: BaiduFileEntryRaw[] = data?.list || [];
        for (const item of list) {
          if (item.isdir === 1) {
            queue.push(item.path);
          } else {
            const rel = this.toVaultRelativePath(item.path);
            if (!rel) continue;
            const fsId = String(item.fs_id);
            this.fsIdCache.set(item.path, fsId);
            const mtimeSec = item.local_mtime || item.server_mtime || 0;
            out.set(rel, {
              path: rel,
              remoteId: fsId,
              size: Number(item.size) || 0,
              mtime: mtimeSec * 1000,
              checksum: item.md5,
            });
          }
        }

        if (list.length < limit) break;
        start += limit;
      }
    }
    return out;
  }

  // ===========================================================================
  // 3-Stage Upload (`precreate` -> `superfile2` -> `create`) + 0-byte Sentinel
  // ===========================================================================
  async uploadFile(
    remotePath: string,
    data: ArrayBuffer,
    mtime: number
  ): Promise<RemoteFileEntry> {
    const fullPath = this.toFullBaiduPath(remotePath);
    const isEmptyPlain = data.byteLength === 0;
    const uploadBuffer = isEmptyPlain
      ? toArrayBuffer(EMPTY_FILE_SENTINEL)
      : data;

    const blockMd5s = computeBaiduBlockMd5List(uploadBuffer, BAIDU_SLICE_BYTES);
    const mtimeSec = Math.max(1, Math.floor(mtime / 1000));

    return withRetry(`百度网盘上传 ${remotePath}`, async () => {
      const token = await this.ensureValidToken();

      // Stage 1: precreate
      const preBody = new URLSearchParams({
        path: fullPath,
        size: String(uploadBuffer.byteLength),
        isdir: "0",
        autoinit: "1",
        rtype: "3",
        block_list: JSON.stringify(blockMd5s),
        local_ctime: String(mtimeSec),
        local_mtime: String(mtimeSec),
      });

      const preResp = await requestUrl({
        url: `https://pan.baidu.com/rest/2.0/xpan/file?method=precreate&access_token=${encodeURIComponent(
          token
        )}`,
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: preBody.toString(),
        throw: false,
      });

      const preJson = preResp.json as BaiduPrecreateResponse | undefined;
      if (preResp.status >= 400 || (preJson?.errno && preJson.errno !== 0)) {
        throw new Error(
          `百度网盘预上传失败 (errno=${preJson?.errno}): ${preResp.text}`
        );
      }

      if (preJson?.return_type === 2 && preJson.info?.fs_id !== undefined) {
        const fsId = String(preJson.info.fs_id);
        this.fsIdCache.set(fullPath, fsId);
        return {
          path: normalizeVaultPath(remotePath),
          remoteId: fsId,
          size: data.byteLength,
          mtime,
          checksum: preJson.info.md5,
        };
      }

      const uploadId = preJson?.uploadid || "";
      const neededSlices: number[] =
        Array.isArray(preJson?.block_list) && preJson.block_list.length > 0
          ? preJson.block_list.map((n) => Number(n))
          : blockMd5s.map((_, idx) => idx);

      // Stage 2: superfile2 chunk upload (4 MB slices)
      const fullBytes = new Uint8Array(uploadBuffer);
      for (const partSeq of neededSlices) {
        const start = partSeq * BAIDU_SLICE_BYTES;
        const end = Math.min(start + BAIDU_SLICE_BYTES, fullBytes.byteLength);
        const sliceView = fullBytes.subarray(start, end);

        const boundary = `----BaiduPCSBoundary${Date.now().toString(16)}${partSeq}`;
        const enc = new TextEncoder();
        const headerBytes = enc.encode(
          `--${boundary}\r\n` +
            `Content-Disposition: form-data; name="file"; filename="blob"\r\n` +
            `Content-Type: application/octet-stream\r\n\r\n`
        );
        const footerBytes = enc.encode(`\r\n--${boundary}--\r\n`);
        const multipartBody = concatUint8Arrays([
          headerBytes,
          sliceView,
          footerBytes,
        ]);

        const pcsParams = new URLSearchParams({
          method: "upload",
          access_token: token,
          type: "tmpfile",
          path: fullPath,
          uploadid: uploadId,
          partseq: String(partSeq),
        });

        const partResp = await requestUrl({
          url: `https://d.pcs.baidu.com/rest/2.0/pcs/superfile2?${pcsParams.toString()}`,
          method: "POST",
          headers: {
            "Content-Type": `multipart/form-data; boundary=${boundary}`,
          },
          body: multipartBody,
          throw: false,
        });

        const partJson = partResp.json as BaiduSuperfileResponse | undefined;
        if (
          partResp.status >= 400 ||
          (partJson?.error_code && partJson.error_code !== 0)
        ) {
          throw new Error(
            `百度网盘分片 #${partSeq} 上传失败: ${partResp.text}`
          );
        }
      }

      // Stage 3: create (merge slices)
      const createBody = new URLSearchParams({
        path: fullPath,
        size: String(uploadBuffer.byteLength),
        isdir: "0",
        rtype: "3",
        uploadid: uploadId,
        block_list: JSON.stringify(blockMd5s),
        local_ctime: String(mtimeSec),
        local_mtime: String(mtimeSec),
      });

      const createResp = await requestUrl({
        url: `https://pan.baidu.com/rest/2.0/xpan/file?method=create&access_token=${encodeURIComponent(
          token
        )}`,
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: createBody.toString(),
        throw: false,
      });

      const createJson = createResp.json as BaiduCreateResponse | undefined;
      if (
        createResp.status >= 400 ||
        (createJson?.errno && createJson.errno !== 0)
      ) {
        throw new Error(
          `百度网盘合并文件失败 (errno=${createJson?.errno}): ${createResp.text}`
        );
      }

      const fsId = String(createJson?.fs_id ?? "");
      this.fsIdCache.set(fullPath, fsId);
      return {
        path: normalizeVaultPath(remotePath),
        remoteId: fsId,
        size: data.byteLength,
        mtime,
        checksum: createJson?.md5,
      };
    });
  }

  // ===========================================================================
  // Download (`filemetas` -> `dlink` with `User-Agent: pan.baidu.com`) & Delete
  // ===========================================================================
  async downloadFile(
    remotePath: string,
    remoteId?: string
  ): Promise<ArrayBuffer> {
    const fullPath = this.toFullBaiduPath(remotePath);
    let fsId = remoteId || this.fsIdCache.get(fullPath);

    if (!fsId) {
      fsId = await this.resolveFsIdByPath(fullPath);
    }
    if (!fsId) {
      throw new Error(`百度网盘中找不到文件: ${fullPath}`);
    }

    const raw = await withRetry(`百度网盘下载 ${remotePath}`, async () => {
      const token = await this.ensureValidToken();
      const metaParams = new URLSearchParams({
        method: "filemetas",
        access_token: token,
        fsids: `[${fsId}]`,
        dlink: "1",
      });

      const metaResp = await requestUrl({
        url: `https://pan.baidu.com/rest/2.0/xpan/multimedia?${metaParams.toString()}`,
        method: "GET",
        throw: false,
      });

      const metaJson = metaResp.json as BaiduFileMetasResponse | undefined;
      if (
        metaResp.status >= 400 ||
        (metaJson?.errno && metaJson.errno !== 0)
      ) {
        throw new Error(
          `获取百度网盘下载链接失败 (errno=${metaJson?.errno}): ${metaResp.text}`
        );
      }

      const dlink = metaJson?.list?.[0]?.dlink;
      if (!dlink) {
        this.fsIdCache.delete(fullPath);
        const refreshed = await this.resolveFsIdByPath(fullPath);
        if (refreshed && refreshed !== fsId) {
          fsId = refreshed;
          throw new Error("fs_id 已更新，正在重新获取下载直链...");
        }
        throw new Error(`百度网盘未返回 dlink: ${remotePath}`);
      }

      const dlUrl = dlink.includes("?")
        ? `${dlink}&access_token=${encodeURIComponent(token)}`
        : `${dlink}?access_token=${encodeURIComponent(token)}`;

      const dlResp = await requestUrl({
        url: dlUrl,
        method: "GET",
        headers: {
          "User-Agent": "pan.baidu.com",
        },
        throw: false,
      });

      if (dlResp.status >= 400) {
        throw new Error(
          `百度网盘下载文件内容失败 (${dlResp.status}): ${dlResp.text}`
        );
      }

      return dlResp.arrayBuffer;
    });

    if (this.isEmptySentinel(raw)) {
      return new ArrayBuffer(0);
    }
    return raw;
  }

  private isEmptySentinel(buf: ArrayBuffer): boolean {
    if (buf.byteLength !== EMPTY_FILE_SENTINEL.byteLength) return false;
    const view = new Uint8Array(buf);
    for (let i = 0; i < EMPTY_FILE_SENTINEL.byteLength; i++) {
      if (view[i] !== EMPTY_FILE_SENTINEL[i]) return false;
    }
    return true;
  }

  private async resolveFsIdByPath(
    fullBaiduPath: string
  ): Promise<string | undefined> {
    const slashIdx = fullBaiduPath.lastIndexOf("/");
    const parentDir = fullBaiduPath.slice(0, slashIdx) || "/";
    const fileName = fullBaiduPath.slice(slashIdx + 1);

    let start = 0;
    const limit = 1000;
    while (true) {
      const token = await this.ensureValidToken();
      const params = new URLSearchParams({
        method: "list",
        access_token: token,
        dir: parentDir,
        start: String(start),
        limit: String(limit),
      });

      const resp = await requestUrl({
        url: `https://pan.baidu.com/rest/2.0/xpan/file?${params.toString()}`,
        method: "GET",
        throw: false,
      });

      const data = resp.json as BaiduFileListResponse | undefined;
      if (resp.status !== 200 || data?.errno !== 0) {
        return undefined;
      }

      const list: BaiduFileEntryRaw[] = data?.list || [];
      for (const item of list) {
        if (
          item.isdir === 0 &&
          (item.path === fullBaiduPath || item.server_filename === fileName)
        ) {
          const id = String(item.fs_id);
          this.fsIdCache.set(fullBaiduPath, id);
          return id;
        }
      }

      if (list.length < limit) break;
      start += limit;
    }
    return undefined;
  }

  async deleteFile(remotePath: string): Promise<void> {
    const fullPath = this.toFullBaiduPath(remotePath);
    this.fsIdCache.delete(fullPath);

    await withRetry(`百度网盘删除 ${remotePath}`, async () => {
      const token = await this.ensureValidToken();
      const body = new URLSearchParams({
        async: "0",
        filelist: JSON.stringify([fullPath]),
      });

      const resp = await requestUrl({
        url: `https://pan.baidu.com/rest/2.0/xpan/file?method=filemanager&opera=delete&access_token=${encodeURIComponent(
          token
        )}`,
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        throw: false,
      });

      const data = resp.json as BaiduFileManagerResponse | undefined;
      const errno = data?.errno;
      if (
        resp.status >= 400 ||
        (errno && errno !== 0 && errno !== -9 && errno !== 12)
      ) {
        throw new Error(`百度网盘删除失败 (errno=${errno}): ${resp.text}`);
      }
    });
  }
}
