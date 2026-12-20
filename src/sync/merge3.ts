import { t } from "../i18n";

/**
 * Pure TypeScript 3-Way Line Merge Engine (LCS / Diff3).
 * Enables Obsidian Sync-style concurrent note editing across Desktop and Mobile:
 * - Non-overlapping edits in the same Markdown note merge cleanly without conflict.
 * - Identical edits on both sides deduplicate cleanly.
 * - Overlapping conflicting edits are detected accurately (`hasConflict: true`).
 * - Normalizes CRLF / LF line endings across Windows, macOS, iOS, and Android.
 */

export interface Merge3Result {
  mergedText: string;
  hasConflict: boolean;
}

interface EditPatch {
  /** Start line index in `base` (inclusive) */
  baseStart: number;
  /** End line index in `base` (exclusive) */
  baseEnd: number;
  /** Replacement lines from derived version */
  newLines: string[];
}

function splitNormalizedLines(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  return normalized.split("\n");
}

/**
 * Computes minimal line replacement patches from `baseLines` to `targetLines`
 * using prefix/suffix trimming + Myers/DP LCS (with fallback for very large files).
 */
function computeLinePatches(baseLines: string[], targetLines: string[]): EditPatch[] {
  let start = 0;
  const baseLen = baseLines.length;
  const targetLen = targetLines.length;

  while (
    start < baseLen &&
    start < targetLen &&
    baseLines[start] === targetLines[start]
  ) {
    start++;
  }

  if (start === baseLen && start === targetLen) {
    return [];
  }

  let baseEnd = baseLen;
  let targetEnd = targetLen;
  while (
    baseEnd > start &&
    targetEnd > start &&
    baseLines[baseEnd - 1] === targetLines[targetEnd - 1]
  ) {
    baseEnd--;
    targetEnd--;
  }

  const subBase = baseLines.slice(start, baseEnd);
  const subTarget = targetLines.slice(start, targetEnd);
  const n = subBase.length;
  const m = subTarget.length;

  if (n === 0 || m === 0) {
    return [
      {
        baseStart: start,
        baseEnd,
        newLines: subTarget,
      },
    ];
  }

  // Guard DP matrix size so huge files on mobile never allocate excessive memory
  if (n * m > 1_500_000) {
    return [
      {
        baseStart: start,
        baseEnd,
        newLines: subTarget,
      },
    ];
  }

  // LCS dynamic programming using compact Uint16Array / Uint32Array rows
  const width = m + 1;
  const dp = new Uint32Array((n + 1) * width);

  for (let i = n - 1; i >= 0; i--) {
    const rowOffset = i * width;
    const nextRowOffset = (i + 1) * width;
    const bLine = subBase[i];
    for (let j = m - 1; j >= 0; j--) {
      if (bLine === subTarget[j]) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
      } else {
        const down = dp[nextRowOffset + j];
        const right = dp[rowOffset + j + 1];
        dp[rowOffset + j] = down >= right ? down : right;
      }
    }
  }

  // Backtrack matched line pairs (i in subBase, j in subTarget)
  const matches: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (subBase[i] === subTarget[j]) {
      matches.push([i, j]);
      i++;
      j++;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  matches.push([n, m]); // Sentinel end anchor

  const patches: EditPatch[] = [];
  let prevB = 0;
  let prevT = 0;

  for (const [matchB, matchT] of matches) {
    if (matchB > prevB || matchT > prevT) {
      patches.push({
        baseStart: start + prevB,
        baseEnd: start + matchB,
        newLines: subTarget.slice(prevT, matchT),
      });
    }
    prevB = matchB + 1;
    prevT = matchT + 1;
  }

  return patches;
}

function linesEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function patchesOverlap(a: EditPatch, b: EditPatch): boolean {
  // Pure insertion at the exact same base index collides unless identical
  if (a.baseStart === a.baseEnd && b.baseStart === b.baseEnd) {
    return a.baseStart === b.baseStart;
  }
  if (a.baseStart === a.baseEnd) {
    return a.baseStart >= b.baseStart && a.baseStart <= b.baseEnd;
  }
  if (b.baseStart === b.baseEnd) {
    return b.baseStart >= a.baseStart && b.baseStart <= a.baseEnd;
  }
  return a.baseStart < b.baseEnd && b.baseStart < a.baseEnd;
}

