import RNFS from 'react-native-fs';
import type { GuideEntry } from './catalogue';

/** Bytes moved per read when the rest of a download is added to its part file (a multiple of 3 for base64). */
const APPEND_CHUNK_BYTES = 768 * 1024;

/** Size of a file, 0 when it is not there. */
export async function sizeOf(path: string): Promise<number> {
  return (await RNFS.exists(path)) ? (await RNFS.stat(path)).size : 0;
}

/** moveFile fails on iOS when the destination exists, so clear it first. */
export async function replaceFile(from: string, to: string): Promise<void> {
  if (await RNFS.exists(to)) await RNFS.unlink(to);
  await RNFS.moveFile(from, to);
}

/** Where a download picks up: the part's size, or 0 (start over) when there is no part or it is not shorter than the file. */
export const resumeOffset = (partSize: number, totalBytes: number): number =>
  partSize > 0 && partSize < totalBytes ? partSize : 0;

/** The request header that asks a server for the file from `offset` on, or none when starting from zero. */
export const rangeHeaders = (offset: number): Record<string, string> | undefined =>
  offset > 0 ? { Range: `bytes=${offset}-` } : undefined;

/** An unfinished download older than this is not worth going on from: the server's file may have changed. */
export const MAX_PART_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Whether an unfinished download is kept at launch so the next download of the guide can go on from it: the guide is
 * listed and not on the phone, the part is shorter than the file (a whole or longer one cannot be finished by
 * appending), and it is not older than MAX_PART_AGE_MS. An age that cannot be told counts as too old.
 */
export function keepsPart(
  part: { size: number; mtime?: Date | null }, { entry, onPhone, now }: { entry: GuideEntry | undefined; onPhone: boolean; now: number },
): boolean {
  if (!entry || onPhone || part.size <= 0 || part.size >= entry.bytes || !part.mtime) return false;
  const age = now - part.mtime.getTime();
  return Number.isFinite(age) && age <= MAX_PART_AGE_MS;
}

/** A response header by name, whatever its case. */
export function headerOf(headers: Record<string, string> | undefined, name: string): string | undefined {
  const key = Object.keys(headers ?? {}).find(k => k.toLowerCase() === name);
  return key === undefined ? undefined : headers?.[key];
}

/** Add the file `from` to the end of `to`, a chunk at a time. */
async function appendFile(from: string, to: string): Promise<void> {
  const size = await sizeOf(from);
  for (let at = 0; at < size; at += APPEND_CHUNK_BYTES) {
    const chunk = await RNFS.read(from, Math.min(APPEND_CHUNK_BYTES, size - at), at, 'base64');
    await RNFS.appendFile(to, chunk, 'base64');
  }
}

export interface TailJoin {
  /** The status the server answered with. */
  status: number;
  /** Where the part file stopped: the byte the request asked for. */
  offset: number;
  /** The Content-Range header of a 206, when the server sent one. */
  contentRange?: string;
  part: string;
  /** The file the answer was saved to. */
  tail: string;
}

/**
 * Put what a resumed request received into the part file. A 206 that starts where the part ends is appended; a 200
 * means the server ignored the Range header and sent the whole file, which replaces the part (start from zero).
 * Anything else is unusable. Returns whether the part file now holds a start of the guide, so it may be kept.
 */
export async function joinTail({ status, offset, contentRange, part, tail }: TailJoin): Promise<boolean> {
  if (!(await RNFS.exists(tail))) return false;
  if (status === 206) {
    if (offset <= 0 || (contentRange !== undefined && !contentRange.trim().toLowerCase().startsWith(`bytes ${offset}-`))) return false;
    await appendFile(tail, part);
    return true;
  }
  if (status === 200) {
    await replaceFile(tail, part);
    return true;
  }
  return false;
}
