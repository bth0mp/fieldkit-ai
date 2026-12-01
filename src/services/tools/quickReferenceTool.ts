import type { ToolCall } from './types';
import { searchCards } from '../../features/quickReference/search';
import { QUICK_REFERENCE_CARDS } from '../../features/quickReference/cards';

/** The card's rows shown to the model: enough to answer, short enough for a small model's context. */
const MAX_ROWS = 25;
const MAX_CHARS = 3000;

/**
 * quick_reference: the best matching Quick reference card, as compact text. It reads the cards bundled in the
 * app, so it needs no network. The last line names the card so the chat can offer a chip that opens it.
 */
export function quickReference(call: ToolCall): string {
  const { query } = call.arguments;
  if (typeof query !== 'string' || query.trim() === '') throw new Error('Give what to look up, e.g. "FRS channel 5" or "mayday".');
  const found = searchCards(query);
  if (found.length === 0) {
    const titles = QUICK_REFERENCE_CARDS.map(card => card.title).join(', ');
    return `No quick reference card matches "${query.trim()}". The cards are: ${titles}.`;
  }
  // A card with a row that matches the words typed beats one found only by its name or notes.
  const best = found.find(hit => hit.rows.length < hit.card.rows.length) ?? found[0];
  const { card } = best;
  const shown = best.rows.slice(0, MAX_ROWS).map(row => `${row.sign}: ${row.meaning}`);
  if (best.rows.length > MAX_ROWS) shown.push(`(${best.rows.length - MAX_ROWS} more rows on the card)`);
  const others = found.filter(hit => hit !== best).slice(0, 4).map(hit => hit.card.title);
  let text = [card.title, ...shown, ...card.notes.map(note => `Note: ${note}`), `Source: ${card.source}`].join('\n');
  if (text.length > MAX_CHARS) text = `${text.slice(0, MAX_CHARS)}\n[cut short]`;
  if (others.length > 0) text += `\nOther cards that match: ${others.join(', ')}`;
  return `${text}\nCard id: ${card.id}`;
}
