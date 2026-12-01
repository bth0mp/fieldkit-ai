import { useEffect, useState } from 'react';
import { readFreeBytes } from '../services/downloadSpace';

/** Free storage in bytes, read once when the screen opens; null until known or when unreadable. */
export function useFreeBytes(): number | null {
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    readFreeBytes().then(b => { if (alive) setFreeBytes(b); });
    return () => { alive = false; };
  }, []);
  return freeBytes;
}
