import { t } from "../i18n";
import { NonRetryableError } from "../errors";

/**
 * Cross-platform WebCrypto utilities:
 * - SHA-256 hashing
 * - RFC 7636 OAuth2 PKCE S256 challenge generation
 * - End-to-End Encryption (AES-256-GCM + PBKDF2-SHA256) with in-memory key caching
 */

const E2EE_MAGIC = new Uint8Array([0x4f, 0x43, 0x53, 0x45, 0x31]); // "OCSE1"
const IV_LENGTH = 12;
const PBKDF2_ITERATIONS = 100_000;
const VERIFIER_PLAINTEXT = "OBSIDIAN_CLOUD_VAULT_SYNC_E2EE_VERIFIED_V1";

const HEX_CHARS = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, "0")
);

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += HEX_CHARS[bytes[i]];
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    for (let j = 0; j < sub.length; j++) {
      binary += String.fromCharCode(sub[j]);
    }
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.trim();
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  if (
    view.byteOffset === 0 &&
    view.byteLength === view.buffer.byteLength &&
    view.buffer instanceof ArrayBuffer
  ) {
    return view.buffer;
  }
  return view.buffer.slice(
    view.byteOffset,
    view.byteOffset + view.byteLength
  ) as ArrayBuffer;
}

export async function sha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const buf = data instanceof Uint8Array ? toArrayBuffer(data) : data;
  const digest = await window.crypto.subtle.digest("SHA-256", buf);
  return bytesToHex(new Uint8Array(digest));
}

export function randomId(byteLen = 16): string {
  const arr = new Uint8Array(byteLen);
  window.crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

export async function generatePkcePair(): Promise<{
  verifier: string;
  challenge: string;
}> {
  const raw = new Uint8Array(32);
  window.crypto.getRandomValues(raw);
  const verifier = bytesToBase64Url(raw);
  const encoded = new TextEncoder().encode(verifier);
  const digest = await window.crypto.subtle.digest(
    "SHA-256",
    toArrayBuffer(encoded)
  );
  const challenge = bytesToBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

export function isEncryptedPayload(data: ArrayBuffer): boolean {
  if (data.byteLength < E2EE_MAGIC.length + IV_LENGTH + 16) {
    return false;
  }
  const head = new Uint8Array(data, 0, E2EE_MAGIC.length);
  for (let i = 0; i < E2EE_MAGIC.length; i++) {
    if (head[i] !== E2EE_MAGIC[i]) return false;
  }
  return true;
}

export class E2EEEngine {
  private keyCache = new Map<string, CryptoKey>();

  private async deriveKey(
    password: string,
    saltBase64: string
  ): Promise<CryptoKey> {
    const cacheKey = `${saltBase64}::${password}`;
    const cached = this.keyCache.get(cacheKey);
    if (cached) return cached;

    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      "raw",
      toArrayBuffer(enc.encode(password)),
      { name: "PBKDF2" },
      false,
      ["deriveKey"]
    );

    const salt = base64ToBytes(saltBase64);
    const derived = await window.crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: toArrayBuffer(salt),
        iterations: PBKDF2_ITERATIONS,
        hash: "SHA-256",
      },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );

    if (this.keyCache.size > 8) {
      this.keyCache.clear();
    }
    this.keyCache.set(cacheKey, derived);
    return derived;
  }

  async createVaultVerifier(password: string): Promise<{
    saltBase64: string;
    verifierBase64: string;
  }> {
    const salt = new Uint8Array(16);
    window.crypto.getRandomValues(salt);
    const saltBase64 = bytesToBase64(salt);
    const plain = new TextEncoder().encode(VERIFIER_PLAINTEXT);
    const encrypted = await this.encryptBuffer(
      toArrayBuffer(plain),
      password,
      saltBase64
    );
    return {
      saltBase64,
      verifierBase64: bytesToBase64(new Uint8Array(encrypted)),
    };
  }

  async verifyVaultPassword(
    password: string,
    saltBase64: string,
    verifierBase64: string
  ): Promise<boolean> {
    if (!password) return false;
    try {
      const cipherBytes = base64ToBytes(verifierBase64);
      const decrypted = await this.decryptBuffer(
        toArrayBuffer(cipherBytes),
        password,
        saltBase64
      );
      const text = new TextDecoder().decode(decrypted);
      return text === VERIFIER_PLAINTEXT;
    } catch {
      return false;
    }
  }

  async encryptBuffer(
    plain: ArrayBuffer,
    password: string,
    saltBase64: string
  ): Promise<ArrayBuffer> {
    if (!password) {
      throw new Error(t.passwordMissing);
    }
    const key = await this.deriveKey(password, saltBase64);
    const iv = new Uint8Array(IV_LENGTH);
    window.crypto.getRandomValues(iv);

    const ciphertext = await window.crypto.subtle.encrypt(
      { name: "AES-GCM", iv: toArrayBuffer(iv) },
      key,
      plain
    );

    const cipherView = new Uint8Array(ciphertext);
    const out = new Uint8Array(
      E2EE_MAGIC.length + IV_LENGTH + cipherView.length
    );
    out.set(E2EE_MAGIC, 0);
    out.set(iv, E2EE_MAGIC.length);
    out.set(cipherView, E2EE_MAGIC.length + IV_LENGTH);
    return toArrayBuffer(out);
  }

  async decryptBuffer(
    encrypted: ArrayBuffer,
    password: string,
    saltBase64: string
  ): Promise<ArrayBuffer> {
    if (!isEncryptedPayload(encrypted)) {
      // Not encrypted with OCSE1 header; return as-is for graceful transition
      return encrypted;
    }
    if (!password) {
      throw new Error(t.encryptedFilePassword);
    }
    const key = await this.deriveKey(password, saltBase64);
    const full = new Uint8Array(encrypted);
    const iv = full.subarray(E2EE_MAGIC.length, E2EE_MAGIC.length + IV_LENGTH);
    const body = full.subarray(E2EE_MAGIC.length + IV_LENGTH);

    try {
      return await window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: toArrayBuffer(iv) },
        key,
        toArrayBuffer(body)
      );
    } catch {
      throw new NonRetryableError(t.decryptionFailed);
    }
  }
}
