import { ragService } from '../../services/rag';
import { guideLibraryService, GUIDE_LIBRARY_DIR } from './guideLibraryService';

export interface DocumentPreviewParams { filePath: string; fileName: string; fileSize: number }

/**
 * Open a document a reply cited. A library guide (matched by its file path) opens in the phone's PDF viewer through
 * the guide library; any other document opens in the document preview, which `preview` is handed the parameters for.
 */
export async function openCitedDocument(docId: number, preview: (params: DocumentPreviewParams) => void): Promise<void> {
  const doc = await ragService.getDocument(docId);
  if (!doc) return;
  const prefix = `${GUIDE_LIBRARY_DIR}/`;
  if (doc.path.startsWith(prefix) && doc.path.endsWith('.pdf')) {
    await guideLibraryService.open(doc.path.slice(prefix.length, -'.pdf'.length));
    return;
  }
  preview({ filePath: doc.path, fileName: doc.name, fileSize: doc.size });
}
