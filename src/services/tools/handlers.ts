import { Platform } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import { ToolCall, ToolResult } from './types';
import { calculate } from './calculatorTool';
import type { RagSearchResult } from '../rag';
import type { KiwixHit } from '../kiwix/kiwixService';
import type { KiwixFile } from '../kiwix/kiwixStore';
import { emailTool } from './emailTool';
import { createCalendarEvent, readCalendarEvents } from './calendarTools';
import { convertUnits } from './unitTools';
import { convertCoordinates } from './coordinateTools';
import { sunTimes } from './sunTools';
import { distanceBearing } from './distanceTools';
import { dateMath } from './dateTools';
import { spellOut } from './spellTools';
import { quickReference } from './quickReferenceTool';
import { openGuide } from './guideTools';
import logger from '../../utils/logger';
import { isOffline } from '../networkStatus';
import { isPrivateUrl, redirectTarget } from './urlGuard';

const NO_CONNECTION_MESSAGE = 'There is no internet connection right now, so this cannot be looked up online. Answer from what you already know.';

function makeResult(call: ToolCall, start: number, opts: { content: string; error?: string }): ToolResult {
  return { toolCallId: call.id, name: call.name, content: opts.content, error: opts.error, durationMs: Date.now() - start };
}
function requireString(call: ToolCall, param: string): string | null {
  const val = call.arguments[param];
  return (val && typeof val === 'string' && val.trim()) ? val.trim() : null;
}

export async function executeToolCall(call: ToolCall): Promise<ToolResult> {
  const start = Date.now();
  try {
    const content = await dispatchTool(call);
    return makeResult(call, start, { content });
  } catch (error: any) {
    logger.error(`[Tools] Error executing ${call.name}:`, error);
    return makeResult(call, start, { content: '', error: error.message || 'Tool execution failed' });
  }
}

/** Tools that only read what is on this phone. */
const READERS = new Map<string, (call: ToolCall) => string | Promise<string>>([
  ['quick_reference', quickReference],
  ['open_guide', openGuide],
]);

async function dispatchTool(call: ToolCall): Promise<string> {
  const reader = READERS.get(call.name);
  if (reader) return reader(call);
  switch (call.name) {
    case 'web_search': {
      const q = requireString(call, 'query');
      if (!q) throw new Error('Missing required parameter: query');
      return handleWebSearch(q);
    }
    case 'calculator':
      return calculate(call.arguments.expression);
    case 'get_current_datetime':
      return handleGetDatetime(call.arguments.timezone);
    case 'get_device_info':
      return handleGetDeviceInfo(call.arguments.info_type);
    case 'search_knowledge_base': {
      const q = requireString(call, 'query');
      if (!q) throw new Error('Missing required parameter: query');
      return handleSearchKnowledgeBase(q, call.context?.projectId);
    }
    case 'read_url': {
      const url = requireString(call, 'url');
      if (!url) throw new Error('Missing required parameter: url');
      return handleReadUrl(url);
    }
    case 'draft_email': return (await emailTool.run(call)).content;
    case 'read_calendar_events': return readCalendarEvents(call);
    case 'create_calendar_event': return createCalendarEvent(call);
    case 'convert_units': return convertUnits(call);
    case 'convert_coordinates': return convertCoordinates(call);
    case 'sun_times': return sunTimes(call);
    case 'distance_bearing': return distanceBearing(call);
    case 'date_math': return dateMath(call);
    case 'phonetic_morse': return spellOut(call);
    default:
      throw new Error(`Unknown tool: ${call.name}`);
  }
}

async function handleWebSearch(query: string): Promise<string> {
  if (isOffline()) return NO_CONNECTION_MESSAGE;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const url = `https://search.brave.com/search?q=${encodeURIComponent(query)}&source=web`;
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        'Accept': 'text/html',
      },
    });
    // A refused or rate-limited search page has no results to parse. Say the search failed,
    // instead of telling the model that the web has nothing on this query. Checked by status,
    // not `ok`, so fakes without an `ok` field still read as successful pages.
    if (response.status >= 400) {
      throw new Error(`Web search is unavailable right now (HTTP ${response.status}).`);
    }
    const html = await response.text();
    const results = parseBraveResults(html);

    if (results.length === 0) {
      return `No results found for "${query}".`;
    }

    return results
      .slice(0, 5)
      .map((r, i) => {
        const heading = r.url ? `[${r.title}](${r.url})` : r.title;
        return `${i + 1}. ${heading}\n   ${r.snippet}`;
      })
      .join('\n\n');
  } finally {
    clearTimeout(timeout);
  }
}

