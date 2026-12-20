// Minimal Obsidian runtime mock for Node-based E2E VaultSyncEngine tests
// Also polyfills `window.crypto` and `window.setTimeout` for browser-targeted code running in Node.
if (typeof (globalThis as unknown as { window?: unknown }).window === "undefined") {
  (globalThis as unknown as { window: unknown }).window = {
    crypto: globalThis.crypto,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };
}

export const Platform = {
  isDesktopApp: true,
  isMobile: false,
  isIosApp: false,
  isAndroidApp: false,
  isMacOS: false,
  isWin: true,
  isLinux: false,
};

export class TAbstractFile {
  path = "";
  name = "";
}

export class TFile extends TAbstractFile {
  stat = { mtime: Date.now(), ctime: Date.now(), size: 0 };
  constructor(path: string, size: number, mtime: number) {
    super();
    this.path = path;
    this.name = path.split("/").pop() || "";
    this.stat = { mtime, ctime: mtime, size };
  }
}

export async function requestUrl(): Promise<never> {
  throw new Error("Unexpected network requestUrl in unit tests");
}

export function getLanguage(): string {
  return process.env.OBSIDIAN_TEST_LANGUAGE || "en";
}
