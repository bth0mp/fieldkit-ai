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

/** How many characters of an attached document a model with this context gets: half of it, at 4 characters a token. */
export function attachmentChars(contextTokens: number): number {
  return Math.floor(contextTokens * 4 * 0.5);
}
