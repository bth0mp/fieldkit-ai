export interface LiveWords {
  /** Leading words that the last two realtime texts agree on. */
  settled: string;
  /** The rest: words that may still change. */
  guess: string;
}

const words = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/** Split the newest realtime text into the words that held since the text before it and the new tail. */
export function splitLiveWords(previous: string, current: string): LiveWords {
  const before = words(previous);
  const now = words(current);
  let n = 0;
  while (n < before.length && n < now.length && before[n] === now[n]) n++;
  return { settled: now.slice(0, n).join(' '), guess: now.slice(n).join(' ') };
}

const NO_LIVE_WORDS: LiveWords = { settled: '', guess: '' };

/** Keeps the text before the newest one, so each realtime text can be split against it. */
class LiveWordsTracker {
  private words = NO_LIVE_WORDS;
  private lastText = '';
  private readonly listeners = new Set<(words: LiveWords) => void>();

  get(): LiveWords {
    return this.words;
  }

  subscribe(listener: (words: LiveWords) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** Take the newest cleaned realtime text. Empty text keeps the words already shown. */
  note(text: string): void {
    if (!text) return;
    this.publish(splitLiveWords(this.lastText, text));
    this.lastText = text;
  }

  /** A recording started or ended: the next one never settles against this one. */
  reset(): void {
    this.lastText = '';
    if (this.words !== NO_LIVE_WORDS) this.publish(NO_LIVE_WORDS);
  }

  private publish(next: LiveWords): void {
    this.words = next;
    this.listeners.forEach(listener => listener(next));
  }
}

/** The words of the running dictation, shared by the service that feeds it and the bubble that shows it. */
export const liveWords = new LiveWordsTracker();
