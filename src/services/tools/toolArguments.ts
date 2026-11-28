/**
 * Checks on the arguments a model sends with a tool call: whether they are JSON at all, whether a required
 * parameter is missing, and a key that says two calls are the same call. The tool loop uses these for every
 * model, on the phone or on a server, so a bad call is handled the same way for both.
 */
import { AVAILABLE_TOOLS } from './registry';

export type ParsedToolArguments = { ok: true; args: Record<string, unknown> } | { ok: false; problem: string };

const NOT_JSON: ParsedToolArguments = { ok: false, problem: 'not valid JSON' };

const asObject = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/** Small models write unquoted keys ({expression: "2+2"}) and curly quotes as string delimiters. */
function parseText(text: string): Record<string, unknown> | null {
  const attempts = [
    text,
    text.replace(/[“”]/g, '"'),
    text.replace(/[“”]/g, '"').replace(/([{,]\s*)([a-zA-Z_]\w*)(\s*):/g, '$1"$2"$3:'),
  ];
  for (const attempt of attempts) {
    try {
      const parsed = asObject(JSON.parse(attempt));
      if (parsed) return parsed;
    } catch { /* try the next repair */ }
  }
  return null;
}

/** The arguments of a tool call as an object. An object passes through; empty text is no arguments. */
export function parseToolArguments(raw: unknown): ParsedToolArguments {
  if (raw === undefined || raw === null) return { ok: true, args: {} };
  if (typeof raw !== 'string') {
    const obj = asObject(raw);
    return obj ? { ok: true, args: obj } : NOT_JSON;
  }
  if (!raw.trim()) return { ok: true, args: {} };
  const parsed = parseText(raw.trim());
  return parsed ? { ok: true, args: parsed } : NOT_JSON;
}

/** The first required parameter of a built-in tool the call leaves out (or leaves blank), else null. */
export function missingRequired(toolName: string, args: Record<string, unknown>): string | null {
  const tool = AVAILABLE_TOOLS.find(candidate => candidate.name === toolName);
  if (!tool) return null;
  for (const [param, spec] of Object.entries(tool.parameters)) {
    if (!spec.required) continue;
    const value = args[param];
    if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) return param;
  }
  return null;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  const obj = asObject(value);
  if (!obj) return value;
  return Object.fromEntries(Object.keys(obj).sort().map(key => [key, sortKeys(obj[key])]));
}

/** The tool name and its arguments with keys sorted at every level: equal for two calls that mean the same. */
export function toolCallKey(toolName: string, args: Record<string, unknown>): string {
  return `${toolName}${JSON.stringify(sortKeys(args))}`;
}
