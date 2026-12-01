/** The icon and one-line label of a tool-result row in the chat. */

export function getToolIcon(toolName?: string): string {
  switch (toolName) {
    case 'web_search': return 'globe';
    case 'calculator': return 'hash';
    case 'get_current_datetime': return 'clock';
    case 'get_device_info': return 'smartphone';
    case 'draft_email': return 'mail';
    case 'read_calendar_events': return 'calendar';
    case 'create_calendar_event': return 'calendar';
    case 'convert_units': return 'repeat';
    case 'convert_coordinates': return 'map-pin';
    case 'sun_times': return 'sun';
    case 'distance_bearing': return 'compass';
    case 'date_math': return 'calendar';
    case 'phonetic_morse': return 'radio';
    case 'quick_reference': return 'grid';
    case 'open_guide': return 'file-text';
    default: return 'tool';
  }
}

/** Tools whose answer is one short line: the row shows the answer itself, or these words if it came back empty. */
// A Map, not a plain object: the model picks the tool name, and "constructor" or "__proto__" must not find anything.
const ANSWER_IS_THE_LABEL = new Map([
  ['calculator', 'Calculated'],
  ['convert_units', 'Converted'],
  ['convert_coordinates', 'Grid reference'],
  ['sun_times', 'Sun times'],
  ['distance_bearing', 'Distance and bearing'],
  ['date_math', 'Date worked out'],
  ['phonetic_morse', 'Spelled out'],
]);

export function getToolLabel(toolName?: string, content?: string): string {
  const whenEmpty = toolName ? ANSWER_IS_THE_LABEL.get(toolName) : undefined;
  // An answer of several lines (both readings of a grid reference, a spelling and its Morse) is labelled by
  // its first; the row opens to show the rest.
  if (whenEmpty) return content?.split('\n')[0] || whenEmpty;
  switch (toolName) {
    case 'web_search': {
      const queryMatch = content ? /^No results found for "([^"]+)"/.exec(content) : null;
      if (queryMatch) return `Searched: "${queryMatch[1]}" (no results)`;
      return 'Web search result';
    }
    case 'get_current_datetime': return 'Retrieved date/time';
    case 'get_device_info': return 'Retrieved device info';
    case 'draft_email': return 'Email draft';
    case 'read_calendar_events': return 'Calendar';
    case 'create_calendar_event': return 'New event';
    case 'quick_reference': return content?.split('\n')[0] || 'Quick reference';
    case 'open_guide': return content?.split('\n')[0] || 'Guide page';
    default: return toolName || 'Tool result';
  }
}
