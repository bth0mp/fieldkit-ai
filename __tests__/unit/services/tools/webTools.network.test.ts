/** read_url redirect handling and the offline behaviour of the web tools. The device boundary (fetch, NetInfo) is faked. */
import { executeToolCall } from '../../../../src/services/tools/handlers';
import { offeredToolIdsForTurn } from '../../../../src/services/tools/toolOffering';
import { netInfoFake } from '../../../harness/netInfoFake';

jest.mock('../../../../src/utils/logger', () => ({
  info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(), log: jest.fn(),
}));

const originalFetch = (globalThis as any).fetch;
afterEach(() => { (globalThis as any).fetch = originalFetch; netInfoFake.setConnected(true); });

const page = (body: string) => ({ ok: true, status: 200, text: async () => body });
const redirect = (to: string, status = 302) => ({ ok: false, status, headers: { get: () => to }, text: async () => '' });
const read = (url: string) => executeToolCall({ id: 'c', name: 'read_url', arguments: { url } });

describe('read_url redirects', () => {
  it('asks fetch not to follow redirects itself', async () => {
    const f = jest.fn().mockResolvedValue(page('<p>hello there</p>'));
    (globalThis as any).fetch = f;
    await read('https://example.com/');
    expect(f.mock.calls[0][1].redirect).toBe('manual');
  });

  it('follows a public redirect', async () => {
    const f = jest.fn().mockResolvedValueOnce(redirect('/next')).mockResolvedValueOnce(page('<p>landed ok</p>'));
    (globalThis as any).fetch = f;
    const r = await read('https://example.com/start');
    expect(r.content).toContain('landed ok');
    expect(f.mock.calls[1][0]).toBe('https://example.com/next');
  });

  it('refuses a public URL that redirects to a private address', async () => {
    const f = jest.fn().mockResolvedValueOnce(redirect('http://192.168.1.1/admin'));
    (globalThis as any).fetch = f;
    const r = await read('https://example.com/start');
    expect(r.error).toContain('Blocked');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('refuses when the response says it ended on a private address', async () => {
    (globalThis as any).fetch = jest.fn().mockResolvedValue({ ...page('<p>secret</p>'), url: 'http://10.0.0.1/' });
    const r = await read('https://example.com/start');
    expect(r.error).toContain('Blocked');
    expect(r.content).toBe('');
  });

  it('stops after 5 redirects', async () => {
    const f = jest.fn().mockResolvedValue(redirect('https://example.com/again'));
    (globalThis as any).fetch = f;
    const r = await read('https://example.com/start');
    expect(r.error).toContain('Too many redirects');
    expect(f).toHaveBeenCalledTimes(6);
  });

  it.each(['http://[::1]/', 'http://user@127.0.0.1/', 'http://2130706433/'])('never fetches %s', async (url) => {
    const f = jest.fn();
    (globalThis as any).fetch = f;
    const r = await read(url);
    expect(r.error).toContain('Blocked');
    expect(f).not.toHaveBeenCalled();
  });
});

describe('web tools offline', () => {
  it('does not offer web_search or read_url to the model, and keeps the other tools', () => {
    const input = { enabledToolIds: ['web_search', 'read_url', 'calculator'], conversationId: null, supportsToolApproval: true };
    expect(offeredToolIdsForTurn(input)).toEqual(['web_search', 'read_url', 'calculator']);
    netInfoFake.setConnected(false);
    expect(offeredToolIdsForTurn(input)).toEqual(['calculator']);
    netInfoFake.setConnected(true);
    expect(offeredToolIdsForTurn(input)).toContain('web_search');
  });

  it('answers a stray web call at once, without touching the network', async () => {
    netInfoFake.setConnected(false);
    const f = jest.fn();
    (globalThis as any).fetch = f;
    const search = await executeToolCall({ id: 'a', name: 'web_search', arguments: { query: 'weather' } });
    const url = await read('https://example.com/');
    for (const r of [search, url]) {
      expect(r.error).toBeUndefined();
      expect(r.content).toMatch(/no internet connection/i);
    }
    expect(f).not.toHaveBeenCalled();
  });
});
