import RNFS from 'react-native-fs';
import { viewDocument } from '@react-native-documents/viewer';
import logger from '../../utils/logger';
import { ragService, type RagDocument } from '../../services/rag';
import { ensureCategoryProject, libraryProjectIds } from '../library/libraryProjects';
import { bundledCatalogue, CATALOGUE_URL, parseCatalogue, type Catalogue, type GuideEntry } from './catalogue';
import { offersTeach, ownEntry, stateOf, toDownload, useGuideLibraryStore, type GuidePhase, type GuideState } from './guideLibraryStore';

import {
  deleteFromKnowledgeBase, GUIDE_LIBRARY_DIR, guidePath, reconcileDisk, removeQuietly, saveRecords,
} from './guideLibraryDisk';
import { appLockService } from '../../services/appLockService';
import { isOffline } from '../../services/networkStatus';
import { guardedDownload, stopActiveDownload } from './guardedDownload';
import { headerOf, joinTail, rangeHeaders, replaceFile, resumeOffset, sizeOf } from './resumeFile';

export { GUIDE_LIBRARY_DIR } from './guideLibraryDisk';

const CATALOGUE_FILE = `${GUIDE_LIBRARY_DIR}/catalogue.json`;
const CATALOGUE_PART = 'catalogue.json.part';
/** A fetched catalogue is untrusted and read whole into memory, so anything larger is refused. */
const MAX_CATALOGUE_BYTES = 2 * 1024 * 1024;
const MISMATCH = "This file doesn't match the checked copy";
const FAILED = "Couldn't download this guide. Try again.";
/** Any download that did not finish: no connection, a read timeout, a TLS error, a full disk. */
const DIDNT_FINISH = "The download didn't finish. Check your connection and try again.";
const NO_SPACE = 'Not enough free space for this guide.';
const NO_CONNECTION = 'No connection. Connect to the internet and try again.';
/** The catalogue is fetched on opening the library at most this often. The refresh button always fetches. */
const CATALOGUE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** What a stopped download returns instead of an error: nothing to show, the part stays for next time. */
const STOPPED = 'stopped';
/** Room kept free beyond a guide's own size before its download starts. */
const FREE_SPACE_MARGIN_BYTES = 5 * 1024 * 1024;
const OPEN_FAILED = "Couldn't open this guide.";
const REMOVE_FAILED = "Couldn't remove this guide. Try again.";
const TEACH_FAILED = "Couldn't teach this guide to the assistant. Try again.";
const UNTEACH_FAILED = "Couldn't take this guide out of the assistant's knowledge. Try again.";
const NAME_CLASH = "A document with this name is already in this guide's project. Remove it there first.";
/** What ragService.indexDocument says, for the user, when a file has no text it can index. Shown as is. */
const EXPLAINED_RAG_ERRORS = new Set([
  'This looks like a scanned PDF with no text layer, so there was no text to extract (OCR is not available).',
  'Document produced no indexable content',
]);

/** Taught guides at which the screen warns that answers get slower. Tune after measuring on the phone. */
export const SLOW_SEARCH_TAUGHT_GUIDES = 10;

/** The knowledge-base name of a taught guide, which answers cite. */
const documentName = (entry: GuideEntry) => `${entry.title} (${entry.publisher}).pdf`;

/** The catalogue entry each downloaded file was checked against, by id. */
let downloaded: Record<string, GuideEntry> = {};
/** The catalogue entry each download in flight is checked against, by id. */
let downloading: Record<string, GuideEntry> = {};
let initPromise: Promise<boolean> | null = null;
/** Guides are taught one at a time: each teach waits for the one before it. */
let teachQueue: Promise<void> = Promise.resolve();

const store = useGuideLibraryStore;
const withGuide = (guides: Record<string, GuideState>, id: string, state: GuideState | null) => {
  const next = { ...guides };
  if (state) next[id] = state; else delete next[id];
  return next;
};
const setGuide = (id: string, state: GuideState | null) => store.setState(s => ({ guides: withGuide(s.guides, id, state) }));
const phaseOf = (id: string): GuidePhase => stateOf(store.getState().guides, id)?.phase ?? 'none';

