import type { Conversation } from '../../types';
import type { GuideEntry } from '../guideLibrary/catalogue';
import type { Checklist } from '../checklists/checklistStore';
import { BUNDLED_GUIDES } from '../fieldGuides/fieldGuides';
import { QUICK_REFERENCE_CARDS } from '../quickReference/cards';

export type HomeHit =
  | { kind: 'chat' | 'guide' | 'checklist' | 'reference'; id: string; title: string }
  | { kind: 'bundledGuide'; asset: string; title: string };

const MAX_HITS = 50;

/** The hits whose title (or `moreText`) holds every word typed; titles that start with the text come first. */
function matching<T extends HomeHit>(typed: string, hits: T[], moreText?: (hit: T) => string): T[] {
  const words = typed.split(/\s+/);
  const found = hits.filter(hit => {
    const text = (moreText ? `${hit.title} ${moreText(hit)}` : hit.title).toLowerCase();
    return words.every(word => text.includes(word));
  });
  const starts = (hit: T) => hit.title.toLowerCase().startsWith(typed);
  return [...found.filter(starts), ...found.filter(hit => !starts(hit))];
}

const messageText = (c: Conversation): string => c.messages.map(m => m.content).join(' ');

/** The chats whose title or messages hold every word typed, in the order given; blank text keeps them all. */
export function filterChats(typed: string, chats: Conversation[]): Conversation[] {
  const text = typed.trim().toLowerCase();
  if (!text) return chats;
  const words = text.split(/\s+/);
  return chats.filter(c => {
    const haystack = `${c.title} ${messageText(c)}`.toLowerCase();
    return words.every(word => haystack.includes(word));
  });
}

/**
 * What on the phone has a title holding every word typed, in any order: chats, guides on the phone, the guides
 * that come with the app, checklists and Quick reference cards, in that order, at most 50. Titles only, unless
 * `includeMessages` also searches the text of chats.
 */
export function searchHome(
  typed: string,
  sources: { conversations: Conversation[]; guides: GuideEntry[]; checklists: Checklist[] },
  options: { includeMessages?: boolean } = {},
): HomeHit[] {
  const text = typed.trim().toLowerCase();
  if (!text) return [];
  const chatById = new Map(sources.conversations.map(c => [c.id, c]));
  const chatHits = sources.conversations.map((c): HomeHit => ({ kind: 'chat', id: c.id, title: c.title }));
  const hits: HomeHit[] = [
    ...matching(text, chatHits, hit => (options.includeMessages && 'id' in hit ? messageText(chatById.get(hit.id)!) : '')),
    ...matching(text, sources.guides.map((g): HomeHit => ({ kind: 'guide', id: g.id, title: g.title }))),
    ...matching(text, BUNDLED_GUIDES.map((g): HomeHit => ({ kind: 'bundledGuide', asset: g.asset, title: g.name.replace(/\.pdf$/, '') }))),
    ...matching(text, sources.checklists.map((l): HomeHit => ({ kind: 'checklist', id: l.id, title: l.name }))),
    ...matching(text, QUICK_REFERENCE_CARDS.map((c): HomeHit => ({ kind: 'reference', id: c.id, title: c.title }))),
  ];
  return hits.slice(0, MAX_HITS);
}
