/**
 * The chip a tool result can carry in the chat: quick_reference and open_guide end their result with the id of
 * the card or guide they read, and the chat turns that into a tappable "Open ..." chip.
 */
import { QUICK_REFERENCE_CARDS } from '../../features/quickReference/cards';
import { useGuideLibraryStore, ownEntry } from '../../features/guideLibrary/guideLibraryStore';

export type ToolLink =
  | { kind: 'card'; cardId: string; label: string }
  | { kind: 'guide'; guideId: string; page: number; label: string };

const line = (content: string, name: string) => new RegExp(`^${name}: (.+)$`, 'm').exec(content)?.[1].trim();

export function toolLinkFor(toolName: string | undefined, content: string): ToolLink | null {
  if (toolName === 'quick_reference') {
    const cardId = line(content, 'Card id');
    const card = QUICK_REFERENCE_CARDS.find(c => c.id === cardId);
    return card ? { kind: 'card', cardId: card.id, label: `Open ${card.title}` } : null;
  }
  if (toolName === 'open_guide') {
    const guideId = line(content, 'Guide id');
    const page = Number(line(content, 'Page'));
    if (!guideId || !Number.isInteger(page) || page < 1) return null;
    const { catalogue, saved } = useGuideLibraryStore.getState();
    const entry = ownEntry(saved, guideId) ?? catalogue.guides.find(g => g.id === guideId);
    return entry ? { kind: 'guide', guideId, page, label: `Open ${entry.title}, p. ${page}` } : null;
  }
  return null;
}