type SearchResult = { title: string; snippet: string; url?: string };

function stripHtmlTags(html: string): string {
  let result = '';
  let inTag = false;
  for (const ch of html) {
    if (ch === '<') { inTag = true; continue; }
    if (ch === '>') { inTag = false; continue; }
    if (!inTag) result += ch;
  }
  return result;
}

function parseResultBlock(block: string): SearchResult | null {
  const urlMatch = block.match(/<a[^>]*href="(https?:\/\/[^"]+)"/);
  const url = urlMatch ? decodeHTMLEntities(urlMatch[1]) : '';

  const titleMatch = block.match(/class="[^"]*title[^"]*"[^>]*>([^<]+)</) ||
                     block.match(/<a[^>]*href="https?:\/\/[^"]*"[^>]*>\s*<span[^>]*>([^<]+)/);
  const title = titleMatch ? decodeHTMLEntities(titleMatch[1].trim()) : '';

  const snippetMatch = block.match(/class="snippet[^"]*"[^>]*>([\s\S]*?)<\/p>/) ||
                       block.match(/class="snippet[^"]*"[^>]*>([\s\S]*?)<\/span>/);
  const snippet = snippetMatch
    ? decodeHTMLEntities(stripHtmlTags(snippetMatch[1]).trim())
    : '';

  if (!title && !snippet) return null;
  return { title: title || '(no title)', snippet: snippet || '(no snippet)', url };
}

function parseBraveResults(html: string): SearchResult[] {
  const results: SearchResult[] = [];
  const blocks = html.split(/class="result-wrapper/).slice(1);

  for (const block of blocks) {
    if (results.length >= 5) break;
    const parsed = parseResultBlock(block);
    if (parsed) results.push(parsed);
  }

  if (results.length === 0) {
    const linkPattern = /<a[^>]*href="(https?:\/\/(?!search\.brave)[^"]*)"[^>]*>([^<]{10,})<\/a>/g;
    let match;
    while ((match = linkPattern.exec(html)) !== null && results.length < 5) {
      const title = decodeHTMLEntities(match[2].trim());
      if (!title.includes('Brave')) {
        results.push({ title, snippet: '', url: match[1] });
      }
    }
  }

  return results;
}

const NAMED_HTML_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
};

/** One pass, so `&amp;lt;` becomes the text `&lt;` and is not decoded a second time. */
function decodeHTMLEntities(text: string): string {
  return text.replaceAll(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (entity, body: string) => {
    if (body.startsWith('#x')) return String.fromCodePoint(Number.parseInt(body.slice(2), 16));
    if (body.startsWith('#')) return String.fromCodePoint(Number(body.slice(1)));
    return NAMED_HTML_ENTITIES[body] ?? entity;
  });
}

function handleGetDatetime(timezone?: string): string {
  const now = new Date();
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'long',
    ...(timezone ? { timeZone: timezone } : {}),
  };
  try {
    const formatted = new Intl.DateTimeFormat('en-US', options).format(now);
    const isoString = now.toISOString();
    return `Current date and time: ${formatted}\nISO 8601: ${isoString}\nUnix timestamp: ${Math.floor(now.getTime() / 1000)}`;
  } catch {
    // Invalid timezone fallback
    const formatted = now.toString();
    return `Current date and time: ${formatted}\nNote: requested timezone "${timezone}" was invalid, showing device local time.`;
  }
}

async function collectDeviceSection(
  label: string, fetcher: () => Promise<string>,
): Promise<string> {
  try { return await fetcher(); } catch { return `${label}: unavailable`; }
}

