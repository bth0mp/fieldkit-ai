/**
 * PDFExtractor - TypeScript wrapper for native PDF text extraction modules.
 * Uses PDFKit on iOS (built-in) and PDFium on Android (native C++ via JNI).
 */

import { NativeModules } from 'react-native';
import logger from '../utils/logger';

const { PDFExtractorModule } = NativeModules;

/** The native module ends every page with a form feed, so callers can tell where a page stops. */
const PAGE_SEPARATOR = '\u000C';

/** A drawn PDF page: a file:// PNG and its size in pixels. */
export interface PageImage { uri: string; width: number; height: number }

class PDFExtractor {
  /**
   * Check if the native PDF extraction module is available
   */
  isAvailable(): boolean {
    return PDFExtractorModule != null;
  }

  /**
   * Extract text from a PDF file at the given path.
   * Returns up to maxChars characters of text content.
   */
  async extractText(filePath: string, maxChars: number = 50000): Promise<string> {
    const raw = await this.extractRaw(filePath, maxChars);
    // A scan has pages but no text: that reads as empty, not as a run of blank lines.
    if (raw.replaceAll(PAGE_SEPARATOR, '').trim() === '') return '';
    return raw.replaceAll(PAGE_SEPARATOR, '\n\n');
  }

  /**
   * Extract a PDF page by page: one string per page, in order, an empty string for a page with no text.
   * maxChars limits the text across all pages, as it does for extractText.
   */
  async extractPages(filePath: string, maxChars: number = 50000): Promise<string[]> {
    const pages = (await this.extractRaw(filePath, maxChars)).split(PAGE_SEPARATOR);
    // The native side ends every page, the last one too, with the separator: the split leaves one empty tail.
    if (pages[pages.length - 1] === '') pages.pop();
    return pages;
  }

  /** Draw one page (numbered from 1) as a PNG `width` pixels wide. Rejects when the page does not exist. */
  async renderPage(filePath: string, page: number, width: number): Promise<PageImage> {
    if (!this.isAvailable()) throw new Error('PDF pages cannot be shown on this platform');
    return PDFExtractorModule.renderPage(filePath, page, width);
  }

  /** The native text, each page ended by the form feed. */
  private async extractRaw(filePath: string, maxChars: number): Promise<string> {
    if (!this.isAvailable()) {
      throw new Error('PDF extraction is not available on this platform');
    }

    try {
      const __text = await PDFExtractorModule.extractText(filePath, maxChars);
      logger.log(`[WIRE-PDF] ${JSON.stringify({ filePath, maxChars, textLength: __text?.length, sample: (__text ?? '').slice(0, 200) })}`); // [WIRE] native PDF→text extraction shape
      return __text;
    } catch (error: any) {
      // Guard against NullPointerException when bridge promise is rejected after teardown
      if (error?.message?.includes('NullPointerException') || error?.code === 'BRIDGE_DESTROYED') {
        throw new Error('PDF extraction failed: native bridge unavailable');
      }
      throw error;
    }
  }
}

export const pdfExtractor = new PDFExtractor();
