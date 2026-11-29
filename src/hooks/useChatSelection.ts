import { useCallback, useMemo, useState } from 'react';
import { BackHandler } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

/**
 * Which chats are ticked while a chat list is in selecting mode. Holds the selection only; deleting goes
 * through `deleteChats`. Like the Gallery, selecting stays on when the last chat is unticked and ends with
 * `clear` (the close button, or the Back button).
 *
 * `shownIds` are the chats the list shows now. `selected` is only the ticked chats among them, so the count and
 * what Delete acts on never include a chat a search has hidden.
 */
export function useChatSelection(shownIds: string[]) {
  const [selecting, setSelecting] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const shownKey = shownIds.join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const selected = useMemo(() => new Set(shownIds.filter((id) => ticked.has(id))), [ticked, shownKey]);

  const start = useCallback((id: string) => {
    setSelecting(true);
    setTicked(new Set([id]));
  }, []);

  const toggle = useCallback((id: string) => {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const all = useCallback((ids: string[]) => setTicked(new Set(ids)), []);

  const clear = useCallback(() => {
    setSelecting(false);
    setTicked(new Set());
  }, []);

  // The phone's Back button ends selecting before it leaves the screen, but only while this screen is the one
  // in view: a tab that stays mounted behind another must not swallow Back.
  useFocusEffect(
    useCallback(() => {
      if (!selecting) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        clear();
        return true;
      });
      return () => sub.remove();
    }, [selecting, clear]),
  );

  return { selecting, selected, start, toggle, all, clear };
}
