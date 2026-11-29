import { useCallback } from 'react';
import { showAlert, hideAlert, type AlertState } from '../components/CustomAlert';
import { deleteChats } from '../services/chatDeletion';
import logger from '../utils/logger';

const chats = (count: number) => `${count} chat${count === 1 ? '' : 's'}`;

/**
 * Asks before deleting the selected chats, deletes them, and says so when some could not be deleted. `done` runs
 * once they are gone (to leave selecting). `setAlert` is the screen's own alert state.
 */
export function useConfirmDeleteChats(setAlert: (state: AlertState) => void) {
  return useCallback((ids: string[], done: () => void) => {
    if (ids.length === 0) return;
    const run = async () => {
      setAlert(hideAlert());
      const { failed } = await deleteChats(ids);
      done();
      if (failed > 0) {
        setAlert(showAlert('Delete failed', `Couldn't delete ${chats(failed)}. Try again.`, [{ text: 'OK' }]));
      }
    };
    setAlert(showAlert(
      `Delete ${chats(ids.length)}?`,
      "Their messages, images and voice notes are removed. This can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => { run().catch(err => logger.error('[Chats] Bulk delete failed', err)); } },
      ],
    ));
  }, [setAlert]);
}
