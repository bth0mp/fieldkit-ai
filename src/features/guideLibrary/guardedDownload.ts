import RNFS from 'react-native-fs';

/** Government hosts are slow to answer and to send: the library's 5 s and 15 s defaults cut them off. */
const CONNECTION_TIMEOUT_MS = 30000;
const READ_TIMEOUT_MS = 60000;
/** At most two progress events a second, even from a server that sends no length (one event per 8 KB read). */
const PROGRESS_INTERVAL_MS = 500;

type GuardedResult = { statusCode: number } | 'too-big' | 'failed';
interface GuardedDownload {
  fromUrl: string; toFile: string; maxBytes: number; onProgress?: (bytesWritten: number) => void;
  headers?: Record<string, string>; onBegin?: (statusCode: number, headers: Record<string, string>) => void;
}
/** The job running now, so a stop can cancel it. */
let activeJobId: number | null = null;

/** Cancel the download running now, if any. */
export function stopActiveDownload(): void {
  if (activeJobId !== null) RNFS.stopDownload(activeJobId);
}

/**
 * Download `fromUrl` to `toFile`, stopping as soon as the server declares (begin) or sends (progress) more
 * than `maxBytes`. Callbacks that arrive after the job settled are ignored.
 */
export async function guardedDownload({ fromUrl, toFile, maxBytes, onProgress, headers, onBegin }: GuardedDownload): Promise<GuardedResult> {
  let jobId: number | undefined;
  let tooBig = false;
  let settled = false;
  const stop = () => {
    tooBig = true;
    if (jobId !== undefined) RNFS.stopDownload(jobId);
  };
  const job = RNFS.downloadFile({
    fromUrl,
    toFile,
    headers,
    connectionTimeout: CONNECTION_TIMEOUT_MS,
    readTimeout: READ_TIMEOUT_MS,
    progressInterval: PROGRESS_INTERVAL_MS,
    progressDivider: 5,
    begin: ({ contentLength, statusCode, headers: received }) => {
      if (settled) return;
      onBegin?.(statusCode, received);
      if (!tooBig && contentLength > maxBytes) stop();
    },
    progress: ({ bytesWritten, contentLength }) => {
      if (settled || tooBig) return;
      if (contentLength > maxBytes || bytesWritten > maxBytes) stop();
      else onProgress?.(bytesWritten);
    },
  });
  jobId = job.jobId;
  activeJobId = jobId;
  // A callback that ran before the job id was known could not stop the job itself.
  if (tooBig) RNFS.stopDownload(jobId);
  try {
    const { statusCode } = await job.promise;
    return tooBig ? 'too-big' : { statusCode };
  } catch {
    return tooBig ? 'too-big' : 'failed';
  } finally {
    settled = true;
    if (activeJobId === jobId) activeJobId = null;
  }
}