/**
 * Downloaded guides, and guides being downloaded, that `catalogue` does not list, by title. Their saved (or
 * in-flight) entries keep them usable.
 */
function delistedFrom(catalogue: Catalogue): GuideEntry[] {
  const listed = new Set(catalogue.guides.map(g => g.id));
  const known = { ...downloading, ...downloaded };
  return Object.values(known).filter(e => !listed.has(e.id)).sort((a, b) => a.title.localeCompare(b.title));
}
/**
 * Set one guide's state after `downloaded` or `downloading` changed, and in the same update the saved entries and
 * which guides are no longer listed.
 */
const setGuideAndDelisted = (id: string, state: GuideState | null) =>
  store.setState(s => ({ guides: withGuide(s.guides, id, state), saved: downloaded, delisted: delistedFrom(s.catalogue) }));
const isListed = (id: string) => store.getState().catalogue.guides.some(g => g.id === id);

const saveDownloaded = () => saveRecords(downloaded);
const forget = (id: string) => {
  const rest = { ...downloaded };
  delete rest[id];
  downloaded = rest;
};

/**
 * The saved (last fetched) catalogue or the bundled one, whichever was updated later: after an app update the
 * bundled list can be newer than the last fetch. A tie goes to the saved one.
 */
async function loadSavedCatalogue(): Promise<Catalogue> {
  try {
    if (await RNFS.exists(CATALOGUE_FILE)) {
      const parsed = parseCatalogue(JSON.parse(await RNFS.readFile(CATALOGUE_FILE, 'utf8')));
      // `updated` is a validated YYYY-MM-DD date, so the strings compare as dates.
      if (parsed && parsed.updated >= bundledCatalogue.updated) return parsed;
    }
  } catch (error) {
    logger.warn('[GuideLibrary] saved catalogue unreadable, using the bundled one', error);
  }
  return bundledCatalogue;
}

/**
 * Runs until it first succeeds, and nothing writes into the library folder before then (downloads and refreshes
 * wait for it), so reconcileDisk may sweep it. Saved state that cannot be read fails it, deleting nothing.
 */
async function runInit(): Promise<boolean> {
  await RNFS.mkdir(GUIDE_LIBRARY_DIR);
  const catalogue = await loadSavedCatalogue();
  const kept = await reconcileDisk(catalogue.guides);
  downloaded = kept;
  store.setState(s => {
    const guides: Record<string, GuideState> = {};
    for (const id of Object.keys(kept)) guides[id] = { phase: 'downloaded' };
    // A download running now, or a failure for a guide with no file, is newer than the disk. Anything else in
    // the store (such as a download that failed only because an earlier init did) gives way to the disk.
    for (const [id, g] of Object.entries(s.guides)) {
      if (g.phase === 'downloading' || (g.phase === 'none' && !ownEntry(kept, id))) guides[id] = g;
    }
    return { catalogue, guides, saved: kept, delisted: delistedFrom(catalogue) };
  });
  await applyKnowledgeBase();
  return true;
}

/**
 * The library guides' documents in the library projects' knowledge bases, by path. `usable` paths have embeddings, so
 * the assistant can find them; `unusable` documents have none (indexing was cut off, say by the app being killed
 * while embedding), so the assistant cannot use them and nothing ever fills them in.
 */
async function libraryDocuments(): Promise<{ usable: Set<string>; unusable: RagDocument[] }> {
  const usable = new Set<string>();
  const unusable: RagDocument[] = [];
  for (const projectId of libraryProjectIds()) {
    for (const doc of await ragService.getDocumentsByProject(projectId)) {
      if (!doc.path.startsWith(`${GUIDE_LIBRARY_DIR}/`)) continue;
      if (await ragService.hasEmbeddings(doc.id)) usable.add(doc.path); else unusable.push(doc);
    }
  }
  return { usable, unusable };
}

