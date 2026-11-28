/**
 * Checks on the arguments a model sends with a tool call: whether they are JSON at all, whether a required
 * parameter is missing, and a key that says two calls are the same call. The tool loop uses these for every
 * model, on the phone or on a server, so a bad call is handled the same way for both.
 */
import { AVAILABLE_TOOLS } from './registry';
import type { ToolCall } from './types';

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
  if (!raw.trim() || raw.trim() === 'null') return { ok: true, args: {} };
  const parsed = parseText(raw.trim());
  return parsed ? { ok: true, args: parsed } : NOT_JSON;
}

/** Every required parameter of a built-in tool the call leaves out (or leaves blank), in the tool's order. */
function missingRequiredAll(toolName: string, args: Record<string, unknown>): string[] {
  const tool = AVAILABLE_TOOLS.find(candidate => candidate.name === toolName);
  if (!tool) return [];
  return Object.entries(tool.parameters)
    .filter(([param, spec]) => {
      if (!spec.required) return false;
      const value = args[param];
      return value === undefined || value === null || (typeof value === 'string' && !value.trim());
    })
    .map(([param]) => param);
}

/** The first required parameter of a built-in tool the call leaves out (or leaves blank), else null. */
export function missingRequired(toolName: string, args: Record<string, unknown>): string | null {
  return missingRequiredAll(toolName, args)[0] ?? null;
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

/** What the tool loop remembers about one turn's calls: which tools were sent back, which calls ran. */
export interface ToolCallLedger { repaired: Set<string>; ran: Set<string> }

export const newToolCallLedger = (): ToolCallLedger => ({ repaired: new Set(), ran: new Set() });

/** What the model is told when it must stop using tools: a second bad call, a repeat, or the call cap. */
export const ANSWER_NOW_NOTE = 'Tool call limit reached. Do not call any more tools. Answer now using the information you already have.';

/**
 * Decides whether a call runs. Null means it does: it is recorded as run. Otherwise the call does not run, `note`
 * is its result for the model, and `answerNow` says the model must now answer with no more tools (a second bad
 * call to one tool, or a repeat). Each tool gets one repair per turn.
 */
export function reviewToolCall(ledger: ToolCallLedger, call: Pick<ToolCall, 'name' | 'arguments' | 'argumentsProblem'>): { note: string; answerNow: boolean } | null {
  const { name } = call;
  const missing = call.argumentsProblem ? [] : missingRequiredAll(name, call.arguments);
  if (call.argumentsProblem || missing.length > 0) {
    const answerNow = ledger.repaired.has(name);
    ledger.repaired.add(name);
    const note = missing.length > 0
      ? `Arguments for ${name} are missing required parameter${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Call ${name} again with ${missing.length > 1 ? 'them' : 'it'}.`
      : `Arguments for ${name} were not valid JSON. Call ${name} again with valid JSON arguments.`;
    return { note: answerNow ? ANSWER_NOW_NOTE : note, answerNow };
  }
  const key = toolCallKey(name, call.arguments);
  if (ledger.ran.has(key)) return { note: `You already called ${name} with these arguments. Answer now with what you have.`, answerNow: true };
  ledger.ran.add(key);
  return null;
}
