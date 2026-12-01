import type { ToolCall } from './types';
import { ragService } from '../rag';
import { ragDatabase } from '../rag/database';
import { useGuideLibraryStore, isOnPhone, stateOf, ownEntry } from '../../features/guideLibrary/guideLibraryStore';
import { guidePath } from '../../features/guideLibrary/guideLibraryDisk';
import { libraryProjectIds } from '../../features/library/libraryProjects';
import type { GuideEntry } from '../../features/guideLibrary/catalogue';

const MAX_PAGE_CHARS = 3000;

/** The guides this phone could name: the saved entry of a downloaded guide wins over the catalogue's. */
function knownGuides(): GuideEntry[] {
  const { catalogue, saved } = useGuideLibraryStore.getState();
  return catalogue.guides.map(listed => ownEntry(saved, listed.id) ?? listed)
    .concat(Object.values(saved).filter(entry => !catalogue.guides.some(g => g.id === entry.id)));
}

const normal = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** A guide by id, by its whole title, or by words of its title (every word typed must be in it). */
function findGuide(asTyped: string): GuideEntry | undefined {
  const typed = normal(asTyped);
  if (!typed) return undefined;
  const guides = knownGuides();
  const words = typed.split(' ');
  return guides.find(g => g.id === asTyped.trim().toLowerCase())
    ?? guides.find(g => normal(g.title) === typed)
    ?? guides.find(g => words.every(word => normal(g.title).split(' ').includes(word)))
    ?? guides.find(g => normal(g.title).includes(typed));
}

/** The library's own document for a guide, if the assistant has learned it. */
async function guideDocumentId(id: string): Promise<number | null> {
  const path = guidePath(id);
  for (const projectId of libraryProjectIds()) {
    const doc = (await ragService.getDocumentsByProject(projectId)).find(d => d.path === path);
    if (doc) return doc.id;
  }
  return null;
}

function pageNumber(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return 1;
  const n = typeof raw === 'string' ? Number(raw.trim()) : raw;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 ? n : null;
}

/**
 * open_guide: the text of one page of a downloaded guide, read from the copy on this phone. Nothing is
 * fetched. The last lines name the guide and page so the chat can offer a chip that opens the guide.
 */
export async function openGuide(call: ToolCall): Promise<string> {
  const { guide, page: rawPage } = call.arguments;
  if (typeof guide !== 'string' || guide.trim() === '') throw new Error('Give the guide id or title.');
  const entry = findGuide(guide);
  if (!entry) return `No guide in the guide library matches "${guide.trim()}".`;
  if (!isOnPhone(stateOf(useGuideLibraryStore.getState().guides, entry.id))) {
    return `"${entry.title}" is not downloaded on this phone, so it cannot be read. It can be downloaded from the Guide library when there is a connection.`;
  }
  const page = pageNumber(rawPage);
  if (page === null) throw new Error('The page must be a whole number from 1.');
  if (page > entry.pages) return `"${entry.title}" has ${entry.pages} pages. There is no page ${page}.`;
  const marker = `Guide id: ${entry.id}\nPage: ${page}`;
  const docId = await guideDocumentId(entry.id);
  if (docId === null) {
    return `"${entry.title}" is on this phone, but its pages cannot be read here until it has been taught to the assistant in the Guide library.\n${marker}`;
  }
  await ragService.ensureReady();
  const text = ragDatabase.getChunksByDocument(docId)
    .filter(chunk => chunk.page === page)
    .map(chunk => chunk.content.trim())
    .join('\n');
  if (!text) return `"${entry.title}" page ${page} has no readable text. It may be a picture.\n${marker}`;
  const body = text.length > MAX_PAGE_CHARS ? `${text.slice(0, MAX_PAGE_CHARS)}\n[page cut short]` : text;
  return `${entry.title}, page ${page} of ${entry.pages}:\n${body}\n${marker}`;
}
