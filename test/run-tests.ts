import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { TFile } from "obsidian";
import { messagesFor, t } from "../src/i18n";
import { NonRetryableError } from "../src/errors";
import { GoogleDriveProvider } from "../src/providers/googleDriveProvider";
import { computeBaiduBlockMd5List, md5Hex } from "../src/crypto/md5";
import {
  E2EEEngine,
  generatePkcePair,
  isEncryptedPayload,
  sha256Hex,
  toArrayBuffer,
} from "../src/crypto/webcrypto";
import { exportPairingCode, importPairingCode } from "../src/crypto/pairing";
import { mergeThreeWay } from "../src/sync/merge3";
import { SyncPathFilter } from "../src/sync/filter";
import { VersionHistoryManager } from "../src/sync/versionHistory";
import { VaultSyncEngine } from "../src/sync/syncEngine";
import {
  CloudStorageProvider,
  ConnectionTestResult,
  normalizeVaultPath,
  withRetry,
} from "../src/providers/provider";
import {
  CloudVaultSyncSettings,
  DEFAULT_SETTINGS,
  RemoteFileEntry,
  SyncStateDB,
} from "../src/types";

// ============================================================================
// In-Memory Cloud Storage Provider & Mock Obsidian Vault for E2E Sync Testing
// ============================================================================
class InMemoryCloudProvider implements CloudStorageProvider {
  readonly id = "googledrive" as const;
  readonly displayName = "MockCloud";
  public blobs = new Map<string, { data: ArrayBuffer; mtime: number; id: string }>();
  private seq = 1;

  isAuthenticated(): boolean {
    return true;
  }
  async ensureValidToken(): Promise<string> {
    return "mock_token";
  }
  async testConnection(): Promise<ConnectionTestResult> {
    return { ok: true, message: "OK" };
  }
  async listRemoteFiles(): Promise<Map<string, RemoteFileEntry>> {
    const out = new Map<string, RemoteFileEntry>();
    for (const [p, v] of this.blobs.entries()) {
      out.set(p, {
        path: p,
        remoteId: v.id,
        size: v.data.byteLength,
        mtime: v.mtime,
        checksum: md5Hex(v.data),
      });
    }
    return out;
  }
  async downloadFile(remotePath: string): Promise<ArrayBuffer> {
    const norm = normalizeVaultPath(remotePath);
    const hit = this.blobs.get(norm);
    if (!hit) throw new Error(`Remote 404: ${norm}`);
    return hit.data.slice(0);
  }
  async uploadFile(
    remotePath: string,
    data: ArrayBuffer,
    mtime: number
  ): Promise<RemoteFileEntry> {
    const norm = normalizeVaultPath(remotePath);
    const id = this.blobs.get(norm)?.id || `id_${this.seq++}`;
    const copy = data.slice(0);
    this.blobs.set(norm, { data: copy, mtime, id });
    return {
      path: norm,
      remoteId: id,
      size: copy.byteLength,
      mtime,
      checksum: md5Hex(copy),
    };
  }
  async deleteFile(remotePath: string): Promise<void> {
    this.blobs.delete(normalizeVaultPath(remotePath));
  }
}

class MockObsidianVault {
  public files = new Map<string, { data: ArrayBuffer; mtime: number }>();
  public trashed = new Set<string>();
  public configDir = ".obsidian";

  putText(filePath: string, content: string, mtime = Date.now()): void {
    const norm = normalizeVaultPath(filePath);
    this.files.set(norm, {
      data: toArrayBuffer(new TextEncoder().encode(content)),
      mtime,
    });
  }

  getText(filePath: string): string | undefined {
    const hit = this.files.get(normalizeVaultPath(filePath));
    return hit ? new TextDecoder().decode(hit.data) : undefined;
  }

