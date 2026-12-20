import { t } from "../i18n";
import { NonRetryableError } from "../errors";
import { CloudVaultSyncSettings } from "../types";
import {
  base64ToBytes,
  bytesToBase64,
  E2EEEngine,
  toArrayBuffer,
} from "./webcrypto";

const PAIRING_PREFIX = "OCS-PAIR-V1:";

interface PairingPayload {
  activeProvider: CloudVaultSyncSettings["activeProvider"];
  syncDirection: CloudVaultSyncSettings["syncDirection"];
  conflictStrategy: CloudVaultSyncSettings["conflictStrategy"];
  googleDrive: CloudVaultSyncSettings["googleDrive"];
  baiduNetdisk: CloudVaultSyncSettings["baiduNetdisk"];
  encryption: CloudVaultSyncSettings["encryption"];
  selective: CloudVaultSyncSettings["selective"];
  autoSync: CloudVaultSyncSettings["autoSync"];
  versionHistory: CloudVaultSyncSettings["versionHistory"];
}

const pairingCrypto = new E2EEEngine();

/**
 * Generates an AES-256-GCM encrypted pairing string from current settings + tokens,
 * protected by a user-entered PIN, so users can authorize once on PC and paste on Mobile.
 */
export async function exportPairingCode(
  settings: CloudVaultSyncSettings,
  pin: string
): Promise<string> {
  const trimmedPin = pin.trim();
  if (trimmedPin.length < 4) {
    throw new Error(t.pairingPassphraseLength);
  }

  const salt = new Uint8Array(16);
  window.crypto.getRandomValues(salt);
  const saltBase64 = bytesToBase64(salt);

  const payload: PairingPayload = {
    activeProvider: settings.activeProvider,
    syncDirection: settings.syncDirection,
    conflictStrategy: settings.conflictStrategy,
    googleDrive: settings.googleDrive,
    baiduNetdisk: settings.baiduNetdisk,
    encryption: settings.encryption,
    selective: settings.selective,
    autoSync: settings.autoSync,
    versionHistory: settings.versionHistory,
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await pairingCrypto.encryptBuffer(
    toArrayBuffer(jsonBytes),
    trimmedPin,
    saltBase64
  );

  const cipherBase64 = bytesToBase64(new Uint8Array(encrypted));
  return `${PAIRING_PREFIX}${saltBase64}.${cipherBase64}`;
}

export async function importPairingCode(
  pairingString: string,
  pin: string
): Promise<Partial<CloudVaultSyncSettings>> {
  const clean = pairingString.trim();
  if (!clean.startsWith(PAIRING_PREFIX)) {
    throw new Error(t.invalidPairingCode);
  }
  const trimmedPin = pin.trim();
  if (!trimmedPin) {
    throw new Error(t.enterPairingPassphrase);
  }

  const body = clean.slice(PAIRING_PREFIX.length);
  const dotIdx = body.indexOf(".");
  if (dotIdx <= 0) {
    throw new Error(t.damagedPairingCode);
  }

  const saltBase64 = body.slice(0, dotIdx);
  const cipherBase64 = body.slice(dotIdx + 1);

  try {
    const decrypted = await pairingCrypto.decryptBuffer(
      toArrayBuffer(base64ToBytes(cipherBase64)),
      trimmedPin,
      saltBase64
    );
    const json = new TextDecoder().decode(decrypted);
    const parsed = JSON.parse(json) as PairingPayload;
    return {
      activeProvider: parsed.activeProvider,
      syncDirection: parsed.syncDirection,
      conflictStrategy: parsed.conflictStrategy,
      googleDrive: parsed.googleDrive,
      baiduNetdisk: parsed.baiduNetdisk,
      encryption: parsed.encryption,
      selective: parsed.selective,
      autoSync: parsed.autoSync,
      versionHistory: parsed.versionHistory,
    };
  } catch {
    throw new NonRetryableError(t.pairingDecryptFailed);
  }
}