export function mergeThreeWay(
  baseText: string,
  localText: string,
  remoteText: string,
  localLabel = t.localChanges,
  remoteLabel = t.remoteChanges
): Merge3Result {
  const baseLines = splitNormalizedLines(baseText);
  const localLines = splitNormalizedLines(localText);
  const remoteLines = splitNormalizedLines(remoteText);

  if (linesEqual(localLines, remoteLines)) {
    return { mergedText: localLines.join("\n"), hasConflict: false };
  }
  if (linesEqual(baseLines, localLines)) {
    return { mergedText: remoteLines.join("\n"), hasConflict: false };
  }
  if (linesEqual(baseLines, remoteLines)) {
    return { mergedText: localLines.join("\n"), hasConflict: false };
  }

  const localPatches = computeLinePatches(baseLines, localLines);
  const remotePatches = computeLinePatches(baseLines, remoteLines);

  const out: string[] = [];
  let baseCursor = 0;
  let li = 0;
  let ri = 0;
  let hasConflict = false;

  while (li < localPatches.length || ri < remotePatches.length) {
    const lp = li < localPatches.length ? localPatches[li] : undefined;
    const rp = ri < remotePatches.length ? remotePatches[ri] : undefined;

    if (lp && (!rp || (!patchesOverlap(lp, rp) && lp.baseEnd <= rp.baseStart))) {
      for (let k = baseCursor; k < lp.baseStart; k++) out.push(baseLines[k]);
      out.push(...lp.newLines);
      baseCursor = lp.baseEnd;
      li++;
      continue;
    }

    if (rp && (!lp || (!patchesOverlap(lp, rp) && rp.baseEnd <= lp.baseStart))) {
      for (let k = baseCursor; k < rp.baseStart; k++) out.push(baseLines[k]);
      out.push(...rp.newLines);
      baseCursor = rp.baseEnd;
      ri++;
      continue;
    }

    // Overlapping or co-located patch group: expand cluster across all transitively overlapping patches
    let clusterStart = Math.min(lp!.baseStart, rp!.baseStart);
    let clusterEnd = Math.max(lp!.baseEnd, rp!.baseEnd);
    const lStartIdx = li;
    const rStartIdx = ri;
    li++;
    ri++;

    let expanded = true;
    while (expanded) {
      expanded = false;
      while (
        li < localPatches.length &&
        localPatches[li].baseStart < clusterEnd
      ) {
        clusterEnd = Math.max(clusterEnd, localPatches[li].baseEnd);
        clusterStart = Math.min(clusterStart, localPatches[li].baseStart);
        li++;
        expanded = true;
      }
      while (
        ri < remotePatches.length &&
        remotePatches[ri].baseStart < clusterEnd
      ) {
        clusterEnd = Math.max(clusterEnd, remotePatches[ri].baseEnd);
        clusterStart = Math.min(clusterStart, remotePatches[ri].baseStart);
        ri++;
        expanded = true;
      }
    }

    for (let k = baseCursor; k < clusterStart; k++) {
      out.push(baseLines[k]);
    }

    const localChunk = reconstructSideSegment(
      baseLines,
      clusterStart,
      clusterEnd,
      localPatches.slice(lStartIdx, li)
    );
    const remoteChunk = reconstructSideSegment(
      baseLines,
      clusterStart,
      clusterEnd,
      remotePatches.slice(rStartIdx, ri)
    );

    if (linesEqual(localChunk, remoteChunk)) {
      out.push(...localChunk);
    } else {
      hasConflict = true;
      out.push(`<<<<<<< ${localLabel}`);
      out.push(...localChunk);
      out.push("=======");
      out.push(...remoteChunk);
      out.push(`>>>>>>> ${remoteLabel}`);
    }

    baseCursor = clusterEnd;
  }

  for (let k = baseCursor; k < baseLines.length; k++) {
    out.push(baseLines[k]);
  }

  return {
    mergedText: out.join("\n"),
    hasConflict,
  };
}

function reconstructSideSegment(
  baseLines: string[],
  segStart: number,
  segEnd: number,
  patches: EditPatch[]
): string[] {
  const res: string[] = [];
  let cursor = segStart;
  for (const p of patches) {
    for (let k = cursor; k < p.baseStart; k++) {
      res.push(baseLines[k]);
    }
    res.push(...p.newLines);
    cursor = p.baseEnd;
  }
  for (let k = cursor; k < segEnd; k++) {
    res.push(baseLines[k]);
  }
  return res;
}
