import { ragDatabase, RagSearchResult } from './database';
import { embeddingService } from './embedding';
import { cosineSimilarity } from './vectorMath';
import logger from '../../utils/logger';

/** Strip HTML-like tags without regex backtracking risk. */
function stripAngleBracketTags(text: string): string {
  let result = '';
  let inTag = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '<') { inTag = true; continue; }
    if (text[i] === '>') { inTag = false; continue; }
    if (!inTag) result += text[i];
  }
  return result;
}

/** Where a chunk sits in its file: the page when it is known, else its part number. */
export function chunkLabel(chunk: RagSearchResult): string {
  return chunk.page == null ? `part ${chunk.position + 1}` : `page ${chunk.page}`;
}

/**
 * A chunk scores at least this against the question (cosine, 0 to 1) to count as a match; passages below it are
 * not injected and not cited.
 */
// Calibrated on the bundled first-aid guide with MiniLM: ten first-aid questions scored 0.589 to 0.797 at best,
// ten unrelated ones 0.287 at most. ponytail: one guide and one model; re-measure when the embedding model changes.
export const MIN_RELEVANCE = 0.4;

interface SearchResult {
  chunks: RagSearchResult[];
  truncated: boolean;
  /** True when the chunks were ranked and scored by meaning; false for the unscored first-chunks fallback. */
  semantic?: boolean;
  /** True when a semantic search ran over embedded chunks and every passage scored below MIN_RELEVANCE. */
  missed?: boolean;
}

interface Searched {
  chunks: RagSearchResult[];
  /** The chunks were ranked by meaning; false for the first-chunks fallback. */
  semantic: boolean;
}

class RetrievalService {
  async search(projectId: string, query: string, topK: number = 5): Promise<SearchResult> {
    const { chunks, semantic } = await this.searchSemantic(projectId, query, topK);
    if (!semantic) return { chunks, truncated: false, semantic: false };
    const relevant = chunks.filter(c => c.score >= MIN_RELEVANCE);
    return { chunks: relevant, truncated: false, semantic: true, missed: relevant.length === 0 };
  }

  private async searchSemantic(projectId: string, query: string, topK: number): Promise<Searched> {
    const fallback = (): Searched => ({ chunks: ragDatabase.getChunksByProject(projectId, topK), semantic: false });
    if (!query.trim()) return { chunks: [], semantic: false };

    const stored = ragDatabase.getEmbeddingsByProject(projectId);
    if (stored.length === 0) {
      // Fallback: return first chunks if no embeddings exist yet
      logger.log('[Retrieval] No embeddings found, returning first chunks as fallback');
      return fallback();
    }

    if (!embeddingService.isLoaded()) {
      try {
        await embeddingService.load();
      } catch (err) {
        logger.error('[Retrieval] Failed to load embedding model, falling back', err);
        return fallback();
      }
    }

    let queryVec: number[];
    try {
      queryVec = await embeddingService.embed(query);
    } catch (err) {
      logger.error('[Retrieval] Failed to embed query, falling back', err);
      return fallback();
    }

    const scored = stored.map(entry => ({
      doc_id: entry.doc_id,
      name: entry.name,
      content: entry.content,
      position: entry.position,
      page: entry.page,
      score: cosineSimilarity(queryVec, entry.embedding),
    }));

    scored.sort((a, b) => b.score - a.score);
    return { chunks: scored.slice(0, topK), semantic: true };
  }

  formatForPrompt(result: SearchResult): string {
    if (result.chunks.length === 0) return '';

    const sections = result.chunks.map((chunk) => {
      // Sanitize content to prevent prompt injection from user-uploaded documents
      const safeName = chunk.name.replaceAll(/[<>]/g, '');
      const safeContent = stripAngleBracketTags(chunk.content);
      return `[Source: ${safeName} (${chunkLabel(chunk)})]\n${safeContent}`;
    });

    return `<knowledge_base>\nThe following excerpts are from the user's project knowledge base. Use them to inform your response when relevant.\n\n${sections.join('\n\n---\n\n')}\n</knowledge_base>`;
  }

  estimateCharBudget(contextLengthTokens: number): number {
    // 25% of context window reserved for RAG; ~4 chars per token → simplifies to contextLength
    return Math.max(0, Math.floor(contextLengthTokens));
  }

  async searchWithBudget(params: { projectId: string; query: string; contextLength: number; topK?: number }): Promise<SearchResult> {
    const result = await this.search(params.projectId, params.query, params.topK ?? 5);
    const budget = this.estimateCharBudget(params.contextLength);

    let totalChars = 0;
    const fittingChunks: RagSearchResult[] = [];
    let truncated = false;

    for (const chunk of result.chunks) {
      totalChars += chunk.content.length;
      if (totalChars > budget) {
        truncated = true;
        break;
      }
      fittingChunks.push(chunk);
    }

    return { chunks: fittingChunks, truncated, semantic: result.semantic, missed: result.missed };
  }
}

export const retrievalService = new RetrievalService();
