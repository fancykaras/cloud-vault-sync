import { Platform, requestUrl } from "obsidian";
import { GoogleDriveAuthConfig, RemoteFileEntry } from "../types";
import { generatePkcePair, toArrayBuffer } from "../crypto/webcrypto";
import {
  AsyncMutex,
  CloudStorageProvider,
  concatUint8Arrays,
  ConnectionTestResult,
  DeviceCodeSession,
  normalizeVaultPath,
  withRetry,
} from "./provider";

const FOLDER_MIME = "application/vnd.google-apps.folder";
const RESUMABLE_THRESHOLD_BYTES = 5 * 1024 * 1024; // 5 MB
const RESUMABLE_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB (multiple of 256 KB required by Google)

interface NodeIncomingMessage {
  url?: string;
}

interface NodeServerResponse {
  writeHead(statusCode: number, headers: Record<string, string>): void;
  end(body: string): void;
}

interface NodeAddressInfo {
  port: number;
}

interface NodeHttpServer {
  address(): NodeAddressInfo | string | null;
  listen(port: number, hostname: string, callback: () => void): void;
  close(): void;
  on(event: string, listener: () => void): void;
}

interface NodeHttpModule {
  createServer(
    handler: (req: NodeIncomingMessage, res: NodeServerResponse) => void
  ): NodeHttpServer;
}

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number | string;
  error?: string;
}

interface GoogleDeviceCodeResponse {
  device_code: string;
  user_code: string;
  verification_url?: string;
  expires_in?: number | string;
  interval?: number | string;
}

interface GoogleAboutResponse {
  user?: {
    emailAddress?: string;
    displayName?: string;
  };
  storageQuota?: {
    usage?: string;
    limit?: string;
  };
}

interface GDriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  size?: string;
  md5Checksum?: string;
  modifiedTime?: string;
  trashed?: boolean;
}

interface GoogleFileListResponse {
  nextPageToken?: string;
  files?: GDriveFileItem[];
}

interface GoogleFileCreateResponse {
  id: string;
}

export class GoogleDriveProvider implements CloudStorageProvider {
  readonly id = "googledrive" as const;
  readonly displayName = "Google Drive";

  private tokenMutex = new AsyncMutex();
  private folderMutex = new AsyncMutex();
  private folderCache = new Map<string, string>(); // relative folder path ("" for root) -> folderId
  private pendingPkce?: {
    verifier: string;
    redirectUri: string;
  };

  constructor(
    private getConfig: () => GoogleDriveAuthConfig,
    private onSaveConfig: (updated: GoogleDriveAuthConfig) => Promise<void>
  ) {}

  private getScopeString(): string {
    const cfg = this.getConfig();
    return cfg.scopeMode === "drive"
      ? "https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/userinfo.email"
      : "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email";
  }

  isAuthenticated(): boolean {
    const cfg = this.getConfig();
    return Boolean(cfg.clientId && (cfg.refreshToken || cfg.accessToken));
  }

  clearFolderCache(): void {
    this.folderCache.clear();
  }