/**
 * Mark each downloaded guide taught or not by whether the knowledge base holds a document with its path that the
 * assistant can use. A document at its path with no embeddings is deleted, so the guide can be taught again.
 */
async function applyKnowledgeBase(): Promise<void> {
  // A teach, un-teach or remove that ends while the knowledge base is read is newer than what was read.
  const before = store.getState().guides;
  let docs: Awaited<ReturnType<typeof libraryDocuments>>;
  try {
    docs = await libraryDocuments();
  } catch (error) {
    logger.warn('[GuideLibrary] knowledge base unreadable, keeping what is shown', error);
    return;
  }
  for (const id of Object.keys(downloaded)) {
    const now = stateOf(store.getState().guides, id);
    if (now !== stateOf(before, id)) continue;
    // A guide waiting to be taught (or still downloading) is settled by that work, not here.
    if (now?.phase !== 'downloaded' && now?.phase !== 'taught') continue;
    const path = guidePath(id);
    if (!docs.usable.has(path) && docs.unusable.some(d => d.path === path) && !(await deleteFromKnowledgeBase(id))) continue;
    const phase: GuidePhase = docs.usable.has(path) ? 'taught' : 'downloaded';
    // The delete above may have waited: only settle a guide nothing else changed meanwhile.
    if (phase !== now.phase && stateOf(store.getState().guides, id) === now) setGuide(id, { phase });
  }
}

/**
 * Load saved state, delete unfinished downloads and forget guides whose file is gone. Resolves false when
 * that failed; nothing that writes files or saved state may run then. A failed init runs again next call.
 */
function init(): Promise<boolean> {
  if (!initPromise) {
    initPromise = runInit().catch(error => {
      logger.error('[GuideLibrary] init failed', error);
      initPromise = null;
      return false;
    });
  }
  return initPromise;
}

/** Re-read which guides are taught: the user may have deleted a document or the project elsewhere. No network. */
async function reconcile(): Promise<void> {
  if (await init()) await applyKnowledgeBase();
}

/** Fetch the catalogue from the repo. Anything that fails to download or validate is ignored. */
async function refresh(): Promise<void> {
  if (store.getState().refreshing) return;
  store.setState({ refreshing: true });
  const part = `${GUIDE_LIBRARY_DIR}/${CATALOGUE_PART}`;
  try {
    if (!(await init())) return;
    const result = await guardedDownload({ fromUrl: CATALOGUE_URL, toFile: part, maxBytes: MAX_CATALOGUE_BYTES });
    if (typeof result === 'string') throw new Error(`catalogue fetch ${result}`);
    if (result.statusCode !== 200) throw new Error(`catalogue fetch returned ${result.statusCode}`);
    if ((await RNFS.stat(part)).size > MAX_CATALOGUE_BYTES) throw new Error('catalogue too big');
    const parsed = parseCatalogue(JSON.parse(await RNFS.readFile(part, 'utf8')));
    if (!parsed) throw new Error('fetched catalogue failed validation');
    // An empty list is valid but would move every downloaded guide to "No longer listed": a mistake, not news.
    if (parsed.guides.length === 0) throw new Error('fetched catalogue lists no guides');
    await replaceFile(part, CATALOGUE_FILE);
    store.setState({ catalogue: parsed, delisted: delistedFrom(parsed) });
  } catch (error) {
    logger.warn('[GuideLibrary] catalogue refresh failed, keeping the current one', error);
  } finally {
    await removeQuietly(part);
    store.setState({ refreshing: false });
  }
}

/**
 * What the library does on opening: fetch the catalogue unless the phone is offline or the saved one was fetched
 * within the last day. The refresh button calls `refresh` and always fetches.
 */
