/**
 * What a project chat turn takes from the knowledge base (ragService.contextForTurn): disabled documents give
 * nothing, and a failing embedding model never rejects the turn and never reads as "nothing matched".
 *
 * Real stack: ragService -> documentService -> chunking -> embedding service -> retrieval -> ragDatabase on a real
 * sqlite engine. Device leaves only: memfs, and the llama.rn embedding context, which the tests make fail.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';
import { doMockRealSqlite } from '../../harness/sqliteFake';

const KEYWORDS = ['splint'];
const keywordVector = (text: string) => [0.1, ...KEYWORDS.map(k => (text.toLowerCase().includes(k) ? 1 : 0))];

async function boot() {
  const boundary = installNativeBoundary({ fs: true, llama: true });
  doMockRealSqlite();
  boundary.llama!.scriptEmbedding(keywordVector);
  boundary.fs!.seedAsset('models/all-MiniLM-L6-v2-Q8_0.gguf', 'GGUF');
  const { ragService } = require('../../../src/services/rag');
  const { embeddingService } = require('../../../src/services/rag/embedding');
  await (boundary.fs!.module.writeFile as (p: string, c: string) => Promise<void>)('/docs/notes.txt', 'splint a broken arm with a rolled magazine');
  const docId = await ragService.indexDocument({ projectId: 'p1', filePath: '/docs/notes.txt', fileName: 'notes.txt', fileSize: 44 });
  return { boundary, ragService, embeddingService, docId };
}

const NOTHING = { sources: [], noMatch: null };

describe('contextForTurn', () => {
  it('gives nothing for a project whose documents are all switched off', async () => {
    const { ragService, docId } = await boot();
    await ragService.toggleDocument(docId, false);

    await expect(ragService.contextForTurn('p1', 'how do I splint an arm?')).resolves.toEqual({ promptText: '', ...NOTHING });
  });

  it('cites the scored passage when the question matches', async () => {
    const { ragService, docId } = await boot();

    const turn = await ragService.contextForTurn('p1', 'how do I splint an arm?');
    expect(turn.sources).toEqual([{ docId, name: 'notes.txt', pages: [] }]);
    expect(turn.noMatch).toBeNull();
  });

  it('resolves without a miss when the embedding model cannot load', async () => {
    const { boundary, ragService, embeddingService } = await boot();
    await embeddingService.unload();
    boundary.llama!.scriptInitFailure(true);

    const turn = await ragService.contextForTurn('p1', 'what is the capital of France');
    expect(turn).toMatchObject(NOTHING);
    // No unscored excerpt reaches the prompt; the listing and the tool hint do.
    expect(turn.promptText).not.toContain('splint a broken arm');
    expect(turn.promptText).toContain('- notes.txt');
    expect(turn.promptText).toContain('search_knowledge_base');
    // The warm-up's failed load settles on its own and does not reject the turn.
    await new Promise<void>(resolve => setImmediate(resolve));
  });

  it('resolves without a miss when embedding the question fails', async () => {
    const { boundary, ragService } = await boot();
    boundary.llama!.scriptEmbedding(() => { throw new Error('embedding failed'); });

    const turn = await ragService.contextForTurn('p1', 'what is the capital of France');
    expect(turn).toMatchObject(NOTHING);
    expect(turn.promptText).not.toContain('splint a broken arm');
    expect(turn.promptText).toContain('- notes.txt');
  });
});
