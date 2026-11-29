import type { Conversation } from '../../types';
import type { GuideEntry } from '../guideLibrary/catalogue';
import type { Checklist } from '../checklists/checklistStore';
import { BUNDLED_GUIDES } from '../fieldGuides/fieldGuides';
import { QUICK_REFERENCE_CARDS } from '../quickReference/cards';

export type HomeHit =
  | { kind: 'chat' | 'guide' | 'checklist' | 'reference'; id: string; title: string }
  | { kind: 'bundledGuide'; asset: string; title: string };

const MAX_HITS = 50;

const wordsOf = (typed: string): string[] => typed.trim().toLowerCase().split(/\s+/);

/** Whether `text` holds every word, in any case. The one place that rule lives. */
const holdsEvery = (words: string[], text: string): boolean => {
  const lower = text.toLowerCase();
  return words.every(word => lower.includes(word));
};

/** Whether a chat's title, and with `includeMessages` its message text, holds every typed word. */
function chatMatches(words: string[], chat: Conversation, options: { includeMessages?: boolean } = {}): boolean {
  const text = options.includeMessages ? `${chat.title} ${chat.messages.map(m => m.content).join(' ')}` : chat.title;
  return holdsEvery(words, text);
}

/** `found` with the titles that start with the typed text first. */
function startsFirst<T extends HomeHit>(typed: string, found: T[]): T[] {
  const starts = (hit: T) => hit.title.toLowerCase().startsWith(typed);
  return [...found.filter(starts), ...found.filter(hit => !starts(hit))];
}

/** The hits whose title holds every word typed; titles that start with the text come first. */
function matching<T extends HomeHit>(typed: string, hits: T[]): T[] {
  const words = wordsOf(typed);
  return startsFirst(typed, hits.filter(hit => holdsEvery(words, hit.title)));
}

/** The chats whose title or messages hold every word typed, in the order given; blank text keeps them all. */
export function filterChats(typed: string, chats: Conversation[]): Conversation[] {
  if (!typed.trim()) return chats;
  const words = wordsOf(typed);
  return chats.filter(chat => chatMatches(words, chat, { includeMessages: true }));
}

/**
 * What on the phone has a title holding every word typed, in any order: chats, guides on the phone, the guides
 * that come with the app, checklists and Quick reference cards, in that order, at most 50. Titles only.
 */
export function searchHome(
  typed: string,
  sources: { conversations: Conversation[]; guides: GuideEntry[]; checklists: Checklist[] },
): HomeHit[] {
  const text = typed.trim().toLowerCase();
  if (!text) return [];
  const words = wordsOf(text);
  const hits: HomeHit[] = [
    ...startsFirst(text, sources.conversations.filter(c => chatMatches(words, c))
      .map((c): HomeHit => ({ kind: 'chat', id: c.id, title: c.title }))),
    ...matching(text, sources.guides.map((g): HomeHit => ({ kind: 'guide', id: g.id, title: g.title }))),
    ...matching(text, BUNDLED_GUIDES.map((g): HomeHit => ({ kind: 'bundledGuide', asset: g.asset, title: g.name.replace(/\.pdf$/, '') }))),
    ...matching(text, sources.checklists.map((l): HomeHit => ({ kind: 'checklist', id: l.id, title: l.name }))),
    ...matching(text, QUICK_REFERENCE_CARDS.map((c): HomeHit => ({ kind: 'reference', id: c.id, title: c.title }))),
  ];
  return hits.slice(0, MAX_HITS);
}