  toAppMock(): unknown {
    const self = this;
    return {
      fileManager: {
        async trashFile(file: TFile): Promise<void> {
          self.trashed.add(file.path);
          self.files.delete(file.path);
        },
      },
      vault: {
        configDir: self.configDir,
        getFiles(): TFile[] {
          const res: TFile[] = [];
          for (const [p, v] of self.files.entries()) {
            if (p.startsWith(".obsidian/")) continue;
            res.push(new TFile(p, v.data.byteLength, v.mtime));
          }
          return res;
        },
        getAbstractFileByPath(p: string): TFile | null {
          const norm = normalizeVaultPath(p);
          if (norm.startsWith(".obsidian/")) return null;
          const hit = self.files.get(norm);
          return hit ? new TFile(norm, hit.data.byteLength, hit.mtime) : null;
        },
        async readBinary(file: TFile): Promise<ArrayBuffer> {
          return self.files.get(file.path)!.data.slice(0);
        },
        async modifyBinary(
          file: TFile,
          data: ArrayBuffer,
          opts?: { mtime?: number }
        ): Promise<void> {
          const mtime = opts?.mtime || Date.now();
          self.files.set(file.path, { data: data.slice(0), mtime });
          file.stat.mtime = mtime;
          file.stat.size = data.byteLength;
        },
        async trash(file: TFile): Promise<void> {
          self.trashed.add(file.path);
          self.files.delete(file.path);
        },
        adapter: {
          async exists(p: string): Promise<boolean> {
            const norm = normalizeVaultPath(p);
            if (self.files.has(norm)) return true;
            for (const k of self.files.keys()) {
              if (k.startsWith(`${norm}/`)) return true;
            }
            return false;
          },
          async mkdir(): Promise<void> {
            // No-op in memory map
          },
          async stat(p: string): Promise<{ type: "file"; size: number; mtime: number } | null> {
            const hit = self.files.get(normalizeVaultPath(p));
            return hit
              ? { type: "file", size: hit.data.byteLength, mtime: hit.mtime }
              : null;
          },
          async readBinary(p: string): Promise<ArrayBuffer> {
            const hit = self.files.get(normalizeVaultPath(p));
            if (!hit) throw new Error(`Local 404: ${p}`);
            return hit.data.slice(0);
          },
          async writeBinary(
            p: string,
            data: ArrayBuffer,
            opts?: { mtime?: number }
          ): Promise<void> {
            self.files.set(normalizeVaultPath(p), {
              data: data.slice(0),
              mtime: opts?.mtime || Date.now(),
            });
          },
          async remove(p: string): Promise<void> {
            self.files.delete(normalizeVaultPath(p));
          },
          async list(dir: string): Promise<{ files: string[]; folders: string[] }> {
            const normDir = normalizeVaultPath(dir);
            const prefix = `${normDir}/`;
            const directFiles: string[] = [];
            const subFolders = new Set<string>();
            for (const k of self.files.keys()) {
              if (!k.startsWith(prefix)) continue;
              const rest = k.slice(prefix.length);
              const idx = rest.indexOf("/");
              if (idx === -1) {
                directFiles.push(k);
              } else {
                subFolders.add(`${normDir}/${rest.slice(0, idx)}`);
              }
            }
            return { files: directFiles, folders: Array.from(subFolders) };
          },
        },
      },
    };
  }
}

