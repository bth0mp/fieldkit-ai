/**
 * PDF chunks remember their page. A PDF is indexed page by page, the page lands next to each chunk in the
 * database, and search results and the prompt carry it. A database left by an older version (no page column)
 * gains the column and its old rows read as page null.
 *
 * Real stack: ragService.indexDocument -> documentService -> pdfExtractor -> chunkPages -> ragDatabase on a real
 * sqlite engine -> retrievalService. Device leaves only: the native PDF extractor over a memfs file, the llama.rn
 * embedding context (keyword vectors) and op-sqlite on node:sqlite.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';
import { doMockRealSqlite } from '../../harness/sqliteFake';

const KEYWORDS = ['one', 'two'];
const keywordVector = (text: string) => [0.1, ...KEYWORDS.map(k => (text.toLowerCase().includes(k) ? 1 : 0))];

const OLD_SCHEMA = [
  `CREATE TABLE rag_documents (id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL, name TEXT NOT NULL,
    path TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TABLE rag_chunks (id INTEGER PRIMARY KEY AUTOINCREMENT, content TEXT NOT NULL, doc_id INTEGER NOT NULL,
    position INTEGER NOT NULL, FOREIGN KEY (doc_id) REFERENCES rag_documents(id))`,
  `CREATE TABLE rag_embeddings (id INTEGER PRIMARY KEY AUTOINCREMENT, chunk_rowid INTEGER NOT NULL, doc_id INTEGER NOT NULL,
    embedding BLOB NOT NULL, FOREIGN KEY (chunk_rowid) REFERENCES rag_chunks(id), FOREIGN KEY (doc_id) REFERENCES rag_documents(id))`,
  `INSERT INTO rag_documents (project_id, name, path, size, created_at) VALUES ('p1', 'old.txt', '/docs/old.txt', 10, '2026-01-01')`,
  `INSERT INTO rag_chunks (content, doc_id, position) VALUES ('An old chunk taught before pages were kept.', 1, 0)`,
];

async function boot(initSql?: string[]) {
  const boundary = installNativeBoundary({ fs: true, pdf: true, llama: true });
  doMockRealSqlite({ initSql });
  boundary.llama!.scriptEmbedding(keywordVector);
  boundary.fs!.seedAsset('models/all-MiniLM-L6-v2-Q8_0.gguf', 'GGUF');
  const { ragService } = require('../../../src/services/rag');
  const { ragDatabase } = require('../../../src/services/rag/database');
  const writeFile = boundary.fs!.module.writeFile as (p: string, c: string) => Promise<void>;
  return { ragService, ragDatabase, writeFile };
}

describe('PDF chunks remember their page', () => {
  it('stores the page of each chunk and returns it in search results', async () => {
    const { ragService, ragDatabase, writeFile } = await boot();
    await writeFile('/docs/guide.pdf', 'page one words\fpage two words\f');

    const docId = await ragService.indexDocument({ projectId: 'p1', filePath: '/docs/guide.pdf', fileName: 'guide.pdf', fileSize: 30 });

    expect(ragDatabase.getChunksByDocument(docId).map((c: { page: number | null }) => c.page)).toEqual([1, 2]);

    const found = await ragService.searchProject('p1', 'two');
    expect(found.chunks[0]).toMatchObject({ content: 'page two words', page: 2 });
    // A question that touches both pages gets both back.
    const both = await ragService.searchProject('p1', 'one two');
    expect(both.chunks.map((c: { page: number | null }) => c.page).sort()).toEqual([1, 2]);

    const { retrievalService } = require('../../../src/services/rag/retrieval');
    const prompt = retrievalService.formatForPrompt(both);
    expect(prompt).toContain('[Source: guide.pdf (page 2)]');
    expect(prompt).toContain('[Source: guide.pdf (page 1)]');
    expect(prompt).not.toContain('(part');
  });

  it('keeps a plain text file without pages and labels it as a part', async () => {
    const { ragService, ragDatabase, writeFile } = await boot();
    await writeFile('/docs/notes.txt', 'Notes about the first topic in plain text.\n\nNotes about the second topic in plain text.');

    const docId = await ragService.indexDocument({ projectId: 'p1', filePath: '/docs/notes.txt', fileName: 'notes.txt', fileSize: 90 });

    expect(ragDatabase.getChunksByDocument(docId).every((c: { page: number | null }) => c.page === null)).toBe(true);
    const found = await ragService.searchProject('p1', 'topic');
    const { retrievalService } = require('../../../src/services/rag/retrieval');
    expect(found.chunks[0].page).toBeNull();
    expect(retrievalService.formatForPrompt(found)).toContain('(part 1)');
  });

  it('adds the column to a database made by an older version; its old rows read page null', async () => {
    const { ragService, writeFile } = await boot(OLD_SCHEMA);

    // Search before anything is embedded falls back to the stored chunks, the old row among them.
    const before = await ragService.searchProject('p1', 'old');
    expect(before.chunks).toEqual([expect.objectContaining({ content: 'An old chunk taught before pages were kept.', page: null })]);

    await writeFile('/docs/guide.pdf', 'page one words\fpage two words\f');
    await ragService.indexDocument({ projectId: 'p1', filePath: '/docs/guide.pdf', fileName: 'guide.pdf', fileSize: 30 });
    const after = await ragService.searchProject('p1', 'two');
    expect(after.chunks[0]).toMatchObject({ content: 'page two words', page: 2 });
  });

  it('the search_knowledge_base tool names the page of a PDF chunk', async () => {
    const { ragService, writeFile } = await boot();
    await writeFile('/docs/guide.pdf', 'page one words\fpage two words\f');
    await ragService.indexDocument({ projectId: 'p1', filePath: '/docs/guide.pdf', fileName: 'guide.pdf', fileSize: 30 });

    const { executeToolCall } = require('../../../src/services/tools/handlers');
    const result = await executeToolCall({ id: 'tc1', name: 'search_knowledge_base', arguments: { query: 'two' }, context: { projectId: 'p1' } });

    expect(result.content).toContain('guide.pdf (page 2):');
    expect(result.content).not.toContain('(part');
  });
});
