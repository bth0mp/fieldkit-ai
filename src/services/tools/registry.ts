import { ToolDefinition } from './types';

export const AVAILABLE_TOOLS: ToolDefinition[] = [
  {
    id: 'web_search',
    name: 'web_search',
    displayName: 'Web Search',
    description: 'Search the live web and return real-time result titles, snippets, and URLs. Use this for any question about current events, prices, weather, news, or anything that requires up-to-date information. When the snippet is insufficient, call read_url on the most relevant result URL to get the full page content.',
    icon: 'globe',
    requiresNetwork: true,
    parameters: {
      query: {
        type: 'string',
        description: 'Search query',
        required: true,
      },
    },
  },
  {
    id: 'calculator',
    name: 'calculator',
    displayName: 'Calculator',
    description: 'Evaluate math expressions',
    icon: 'hash',
    parameters: {
      expression: {
        type: 'string',
        description: 'Math expression',
        required: true,
      },
    },
  },
  {
    id: 'get_current_datetime',
    name: 'get_current_datetime',
    displayName: 'Date & Time',
    description: 'Get current date and time',
    icon: 'clock',
    parameters: {
      timezone: {
        type: 'string',
        description: 'IANA timezone, e.g. America/New_York',
      },
    },
  },
  {
    id: 'get_device_info',
    name: 'get_device_info',
    displayName: 'Device Info',
    description: 'Get device hardware info',
    icon: 'smartphone',
    parameters: {
      info_type: {
        type: 'string',
        description: 'Info type',
        enum: ['battery', 'storage', 'memory', 'all'],
      },
    },
  },
  {
    id: 'search_knowledge_base',
    name: 'search_knowledge_base',
    displayName: 'Knowledge Base',
    description: "Search this project's guides, documents and Kiwix files",
    icon: 'book-open',
    parameters: {
      query: {
        type: 'string',
        description: 'Search query',
        required: true,
      },
    },
  },
  {
    id: 'read_url',
    name: 'read_url',
    displayName: 'URL Reader',
    description: 'Fetch the full live content of any URL. Use this after web_search to read the complete text of a result page, or directly when the user shares a link.',
    icon: 'link',
    requiresNetwork: true,
    parameters: {
      url: {
        type: 'string',
        description: 'Full URL to fetch',
        required: true,
      },
    },
  },
  {
    id: 'draft_email',
    name: 'draft_email',
    displayName: 'Email Draft',
    description: 'Open an email draft in the mail app. The user approves it first, then reviews and sends it from the mail app. Use this when the user asks you to write or send an email.',
    icon: 'mail',
    requiresApproval: true,
    parameters: {
      to: {
        type: 'string',
        description: 'Recipient email addresses, separated by commas',
      },
      subject: {
        type: 'string',
        description: 'Subject line',
        required: true,
      },
      body: {
        type: 'string',
        description: 'Plain-text message body',
        required: true,
      },
    },
  },
  {
    id: 'read_calendar_events',
    name: 'read_calendar_events',
    displayName: 'Calendar',
    description: "Read the events in the user's calendar between two times, at most 31 days apart. Use this when the user asks what is on their calendar or when they are free.",
    icon: 'calendar',
    handlesPrivateData: true,
    requiredModule: 'calendar',
    requiredPermission: 'calendar_read',
    userNote: 'Events are read on this phone and never sent anywhere. Hidden while a remote model is active.',
    parameters: {
      start: {
        type: 'string',
        description: 'Start of the range, ISO 8601 local time, e.g. 2026-11-06T00:00:00',
        required: true,
      },
      end: {
        type: 'string',
        description: 'End of the range, ISO 8601 local time, e.g. 2026-11-07T00:00:00',
        required: true,
      },
    },
  },
  {
    id: 'create_calendar_event',
    name: 'create_calendar_event',
    displayName: 'New Calendar Event',
    description: "Open a new event in the user's calendar app, filled in. The user approves it first, then saves or cancels it in the calendar app. Use this when the user asks you to add, book or schedule something.",
    icon: 'calendar',
    requiresApproval: true,
    requiredModule: 'calendar',
    parameters: {
      title: {
        type: 'string',
        description: 'Event title',
        required: true,
      },
      start: {
        type: 'string',
        description: 'Start, ISO 8601 local time, e.g. 2026-11-06T14:00:00',
        required: true,
      },
      end: {
        type: 'string',
        description: 'End, ISO 8601 local time, e.g. 2026-11-06T14:30:00',
        required: true,
      },
      location: {
        type: 'string',
        description: 'Where the event is',
      },
      notes: {
        type: 'string',
        description: 'Notes for the event',
      },
      all_day: {
        type: 'boolean',
        description: 'True for an all-day event',
      },
    },
  },
  {
    id: 'convert_units',
    name: 'convert_units',
    displayName: 'Unit Converter',
    // The LiteRT tool router reads only the first 100 characters of a description.
    description: 'Convert a value between units: length, mass, volume, temperature, speed, pressure, area, energy. Use this instead of converting in your head, e.g. miles to km, °F to °C, psi to kPa, gallons to litres.',
    icon: 'repeat',
    userNote: 'Try: "convert 26.2 miles to km" or "what is 72 F in Celsius?"',
    parameters: {
      value: {
        type: 'number',
        description: 'The number to convert',
        required: true,
      },
      from: {
        type: 'string',
        description: 'Unit to convert from, e.g. mi, lb, gal, F, psi',
        required: true,
      },
      to: {
        type: 'string',
        description: 'Unit to convert to, e.g. km, kg, L, C, kPa',
        required: true,
      },
    },
  },
  {
    id: 'convert_coordinates',
    name: 'convert_coordinates',
    displayName: 'Grid Reference',
    // The LiteRT tool router reads only the first 100 characters of a description.
    description: 'Convert a map position between latitude/longitude, UTM and MGRS grid references. Pass the position as the user wrote it; the result gives all three forms. Never work a grid reference out yourself.',
    icon: 'map-pin',
    userNote: 'Works out the grid on this phone from a position you type. It does not use your location. Try: "what is the grid reference for 40.6892, -74.0445?"',
    parameters: {
      position: {
        type: 'string',
        description: 'The position as written, e.g. "40.6892, -74.0445", "18T 580736 4504695" or "18TWL8073504695"',
        required: true,
      },
    },
  },
  {
    id: 'sun_times',
    name: 'sun_times',
    displayName: 'Sunrise & Sunset',
    // The LiteRT tool router reads only the first 100 characters of a description.
    description: 'Sunrise, sunset, solar noon, civil twilight, moonrise, moonset and moon phase for a place and a day. Use this for any question about daylight, dark or moonlight instead of guessing. Times are for a level horizon, to about a minute.',
    icon: 'sun',
    userNote: 'Works the times out on this phone from a position you type. It does not use your location. Try: "when is sunset at 51.48, 0.00 on 21 June?"',
    parameters: {
      position: {
        type: 'string',
        description: 'Where: a latitude and longitude such as "51.4778, -0.0015", or a UTM or MGRS grid reference',
        required: true,
      },
      date: {
        type: 'string',
        description: 'The day, as YYYY-MM-DD. Leave out for today.',
      },
      utc_offset: {
        type: 'number',
        description: "Hours ahead of UTC for the times shown, e.g. -5 or 5.5. Leave out to use this phone's time zone.",
      },
    },
  },
  {
    id: 'distance_bearing',
    name: 'distance_bearing',
    displayName: 'Distance & Bearing',
    // The LiteRT tool router reads only the first 100 characters of a description.
    description: 'Distance and compass bearing between two positions, with the bearing back. Use this instead of working out a distance or direction yourself. Bearings are true, not magnetic.',
    icon: 'compass',
    userNote: 'Works out distance and direction on this phone from two positions you type. It does not use your location, and its bearings are true, not magnetic. Try: "how far and which way is 78.22, 15.65 from 78, 15?"',
    parameters: {
      from: {
        type: 'string',
        description: 'The starting position: a latitude and longitude such as "40.6892, -74.0445", or a UTM or MGRS grid reference',
        required: true,
      },
      to: {
        type: 'string',
        description: 'The position to go to, written the same way',
        required: true,
      },
    },
  },
  {
    id: 'date_math',
    name: 'date_math',
    displayName: 'Date Calculator',
    // The LiteRT tool router reads only the first 100 characters of a description.
    description: 'Days between two dates, the date a number of days on or back, and the day of the week. Use this instead of counting days yourself. Give end to count the days from start to end, or add_days to find the date that many days after start (negative for before).',
    icon: 'calendar',
    userNote: 'Try: "we have food for 45 days from today, what date does it run out?" or "how many days until 25 December?"',
    parameters: {
      start: {
        type: 'string',
        description: 'The date to start from, as YYYY-MM-DD. Leave out for today.',
      },
      end: {
        type: 'string',
        description: 'A second date, as YYYY-MM-DD, to count the days to',
      },
      add_days: {
        type: 'number',
        description: 'A whole number of days to add to start; negative to go back; 0 for just the day of the week',
      },
    },
  },
  {
    id: 'phonetic_morse',
    name: 'phonetic_morse',
    displayName: 'Phonetic & Morse',
    // The LiteRT tool router reads only the first 100 characters of a description.
    description: 'Spell text in the NATO phonetic alphabet or Morse code, or read Morse code back into text. Never spell or decode these yourself. Write Morse with a space between letters and / between words.',
    icon: 'radio',
    userNote: 'Try: "spell KD7ABC for the radio" or "what does ... --- ... mean in Morse?"',
    parameters: {
      text: {
        type: 'string',
        description: 'The text to spell, e.g. "KD7ABC", or the Morse code to read, e.g. "... --- ..."',
        required: true,
      },
      to: {
        type: 'string',
        description: 'Which spelling to give. Leave out for both.',
        enum: ['phonetic', 'morse'],
      },
    },
  },
  {
    id: 'quick_reference',
    name: 'quick_reference',
    displayName: 'Quick Reference',
    // The LiteRT tool router reads only the first 100 characters of a description.
    description: 'Look up a signal, code or scale on the Quick reference cards (distress signals, radio channels, Morse). Use this instead of recalling it. Example: "FRS channel 5".',
    icon: 'grid',
    userNote: 'Reads the cards built into this app, so it works with no connection. The chat shows a button that opens the card. Try: "what is the Pan-pan call?"',
    parameters: {
      query: {
        type: 'string',
        description: 'What to look up, e.g. "FRS channel 5" or "mayday"',
        required: true,
      },
    },
  },
  {
    id: 'open_guide',
    name: 'open_guide',
    displayName: 'Read Guide Page',
    // The LiteRT tool router reads only the first 100 characters of a description.
    description: 'Read one page of a field guide downloaded on this phone. Give the guide title or id and a page number. Example: guide "first aid", page 12.',
    icon: 'file-text',
    userNote: 'Reads a guide you have downloaded and taught, on this phone only. The chat shows a button that opens the guide. Offered only once a guide is downloaded.',
    parameters: {
      guide: {
        type: 'string',
        description: 'The guide id or title',
        required: true,
      },
      page: {
        type: 'number',
        description: 'The page number, from 1. Leave out for the first page.',
      },
    },
  },
];

export function getToolsAsOpenAISchema(enabledToolIds: string[]) {
  return AVAILABLE_TOOLS
    .filter(tool => enabledToolIds.includes(tool.id))
    .map(tool => ({
      type: 'function' as const,
      function: {
        name: tool.name,
        description: tool.description,
        parameters: {
          type: 'object',
          properties: Object.fromEntries(
            Object.entries(tool.parameters).map(([key, param]) => [
              key,
              {
                type: param.type,
                description: param.description,
                ...(param.enum ? { enum: param.enum } : {}),
              },
            ]),
          ),
          required: Object.entries(tool.parameters)
            .filter(([_, param]) => param.required)
            .map(([key]) => key),
        },
      },
    }));
}

export function buildToolSystemPromptHint(enabledToolIds: string[]): string {
  const enabledTools = AVAILABLE_TOOLS.filter(t => enabledToolIds.includes(t.id));
  if (enabledTools.length === 0) return '';

  const toolList = enabledTools.map(t => `- ${t.name}: ${t.description}`).join('\n');
  return `\n\nTools available:\n${toolList}\nUse these tools proactively and precisely — call the right tool at the right moment rather than guessing or saying you cannot help.`;
}