async function runAllTests(): Promise<void> {
  console.log("Running Cloud Vault Sync test suite...\n");

  // 1. RFC 1321 MD5 Test Vectors + Baidu 4MB Block MD5 List
  {
    const enc = new TextEncoder();
    assert.equal(md5Hex(enc.encode("")), "d41d8cd98f00b204e9800998ecf8427e");
    assert.equal(md5Hex(enc.encode("a")), "0cc175b9c0f1b6a831c399e269772661");
    assert.equal(md5Hex(enc.encode("abc")), "900150983cd24fb0d6963f7d28e17f72");
    assert.equal(
      md5Hex(enc.encode("message digest")),
      "f96b697d7cb7938d525a2f31aaf161d0"
    );
    assert.equal(
      md5Hex(enc.encode("abcdefghijklmnopqrstuvwxyz")),
      "c3fcd3d76192e4007dfb496cca67e13b"
    );

    const multi = new Uint8Array(2500);
    for (let i = 0; i < multi.length; i++) multi[i] = i & 0xff;
    const blocks = computeBaiduBlockMd5List(toArrayBuffer(multi), 1024);
    assert.equal(blocks.length, 3);
    assert.equal(blocks[0], md5Hex(multi.subarray(0, 1024)));
    assert.equal(blocks[1], md5Hex(multi.subarray(1024, 2048)));
    assert.equal(blocks[2], md5Hex(multi.subarray(2048, 2500)));
    console.log("✓ [1/8] RFC 1321 MD5 & Baidu block_list MD5 passed");
  }

  // 2. WebCrypto SHA-256, PKCE & AES-256-GCM E2EE (including 0-byte file!)
  {
    const e2ee = new E2EEEngine();
    const { saltBase64, verifierBase64 } = await e2ee.createVaultVerifier(
      "MySecretVaultPass!2026"
    );
    assert.equal(
      await e2ee.verifyVaultPassword(
        "MySecretVaultPass!2026",
        saltBase64,
        verifierBase64
      ),
      true
    );
    assert.equal(
      await e2ee.verifyVaultPassword("WrongPass", saltBase64, verifierBase64),
      false
    );

    const sampleText = "# 每日笔记\n- 电脑端与手机端同步测试 🚀";
    const plainBytes = new TextEncoder().encode(sampleText);
    const cipherBuf = await e2ee.encryptBuffer(
      toArrayBuffer(plainBytes),
      "MySecretVaultPass!2026",
      saltBase64
    );
    assert.ok(isEncryptedPayload(cipherBuf));

    const decryptedBuf = await e2ee.decryptBuffer(
      cipherBuf,
      "MySecretVaultPass!2026",
      saltBase64
    );
    assert.equal(new TextDecoder().decode(decryptedBuf), sampleText);

    const emptyCipher = await e2ee.encryptBuffer(
      new ArrayBuffer(0),
      "MySecretVaultPass!2026",
      saltBase64
    );
    const emptyDecrypted = await e2ee.decryptBuffer(
      emptyCipher,
      "MySecretVaultPass!2026",
      saltBase64
    );
    assert.equal(emptyDecrypted.byteLength, 0);

    const pkce = await generatePkcePair();
    assert.ok(pkce.verifier.length >= 43);
    assert.ok(pkce.challenge.length >= 40);

    const emptySha = await sha256Hex(new ArrayBuffer(0));
    assert.equal(
      emptySha,
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    );
    console.log("✓ [2/8] WebCrypto SHA-256, PKCE & AES-256-GCM E2EE passed");
  }

  // 3. PC <-> Mobile Encrypted Pairing Code Roundtrip
  {
    const customSettings = structuredClone(DEFAULT_SETTINGS);
    customSettings.activeProvider = "baidunetdisk";
    customSettings.baiduNetdisk.appKey = "test_app_key";
    customSettings.baiduNetdisk.secretKey = "test_secret_key";
    customSettings.baiduNetdisk.refreshToken = "refresh_xyz";
    customSettings.encryption.enabled = true;
    customSettings.encryption.password = "vault_e2ee_pw";

    const code = await exportPairingCode(customSettings, "9527");
    assert.ok(code.startsWith("OCS-PAIR-V1:"));

    const imported = await importPairingCode(code, "9527");
    assert.equal(imported.activeProvider, "baidunetdisk");
    assert.equal(imported.baiduNetdisk?.appKey, "test_app_key");
    assert.equal(imported.baiduNetdisk?.refreshToken, "refresh_xyz");
    assert.equal(imported.encryption?.password, "vault_e2ee_pw");

    await assert.rejects(() => importPairingCode(code, "wrong_pin"));
    console.log("✓ [3/8] Encrypted PC <-> Mobile pairing code passed");
  }

  // 4. 3-Way Line Merge Engine (Concurrent PC + Mobile Edits & CRLF Normalization)
  {
    const base = [
      "# 项目计划",
      "",
      "## 第一阶段",
      "- 完成需求调研",
      "",
      "## 第二阶段",
      "- 待补充",
    ].join("\r\n");

    const localEdit = [
      "# 项目计划 (PC更新标题)",
      "",
      "## 第一阶段",
      "- 完成需求调研",
      "- 已在电脑端补充架构图",
      "",
      "## 第二阶段",
      "- 待补充",
    ].join("\r\n");

    const remoteEdit = [
      "# 项目计划",
      "",
      "## 第一阶段",
      "- 完成需求调研",
      "",
      "## 第二阶段",
      "- 已在手机端补充排期表",
    ].join("\n");

    const cleanMerge = mergeThreeWay(base, localEdit, remoteEdit);
    assert.equal(cleanMerge.hasConflict, false);
    assert.ok(cleanMerge.mergedText.includes("PC更新标题"));
    assert.ok(cleanMerge.mergedText.includes("已在电脑端补充架构图"));
    assert.ok(cleanMerge.mergedText.includes("已在手机端补充排期表"));

    const collideA = "# 标题版本 A\n正文不变";
    const collideB = "# 标题版本 B\n正文不变";
    const conflictMerge = mergeThreeWay("# 原始标题\n正文不变", collideA, collideB);
    assert.equal(conflictMerge.hasConflict, true);
    assert.ok(conflictMerge.mergedText.includes("<<<<<<<"));
    console.log("✓ [4/8] 3-Way Smart Merge & CRLF/LF cross-platform handling passed");
  }

  // 5. Selective Sync & `.obsidian` Config Safety Filter
  {
    const sel = structuredClone(DEFAULT_SETTINGS.selective);
    sel.excludedFolders = ["Private", "Archive/Old"];
    sel.syncImages = false;
    sel.syncObsidianConfig = true;
    sel.syncMainSettings = true;
    sel.syncCommunityPlugins = true;

    const filter = new SyncPathFilter(sel, ".obsidian");
    assert.equal(filter.shouldSyncPath("Notes/Daily.md"), true);
    assert.equal(filter.shouldSyncPath("Private/secret.md"), false);
    assert.equal(filter.shouldSyncPath("Archive/Old/doc.md"), false);
    assert.equal(filter.shouldSyncPath("Assets/photo.png"), false);
    assert.equal(filter.shouldSyncPath(".cloud-sync/manifest.json"), false);

    assert.equal(filter.shouldSyncPath(".obsidian/appearance.json"), true);
    assert.equal(filter.shouldSyncPath(".obsidian/plugins/copilot/data.json"), true);
    assert.equal(filter.shouldSyncPath(".obsidian/workspace.json"), false);
    assert.equal(filter.shouldSyncPath(".obsidian/workspace-mobile.json"), false);
    assert.equal(
      filter.shouldSyncPath(".obsidian/plugins/cloud-vault-sync/data.json"),
      false
    );
    assert.equal(
      filter.shouldSyncPath(".obsidian/plugins/cloud-vault-sync/sync-state.json"),
      false
    );
    console.log("✓ [5/8] Selective sync & .obsidian self-protection rules passed");
  }

  // 6. Full E2E Two-Device (PC <-> Cloud <-> Mobile) Encrypted Bidirectional Sync + History Restore
  {
    const sharedCloud = new InMemoryCloudProvider();
    const makeDevice = (deviceName: string) => {
      const vault = new MockObsidianVault();
      const settings: CloudVaultSyncSettings = structuredClone(DEFAULT_SETTINGS);
      settings.deviceName = deviceName;
      settings.encryption.enabled = true;
      settings.encryption.password = "SharedE2EEKey#2026";
      settings.selective.syncObsidianConfig = true;
      settings.selective.syncMainSettings = true;

      const stateDB: SyncStateDB = {
        schemaVersion: 1,
        deviceId: `dev_${deviceName}`,
        providerStates: {},
        recentLogs: [],
      };
      const e2ee = new E2EEEngine();
      const history = new VersionHistoryManager(
        e2ee,
        () => settings.versionHistory,
        () => deviceName
      );
      const engine = new VaultSyncEngine(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        vault.toAppMock() as any,
        e2ee,
        history,
        () => settings,
        () => sharedCloud,
        () => stateDB,
        async () => undefined
      );
      return { vault, settings, stateDB, history, engine };
    };

    const pc = makeDevice("WindowsPC");
    const phone = makeDevice("iPhone16");

    // Step A: PC creates initial notes (including 0-byte note & .obsidian config) and syncs
    pc.vault.putText("Notes/Shared.md", "# 共享笔记\n\n第一段原始文字\n\n第二段原始文字", 1000);
    pc.vault.putText("Notes/Empty.md", "", 1000);
    pc.vault.putText(".obsidian/appearance.json", '{"baseFontSize":16}', 1000);
    pc.vault.putText(".obsidian/workspace.json", '{"pcOnlyLayout":true}', 1000);

    const s1 = await pc.engine.runSync();
    assert.equal(s1.uploaded, 3); // workspace.json must be excluded!
    assert.equal(sharedCloud.blobs.has(".obsidian/workspace.json"), false);
    // Verify cloud blob is genuinely AES-256-GCM encrypted
    assert.equal(
      isEncryptedPayload(sharedCloud.blobs.get("Notes/Shared.md")!.data),
      true
    );

    // Step B: Phone pulls encrypted vault cleanly
    const s2 = await phone.engine.runSync();
    assert.equal(s2.downloaded, 3);
    assert.equal(
      phone.vault.getText("Notes/Shared.md"),
      "# 共享笔记\n\n第一段原始文字\n\n第二段原始文字"
    );
    assert.equal(phone.vault.getText("Notes/Empty.md"), "");
    assert.equal(
      phone.vault.getText(".obsidian/appearance.json"),
      '{"baseFontSize":16}'
    );

    // Step C: Concurrent offline edits on PC and Phone -> 3-Way Merge!
    pc.vault.putText(
      "Notes/Shared.md",
      "# 共享笔记 (PC修改标题)\n\n第一段原始文字\n\n第二段原始文字",
      2000
    );
    await pc.engine.runSync();

    phone.vault.putText(
      "Notes/Shared.md",
      "# 共享笔记\n\n第一段原始文字\n\n第二段已由手机补充内容",
      2500
    );
    phone.vault.putText("PhoneCapture.md", "手机随手记", 2500);

    const s3 = await phone.engine.runSync();
    assert.equal(s3.merged, 1);
    assert.equal(s3.conflicts, 0);
    assert.equal(s3.uploaded, 1);

    // Step D: PC syncs again -> receives merged note + PhoneCapture.md
    const s4 = await pc.engine.runSync();
    assert.equal(s4.downloaded, 2);
    assert.equal(
      pc.vault.getText("Notes/Shared.md"),
      "# 共享笔记 (PC修改标题)\n\n第一段原始文字\n\n第二段已由手机补充内容"
    );
    assert.equal(pc.vault.getText("PhoneCapture.md"), "手机随手记");

    // Step E: Phone deletes PhoneCapture.md -> propagates delete to PC + recoverable from remote Trash!
    phone.vault.files.delete("PhoneCapture.md");
    const s5 = await phone.engine.runSync();
    assert.equal(s5.deletedRemote, 1);

    const s6 = await pc.engine.runSync();
    assert.equal(s6.deletedLocal, 1);
    assert.equal(pc.vault.getText("PhoneCapture.md"), undefined);

    const snapshots = await pc.history.listSnapshots(sharedCloud, "PhoneCapture.md");
    assert.ok(snapshots.some((it) => it.kind === "deleted"));
    const salt = await pc.history.fetchRemoteSalt(sharedCloud);
    const restoredBuf = await pc.history.downloadSnapshotPlain(
      sharedCloud,
      snapshots.find((it) => it.kind === "deleted")!,
      pc.settings.encryption.password,
      salt
    );
    assert.equal(new TextDecoder().decode(restoredBuf), "手机随手记");
    console.log(
      "✓ [6/8] Full 2-Device (PC <-> Cloud <-> Mobile) E2EE + 3-Way Merge + Trash Restore passed"
    );
  }

  // 7. Compiled Mobile Bundle Compatibility Verification (`main.js` & `manifest.json`)
  {
    const rootDir = path.resolve(import.meta.dirname, "..");
    const manifest = JSON.parse(
      fs.readFileSync(path.join(rootDir, "manifest.json"), "utf8")
    );
    assert.equal(
      manifest.isDesktopOnly,
      false,
      "manifest.json must have isDesktopOnly: false for Mobile!"
    );

    const bundlePath = path.join(rootDir, "main.js");
    assert.ok(fs.existsSync(bundlePath), "Compiled main.js must exist");
    const bundleCode = fs.readFileSync(bundlePath, "utf8");

    const forbiddenStaticRequires = [
      'require("fs")',
      'require("node:fs")',
      'require("crypto")',
      'require("node:crypto")',
      'require("path")',
      'require("os")',
    ];
    for (const forbidden of forbiddenStaticRequires) {
      assert.ok(
        !bundleCode.includes(forbidden),
        `Bundle must not contain static Node dependency ${forbidden} for Mobile compatibility`
      );
    }
    console.log("✓ [7/8] Mobile bundle & manifest compatibility check passed");
  }

  // 8. Locale selection, formatted messages and language-independent retry policy
  {
    const english = messagesFor("en");
    const chinese = messagesFor("zh");
    assert.equal(english.syncNow, "Sync now");
    assert.equal(chinese.syncNow, "立即同步");
    for (const locale of ["zh-CN", "zh-TW", "zh_Hant", "ZH"]) {
      assert.equal(messagesFor(locale), chinese);
    }
    for (const locale of ["en-GB", "it", "fr", ""]) {
      assert.equal(messagesFor(locale), english);
    }
    assert.deepEqual(Object.keys(english).sort(), Object.keys(chinese).sort());
    for (const messages of [english, chinese]) {
      assert.ok(messages.syncConfig(".custom").includes(".custom"));
      assert.ok(messages.autoSyncComplete(3, 5).includes("↑3 ↓5"));
      assert.ok(messages.processing(1, 2, "工作/Plan.md").includes("工作/Plan.md"));
    }

    // Missing credentials must stop immediately in either language, without HTTP.
    const provider = new GoogleDriveProvider(
      () => ({ ...DEFAULT_SETTINGS.googleDrive, clientId: "test" }),
      async () => {}
    );
    let attempts = 0;
    await assert.rejects(
      withRetry("test", () => {
        attempts++;
        return provider.ensureValidToken();
      }, 3, 0),
      (error: unknown) =>
        error instanceof NonRetryableError && error.message === t.googleSignInRequired
    );
    assert.equal(attempts, 1);
    console.log("✓ [8/8] English and Chinese localization and retry handling passed");
  }

  console.log("\n🎉 ALL 8 TEST SUITES PASSED!");
}

runAllTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