async function refreshIfStale(): Promise<void> {
  if (isOffline() || !(await init())) return;
  try {
    if (await RNFS.exists(CATALOGUE_FILE)) {
      const fetchedAt = new Date((await RNFS.stat(CATALOGUE_FILE)).mtime).getTime();
      if (Date.now() - fetchedAt < CATALOGUE_MAX_AGE_MS && Date.now() >= fetchedAt) return;
    }
  } catch (error) {
    logger.warn('[GuideLibrary] could not tell when the catalogue was fetched, fetching', error);
  }
  await refresh();
}

/** False when the phone has less free space than `bytes` and a margin. If that cannot be told, the download goes ahead. */
async function hasRoomFor(bytes: number): Promise<boolean> {
  try {
    return (await RNFS.getFSInfo()).freeSpace >= bytes + FREE_SPACE_MARGIN_BYTES;
  } catch (error) {
    logger.warn('[GuideLibrary] free space unknown, downloading anyway', error);
    return true;
  }
}

/** True when the user stopped the batch: the download running now gives up and keeps what it has. */
let stopRequested = false;

/**
 * Download to `<id>.pdf.part`, going on from a part left by a download that did not finish when the server honours a
 * Range request. Returns the user-facing error (or STOPPED), or null once the file matches `entry`. A part is left
 * on the phone only after DIDNT_FINISH or STOPPED; the caller deletes it for every other error.
 */
async function fetchChecked(entry: GuideEntry, part: string): Promise<string | null> {
  const tail = `${part}.tail`;
  try {
    const partSize = await sizeOf(part);
    const offset = resumeOffset(partSize, entry.bytes);
    if (partSize > 0 && offset === 0) await removeQuietly(part);
    if (!(await hasRoomFor(entry.bytes - offset))) return NO_SPACE;
    await removeQuietly(tail);
    let status = 0;
    let contentRange: string | undefined;
    const result = await guardedDownload({
      fromUrl: entry.url, toFile: offset > 0 ? tail : part, maxBytes: entry.bytes, headers: rangeHeaders(offset),
      onBegin: (code, headers) => { status = code; contentRange = headerOf(headers, 'content-range'); },
      onProgress: bytesWritten => {
        const done = (status === 206 ? offset : 0) + bytesWritten;
        setGuide(entry.id, { phase: 'downloading', progress: Math.min(1, done / entry.bytes) });
      },
    });
    if (result === 'too-big') return MISMATCH;
    // A resumed answer, even a cut-off one, goes onto the part. The server may also have sent the whole file.
    if (offset > 0 && !(await joinTail({ status, offset, contentRange, part, tail })) && result !== 'failed') return FAILED;
    if (stopRequested) return STOPPED;
    if (result === 'failed') return DIDNT_FINISH;
    // On Android a non-2xx response resolves with its status and writes no file.
    if (result.statusCode !== 200 && !(offset > 0 && result.statusCode === 206)) return FAILED;
    if ((await RNFS.stat(part)).size !== entry.bytes) return MISMATCH;
    if ((await RNFS.hash(part, 'sha256')) !== entry.sha256) return MISMATCH;
    return null;
  } finally {
    await removeQuietly(tail);
  }
}

/**
 * Download a listed guide and keep it only if its size and SHA-256 match the catalogue entry. Resolves with the
 * error shown on the guide's row, or null when it was kept, skipped or stopped.
 */
