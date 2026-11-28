/**
 * PDFExtractor Unit Tests
 *
 * Tests for the TypeScript wrapper around native PDF extraction modules.
 */

import { NativeModules } from 'react-native';

// Test when native module is NOT available
describe('PDFExtractor (no native module)', () => {
  beforeEach(() => {
    jest.resetModules();
    // Ensure PDFExtractorModule is undefined
    delete NativeModules.PDFExtractorModule;
  });

  it('isAvailable returns false when native module is missing', () => {
    const { pdfExtractor } = require('../../../src/services/pdfExtractor');
    expect(pdfExtractor.isAvailable()).toBe(false);
  });

  it('extractText throws when native module is missing', async () => {
    const { pdfExtractor } = require('../../../src/services/pdfExtractor');
    await expect(
      pdfExtractor.extractText('/path/to/file.pdf')
    ).rejects.toThrow('PDF extraction is not available');
  });
});

// Test when native module IS available
describe('PDFExtractor (with native module)', () => {
  const mockExtractText = jest.fn();

  beforeEach(() => {
    jest.resetModules();
    NativeModules.PDFExtractorModule = {
      extractText: mockExtractText,
    };
    mockExtractText.mockReset();
  });

  afterEach(() => {
    delete NativeModules.PDFExtractorModule;
  });

  it('isAvailable returns true when native module exists', () => {
    const { pdfExtractor } = require('../../../src/services/pdfExtractor');
    expect(pdfExtractor.isAvailable()).toBe(true);
  });

  it('extractText calls native module and returns text', async () => {
    mockExtractText.mockResolvedValue('Page 1 content\n\nPage 2 content');

    const { pdfExtractor } = require('../../../src/services/pdfExtractor');
    const result = await pdfExtractor.extractText('/path/to/file.pdf');

    expect(mockExtractText).toHaveBeenCalledWith('/path/to/file.pdf', 50000);
    expect(result).toBe('Page 1 content\n\nPage 2 content');
  });

  it('extractText propagates native module errors', async () => {
    mockExtractText.mockRejectedValue(new Error('Could not open PDF file'));

    const { pdfExtractor } = require('../../../src/services/pdfExtractor');
    await expect(
      pdfExtractor.extractText('/path/to/corrupt.pdf')
    ).rejects.toThrow('Could not open PDF file');
  });

  it('extractText handles empty PDF', async () => {
    mockExtractText.mockResolvedValue('');

    const { pdfExtractor } = require('../../../src/services/pdfExtractor');
    const result = await pdfExtractor.extractText('/path/to/empty.pdf');

    expect(result).toBe('');
  });

  it('extractText turns the page separator back into a blank line', async () => {
    mockExtractText.mockResolvedValue('Page 1\u000CPage 2\u000C');

    const { pdfExtractor } = require('../../../src/services/pdfExtractor');
    expect(await pdfExtractor.extractText('/path/to/file.pdf')).toBe('Page 1\n\nPage 2\n\n');
  });

  it('extractText returns nothing when every page is empty, as a scan is', async () => {
    mockExtractText.mockResolvedValue('');

    const { pdfExtractor } = require('../../../src/services/pdfExtractor');
    expect(await pdfExtractor.extractText('/path/to/scan.pdf')).toBe('');
  });

  it('extractPages splits on the separator, drops one trailing empty page and keeps empty middle pages', async () => {
    mockExtractText.mockResolvedValue('Page 1\u000C\u000CPage 3\u000C');

    const { pdfExtractor } = require('../../../src/services/pdfExtractor');
    expect(await pdfExtractor.extractPages('/path/to/file.pdf', 1000)).toEqual(['Page 1', '', 'Page 3']);
    expect(mockExtractText).toHaveBeenCalledWith('/path/to/file.pdf', 1000);
  });

  it('extractPages returns no pages for an empty PDF', async () => {
    mockExtractText.mockResolvedValue('');

    const { pdfExtractor } = require('../../../src/services/pdfExtractor');
    expect(await pdfExtractor.extractPages('/path/to/empty.pdf')).toEqual([]);
  });
});
