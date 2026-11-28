import { useDownloadStore } from '../stores/downloadStore';

/**
 * A finished or cancelled transcription download leaves the Download Manager; a failed one stays as
 * failed with its reason, so the manager offers Retry (removing it made a mid-session failure vanish).
 */
export function settleDownloadRow(modelKey: string, failure: unknown): void {
  const store = useDownloadStore.getState();
  const entry = store.downloads?.[modelKey];
  if (failure === undefined || !entry) {
    store.remove(modelKey);
    return;
  }
  store.setStatus(entry.downloadId, 'failed', { message: failure instanceof Error ? failure.message : String(failure) });
}

/**
 * Publish a QUEUED row to the canonical download store immediately, before the (possibly slot-limited)
 * native start, the same pattern text and image use. Without it a queued speech download had no entry
 * and the Transcription tab rendered "0%" instead of "Queued". Every card reads this one store.
 */
export function addQueuedDownloadRow(row: { modelId: string; fileName: string; modelKey: string; totalBytes: number }): void {
  useDownloadStore.getState().add({
    modelKey: row.modelKey,
    downloadId: `queued:${row.modelKey}`,
    modelId: `whisper-${row.modelId}`,
    fileName: row.fileName,
    quantization: '',
    modelType: 'stt',
    status: 'pending',
    bytesDownloaded: 0,
    totalBytes: row.totalBytes,
    combinedTotalBytes: row.totalBytes,
    progress: 0,
    createdAt: Date.now(),
  });
}
