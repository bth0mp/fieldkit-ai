import { useCallback, useEffect, useState } from 'react';
import { BackHandler } from 'react-native';

/**
 * Which chats are ticked while a chat list is in selecting mode. Holds the selection only; deleting goes
 * through `deleteChats`. Like the Gallery, selecting stays on when the last chat is unticked and ends with
 * `clear` (the close button, or the Back button).
 */
export function useChatSelection() {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const start = useCallback((id: string) => {
    setSelecting(true);
    setSelected(new Set([id]));
  }, []);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const all = useCallback((ids: string[]) => setSelected(new Set(ids)), []);

  const clear = useCallback(() => {
    setSelecting(false);
    setSelected(new Set());
  }, []);

  // The phone's Back button ends selecting before it leaves the screen.
  useEffect(() => {
    if (!selecting) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      clear();
      return true;
    });
    return () => sub.remove();
  }, [selecting, clear]);

  return { selecting, selected, start, toggle, all, clear };
}