  // ===========================================================================
  // OAuth 2.0 Method 1: Desktop Automatic Loopback Server (127.0.0.1 + PKCE)
  // ===========================================================================
  async authorizeDesktopLoopback(timeoutMs = 180_000): Promise<void> {
    if (!Platform.isDesktopApp) {
      throw new Error(
        "本地回环监听仅支持桌面端，手机端请使用「设备验证码授权」或「手动粘贴授权码/配对码」。"
      );
    }
    const cfg = this.getConfig();
    if (!cfg.clientId.trim()) {
      throw new Error("请先填写 Google Cloud OAuth Client ID。");
    }

    const req = (
      window as unknown as { require?: (mod: string) => unknown }
    ).require;
    if (!req) {
      throw new Error(
        "当前运行环境不支持本地 HTTP 监听，请改用手动粘贴模式或设备码模式。"
      );
    }

    const http = req("http") as NodeHttpModule;
    const { verifier, challenge } = await generatePkcePair();

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const server = http.createServer((incoming, res) => {
        void (async () => {
          try {
            const reqUrl = new URL(incoming.url || "/", "http://127.0.0.1");
            const errParam = reqUrl.searchParams.get("error");
            const code = reqUrl.searchParams.get("code");

            if (errParam) {
              res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
              res.end(
                `<h2>❌ Google 授权被取消或失败: ${errParam}</h2><p>您可以关闭此页面返回 Obsidian。</p>`
              );
              if (!settled) {
                settled = true;
                server.close();
                reject(new Error(`Google OAuth 错误: ${errParam}`));
              }
              return;
            }

            if (!code) {
              res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
              res.end("Waiting for Google OAuth callback...");
              return;
            }

            const addr = server.address();
            const port =
              addr && typeof addr === "object" ? addr.port : 0;
            const redirectUri = `http://127.0.0.1:${port}`;
            await this.exchangeCodeForToken(code, verifier, redirectUri);

            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
            res.end(
              `<!DOCTYPE html><html><body style="font-family:system-ui;text-align:center;padding:48px;">` +
                `<h2>✅ Google Drive 授权成功！</h2>` +
                `<p>请关闭此浏览器标签页并返回 Obsidian。</p>` +
                `</body></html>`
            );

            if (!settled) {
              settled = true;
              server.close();
              resolve();
            }
          } catch (err) {
            const errorObj =
              err instanceof Error ? err : new Error(String(err));
            res.writeHead(500, { "Content-Type": "text/html; charset=utf-8" });
            res.end(`<h2>❌ Token 换取失败</h2><pre>${errorObj.message}</pre>`);
            if (!settled) {
              settled = true;
              server.close();
              reject(errorObj);
            }
          }
        })();
      });

      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          server.close();
          reject(new Error("等待浏览器完成 Google 授权超时（3 分钟）。"));
        }
      }, timeoutMs);

      server.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        const port = addr && typeof addr === "object" ? addr.port : 0;
        const redirectUri = `http://127.0.0.1:${port}`;
        const authUrl = this.buildAuthUrl(challenge, redirectUri);
        window.open(authUrl, "_blank");
      });

      server.on("close", () => window.clearTimeout(timer));
    });
  }

  // ===========================================================================
  // OAuth 2.0 Method 2: Mobile / Cross-platform PKCE + Paste URL or Code
  // ===========================================================================
  async startManualPkceAuth(): Promise<string> {
    const cfg = this.getConfig();
    if (!cfg.clientId.trim()) {
      throw new Error("请先填写 Google Cloud OAuth Client ID。");
    }
    const { verifier, challenge } = await generatePkcePair();
    const redirectUri = cfg.customRedirectUri.trim() || "http://127.0.0.1";
    this.pendingPkce = { verifier, redirectUri };
    return this.buildAuthUrl(challenge, redirectUri);
  }

  async finishManualPkceAuth(pastedInput: string): Promise<void> {
    if (!this.pendingPkce) {
      throw new Error("请先点击「打开授权链接」生成 PKCE 会话后再粘贴授权码。");
    }
    const raw = pastedInput.trim();
    if (!raw) {
      throw new Error("请粘贴重定向后的完整网址或 code 参数值。");
    }

    let code = raw;
    if (raw.includes("code=")) {
      try {
        const parsed = raw.startsWith("http")
          ? new URL(raw)
          : new URL(`http://localhost/?${raw.replace(/^\?/, "")}`);
        const extracted = parsed.searchParams.get("code");
        if (extracted) code = extracted;
      } catch {
        const match = raw.match(/[?&]code=([^&#\s]+)/);
        if (match) code = decodeURIComponent(match[1]);
      }
    }

    const { verifier, redirectUri } = this.pendingPkce;
    await this.exchangeCodeForToken(code, verifier, redirectUri);
    this.pendingPkce = undefined;
  }

  private buildAuthUrl(codeChallenge: string, redirectUri: string): string {
    const cfg = this.getConfig();
    const params = new URLSearchParams({
      client_id: cfg.clientId.trim(),
      redirect_uri: redirectUri,
      response_type: "code",
      scope: this.getScopeString(),
      access_type: "offline",
      prompt: "consent",
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  private async exchangeCodeForToken(
    code: string,
    codeVerifier: string,
    redirectUri: string
  ): Promise<void> {
    const cfg = this.getConfig();
    const body = new URLSearchParams({
      client_id: cfg.clientId.trim(),
      code: code.trim(),
      code_verifier: codeVerifier,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    });
    if (cfg.clientSecret.trim()) {
      body.set("client_secret", cfg.clientSecret.trim());
    }

    const resp = await requestUrl({
      url: "https://oauth2.googleapis.com/token",
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      throw: false,
    });

    if (resp.status >= 400) {
      throw new Error(`Google Token 交换失败 (${resp.status}): ${resp.text}`);
    }

    const data = resp.json as GoogleTokenResponse;
    if (!data.access_token) {
      throw new Error(`Google 未返回 access_token: ${resp.text}`);
    }
    const updated: GoogleDriveAuthConfig = {
      ...cfg,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || cfg.refreshToken,
      expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 60_000,
    };
    await this.onSaveConfig(updated);
    await this.fetchUserProfile().catch(() => undefined);
  }

  // ===========================================================================
  // OAuth 2.0 Method 3: TV & Limited-Input Device Code Flow (Mobile-Friendly!)
  // ===========================================================================
  async startDeviceCodeFlow(): Promise<DeviceCodeSession> {
    const cfg = this.getConfig();
    if (!cfg.clientId.trim()) {
      throw new Error(
        "请先填写 Google OAuth Client ID（客户端类型需选 TVs and Limited-Input devices）。"
      );
    }

    const body = new URLSearchParams({
      client_id: cfg.clientId.trim(),
      scope:
        "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email",
    });

    const resp = await requestUrl({
      url: "https://oauth2.googleapis.com/device/code",
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      throw: false,
    });

    if (resp.status >= 400) {
      throw new Error(
        `Google 设备码获取失败 (${resp.status}): ${resp.text}（提示：设备码模式需在 Google Cloud 创建「电视和输入受限设备」类型的客户端 ID）`
      );
    }

    const data = resp.json as GoogleDeviceCodeResponse;
    return {
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUrl: data.verification_url || "https://www.google.com/device",
      expiresIn: Number(data.expires_in) || 1800,
      intervalSec: Number(data.interval) || 5,
    };
  }

  async pollDeviceCodeToken(
    deviceCode: string
  ): Promise<"pending" | "completed"> {
    const cfg = this.getConfig();
    const body = new URLSearchParams({
      client_id: cfg.clientId.trim(),
      device_code: deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
    if (cfg.clientSecret.trim()) {
      body.set("client_secret", cfg.clientSecret.trim());
    }

    const resp = await requestUrl({
      url: "https://oauth2.googleapis.com/token",
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      throw: false,
    });

    const data = resp.json as GoogleTokenResponse | undefined;
    if (resp.status === 200 && data?.access_token) {
      const updated: GoogleDriveAuthConfig = {
        ...cfg,
        scopeMode: "drive.file",
        accessToken: data.access_token,
        refreshToken: data.refresh_token || cfg.refreshToken,
        expiresAt:
          Date.now() + (Number(data.expires_in) || 3600) * 1000 - 60_000,
      };
      await this.onSaveConfig(updated);
      await this.fetchUserProfile().catch(() => undefined);
      return "completed";
    }

    const errCode = data?.error;
    if (errCode === "authorization_pending" || errCode === "slow_down") {
      return "pending";
    }
    throw new Error(`设备授权失败: ${errCode || resp.text}`);
  }

  // ===========================================================================
  // Token Management & Profile
  // ===========================================================================
  async ensureValidToken(): Promise<string> {
    return this.tokenMutex.runExclusive(async () => {
      const cfg = this.getConfig();
      if (!cfg.clientId) {
        throw new Error("Google Drive 尚未配置 Client ID。");
      }
      if (cfg.accessToken && Date.now() < cfg.expiresAt) {
        return cfg.accessToken;
      }
      if (!cfg.refreshToken) {
        throw new Error(
          "Google Drive 尚未授权或授权已失效，请在设置中重新登录。"
        );
      }

      const body = new URLSearchParams({
        client_id: cfg.clientId.trim(),
        refresh_token: cfg.refreshToken.trim(),
        grant_type: "refresh_token",
      });
      if (cfg.clientSecret.trim()) {
        body.set("client_secret", cfg.clientSecret.trim());
      }

      const resp = await requestUrl({
        url: "https://oauth2.googleapis.com/token",
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        throw: false,
      });

      if (resp.status >= 400) {
        throw new Error(
          `刷新 Google Access Token 失败 (${resp.status}): ${resp.text}`
        );
      }

      const data = resp.json as GoogleTokenResponse;
      if (!data.access_token) {
        throw new Error(`刷新 Google Token 未返回 access_token: ${resp.text}`);
      }
      const updated: GoogleDriveAuthConfig = {
        ...cfg,
        accessToken: data.access_token,
        expiresAt:
          Date.now() + (Number(data.expires_in) || 3600) * 1000 - 60_000,
      };
      await this.onSaveConfig(updated);
      return updated.accessToken;
    });
  }

  private async fetchUserProfile(): Promise<{
    email?: string;
    usage?: number;
    limit?: number;
  }> {
    const token = await this.ensureValidToken();
    const resp = await requestUrl({
      url: "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName),storageQuota(usage,limit)",
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      throw: false,
    });

    if (resp.status >= 400) {
      throw new Error(
        `查询 Google Drive 账户信息失败 (${resp.status}): ${resp.text}`
      );
    }

    const data = resp.json as GoogleAboutResponse | undefined;
    const email = data?.user?.emailAddress || data?.user?.displayName || "";
    const cfg = this.getConfig();
    if (email && email !== cfg.userEmail) {
      await this.onSaveConfig({ ...cfg, userEmail: email });
    }
    return {
      email,
      usage: data?.storageQuota?.usage
        ? Number(data.storageQuota.usage)
        : undefined,
      limit: data?.storageQuota?.limit
        ? Number(data.storageQuota.limit)
        : undefined,
    };
  }

  async testConnection(): Promise<ConnectionTestResult> {
    try {
      const info = await this.fetchUserProfile();
      const rootId = await this.ensureRootFolderId();
      return {
        ok: true,
        userDisplay: info.email || "Google User",
        quotaUsedBytes: info.usage,
        quotaTotalBytes: info.limit,
        message: `连接成功！云端目录 ID: ${rootId}`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // ===========================================================================
  // Folder Hierarchy & Recursive Listing
  // ===========================================================================
  private escapeQueryValue(val: string): string {
    return val.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  }

  private async ensureRootFolderId(): Promise<string> {
    const cached = this.folderCache.get("");
    if (cached) return cached;

    return this.folderMutex.runExclusive(async () => {
      const again = this.folderCache.get("");
      if (again) return again;

      const cfg = this.getConfig();
      const folderName = (cfg.rootFolderName || "ObsidianVaultSync").trim();
      const token = await this.ensureValidToken();

      if (cfg.rootFolderId) {
        const checkResp = await requestUrl({
          url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
            cfg.rootFolderId
          )}?fields=id,name,trashed`,
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
          throw: false,
        });
        const checked = checkResp.json as GDriveFileItem | undefined;
        if (checkResp.status === 200 && !checked?.trashed) {
          this.folderCache.set("", cfg.rootFolderId);
          return cfg.rootFolderId;
        }
      }

      const q = `name = '${this.escapeQueryValue(
        folderName
      )}' and mimeType = '${FOLDER_MIME}' and 'root' in parents and trashed = false`;
      const searchResp = await requestUrl({
        url: `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
          q
        )}&fields=files(id,name)&pageSize=5`,
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        throw: false,
      });

      const searchData = searchResp.json as GoogleFileListResponse | undefined;
      if (
        searchResp.status === 200 &&
        searchData?.files &&
        searchData.files.length > 0
      ) {
        const foundId = searchData.files[0].id;
        await this.onSaveConfig({ ...cfg, rootFolderId: foundId });
        this.folderCache.set("", foundId);
        return foundId;
      }

      const createResp = await requestUrl({
        url: "https://www.googleapis.com/drive/v3/files?fields=id",
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: folderName,
          mimeType: FOLDER_MIME,
          parents: ["root"],
        }),
        throw: false,
      });

      if (createResp.status >= 400) {
        throw new Error(
          `创建 Google Drive 根目录失败 (${createResp.status}): ${createResp.text}`
        );
      }

      const created = createResp.json as GoogleFileCreateResponse;
      await this.onSaveConfig({ ...cfg, rootFolderId: created.id });
      this.folderCache.set("", created.id);
      return created.id;
    });
  }

  private async ensureParentFolderId(vaultRelativePath: string): Promise<{
    parentId: string;
    fileName: string;
  }> {
    const norm = normalizeVaultPath(vaultRelativePath);
    const parts = norm.split("/");
    const fileName = parts.pop() ?? norm;
    const folderRelPath = parts.join("/");

    if (!folderRelPath) {
      const rootId = await this.ensureRootFolderId();
      return { parentId: rootId, fileName };
    }

    const cached = this.folderCache.get(folderRelPath);
    if (cached) {
      return { parentId: cached, fileName };
    }

    const rootId = await this.ensureRootFolderId();

    return this.folderMutex.runExclusive(async () => {
      let currentParentId = rootId;
      let builtPath = "";
      const token = await this.ensureValidToken();

      for (const segment of parts) {
        builtPath = builtPath ? `${builtPath}/${segment}` : segment;
        const hit = this.folderCache.get(builtPath);
        if (hit) {
          currentParentId = hit;
          continue;
        }

        const q = `name = '${this.escapeQueryValue(
          segment
        )}' and mimeType = '${FOLDER_MIME}' and '${currentParentId}' in parents and trashed = false`;
        const searchResp = await requestUrl({
          url: `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
            q
          )}&fields=files(id)&pageSize=5`,
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
          throw: false,
        });

        const searchData = searchResp.json as GoogleFileListResponse | undefined;
        if (
          searchResp.status === 200 &&
          searchData?.files &&
          searchData.files.length > 0
        ) {
          currentParentId = searchData.files[0].id;
          this.folderCache.set(builtPath, currentParentId);
          continue;
        }

        const createResp = await requestUrl({
          url: "https://www.googleapis.com/drive/v3/files?fields=id",
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: segment,
            mimeType: FOLDER_MIME,
            parents: [currentParentId],
          }),
          throw: false,
        });

        if (createResp.status >= 400) {
          throw new Error(
            `创建子目录 "${builtPath}" 失败 (${createResp.status}): ${createResp.text}`
          );
        }

        const created = createResp.json as GoogleFileCreateResponse;
        currentParentId = created.id;
        this.folderCache.set(builtPath, currentParentId);
      }

      return { parentId: currentParentId, fileName };
    });
  }

  async listRemoteFiles(): Promise<Map<string, RemoteFileEntry>> {
    const rootId = await this.ensureRootFolderId();
    const token = await this.ensureValidToken();

    const result = new Map<string, RemoteFileEntry>();
    const folderIdToPath = new Map<string, string>([[rootId, ""]]);
    let frontier: string[] = [rootId];

    while (frontier.length > 0) {
      const nextFrontier: string[] = [];

      for (let i = 0; i < frontier.length; i += 20) {
        const batch = frontier.slice(i, i + 20);
        const parentClause = batch.map((id) => `'${id}' in parents`).join(" or ");
        const q = `(${parentClause}) and trashed = false`;

        let pageToken = "";
        do {
          const urlParams = new URLSearchParams({
            q,
            fields:
              "nextPageToken,files(id,name,mimeType,parents,size,md5Checksum,modifiedTime)",
            pageSize: "1000",
          });
          if (pageToken) urlParams.set("pageToken", pageToken);

          const resp = await withRetry("Google Drive list", async () => {
            const r = await requestUrl({
              url: `https://www.googleapis.com/drive/v3/files?${urlParams.toString()}`,
              method: "GET",
              headers: { Authorization: `Bearer ${token}` },
              throw: false,
            });
            if (r.status >= 400) {
              throw new Error(
                `Google Drive 列表请求失败 (${r.status}): ${r.text}`
              );
            }
            return r;
          });

          const listData = resp.json as GoogleFileListResponse | undefined;
          const files: GDriveFileItem[] = listData?.files || [];
          for (const item of files) {
            const parentId = item.parents?.[0];
            if (!parentId || !folderIdToPath.has(parentId)) continue;
            const parentRel = folderIdToPath.get(parentId) ?? "";
            const itemRelPath = parentRel
              ? `${parentRel}/${item.name}`
              : item.name;

            if (item.mimeType === FOLDER_MIME) {
              folderIdToPath.set(item.id, itemRelPath);
              this.folderCache.set(itemRelPath, item.id);
              nextFrontier.push(item.id);
            } else {
              const mtime = item.modifiedTime
                ? Date.parse(item.modifiedTime)
                : Date.now();
              const existing = result.get(itemRelPath);
              if (!existing || mtime >= existing.mtime) {
                result.set(itemRelPath, {
                  path: itemRelPath,
                  remoteId: item.id,
                  size: item.size ? Number(item.size) : 0,
                  mtime,
                  checksum: item.md5Checksum,
                });
              }
            }
          }

          pageToken = listData?.nextPageToken || "";
        } while (pageToken);
      }

      frontier = nextFrontier;
    }

    return result;
  }

  // ===========================================================================
  // Download, Upload (Multipart & Resumable), Delete
  // ===========================================================================
  async downloadFile(
    remotePath: string,
    remoteId?: string
  ): Promise<ArrayBuffer> {
    let resolvedId = remoteId;
    if (!resolvedId) {
      const found = await this.findFileIdByPath(remotePath);
      if (!found) {
        throw new Error(`Google Drive 中找不到文件: ${remotePath}`);
      }
      resolvedId = found;
    }
    const targetFileId = resolvedId;

    return withRetry(`下载 ${remotePath}`, async () => {
      const token = await this.ensureValidToken();
      const resp = await requestUrl({
        url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          targetFileId
        )}?alt=media`,
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        throw: false,
      });

      if (resp.status >= 400) {
        throw new Error(
          `下载 Google Drive 文件失败 (${resp.status}): ${resp.text}`
        );
      }
      return resp.arrayBuffer;
    });
  }

  async uploadFile(
    remotePath: string,
    data: ArrayBuffer,
    mtime: number,
    existingRemoteId?: string
  ): Promise<RemoteFileEntry> {
    const normPath = normalizeVaultPath(remotePath);
    const { parentId, fileName } = await this.ensureParentFolderId(normPath);

    let targetId = existingRemoteId;
    if (!targetId) {
      targetId = await this.findChildFileId(parentId, fileName);
    }

    if (data.byteLength > RESUMABLE_THRESHOLD_BYTES) {
      return this.uploadResumable(
        normPath,
        fileName,
        parentId,
        data,
        mtime,
        targetId
      );
    }

    return withRetry(`上传 ${normPath}`, async () => {
      const token = await this.ensureValidToken();
      const boundary = `----ObsidianCloudVaultSync${Date.now().toString(16)}`;
      const metadata: Record<string, unknown> = {
        name: fileName,
        modifiedTime: new Date(mtime).toISOString(),
      };
      if (!targetId) {
        metadata.parents = [parentId];
      }

      const enc = new TextEncoder();
      const preamble = enc.encode(
        `--${boundary}\r\n` +
          `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
          `${JSON.stringify(metadata)}\r\n` +
          `--${boundary}\r\n` +
          `Content-Type: application/octet-stream\r\n\r\n`
      );
      const epilogue = enc.encode(`\r\n--${boundary}--`);
      const bodyBuffer = concatUint8Arrays([
        preamble,
        new Uint8Array(data),
        epilogue,
      ]);

      const url = targetId
        ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
            targetId
          )}?uploadType=multipart&fields=id,size,md5Checksum,modifiedTime`
        : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size,md5Checksum,modifiedTime`;

      const resp = await requestUrl({
        url,
        method: targetId ? "PATCH" : "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body: bodyBuffer,
        throw: false,
      });

      if (resp.status === 404 && targetId) {
        targetId = undefined;
        throw new Error("Target file 404, retrying as new file");
      }

      if (resp.status >= 400) {
        throw new Error(`上传 Google Drive 失败 (${resp.status}): ${resp.text}`);
      }

      const item = resp.json as GDriveFileItem;
      return {
        path: normPath,
        remoteId: item.id,
        size: data.byteLength,
        mtime: item.modifiedTime ? Date.parse(item.modifiedTime) : mtime,
        checksum: item.md5Checksum,
      };
    });
  }

  private async uploadResumable(
    normPath: string,
    fileName: string,
    parentId: string,
    data: ArrayBuffer,
    mtime: number,
    targetId?: string
  ): Promise<RemoteFileEntry> {
    const token = await this.ensureValidToken();
    const metadata: Record<string, unknown> = {
      name: fileName,
      modifiedTime: new Date(mtime).toISOString(),
    };
    if (!targetId) {
      metadata.parents = [parentId];
    }

    const initUrl = targetId
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
          targetId
        )}?uploadType=resumable&fields=id,size,md5Checksum,modifiedTime`
      : `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size,md5Checksum,modifiedTime`;

    const initResp = await requestUrl({
      url: initUrl,
      method: targetId ? "PATCH" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": "application/octet-stream",
        "X-Upload-Content-Length": String(data.byteLength),
      },
      body: JSON.stringify(metadata),
      throw: false,
    });

    if (initResp.status >= 400) {
      throw new Error(
        `初始化 Google Drive 断点上传失败 (${initResp.status}): ${initResp.text}`
      );
    }

    const sessionUri =
      initResp.headers["location"] || initResp.headers["Location"];
    if (!sessionUri) {
      throw new Error(
        "Google Drive 未返回断点上传会话地址 (Location Header)。"
      );
    }

    const fullBytes = new Uint8Array(data);
    let offset = 0;
    let finalJson: GDriveFileItem | undefined;

    while (offset < fullBytes.byteLength) {
      const end = Math.min(offset + RESUMABLE_CHUNK_BYTES, fullBytes.byteLength);
      const chunk = toArrayBuffer(fullBytes.subarray(offset, end));

      const putResp = await withRetry(`分片上传 ${normPath}`, async () => {
        const r = await requestUrl({
          url: sessionUri,
          method: "PUT",
          headers: {
            "Content-Length": String(chunk.byteLength),
            "Content-Range": `bytes ${offset}-${end - 1}/${fullBytes.byteLength}`,
          },
          body: chunk,
          throw: false,
        });
        if (r.status !== 200 && r.status !== 201 && r.status !== 308) {
          throw new Error(`分片上传失败 (${r.status}): ${r.text}`);
        }
        return r;
      });

      if (putResp.status === 200 || putResp.status === 201) {
        finalJson = putResp.json as GDriveFileItem;
      }
      offset = end;
    }

    return {
      path: normPath,
      remoteId: finalJson?.id || targetId || "",
      size: data.byteLength,
      mtime,
      checksum: finalJson?.md5Checksum,
    };
  }

  async deleteFile(remotePath: string, remoteId?: string): Promise<void> {
    let resolvedId = remoteId;
    if (!resolvedId) {
      resolvedId = await this.findFileIdByPath(remotePath);
    }
    if (!resolvedId) return;
    const targetFileId = resolvedId;

    await withRetry(`删除 ${remotePath}`, async () => {
      const token = await this.ensureValidToken();
      const resp = await requestUrl({
        url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          targetFileId
        )}`,
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ trashed: true }),
        throw: false,
      });
      if (resp.status >= 400 && resp.status !== 404) {
        throw new Error(
          `删除 Google Drive 文件失败 (${resp.status}): ${resp.text}`
        );
      }
    });
  }

  private async findChildFileId(
    parentId: string,
    fileName: string
  ): Promise<string | undefined> {
    const token = await this.ensureValidToken();
    const q = `name = '${this.escapeQueryValue(
      fileName
    )}' and mimeType != '${FOLDER_MIME}' and '${parentId}' in parents and trashed = false`;
    const resp = await requestUrl({
      url: `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
        q
      )}&fields=files(id)&pageSize=2`,
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      throw: false,
    });
    const listData = resp.json as GoogleFileListResponse | undefined;
    if (resp.status === 200 && listData?.files && listData.files.length > 0) {
      return listData.files[0].id;
    }
    return undefined;
  }

  private async findFileIdByPath(
    vaultRelativePath: string
  ): Promise<string | undefined> {
    const norm = normalizeVaultPath(vaultRelativePath);
    const parts = norm.split("/");
    const fileName = parts.pop() ?? norm;
    let currentParentId = await this.ensureRootFolderId();
    const token = await this.ensureValidToken();

    for (const seg of parts) {
      const q = `name = '${this.escapeQueryValue(
        seg
      )}' and mimeType = '${FOLDER_MIME}' and '${currentParentId}' in parents and trashed = false`;
      const r = await requestUrl({
        url: `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
          q
        )}&fields=files(id)&pageSize=2`,
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        throw: false,
      });
      const listData = r.json as GoogleFileListResponse | undefined;
      if (r.status !== 200 || !listData?.files || listData.files.length === 0) {
        return undefined;
      }
      currentParentId = listData.files[0].id;
    }

    return this.findChildFileId(currentParentId, fileName);
  }
}
