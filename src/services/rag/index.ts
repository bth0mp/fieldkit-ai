import { ragDatabase, type RagSearchResult } from './database';
import { chunkDocument, chunkPages } from './chunking';
import { retrievalService } from './retrieval';
import { embeddingService } from './embedding';
import { documentService } from '../documentService';
import { isLibraryProject } from '../../features/library/libraryProjectId';
import logger from '../../utils/logger';

;
export type { RagDocument, RagSearchResult } from './database';
;
export { chunkDocument } from './chunking';
export { retrievalService } from './retrieval';
;

interface SourceRef { docId: number; name: string; pages: number[] }

/** What a turn took from the project's knowledge base: the prompt text, what it names as sources, and a miss. */
interface TurnContext {
  promptText: string;
  sources: SourceRef[];
  noMatch: 'guides' | 'documents' | null;
}

/** The chunks' documents in the order first seen, each with its pages sorted and without repeats. */
function groupSources(chunks: RagSearchResult[]): SourceRef[] {
  const byDoc = new Map<number, SourceRef>();
  for (const c of chunks) {
    const source = byDoc.get(c.doc_id) ?? { docId: c.doc_id, name: c.name, pages: [] };
    if (c.page != null && !source.pages.includes(c.page)) source.pages.push(c.page);
    byDoc.set(c.doc_id, source);
  }
  return [...byDoc.values()].map(s => ({ ...s, pages: s.pages.sort((a, b) => a - b) }));
}

interface IndexProgress {
  stage: 'extracting' | 'chunking' | 'indexing' | 'embedding' | 'done';
  message: string;
}

interface IndexDocumentParams {
  projectId: string;
  filePath: string;
  fileName: string;
  fileSize: number;
  onProgress?: (progress: IndexProgress) => void;
  /** A file shipped with the app (a field guide): known size, indexed in full, already in app storage. */
  bundled?: boolean;
}

class RagService {
  async ensureReady(): Promise<void> {
    await ragDatabase.ensureReady();
  }

  async indexDocument(params: IndexDocumentParams): Promise<number> {
    const { projectId, filePath, fileName, fileSize, onProgress, bundled } = params;
    await this.ensureReady();

    // Prevent duplicate indexing of the same file
    const existing = ragDatabase.getDocumentsByProject(projectId);
    if (existing.some(d => d.path === filePath || d.name === fileName)) {
      throw new Error(`Document "${fileName}" is already in the knowledge base`);
    }

    onProgress?.({ stage: 'extracting', message: `Extracting text from ${fileName}...` });
    // Extract full document text for RAG — don't truncate based on context window
    const RAG_MAX_CHARS = 500_000;
    // The largest bundled guide (the ship's medical guide) extracts to ~820k characters.
    const BUNDLED_MAX_CHARS = 2_000_000;
    const isPdf = fileName.toLowerCase().endsWith('.pdf');
    const attachment = await documentService.processDocumentFromPath(filePath, fileName, {
      maxChars: bundled ? BUNDLED_MAX_CHARS : RAG_MAX_CHARS,
      bundled,
      ...(isPdf && { pages: true }),
    });
    if (!attachment?.textContent) {
      // A PDF that extracts to zero text is a scanned / image-only PDF (no text layer);
      // there is no on-device OCR, so name that cause instead of a generic failure (B-KB).
      throw new Error(
        isPdf
          ? 'This looks like a scanned PDF with no text layer, so there was no text to extract (OCR is not available).'
          : 'Could not extract text from document',
      );
    }

    onProgress?.({ stage: 'chunking', message: 'Splitting into chunks...' });
    // A PDF arrives page by page, so each chunk can say which page it came from.
    const chunks = attachment.pages ? chunkPages(attachment.pages) : chunkDocument(attachment.textContent);
    if (chunks.length === 0) {
      throw new Error('Document produced no indexable content');
    }

    onProgress?.({ stage: 'indexing', message: 'Indexing chunks...' });
    const docId = ragDatabase.insertDocument({ projectId, name: fileName, path: filePath, size: fileSize });
    const rowIds = ragDatabase.insertChunks(docId, chunks);

    onProgress?.({ stage: 'embedding', message: 'Generating embeddings...' });
    try {
      await embeddingService.load();
      const texts = chunks.map(c => c.content);
      const embeddings = await embeddingService.embedBatch(texts);
      const entries = rowIds.map((rowId, i) => ({
        chunkRowid: rowId,
        docId,
        embedding: embeddings[i],
      }));
      ragDatabase.insertEmbeddingsBatch(entries);
      logger.log(`[RAG] Generated ${embeddings.length} embeddings for ${fileName}`);
    } catch (err) {
      // A document with zero embeddings is invisible to semantic search and never
      // auto-backfilled — a permanent dead entry. Roll back the just-inserted doc + chunks
      // and surface the failure so the KB screen reports it, rather than swallowing it.
      logger.error('[RAG] Embedding generation failed — rolling back index:', err);
      ragDatabase.deleteDocument(docId);
      throw err instanceof Error ? err : new Error('Embedding generation failed');
    }

    onProgress?.({ stage: 'done', message: 'Done' });
    logger.log(`[RAG] Indexed ${fileName}: ${chunks.length} chunks`);
    return docId;
  }

