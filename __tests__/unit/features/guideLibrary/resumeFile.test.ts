/**
 * Resuming a guide download: where it picks up, the Range request, and what is done with the answer (a 206 is
 * appended to the part, a 200 replaces it, anything else is refused).
 */
import type { GuideEntry } from '../../../../src/features/guideLibrary/catalogue';
import { headerOf, joinTail, keepsPart, MAX_PART_AGE_MS, rangeHeaders, resumeOffset } from '../../../../src/features/guideLibrary/resumeFile';

// A phone's files as strings, behind the react-native-fs calls resumeFile makes. Base64 is real.
const mockFiles = new Map<string, string>();
jest.mock('react-native-fs', () => ({
  __esModule: true,
  default: {
    exists: async (p: string) => mockFiles.has(p),
    stat: async (p: string) => ({ size: Buffer.byteLength(mockFiles.get(p) ?? '') }),
    unlink: async (p: string) => { mockFiles.delete(p); },
    moveFile: async (from: string, to: string) => { mockFiles.set(to, mockFiles.get(from) ?? ''); mockFiles.delete(from); },
    read: async (p: string, length: number, position: number) =>
      Buffer.from(mockFiles.get(p) ?? '').subarray(position, position + length).toString('base64'),
    appendFile: async (p: string, data: string) => {
      mockFiles.set(p, (mockFiles.get(p) ?? '') + Buffer.from(data, 'base64').toString());
    },
  },
}));

beforeEach(() => { mockFiles.clear(); });

describe('resumeOffset', () => {
  it('goes on from the part when it is shorter than the file', () => {
    expect(resumeOffset(100, 1000)).toBe(100);
  });
  it('starts over when there is no part, or it is as long as the file or longer', () => {
    expect(resumeOffset(0, 1000)).toBe(0);
    expect(resumeOffset(1000, 1000)).toBe(0);
    expect(resumeOffset(1500, 1000)).toBe(0);
  });
});

describe('rangeHeaders', () => {
  it('asks for the file from the offset on, and asks for nothing special from zero', () => {
    expect(rangeHeaders(4096)).toEqual({ Range: 'bytes=4096-' });
    expect(rangeHeaders(0)).toBeUndefined();
  });
});

describe('headerOf', () => {
  it('finds a header whatever its case', () => {
    expect(headerOf({ 'Content-Range': 'bytes 5-9/10' }, 'content-range')).toBe('bytes 5-9/10');
    expect(headerOf({}, 'content-range')).toBeUndefined();
  });
});

describe('joinTail', () => {
  const part = '/docs/g.pdf.part';
  const tail = '/docs/g.pdf.part.tail';

  it('appends a 206 that starts where the part ends', async () => {
    mockFiles.set(part, 'hello ');
    mockFiles.set(tail, 'world');
    expect(await joinTail({ status: 206, offset: 6, contentRange: 'bytes 6-10/11', part, tail })).toBe(true);
    expect(mockFiles.get(part)).toBe('hello world');
  });

  it('appends a file larger than one chunk in order', async () => {
    const head = 'a'.repeat(100);
    const rest = 'b'.repeat(1_700_000);
    mockFiles.set(part, head);
    mockFiles.set(tail, rest);
    expect(await joinTail({ status: 206, offset: 100, part, tail })).toBe(true);
    expect(mockFiles.get(part)).toBe(head + rest);
  });

  it('replaces the part with a 200, because the server sent the whole file again', async () => {
    mockFiles.set(part, 'hello ');
    mockFiles.set(tail, 'hello world');
    expect(await joinTail({ status: 200, offset: 6, part, tail })).toBe(true);
    expect(mockFiles.get(part)).toBe('hello world');
    expect(mockFiles.has(tail)).toBe(false);
  });

  it('refuses a 206 that starts somewhere else, and leaves the part alone', async () => {
    mockFiles.set(part, 'hello ');
    mockFiles.set(tail, 'xyz');
    expect(await joinTail({ status: 206, offset: 6, contentRange: 'bytes 0-2/11', part, tail })).toBe(false);
    expect(mockFiles.get(part)).toBe('hello ');
  });

  it('refuses any other status and a missing answer', async () => {
    mockFiles.set(part, 'hello ');
    mockFiles.set(tail, 'oops');
    expect(await joinTail({ status: 416, offset: 6, part, tail })).toBe(false);
    mockFiles.delete(tail);
    expect(await joinTail({ status: 206, offset: 6, part, tail })).toBe(false);
    expect(mockFiles.get(part)).toBe('hello ');
  });
});

describe('keepsPart (which unfinished downloads survive a restart)', () => {
  const NOW = Date.UTC(2026, 10, 30);
  const entry = { bytes: 1000 } as GuideEntry;
  const fresh = { size: 400, mtime: new Date(NOW - 60_000) };

  it('keeps a fresh, shorter part of a listed guide that is not on the phone', () => {
    expect(keepsPart(fresh, { entry, onPhone: false, now: NOW })).toBe(true);
  });
  it('deletes the part of a guide the catalogue no longer lists', () => {
    expect(keepsPart(fresh, { entry: undefined, onPhone: false, now: NOW })).toBe(false);
  });
  it('deletes the part of a guide already on the phone', () => {
    expect(keepsPart(fresh, { entry, onPhone: true, now: NOW })).toBe(false);
  });
  it('deletes a part older than a week, and keeps one just inside it', () => {
    expect(keepsPart({ size: 400, mtime: new Date(NOW - MAX_PART_AGE_MS - 1) }, { entry, onPhone: false, now: NOW })).toBe(false);
    expect(keepsPart({ size: 400, mtime: new Date(NOW - MAX_PART_AGE_MS) }, { entry, onPhone: false, now: NOW })).toBe(true);
  });
  it('deletes a part with no known age, an empty one, and one as long as the file or longer', () => {
    expect(keepsPart({ size: 400 }, { entry, onPhone: false, now: NOW })).toBe(false);
    expect(keepsPart({ size: 0, mtime: fresh.mtime }, { entry, onPhone: false, now: NOW })).toBe(false);
    expect(keepsPart({ size: 1000, mtime: fresh.mtime }, { entry, onPhone: false, now: NOW })).toBe(false);
    expect(keepsPart({ size: 1001, mtime: fresh.mtime }, { entry, onPhone: false, now: NOW })).toBe(false);
  });
});
