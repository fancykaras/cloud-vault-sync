/**
 * Pure TypeScript RFC 1321 MD5 implementation for Uint8Array / ArrayBuffer.
 * Works identically on Desktop (Electron) and Mobile (iOS WKWebView / Android WebView)
 * without requiring Node's `crypto` module (WebCrypto subtle does not support MD5).
 * Required by Baidu Netdisk `precreate` / `create` 4MB block_list MD5 verification.
 */

const S = new Uint8Array([
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]);

const K = new Uint32Array(64);
for (let i = 0; i < 64; i++) {
  K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
}

function rotl(x: number, n: number): number {
  return ((x << n) | (x >>> (32 - n))) >>> 0;
}

export function md5Bytes(input: ArrayBuffer | Uint8Array): Uint8Array {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const origLen = bytes.length;

  // Padding: append 0x80, then 0x00 until (len % 64 === 56), then 64-bit little-endian bit length
  const mod = (origLen + 1) % 64;
  const padZeros = mod <= 56 ? 56 - mod : 120 - mod;
  const totalLen = origLen + 1 + padZeros + 8;

  const padded = new Uint8Array(totalLen);
  padded.set(bytes, 0);
  padded[origLen] = 0x80;

  const bitLenLow = (origLen << 3) >>> 0;
  const bitLenHigh = Math.floor(origLen / 0x20000000) >>> 0;
  const view = new DataView(padded.buffer);
  view.setUint32(totalLen - 8, bitLenLow, true);
  view.setUint32(totalLen - 4, bitLenHigh, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);

  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }

      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + rotl(F, S[i])) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

const HEX_TABLE = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, "0")
);

export function md5Hex(input: ArrayBuffer | Uint8Array): string {
  const digest = md5Bytes(input);
  let hex = "";
  for (let i = 0; i < 16; i++) {
    hex += HEX_TABLE[digest[i]];
  }
  return hex;
}

export const BAIDU_SLICE_BYTES = 4 * 1024 * 1024; // 4 MB exact slice size for Baidu xpan

export function computeBaiduBlockMd5List(
  data: ArrayBuffer,
  sliceBytes: number = BAIDU_SLICE_BYTES
): string[] {
  const bytes = new Uint8Array(data);
  if (bytes.length === 0) {
    return [md5Hex(bytes)];
  }
  const list: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += sliceBytes) {
    const end = Math.min(offset + sliceBytes, bytes.length);
    list.push(md5Hex(bytes.subarray(offset, end)));
  }
  return list;
}
