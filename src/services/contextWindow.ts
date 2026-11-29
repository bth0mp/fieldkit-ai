import { APP_CONFIG } from '../constants';
import { useAppStore } from '../stores/appStore';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { llmService } from './llm';

/**
 * The two figures a text chat can be budgeted against. Which one applies is decided by the engine that
 * answers (engines.activeContextTokens, from isRemoteTextModelActive), never here.
 */

/** What the server reports for the active remote model (LM Studio, Ollama, llama-server). A model that
 *  reports nothing falls back to the context setting. */
export function remoteContextTokens(): number {
  return (
    useRemoteServerStore.getState().getActiveRemoteTextModel()?.capabilities.maxContextLength ||
    useAppStore.getState().settings.contextLength ||
    APP_CONFIG.maxContextLength
  );
}

/** llama.cpp's context setting. */
export function localContextTokens(): number {
  return llmService.getPerformanceSettings().contextLength || APP_CONFIG.maxContextLength;
}

/** The most an attachment gets, whatever context a server reports: about 25,000 tokens. Past this the one
 *  message and the saved chat get too big for the phone; a longer document belongs in a knowledge base. */
const MAX_ATTACHMENT_CHARS = 100_000;

/** How many characters of an attached document a model with this context gets: half of it, at 4 characters a
 *  token, up to MAX_ATTACHMENT_CHARS. */
export function attachmentChars(contextTokens: number): number {
  return Math.min(Math.floor(contextTokens * 4 * 0.5), MAX_ATTACHMENT_CHARS);
}
