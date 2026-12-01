/**
 * quick_reference: the best matching Quick reference card as compact text, with the card id the chat uses for
 * its chip. It reads bundled cards only, so nothing here touches the network.
 */
import { quickReference } from '../../../../src/services/tools/quickReferenceTool';
import { toolLinkFor } from '../../../../src/services/tools/toolLinks';

const run = (query: unknown) => quickReference({ name: 'quick_reference', arguments: { query } });

describe('quick_reference', () => {
  it('gives the matching row of the right card, its notes and source, and the card id', () => {
    const text = run('mayday');
    expect(text.split('\n')[0]).toBe('Distress signals');
    expect(text).toMatch(/Mayday: By voice, when life is in danger/);
    expect(text).toMatch(/^Source: /m);
    expect(text.split('\n').pop()).toBe('Card id: distress');
  });

  it('leaves the rows that do not match out of a card found by a row', () => {
    const text = run('pan-pan');
    expect(text).toMatch(/Pan-pan: /);
    expect(text).not.toMatch(/Mayday: /);
  });

  it('names the cards when nothing matches, and gives no card id', () => {
    const text = run('zzzzqq');
    expect(text).toMatch(/^No quick reference card matches "zzzzqq"\. The cards are: Distress signals/);
    expect(text).not.toMatch(/Card id:/);
  });

  it('refuses an empty query', () => {
    expect(() => run('  ')).toThrow(/what to look up/i);
    expect(() => run(undefined)).toThrow();
  });

  it('is turned into an "Open <card title>" chip for the chat', () => {
    expect(toolLinkFor('quick_reference', run('mayday'))).toEqual({ kind: 'card', cardId: 'distress', label: 'Open Distress signals' });
    expect(toolLinkFor('quick_reference', run('zzzzqq'))).toBeNull();
    expect(toolLinkFor('calculator', 'Card id: distress')).toBeNull();
  });

  it('never calls fetch', () => {
    const original = globalThis.fetch;
    const fetchSpy = jest.fn(() => { throw new Error('network'); });
    globalThis.fetch = fetchSpy as never;
    try {
      run('mayday');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = original;
    }
  });
});