async function handleGetDeviceInfo(infoType = 'all'): Promise<string> {
  const type = infoType;
  const parts: string[] = [];

  if (type === 'all' || type === 'memory') {
    parts.push(await collectDeviceSection('Memory', async () => {
      const total = await DeviceInfo.getTotalMemory();
      const used = await DeviceInfo.getUsedMemory();
      return `Memory:\n  Total: ${formatBytes(total)}\n  Used: ${formatBytes(used)}\n  Available: ${formatBytes(total - used)}`;
    }));
  }

  if (type === 'all' || type === 'storage') {
    parts.push(await collectDeviceSection('Storage', async () => {
      const free = await DeviceInfo.getFreeDiskStorage();
      const total = await DeviceInfo.getTotalDiskCapacity();
      return `Storage:\n  Total: ${formatBytes(total)}\n  Free: ${formatBytes(free)}`;
    }));
  }

  if (type === 'all' || type === 'battery') {
    parts.push(await collectDeviceSection('Battery', async () => {
      const level = await DeviceInfo.getBatteryLevel();
      const charging = await DeviceInfo.isBatteryCharging();
      return `Battery: ${Math.round(level * 100)}%${charging ? ' (charging)' : ''}`;
    }));
  }

  if (type === 'all') {
    parts.push(
      `Device: ${DeviceInfo.getBrand()} ${DeviceInfo.getModel()}`,
      `OS: ${Platform.OS} ${DeviceInfo.getSystemVersion()}`,
    );
  }

  return parts.join('\n\n');
}

const MAX_REDIRECTS = 5;
const BLOCKED_MESSAGE = 'Blocked: cannot fetch private/local network URLs';

/**
 * Fetches a page, following redirects by hand so every hop is checked against the private-address filter.
 * ponytail: React Native's fetch may ignore redirect: 'manual' on Android (OkHttp follows on its own). Then the
 * request to a private address may still be sent, but the final response.url is checked here and the body is
 * never returned to the model.
 */
async function fetchPublic(startUrl: string, init: RequestInit): Promise<{ response: Response; url: string }> {
  let url = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (isPrivateUrl(url)) throw new Error(BLOCKED_MESSAGE);
    const response = await fetch(url, { ...init, redirect: 'manual' });
    const landed = typeof response.url === 'string' ? response.url : '';
    if (landed && landed !== url && isPrivateUrl(landed)) throw new Error(BLOCKED_MESSAGE);
    const status = typeof response.status === 'number' ? response.status : 200;
    if (status < 300 || status >= 400 || status === 304) return { response, url };
    const next = redirectTarget(url, response.headers?.get?.('location'));
    if (!next) return { response, url };
    url = next;
  }
  throw new Error('Too many redirects');
}

function nodeToText(node: any): string {
  if (node.nodeType === 3) return node.text ?? '';
  const tag = (node.tagName ?? '').toLowerCase();
  const skip = ['script','style','nav','header','footer','aside','noscript','iframe','form','button','figure','picture','img','video','audio','svg','canvas'];
  if (skip.includes(tag)) return '';
  const children = (node.childNodes ?? []).map(nodeToText).join('');
  if (['h1','h2','h3'].includes(tag)) return `\n\n## ${children.trim()}\n`;
  if (tag === 'h4' || tag === 'h5' || tag === 'h6') return `\n\n### ${children.trim()}\n`;
  if (tag === 'p') return `\n\n${children.trim()}`;
  if (tag === 'li') return `\n- ${children.trim()}`;
  if (tag === 'br') return '\n';
  if (tag === 'blockquote') return `\n> ${children.trim()}\n`;
  if (tag === 'code' || tag === 'pre') return `\`${children.trim()}\``;
  return children;
}

