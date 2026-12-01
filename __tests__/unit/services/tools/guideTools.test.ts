/**
 * open_guide: one page of a downloaded guide, read from the copy on the phone. The guide library store, the
 * knowledge base and the file path are faked at the device boundary; the lookup and bounds are real.
 */
import { useGuideLibraryStore } from '../../../../src/features/guideLibrary/guideLibraryStore';
import type { GuideEntry } from '../../../../src/features/guideLibrary/catalogue';
import { openGuide } from '../../../../src/services/tools/guideTools';
import { toolLinkFor } from '../../../../src/services/tools/toolLinks';
import { offeredToolIdsForTurn } from '../../../../src/services/tools/toolOffering';

const mockChunks = jest.fn();
const mockDocs = jest.fn();
jest.mock('../../../../src/services/rag', () => ({
  ragService: { ensureReady: jest.fn(async () => {}), getDocumentsByProject: (...a: unknown[]) => mockDocs(...a) },
}));
jest.mock('../../../../src/services/rag/database', () => ({
  ragDatabase: { getChunksByDocument: (...a: unknown[]) => mockChunks(...a) },
}));
jest.mock('../../../../src/features/guideLibrary/guideLibraryDisk', () => ({ guidePath: (id: string) => `/guides/${id}.pdf` }));
jest.mock('../../../../src/features/library/libraryProjects', () => ({ libraryProjectIds: () => ['library-first-aid'] }));
jest.mock('../../../../src/services/networkStatus', () => ({ isOffline: () => true }));

const guide = (id: string, title: string, pages = 40): GuideEntry => ({
  id, title, category: 'first-aid', publisher: 'Pub', year: 2020, licence: 'PD', licenceNote: '', url: 'https://x.org/a.pdf',
  bytes: 1, sha256: 'a'.repeat(64), pages, hasText: true,
});
const FIRST_AID = guide('first-aid-manual', 'Wilderness First Aid Manual');
const STOVES = guide('stoves', 'Camp Stoves');

const run = (args: Record<string, unknown>) => openGuide({ name: 'open_guide', arguments: args });

beforeEach(() => {
  useGuideLibraryStore.setState({
    catalogue: { version: 1, updated: '2026-11-30', categories: [{ id: 'first-aid', name: 'First aid' }], guides: [FIRST_AID, STOVES] },
    guides: { 'first-aid-manual': { phase: 'taught' } },
    saved: { 'first-aid-manual': FIRST_AID },
  });
  mockDocs.mockResolvedValue([{ id: 7, path: '/guides/first-aid-manual.pdf' }]);
  mockChunks.mockReturnValue([
    { id: 1, content: 'Page twelve part one.', position: 0, page: 12 },
    { id: 2, content: 'Page thirteen.', position: 1, page: 13 },
    { id: 3, content: 'Page twelve part two.', position: 2, page: 12 },
  ]);
});

describe('open_guide', () => {
  it('returns the page text, found by title words, and ends with the guide and page for the chip', async () => {
    const text = await run({ guide: 'first aid manual', page: 12 });
    expect(text).toBe('Wilderness First Aid Manual, page 12 of 40:\nPage twelve part one.\nPage twelve part two.\nGuide id: first-aid-manual\nPage: 12');
    expect(toolLinkFor('open_guide', text)).toEqual({ kind: 'guide', guideId: 'first-aid-manual', page: 12, label: 'Open Wilderness First Aid Manual, p. 12' });
  });

  it('finds a guide by id and reads page 1 when no page is given', async () => {
    mockChunks.mockReturnValue([{ id: 1, content: 'Cover.', position: 0, page: 1 }]);
    expect(await run({ guide: 'first-aid-manual' })).toMatch(/page 1 of 40:\nCover\./);
  });

  it('bounds the text of a page', async () => {
    mockChunks.mockReturnValue([{ id: 1, content: 'x'.repeat(5000), position: 0, page: 2 }]);
    const text = await run({ guide: 'first-aid-manual', page: 2 });
    expect(text).toContain(`${'x'.repeat(3000)}\n[page cut short]`);
    expect(text).not.toContain('x'.repeat(3001));
  });

  it('says so, with no chip, when the guide is not downloaded', async () => {
    const text = await run({ guide: 'stoves', page: 3 });
    expect(text).toMatch(/"Camp Stoves" is not downloaded/);
    expect(toolLinkFor('open_guide', text)).toBeNull();
  });

  it('says so when no guide matches, and when the page is past the end', async () => {
    expect(await run({ guide: 'submarines' })).toBe('No guide in the guide library matches "submarines".');
    expect(await run({ guide: 'first-aid-manual', page: 41 })).toBe('"Wilderness First Aid Manual" has 40 pages. There is no page 41.');
  });

  it('says a downloaded guide the assistant has not learned cannot be read, and still offers the chip', async () => {
    mockDocs.mockResolvedValue([]);
    const text = await run({ guide: 'first-aid-manual', page: 4 });
    expect(text).toMatch(/cannot be read here until it has been taught/);
    expect(toolLinkFor('open_guide', text)?.label).toBe('Open Wilderness First Aid Manual, p. 4');
  });

  it('says a page with no text has none', async () => {
    expect(await run({ guide: 'first-aid-manual', page: 30 })).toMatch(/page 30 has no readable text/);
  });

  it('rejects a missing guide and a bad page', async () => {
    await expect(run({})).rejects.toThrow(/guide id or title/);
    await expect(run({ guide: 'first-aid-manual', page: 0 })).rejects.toThrow(/whole number/);
  });

  it('is offered only once a guide is on the phone, and works with the phone offline', () => {
    const ask = () => offeredToolIdsForTurn({ enabledToolIds: ['open_guide', 'quick_reference'], conversationId: null, supportsToolApproval: true });
    expect(ask()).toEqual(['open_guide', 'quick_reference']);
    useGuideLibraryStore.setState({ guides: {}, saved: {} });
    expect(ask()).toEqual(['quick_reference']);
  });
});
