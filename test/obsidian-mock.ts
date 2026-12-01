// Minimal Obsidian runtime mock for Node-based E2E VaultSyncEngine tests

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