async function download(id: string): Promise<string | null> {
  if (phaseOf(id) !== 'none') return null;
  const entry = store.getState().catalogue.guides.find(g => g.id === id);
  if (!entry) return null;
  // Kept while in flight, so a refresh that drops the guide shows it as no longer listed instead of hiding it.
  downloading = { ...downloading, [id]: entry };
  setGuide(id, { phase: 'downloading', progress: 0 });
  const part = `${GUIDE_LIBRARY_DIR}/${id}.pdf.part`;
  let error: string | null = FAILED;
  let stopped = false;
  // Without a finished init the saved records are not loaded, and saving now would overwrite them.
  if (await init()) {
    try {
      error = await fetchChecked(entry, part);
      stopped = error === STOPPED;
      if (stopped) error = null;
      else if (!error) {
        await replaceFile(part, guidePath(id));
        downloaded = { ...downloaded, [id]: entry };
        await saveDownloaded();
      }
    } catch (e) {
      logger.error('[GuideLibrary] download failed', id, e);
      error = FAILED;
      // The file may have been moved in before saving failed: without a saved record it must not stay.
      forget(id);
      await removeQuietly(guidePath(id));
    } finally {
      // After a download that did not finish, the part stays so the next try can go on from it.
      if (error && error !== DIDNT_FINISH) await removeQuietly(part);
    }
  }
  // By now `downloaded` holds the guide only if it was kept. A refresh while downloading may have dropped it from
  // the catalogue: kept, it stays no longer listed; failed, it is on neither list and its row goes.
  const stillDownloading = { ...downloading };
  delete stillDownloading[id];
  downloading = stillDownloading;
  setGuideAndDelisted(id, error || stopped ? { phase: 'none', error: error ?? undefined } : { phase: 'downloaded' });
  return error;
}

/**
 * Download every listed guide not on the phone, one after another, so each free-space check sees the guides before
 * it and the slow government hosts get one request at a time. A guide that fails for another reason keeps its error
 * and the rest go on. With no connection, or after the first download that could not finish, the batch ends with a
 * note saying so. `stopBatch` ends it too.
 */
async function downloadAll(): Promise<void> {
  if (store.getState().downloadingAll) return;
  if (isOffline()) {
    store.setState({ batchNote: NO_CONNECTION });
    return;
  }
  const wanted = new Set(toDownload(store.getState()).map(g => g.id));
  stopRequested = false;
  store.setState({ downloadingAll: true, batch: { total: wanted.size, done: 0 }, batchNote: null });
  let kept = 0;
  let note: string | null = null;
  try {
    for (const { id } of store.getState().catalogue.guides) {
      if (stopRequested) break;
      const error = await download(id);
      if (!wanted.has(id)) continue;
      if (!error && phaseOf(id) !== 'none') kept += 1;
      store.setState(s => (s.batch ? { batch: { ...s.batch, done: s.batch.done + 1 } } : s));
      if (error === DIDNT_FINISH || (error && isOffline())) {
        note = `No connection. ${kept} of ${wanted.size} downloaded.`;
        break;
      }
    }
    if (stopRequested) note = `Stopped. ${kept} of ${wanted.size} downloaded.`;
  } finally {
    stopRequested = false;
    store.setState({ downloadingAll: false, batch: null, batchNote: note });
  }
}

/** End "Download all": the guide downloading now stops (its part is kept) and no further guide starts. */
function stopBatch(): void {
  if (!store.getState().downloadingAll) return;
  stopRequested = true;
  stopActiveDownload();
}

/** Open a downloaded guide in the phone's PDF viewer. Resolves with the error shown on its row, or null. */
async function open(id: string): Promise<string | null> {
  const phase = phaseOf(id);
  if (phase === 'none' || phase === 'downloading') return null;
  let error: string | undefined;
  try {
    appLockService.openingSystemScreen();
    await viewDocument({ uri: `file://${guidePath(id)}`, mimeType: 'application/pdf', grantPermissions: 'read' });
  } catch (e) {
    logger.warn('[GuideLibrary] could not open', id, e);
    error = OPEN_FAILED;
  }
  // The guide may have been removed while the viewer was open.
  const now = stateOf(store.getState().guides, id);
  if (now && now.phase !== 'none' && now.error !== error) setGuide(id, { phase: now.phase, error });
  return error ?? null;
}

async function teachNow(id: string, entry: GuideEntry): Promise<void> {
  // The guide may have been removed while it waited its turn.
  if (phaseOf(id) !== 'teaching') return;
  store.setState({ learning: id });
  try {
    const projectId = await ensureCategoryProject(entry.category);
    await ragService.indexDocument({
      projectId, filePath: guidePath(id), fileName: documentName(entry), fileSize: entry.bytes, bundled: true,
    });
    store.setState(s => ({ guides: withGuide(s.guides, id, { phase: 'taught' }), learning: null }));
  } catch (e) {
    logger.warn('[GuideLibrary] teach failed', id, e);
    const error = await teachFailure(id, e);
    store.setState(s => ({ guides: withGuide(s.guides, id, error ? { phase: 'downloaded', error } : { phase: 'taught' }), learning: null }));
  }
}

