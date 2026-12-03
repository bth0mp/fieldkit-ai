import { pdfExtractor, type PageImage } from '../../services/pdfExtractor';
import { guidePath } from './guideLibraryDisk';
import { isOnPhone, stateOf, useGuideLibraryStore } from './guideLibraryStore';

/**
 * Draw one page of a downloaded guide, so a chat chip can show the page it cites. The phone's PDF viewer cannot be
 * told which page to open, so the app draws the page itself and offers the viewer for the whole guide.
 */
export async function renderGuidePage(id: string, page: number, width: number): Promise<PageImage> {
  if (!isOnPhone(stateOf(useGuideLibraryStore.getState().guides, id))) throw new Error('This guide is not on the phone.');
  return pdfExtractor.renderPage(guidePath(id), page, width);
}