  async backfillEmbeddings(projectId: string): Promise<number> {
    await this.ensureReady();
    const docs = ragDatabase.getDocumentsByProject(projectId);
    let total = 0;

    for (const doc of docs) {
      if (ragDatabase.hasEmbeddingsForDocument(doc.id)) continue;

      const chunks = ragDatabase.getChunksByDocument(doc.id);
      if (chunks.length === 0) continue;

      try {
        await embeddingService.load();
        const texts = chunks.map(c => c.content);
        const embeddings = await embeddingService.embedBatch(texts);
        const entries = chunks.map((chunk, i) => ({
          chunkRowid: chunk.id,
          docId: doc.id,
          embedding: embeddings[i],
        }));
        ragDatabase.insertEmbeddingsBatch(entries);
        total += embeddings.length;
        logger.log(`[RAG] Backfilled ${embeddings.length} embeddings for ${doc.name}`);
      } catch (err) {
        logger.error(`[RAG] Backfill failed for ${doc.name}:`, err);
      }
    }

    return total;
  }

  async deleteDocument(docId: number): Promise<void> {
    await this.ensureReady();
    ragDatabase.deleteDocument(docId);
  }

  async getDocumentsByProject(projectId: string) {
    await this.ensureReady();
    return ragDatabase.getDocumentsByProject(projectId);
  }

  /** True when the document has embeddings, so search can find it. An index cut off mid-way leaves none. */
  async hasEmbeddings(docId: number): Promise<boolean> {
    await this.ensureReady();
    return ragDatabase.hasEmbeddingsForDocument(docId);
  }

  async getDocument(docId: number) {
    await this.ensureReady();
    return ragDatabase.getDocument(docId);
  }

  async moveDocument(docId: number, projectId: string): Promise<void> {
    await this.ensureReady();
    ragDatabase.moveDocument(docId, projectId);
  }

  async toggleDocument(docId: number, enabled: boolean): Promise<void> {
    await this.ensureReady();
    ragDatabase.toggleEnabled(docId, enabled);
  }

  async searchProject(projectId: string, query: string, contextLength?: number) {
    await this.ensureReady();
    if (contextLength) {
      return retrievalService.searchWithBudget({ projectId, query, contextLength });
    }
    return retrievalService.search(projectId, query);
  }

  /**
   * The knowledge-base part of a project chat turn: the document listing, the excerpts that matched the question
   * (or one line saying none did), and what to cite. A miss is reported only when a search by meaning really ran
   * and every passage scored below MIN_RELEVANCE; only passages that were scored and cleared it are injected and cited. No documents, no embeddings yet and a failed search say nothing.
   */
  async contextForTurn(projectId: string, query: string): Promise<TurnContext> {
    const docs = (await this.getDocumentsByProject(projectId)).filter(d => d.enabled);
    if (docs.length === 0) return { promptText: '', sources: [], noMatch: null };
    // Warm up the embedding model in the background (non-blocking).
    if (!embeddingService.isLoaded()) {
      embeddingService.load().catch(err => logger.error('[RAG] Embedding warmup failed', err));
    }
    const docList = docs.map(d => `- ${d.name}`).join('\n');
    let promptText = `\n\nYou have a knowledge base with these documents:\n${docList}`;
    promptText += '\nUse the search_knowledge_base tool to look up specific information from these documents.';
    const result = await this.searchProject(projectId, query);
    // Only scored passages are injected, so every excerpt the model sees is one the reply cites.
    if (result.semantic && result.chunks.length > 0) {
      return { promptText: `${promptText}\n\n${retrievalService.formatForPrompt(result)}`, sources: groupSources(result.chunks), noMatch: null };
    }
    if (!result.missed) return { promptText, sources: [], noMatch: null };
    const noMatch = isLibraryProject(projectId) ? 'guides' : 'documents';
    promptText += `\n\nNo passage in the knowledge base matched this question. If the answer depends on it, say you could not find it in the ${noMatch}.`;
    return { promptText, sources: [], noMatch };
  }

  async deleteProjectDocuments(projectId: string): Promise<void> {
    await this.ensureReady();
    ragDatabase.deleteDocumentsByProject(projectId);
  }
}

export const ragService = new RagService();