/**
 * The words for the user when indexing a guide threw, or null when the guide is in fact taught. Only messages
 * written for the user reach the row; anything else is the fixed failure text (the raw error is logged).
 */
async function teachFailure(id: string, e: unknown): Promise<string | null> {
  const message = e instanceof Error ? e.message : '';
  if (EXPLAINED_RAG_ERRORS.has(message)) return message;
  if (!message.endsWith('is already in the knowledge base')) return TEACH_FAILED;
  // indexDocument refuses a clash on path or on name: only this guide's own path, searchable, means it is taught.
  try {
    const { usable, unusable } = await libraryDocuments();
    if (usable.has(guidePath(id))) return null;
    return unusable.some(d => d.path === guidePath(id)) ? TEACH_FAILED : NAME_CLASH;
  } catch (error) {
    logger.warn('[GuideLibrary] knowledge base unreadable after a teach', id, error);
    return TEACH_FAILED;
  }
}

/**
 * Index a downloaded guide into its category project's knowledge base, after any guide already being taught. A guide
 * the catalogue no longer lists is not taught anew (one already taught stays taught until switched off).
 */
function teach(id: string): Promise<void> {
  const entry = ownEntry(downloaded, id);
  const state = stateOf(store.getState().guides, id);
  if (state?.phase !== 'downloaded' || !entry || !offersTeach(entry, state, isListed(id))) return Promise.resolve();
  setGuide(id, { phase: 'teaching' });
  // teachNow never rejects, so one failure cannot stop the guides queued after it.
  teachQueue = teachQueue.then(() => teachNow(id, entry));
  return teachQueue;
}

/** Take a taught guide out of the knowledge base. The file stays. */
async function unteach(id: string): Promise<void> {
  if (phaseOf(id) !== 'taught') return;
  const ok = await deleteFromKnowledgeBase(id);
  // A remove may have run meanwhile: a guide whose file is gone must not come back as downloaded.
  if (phaseOf(id) !== 'taught' || !ownEntry(downloaded, id)) return;
  setGuide(id, ok ? { phase: 'downloaded' } : { phase: 'taught', error: UNTEACH_FAILED });
}

/**
 * Delete a downloaded guide's file and forget it. Its knowledge-base documents go first, whatever the row shows:
 * a guide shown as downloaded may still be taught if the knowledge base could not be read at the last reconcile.
 */
async function remove(id: string): Promise<void> {
  const phase = phaseOf(id);
  if (phase !== 'downloaded' && phase !== 'taught') return;
  if (!(await deleteFromKnowledgeBase(id))) {
    setGuide(id, { phase, error: REMOVE_FAILED });
    return;
  }
  try {
    await RNFS.unlink(guidePath(id));
  } catch (error) {
    // A file that is already gone is what removing wanted.
    if (await RNFS.exists(guidePath(id)).catch(() => true)) {
      logger.error('[GuideLibrary] remove failed', id, error);
      // It is out of the knowledge base by now, so it shows as downloaded.
      setGuide(id, { phase: 'downloaded', error: REMOVE_FAILED });
      return;
    }
  }
  forget(id);
  // If saving fails, the next init drops the entry anyway because its file is gone.
  await saveDownloaded().catch(error => logger.warn('[GuideLibrary] could not save state', error));
  setGuideAndDelisted(id, null);
}

/** Owns the guide library: the catalogue, each guide's file on disk and its state in the store. */
export const guideLibraryService = { init, reconcile, refresh, refreshIfStale, download, downloadAll, stopBatch, open, remove, teach, unteach };
