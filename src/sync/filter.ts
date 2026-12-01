import {
  INTERNAL_SYNC_DIR,
  PLUGIN_ID,
  SelectiveSyncConfig,
} from "../types";
import { normalizeVaultPath } from "../providers/provider";

const IMAGE_EXTS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "svg",
  "webp",
  "bmp",
  "avif",
  "ico",
  "heic",
]);

const AUDIO_EXTS = new Set([
  "mp3",
  "wav",
  "m4a",
  "ogg",
  "3gp",
  "flac",
  "aac",
  "opus",
]);

const VIDEO_EXTS = new Set([
  "mp4",
  "webm",
  "ogv",
  "mov",
  "mkv",
  "avi",
]);

const TEXT_MERGEABLE_EXTS = new Set([
  "md",
  "canvas",
  "txt",
  "json",
  "css",
  "csv",
  "tsv",
  "yaml",
  "yml",
  "xml",
  "html",
  "js",
  "mjs",
  "ts",
]);

const MAIN_SETTINGS_FILES = new Set([
  "app.json",
  "appearance.json",
  "hotkeys.json",
  "types.json",
  "graph.json",
  "backlink.json",
  "bookmarks.json",
  "page-preview.json",
]);

const CORE_PLUGIN_SETTINGS_FILES = new Set([
  "core-plugins.json",
  "core-plugins-migration.json",
  "daily-notes.json",
  "templates.json",
  "command-palette.json",
  "zk-prefixer.json",
  "workspaces.json",
  "file-recovery.json",
  "audio-recorder.json",
  "slides.json",
]);

export function isMergeableTextPath(vaultPath: string): boolean {
  const ext = getFileExtension(vaultPath);
  return TEXT_MERGEABLE_EXTS.has(ext);
}

export function getFileExtension(vaultPath: string): string {
  const name = vaultPath.split("/").pop() || "";
  const idx = name.lastIndexOf(".");
  if (idx <= 0) return "";
  return name.slice(idx + 1).toLowerCase();
}

/**
 * Evaluates whether a normalized vault-relative path should participate in sync,
 * mirroring Obsidian Sync's selective sync & `.obsidian` vault config sync controls.
 */
export class SyncPathFilter {
  private regexes: RegExp[];
  private configDir: string;

  constructor(
    private cfg: SelectiveSyncConfig,
    obsidianConfigDir = ".obsidian"
  ) {
    this.configDir = normalizeVaultPath(obsidianConfigDir);
    this.regexes = [];
    for (const pat of cfg.excludedPatterns || []) {
      const trimmed = pat.trim();
      if (!trimmed) continue;
      try {
        this.regexes.push(new RegExp(trimmed));
      } catch {
        // Ignore malformed user regex so sync never crashes
      }
    }
  }

  shouldSyncPath(rawPath: string, sizeBytes?: number): boolean {
    const path = normalizeVaultPath(rawPath);
    if (!path) return false;

    // 1. Never sync internal cloud metadata directory as normal user files
    if (
      path === INTERNAL_SYNC_DIR ||
      path.startsWith(`${INTERNAL_SYNC_DIR}/`)
    ) {
      return false;
    }

    // 2. Never sync conflict temp files or OS lock files
    const fileName = path.split("/").pop() || "";
    if (
      fileName === ".DS_Store" ||
      fileName === "Thumbs.db" ||
      fileName.startsWith("~$")
    ) {
      return false;
    }

    // 3. Handle `.obsidian` vault config directory specially
    if (path === this.configDir || path.startsWith(`${this.configDir}/`)) {
      return this.shouldSyncObsidianConfigFile(path);
    }

    // 4. Excluded dot-directories (e.g. .git, .trash) unless explicitly configured
    const firstSeg = path.split("/")[0];
    if (firstSeg.startsWith(".") && firstSeg !== this.configDir) {
      return false;
    }

    // 5. User excluded folders
    for (const rawFolder of this.cfg.excludedFolders || []) {
      const ex = normalizeVaultPath(rawFolder);
      if (!ex) continue;
      if (path === ex || path.startsWith(`${ex}/`)) {
        return false;
      }
    }

    // 6. User excluded regex patterns
    for (const rx of this.regexes) {
      if (rx.test(path)) return false;
    }

    // 7. File size cap
    if (
      sizeBytes !== undefined &&
      this.cfg.maxFileSizeMB > 0 &&
      sizeBytes > this.cfg.maxFileSizeMB * 1024 * 1024
    ) {
      return false;
    }

    // 8. File type category toggles (matching Obsidian Sync!)
    const ext = getFileExtension(path);
    if (ext === "md" || ext === "canvas") {
      return true;
    }
    if (IMAGE_EXTS.has(ext)) {
      return this.cfg.syncImages;
    }
    if (AUDIO_EXTS.has(ext)) {
      return this.cfg.syncAudio;
    }
    if (VIDEO_EXTS.has(ext)) {
      return this.cfg.syncVideo;
    }
    if (ext === "pdf") {
      return this.cfg.syncPdf;
    }
    return this.cfg.syncOtherFiles;
  }

  private shouldSyncObsidianConfigFile(path: string): boolean {
    if (!this.cfg.syncObsidianConfig) {
      return false;
    }

    const sub = path.slice(this.configDir.length + 1);
    if (!sub) return false;

    // Strictly protect per-device workspace state, caches, and THIS plugin's local tokens/state!
    if (
      sub === "workspace.json" ||
      sub === "workspace-mobile.json" ||
      sub.startsWith("cache/") ||
      sub === `plugins/${PLUGIN_ID}/data.json` ||
      sub === `plugins/${PLUGIN_ID}/sync-state.json`
    ) {
      return false;
    }

    if (MAIN_SETTINGS_FILES.has(sub)) {
      return this.cfg.syncMainSettings;
    }

    if (CORE_PLUGIN_SETTINGS_FILES.has(sub)) {
      return this.cfg.syncCorePluginSettings;
    }

    if (sub.startsWith("themes/") || sub.startsWith("snippets/")) {
      return this.cfg.syncThemesAndSnippets;
    }

    if (sub === "community-plugins.json" || sub.startsWith("plugins/")) {
      return this.cfg.syncCommunityPlugins;
    }

    return false;
  }
}