function htmlToMarkdown(html: string): string {
  const { parse } = require('node-html-parser'); // NOSONAR
  const root = parse(html);

  // strip boilerplate
  ['script','style','nav','header','footer','aside','noscript','iframe','form','button'].forEach(
    tag => root.querySelectorAll(tag).forEach((el: any) => el.remove()),
  );

  // prefer semantic content containers
  const content = root.querySelector('article')
    ?? root.querySelector('[role="main"]')
    ?? root.querySelector('main')
    ?? root.querySelector('.post-content, .article-body, .entry-content, .content')
    ?? root.querySelector('body')
    ?? root;

  return nodeToText(content)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function handleReadUrl(rawUrl: string): Promise<string> {
  if (isOffline()) return NO_CONNECTION_MESSAGE;
  const MAX_CHARS = 4000;
  // Strip surrounding quotes/angle brackets that models sometimes emit
  let url = rawUrl.trim();
  while (url.length > 0 && '"\'<> '.includes(url[0])) url = url.slice(1);
  while (url.length > 0 && '"\'<> '.includes(url[url.length - 1])) url = url.slice(0, -1);
  if (!/^https?:\/\//i.test(url)) throw new Error('Invalid URL: must start with http:// or https://');
  if (isPrivateUrl(url)) throw new Error(BLOCKED_MESSAGE);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    // On-device fetch + parse (privacy-preserving — no third-party proxy)
    const { response } = await fetchPublic(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        'Accept': 'text/html, text/plain, */*',
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    const html = await response.text();
    const text = htmlToMarkdown(html);

    if (!text) return `The page at ${url} returned no readable content.`;

    return text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n\n[Content truncated]` : text;
  } catch (e: any) {
    logger.error(`[Tools] read_url FAILED for "${url}": ${e?.message || e}`);
    throw e;
  } finally { clearTimeout(timeout); }
}

/** Article text shared across a project's Kiwix files, and how long the lookup may take, per search. */
const KIWIX_SEARCH = { budgetChars: 3000, timeBudgetMs: 10000 };

/** What a knowledge-base search says when it found nothing, or could not run. */
const KB_NO_FIND = /^(No results found for|No project context|Tool "|The user declined)/;

/** Whether this tool message is a knowledge-base search (guides or Kiwix files) that came back with something. */
export function isKnowledgeBaseFind(toolName: string | undefined, content: string): boolean {
  return toolName === 'search_knowledge_base' && content.trim() !== '' && !KB_NO_FIND.test(content);
}

async function handleSearchKnowledgeBase(query: string, projectId?: string): Promise<string> {
  if (!projectId) return 'No project context. Knowledge base requires an active project.';
  const { ragService } = require('../rag'); // NOSONAR
  const { chunkLabel } = require('../rag/retrieval'); // NOSONAR
  const { kiwixService } = require('../kiwix/kiwixService'); // NOSONAR
  const result = await ragService.searchProject(projectId, query);
  const guides = result.chunks
    .map((c: RagSearchResult, i: number) => `[${i + 1}] ${c.name} (${chunkLabel(c)}):\n${c.content}`)
    .join('\n\n---\n\n');
  const kiwix = formatKiwixResult(await kiwixService.search(projectId, query, KIWIX_SEARCH));
  if (!guides && !kiwix) return `No results found for "${query}" in the knowledge base.`;
  return [guides, kiwix].filter(Boolean).join('\n\n---\n\n');
}

/** The "From Kiwix files" part: per file its best article, its other matches, or why it can't be read. */
function formatKiwixResult({ hits, notSearched }: { hits: KiwixHit[]; notSearched: KiwixFile[] }): string {
  const parts: string[] = [];
  for (const { file, article, otherTitles, error } of hits) {
    if (error) { parts.push(`[${file.title}] ${error}`); continue; }
    const lines = article ? [`[${file.title}] ${article.title}`, article.text] : [];
    if (otherTitles.length > 0) {
      lines.push(`${article ? 'Other articles' : 'Articles'} in ${file.title}: ${otherTitles.join(', ')}. Search again with an exact title to read one.`);
    }
    if (lines.length > 0) parts.push(lines.join('\n'));
  }
  if (notSearched.length > 0) {
    const names = notSearched.slice(0, 20).map(f => f.title).join(', ');
    const more = notSearched.length > 20 ? ` and ${notSearched.length - 20} more` : '';
    parts.push(`Not searched yet, out of time: ${names}${more}. Search again to look in them.`);
  }
  return parts.length > 0 ? `From Kiwix files:\n${parts.join('\n\n')}` : '';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}
