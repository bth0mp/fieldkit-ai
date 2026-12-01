import { hardwareService } from './hardware';
import { formatBytes } from '../utils/formatBytes';

/** Left over after a download so the phone does not run itself out of storage. */
const DOWNLOAD_SPACE_MARGIN_BYTES = 200 * 1024 * 1024;

/** Free bytes on the phone, or null when the system cannot say (never block on that). */
export async function readFreeBytes(): Promise<number | null> {
  try {
    const { freeBytes } = await hardwareService.getStorage();
    return Number.isFinite(freeBytes) ? freeBytes : null;
  } catch {
    return null;
  }
}

/** True when a file of this size, plus the margin, does not fit in the free space. */
function exceedsFreeSpace(needBytes: number, freeBytes: number | null): boolean {
  if (freeBytes === null || needBytes <= 0) return false;
  return needBytes + DOWNLOAD_SPACE_MARGIN_BYTES > freeBytes;
}

/** The short line shown on a file row, e.g. "Needs 2.9 GB, 1.2 GB free"; null when it fits. */
function spaceNote(needBytes: number, freeBytes: number | null): string | null {
  if (!exceedsFreeSpace(needBytes, freeBytes)) return null;
  return `Needs ${formatBytes(needBytes)}, ${formatBytes(freeBytes ?? 0)} free`;
}

/** The message that replaces a download that would not fit; null when it fits. */
export async function notEnoughSpaceMessage(needBytes: number): Promise<string | null> {
  const note = spaceNote(needBytes, await readFreeBytes());
  return note ? `Not enough storage. ${note}. Free up space and try again.` : null;
}

/** The space line for a file row; none once the file is downloaded or on its way. */
export function fileSpaceNote(
  file: { size: number; mmProjFile?: { size: number } },
  alreadyHere: boolean,
  freeBytes: number | null,
): string | undefined {
  if (alreadyHere) return undefined;
  return spaceNote(file.size + (file.mmProjFile?.size ?? 0), freeBytes) ?? undefined;
}
