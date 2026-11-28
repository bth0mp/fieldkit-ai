import RNFS from 'react-native-fs';
import { useAppStore, useChatStore } from '../stores';
import { localDreamGeneratorService } from './localDreamGenerator';
import { contextCompactionService } from './contextCompaction';
import logger from '../utils/logger';

/** What every delete-chat dialog says. */
export function deleteChatMessage(title: string): string {
  return `Delete "${title}"? This will also delete the images, voice notes and attachments in this chat.`;
}

const stripFileScheme = (path: string) => path.replace(/^file:\/\//, '');

/** Every file path a chat's messages point at: voice notes and attachments. */
function filePathsOf(messages: { audioPath?: string; attachments?: { uri: string }[] }[]): Set<string> {
  const paths = new Set<string>();
  for (const message of messages) {
    if (message.audioPath) paths.add(stripFileScheme(message.audioPath));
    for (const attachment of message.attachments ?? []) {
      if (attachment.uri) paths.add(stripFileScheme(attachment.uri));
    }
  }
  return paths;
}

/**
 * The files only this chat uses: inside the app's own storage (never a photo in the library) and not
 * referenced by any other chat.
 */
function ownedFiles(conversationId: string): string[] {
  const conversations = useChatStore.getState().conversations;
  const mine = conversations.find((c) => c.id === conversationId);
  if (!mine) return [];
  const shared = new Set<string>();
  conversations.filter((c) => c.id !== conversationId).forEach((c) => filePathsOf(c.messages).forEach((p) => shared.add(p)));
  const root = RNFS.DocumentDirectoryPath;
  return [...filePathsOf(mine.messages)].filter((p) => p.startsWith(`${root}/`) && !shared.has(p));
}

/**
 * The one way to delete a chat, for every screen that offers it: the chat's images leave the gallery and
 * the disk, so do its voice notes and the attachment copies only it uses, its saved summary goes, and the
 * chat itself goes. A file that cannot be deleted (already gone, say) is logged and the rest go on.
 */
export async function deleteChat(conversationId: string): Promise<void> {
  const imageIds = useAppStore.getState().removeImagesByConversationId(conversationId);
  // The chat goes at once; the promise settles when its files are gone.
  const deletions = imageIds.map(async (imageId) => {
    try {
      await localDreamGeneratorService.deleteGeneratedImage(imageId);
    } catch (error) {
      logger.warn(`[chatDeletion] could not delete image ${imageId}`, error);
    }
  });
  const files = ownedFiles(conversationId).map(async (path) => {
    try {
      await RNFS.unlink(path);
    } catch (error) {
      logger.warn(`[chatDeletion] could not delete file ${path}`, error);
    }
  });
  contextCompactionService.clearSummary(conversationId);
  useChatStore.getState().deleteConversation(conversationId);
  await Promise.all([...deletions, ...files]);
}

/**
 * Delete several chats. Each goes on its own, so one that fails never stops the rest; `failed` counts the
 * chats whose deletion rejected. (A file or image that cannot be removed is logged inside `deleteChat` and does
 * not count.)
 */
export async function deleteChats(ids: string[]): Promise<{ failed: number }> {
  const results = await Promise.allSettled(ids.map((id) => deleteChat(id)));
  return { failed: results.filter((r) => r.status === 'rejected').length };
}
