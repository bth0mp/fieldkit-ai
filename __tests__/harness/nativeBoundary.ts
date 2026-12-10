/**
 * nativeBoundary — the ONE shared "outside-our-system" boundary for UI-level integration tests.
 *
 * Taxonomy (per the team standard): an INTEGRATION test mocks ONLY what is outside our system —
 * native modules, the RAM sensor, the network/MCP transport, the clock. Everything we own — screens,
 * hooks, stores, services, the residency manager, parsing, the tool loop — runs FOR REAL on top.
 *
 * This module seeds that boundary once. The fakes are honest DATA SOURCES + ARG RECORDERS: they return
 * plain data (a token, a transcript, an image path, a RAM number) and record what they received. They
 * NEVER decide `fits` / parse / finalize — so a red test fails because OUR logic is wrong, not because a
 * mock was told to fail.
 *
 * Injection: RN captures `const { X } = NativeModules` at import and services are construct-time
 * singletons, so a fake must be on `NativeModules` BEFORE the service is required. We `jest.resetModules()`,
 * MUTATE the real `require('react-native').NativeModules` (not `jest.doMock('react-native')` wholesale — a
 * full screen must still mount without the DevMenu/TurboModule crash), THEN `require()` the services so
 * their module-scope destructure captures the fake. Proven in-tree by litertSamplerRedflow.test.ts.
 *
 * npm native packages (llama.rn, whisper.rn, react-native-fs, react-native-device-info,
 * react-native-zip-archive) are already `jest.mock`-ed in jest.setup.ts — we augment those handles here,
 * we do NOT add __mocks__/ files.
 *
 * Coexists with deviceMemory.ts: that harness spies `hardwareService.get*MemoryGB` for the PURE
 * modelResidencyManager budget tests. This harness seeds the leaf BELOW that (DeviceMemoryModule +
 * device-info) so the real budget math runs end-to-end from a mounted screen. Do not use both on one test.
 */

// ---------------------------------------------------------------------------
// Fake: LiteRTModule (Android litert engine). Destructured at import in src/services/litert.ts.
// A driveable event emitter + arg-recording methods. Native events: litert_token/thinking/complete/
// error/tool_call. loadModel resolves { backend, maxNumTokens }.
// ---------------------------------------------------------------------------

import type { SpeechVoice } from '../../src/services/speech/speechTypes';

type Listener = (payload: unknown) => void;

/**
 * Require @testing-library/react-native AFTER installNativeBoundary()'s jest.resetModules() (so React +
 * RNTL + the component share one module graph). RNTL's index registers afterEach cleanup ON REQUIRE;
 * requiring it mid-run would throw "add a hook after tests started". We set RNTL_SKIP_AUTO_CLEANUP ONLY
 * for the duration of this synchronous require (restored immediately) so it never leaks to other suites
 * sharing this worker's process.env. Render tests use this instead of require('@testing-library/...').
 */
export function requireRTL(): typeof import('@testing-library/react-native') {
  const prev = process.env.RNTL_SKIP_AUTO_CLEANUP;
  process.env.RNTL_SKIP_AUTO_CLEANUP = 'true';
  try {
     
    const rtl = require('@testing-library/react-native');
    // Register THIS instance's cleanup on a global so jest.setup's afterEach can unmount the tree WITHOUT
    // requiring RTL fresh (requiring it fresh after a test's resetModules corrupts the module graph and
    // breaks the next test — a real regression). Only tests that render (call requireRTL) get cleaned up.
    (globalThis as unknown as { __RTL_CLEANUP__?: () => void }).__RTL_CLEANUP__ = rtl.cleanup;
    return rtl;
  } finally {
    if (prev === undefined) delete process.env.RNTL_SKIP_AUTO_CLEANUP;
    else process.env.RNTL_SKIP_AUTO_CLEANUP = prev;
  }
}

/** An in-JS stand-in for a native module's NativeEventEmitter surface. Drive events from the test. */
export interface FakeEmitterHandle {
  emit(event: string, payload?: unknown): void;
  listenerCount(event: string): number;
}

function makeEmitterRegistry() {
  const listeners = new Map<string, Set<Listener>>();
  const add = (event: string, cb: Listener) => {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event)!.add(cb);
    return { remove: () => listeners.get(event)?.delete(cb) };
  };
  const handle: FakeEmitterHandle = {
    emit: (event, payload) => listeners.get(event)?.forEach(cb => cb(payload)),
    listenerCount: (event) => listeners.get(event)?.size ?? 0,
  };
  return { add, handle };
}

/** One scripted native turn: optional tool calls the model "emits", then the final content/reasoning. */
export interface LiteRTTurn {
  /** Tool calls the native model emits (litert_tool_call). The REAL service runs them + respondToToolCall. */
  toolCalls?: Array<{ id?: string; name: string; arguments: Record<string, unknown> }>;
  /** Reasoning tokens emitted on the litert_thinking channel before completion. */
  reasoning?: string;
  /** Final content tokens emitted on litert_token before litert_complete. Empty ⇒ the model said nothing. */
  content?: string;
}

export interface LiteRTFake {
  module: Record<string, jest.Mock>;
  events: FakeEmitterHandle;
  /** Records of every generateRaw / sendMessage* call for arg assertions. */
  calls: { generateRaw: unknown[][]; resetConversation: unknown[][]; sendMessage: unknown[][]; sendMessageWithMedia: unknown[][]; sendMessageWithImages: unknown[][] };
  /**
   * Script the native side of the NEXT turn: when our code calls sendMessage*, emit the tool calls
   * (which the real service dispatches to the real tool loop, then calls respondToToolCall), then on the
   * last respondToToolCall (or immediately if no tools) emit reasoning + content tokens + litert_complete.
   * Honest: the fake only emits device-shaped events; OUR loop decides what the user sees.
   */
  scriptTurn(turn: LiteRTTurn): void;
  /**
   * Script a QUEUE of turns consumed one-per-generateRaw — for flows with more than one native round
   * trip (e.g. a tool call, THEN the answer that follows its result).
   */
  scriptTurns(turns: LiteRTTurn[]): void;
  /**
   * Make the NEXT send/generate emit a device-shaped litert_error (the native runtime failing to invoke —
   * e.g. B23 "Status 13 Failed to invoke the compiled model" on a CPU backend), so the REAL error path runs
   * (litertService.onError → generation error surface). One-shot: cleared after it fires.
   */
  scriptError(message: string): void;
  /**
   * Make the NEXT send HANG (native accepted the prompt but never emits complete/error) so generation
   * stays in-flight — for asserting in-generation UI state (e.g. the mic must become a STOP button).
   * One-shot: cleared after it fires.
   */
  scriptHang(): void;
  /**
   * Emit a PARTIAL content token then HANG (never emit litert_complete) — the mid-stream state where a
   * partial answer is ALREADY on screen but generation is still in-flight, so a STOP lands on shown output.
   * Used to prove Stop keeps the partial (doesn't discard it). One-shot.
   */
  scriptPartialThenHang(content: string): void;
  /**
   * Emit a partial REASONING token (litert_thinking) then HANG — the model is mid-THINKING with reasoning on
   * screen but no content yet, still in-flight. Proves Stop keeps a reasoning-only partial. One-shot.
   */
  scriptThinkingThenHang(reasoning: string): void;
}

/** Run fn on a macrotask so it lands after the current async chain (native call → awaited resolve). */
const defer = (fn: () => void) => { setTimeout(fn, 0); };

function makeLiteRTFake(handle: FakeEmitterHandle): LiteRTFake {
  const calls: LiteRTFake['calls'] = { generateRaw: [], resetConversation: [], sendMessage: [], sendMessageWithMedia: [], sendMessageWithImages: [] };

  // Scripted turn state — set by scriptTurn()/scriptTurns(), consumed by the send/respond methods below.
  let pending: LiteRTTurn | null = null;
  const queue: LiteRTTurn[] = [];
  let currentTurn: LiteRTTurn | null = null; // the turn onSend picked (for respondToToolCall completion)
  let toolCallsLeft: NonNullable<LiteRTTurn['toolCalls']> = []; // emitted one at a time, as the native loop does
  let pendingError: string | null = null; // one-shot: next send emits litert_error instead of completing
  let pendingHang = false; // one-shot: next send never completes (generation stays in-flight)
  let pendingPartialHang: { content?: string; reasoning?: string } | null = null; // one-shot: emit a partial token/reasoning then never complete

  const emitCompletion = (turn: LiteRTTurn) => {
    if (turn.reasoning) handle.emit('litert_thinking', turn.reasoning);
    if (turn.content) handle.emit('litert_token', turn.content);
    handle.emit('litert_complete', '{}');
  };

  const onSend = () => {
    if (pendingPartialHang !== null) { const p = pendingPartialHang; pendingPartialHang = null; defer(() => { if (p.reasoning) handle.emit('litert_thinking', p.reasoning); if (p.content) handle.emit('litert_token', p.content); }); return; } // partial (content and/or reasoning) shown, then in-flight
    if (pendingHang) { pendingHang = false; return; } // accepted, never completes → generation in-flight
    if (pendingError) { const m = pendingError; pendingError = null; defer(() => handle.emit('litert_error', m)); return; }
    const turn = queue.length ? queue.shift()! : pending;
    currentTurn = turn;
    if (!turn) { defer(() => handle.emit('litert_complete', '{}')); return; }
    toolCallsLeft = [...(turn.toolCalls ?? [])];
    if (toolCallsLeft.length === 0) { defer(() => emitCompletion(turn)); return; }
    emitNextToolCall(turn);
  };

  // Native OpenApiTool.execute blocks until JS answers (respondToToolCall), so the model's next tool call
  // comes only after the previous one's result. The REAL service dispatches each call and answers it.
  const emitNextToolCall = (turn: LiteRTTurn) => {
    const index = (turn.toolCalls ?? []).length - toolCallsLeft.length;
    const tc = toolCallsLeft.shift()!;
    defer(() => handle.emit('litert_tool_call', JSON.stringify({ id: tc.id ?? `tc-${index}`, name: tc.name, arguments: tc.arguments })));
  };

  const module: Record<string, jest.Mock> = {
    loadModel: jest.fn().mockResolvedValue({ backend: 'gpu', maxNumTokens: 4096 }),
    resetConversation: jest.fn((...args: unknown[]) => { calls.resetConversation.push(args); return Promise.resolve(); }),
    sendMessage: jest.fn((...args: unknown[]) => { calls.sendMessage.push(args); onSend(); return Promise.resolve(); }),
    sendMessageWithImages: jest.fn((...args: unknown[]) => { calls.sendMessageWithImages.push(args); onSend(); return Promise.resolve(); }),
    sendMessageWithAudio: jest.fn(() => { onSend(); return Promise.resolve(); }),
    sendMessageWithMedia: jest.fn((...args: unknown[]) => { calls.sendMessageWithMedia.push(args); onSend(); return Promise.resolve(); }),
    respondToToolCall: jest.fn(() => {
      // After the LAST tool result is delivered, the native model continues and completes.
      if (!currentTurn) return Promise.resolve();
      const turn = currentTurn;
      if (toolCallsLeft.length > 0) emitNextToolCall(turn);
      else defer(() => emitCompletion(turn));
      return Promise.resolve();
    }),
    generateRaw: jest.fn((...args: unknown[]) => { calls.generateRaw.push(args); return Promise.resolve(''); }),
    stopGeneration: jest.fn().mockResolvedValue(undefined),
    unloadModel: jest.fn().mockResolvedValue(undefined),
    getMemoryInfo: jest.fn().mockResolvedValue({ totalRamMb: 12000, usedRamMb: 4000, availRamMb: 8000, gpuPrivateMb: 0, lowMemory: false }),
    // RN's NativeEventEmitter constructor calls addListener/removeListeners on the module on iOS.
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  };

  return {
    module,
    events: handle,
    calls,
    scriptTurn: (turn: LiteRTTurn) => { pending = turn; },
    scriptTurns: (turns: LiteRTTurn[]) => { queue.length = 0; queue.push(...turns); },
    scriptError: (message: string) => { pendingError = message; },
    scriptHang: () => { pendingHang = true; },
    scriptPartialThenHang: (content: string) => { pendingPartialHang = { content }; },
    scriptThinkingThenHang: (reasoning: string) => { pendingPartialHang = { reasoning }; },
  };
}

// ---------------------------------------------------------------------------
// Fake: llama.rn (the GGUF text engine, an npm native package globally jest.mock-ed in jest.setup).
// A scriptable llama context whose completion returns the exact model text (and/or structured
// tool_calls) the test wants, so the REAL llmService + generationToolLoop parse it. Tool-calling is
// enabled via a jinja caps stub so the loop keeps the tools.
// ---------------------------------------------------------------------------

/** Completion-result metadata a real llama.rn NativeCompletionResult carries (verified against
 *  llama.rn types). Lets a test script a TRUNCATED turn (hit the n_predict cap without EOS) so the
 *  cutoff is device-shaped, not hand-asserted. Defaults model a normal complete turn. */
export interface CompletionMeta {
  stopped_eos?: boolean;    // false = did NOT stop on an end-of-sequence token
  stopped_limit?: number;   // 1 = hit the n_predict cap (B15's condition)
  truncated?: boolean;      // llama.rn's own truncation flag
  tokens_predicted?: number;// == n_predict at the cap (device saw 1024)
}

export interface LlamaFake {
  /** Set the result the NEXT context.completion() resolves with (text drives the text tool-call parser).
   *  Pass { throwMessage } to make completion REJECT (e.g. a native context-overflow error).
   *  Pass { thinkingText } to model a reasoning-capable model: when the request carries
   *  enable_thinking===true the completion emits `thinkingText` (the model's reasoning-style output, as
   *  device B30 showed) instead of `text` — so a caller that fails to disable thinking gets the reasoning
   *  dump, EMERGENT from its own enable_thinking decision. With enable_thinking!==true it emits `text`. */
  scriptCompletion(result: { text?: string; toolCalls?: Array<{ name: string; arguments: Record<string, unknown> }>; throwMessage?: string; throwAfter?: string; pauseAfter?: string; holdBeforeStream?: boolean; thinkingText?: string; reasoning?: string; completionMeta?: CompletionMeta }): void;
  /** Release a stream held via scriptCompletion({ pauseAfter }). No-op if not paused. */
  releaseStream(): void;
  /** Make every GPU/HTP context init (initLlama with n_gpu_layers > 0) REJECT, as a real hung/timed-out
   *  accelerator init does — so initContextWithFallback falls back to the CPU attempt (n_gpu_layers:0).
   *  Models B24 (GPU init timeout → CPU/partial fallback). Persistent until cleared. */
  scriptGpuInitFailure(fail?: boolean): void;
  /** Make EVERY init attempt fail (a model that can't load on any backend) — the real load path throws. */
  scriptInitFailure(fail?: boolean): void;
  /** Make only the next `count` init attempts fail, then load again as normal: a load that fails once.
   *  One failed load makes three attempts (GPU, CPU, then CPU at the minimum context). */
  failNextInits(count: number): void;
  /** HOLD the next context init (initLlama) open until releaseInit(): the window while a model loads, before
   *  it is known whether the load works. Checked before the scripted failures, so a held init can then fail.
   *  One-shot. */
  holdNextInit(): void;
  /** Release an init held via holdNextInit(). No-op if not held. */
  releaseInit(): void;
  /** True while an init is held via holdNextInit(). */
  initHoldActive(): boolean;
  /** Make the embedding model return `vectorFor(text)` (e.g. keyword vectors, so RAG ranking is predictable).
   *  A promise holds that embedding open until it settles. */
  scriptEmbedding(vectorFor: (text: string) => number[] | Promise<number[]>): void;
  /** HOLD the next post-init multimodal-support check (context.getMultimodalSupport) open until
   *  releaseMultimodalHold() — the device-shaped load window between context init and capability
   *  detection (the 2026-07-13 18:50 device log shows ~3.4s there for gemma-4-E2B: init succeeded
   *  18:50:26.905, capabilities logged 18:50:30.409, and a send raced in between). One-shot. */
  scriptMultimodalHold(): void;
  /** Release a load held via scriptMultimodalHold(). No-op if not held. */
  releaseMultimodalHold(): void;
  /** True while a held load is parked INSIDE the multimodal check (the window is open). */
  multimodalHoldActive(): boolean;
  /** react-native module object to inject for 'llama.rn'. */
  module: Record<string, jest.Mock>;
  calls: { completion: unknown[][] };
}

function makeLlamaFake(onRelease?: () => void, chatTemplate?: string): LlamaFake {
  const calls: LlamaFake['calls'] = { completion: [] };
  let pending: { text: string; toolCalls?: Array<{ name: string; arguments: Record<string, unknown> }>; throwMessage?: string; throwAfter?: string; pauseAfter?: string; holdBeforeStream?: boolean; thinkingText?: string; reasoning?: string; completionMeta?: CompletionMeta } = { text: '' };
  let releaseFn: (() => void) | null = null; // resolves a mid-stream pause
  // Faithful llama.rn stop semantics: stopCompletion() aborts the IN-FLIGHT completion — it stops
  // streaming further tokens, releases a held pause, and the completion RESOLVES with
  // `interrupted: true` (the exact device wire shape: predicted stops, stopped_eos=false). The flag
  // is per-completion (a fresh completion starts un-stopped), matching the native abort behavior.
  let stopRequested = false;
  let gpuInitFails = false; // when true, initLlama with n_gpu_layers>0 rejects (GPU/HTP init timeout → CPU fallback)
  let initFails = false; // when true, EVERY initLlama attempt rejects (a model that fails to load on any backend)
  let initFailsLeft = 0; // the next N initLlama attempts reject (a load that fails once)
  // Init hold: parks the next initLlama call, the load window before its outcome is known.
  let initHoldPending = false;
  let initHoldRelease: (() => void) | null = null;
  // Multimodal-check hold: opens the post-init capability window a real slow device has.
  let mmHoldPending = false;
  let mmHoldEngaged = false;
  let mmHoldRelease: (() => void) | null = null;

  const context: Record<string, jest.Mock> = {
    // Faithful to llama.rn: completion(params, onToken) STREAMS token-by-token through the callback
    // (each call carries the delta `token` + the cumulative `content`, as the native lib does) BEFORE
    // resolving with the final result. This drives the REAL streaming render path (getStreamingDelta →
    // streamingMessage), not a single-shot final text. onToken stops being fed once isGenerating flips
    // false (a real stop), because the service's own callback guards on `data.token` + isGenerating.
    completion: jest.fn(async (params: unknown, onToken?: (data: { token: string; content?: string; reasoning_content?: string }) => void) => {
      calls.completion.push([params]);
      stopRequested = false; // per-completion abort flag — a fresh completion starts un-stopped
      if (pending.throwMessage) throw new Error(pending.throwMessage);
      // holdBeforeStream models PREFILL-in-progress: the completion is in flight but has emitted ZERO
      // tokens. llama cannot honor a stop mid-prefill; on release-by-stop it resolves interrupted with
      // nothing streamed — the exact device state whose empty result the tool loop mistook for a
      // normal empty reply (firing the no-tools fallback zombie).
      if (pending.holdBeforeStream) { await new Promise<void>((res) => { releaseFn = res; }); }
      const wantsThinking = !!(params as { enable_thinking?: boolean })?.enable_thinking;
      // Device-faithful native reasoning (reasoning_format=auto): when the runtime reasons, it emits the
      // reasoning on the reasoning_content channel and the CLEAN answer on content — separated, exactly as
      // the on-device log showed (content:"Hello…", reasoning_content:"The user said…", text: raw <|channel>).
      // The final `text` carries the raw combined markers, which the app must NOT surface as the answer.
      if (wantsThinking && pending.reasoning != null && typeof onToken === 'function') {
        let accR = '';
        for (const c of [...pending.reasoning]) { if (stopRequested) break; accR += c; onToken({ token: c, reasoning_content: accR }); }
        let accC = '';
        for (const c of [...pending.text]) { if (stopRequested) break; accC += c; onToken({ token: c, content: accC, reasoning_content: accR }); }
        if (!stopRequested) {
          const metaR = pending.completionMeta ?? {};
          return {
            text: `<|channel>thought\n${pending.reasoning}<channel|>${pending.text}`,
            content: pending.text,
            reasoning_content: pending.reasoning,
            tool_calls: pending.toolCalls,
            tokens_predicted: metaR.tokens_predicted ?? 8, tokens_evaluated: 4,
            stopped_eos: metaR.stopped_eos ?? true, stopped_limit: metaR.stopped_limit ?? 0, truncated: metaR.truncated ?? false,
            timings: { predicted_per_token_ms: 50, predicted_per_second: 20 },
          };
        }
      }
      // Device-faithful: a reasoning model emits its reasoning-style output when thinking is on. If the
      // caller left enable_thinking on for a request that shouldn't reason (B30 enhancement), it gets the
      // reasoning dump; disabling thinking yields the clean text. Emergent from the caller's own decision.
      const outText = wantsThinking && pending.thinkingText != null ? pending.thinkingText : pending.text;
      if (outText && typeof onToken === 'function') {
        // Char-by-char streaming so a pauseAfter lands EXACTLY (never spanning a delimiter like </think>).
        const chars = [...outText];
        let acc = '';
        let paused = false;
        for (const c of chars) {
          if (stopRequested) break; // native abort: no further tokens after stopCompletion()
          acc += c;
          onToken({ token: c, content: acc });
          if (pending.pauseAfter && !paused && acc.endsWith(pending.pauseAfter)) {
            paused = true;
            await new Promise<void>((res) => { releaseFn = res; }); // HOLD until releaseStream() or stopCompletion()
          }
        }
      }
      // Device-faithful mid/end-stream fatal decode failure: llama_decode fails AFTER some tokens
      // streamed (B13 wire: tokens flow, then `llama_decode: failed to decode, ret = -1` →
      // "Failed to evaluate chunks"). Distinct from throwMessage (fails at the very start): throwAfter
      // reproduces the case where the spinner is already up + streaming when the runtime dies.
      if (pending.throwAfter) throw new Error(pending.throwAfter);
      // Defaults model a NORMAL complete turn (stopped on EOS, under the cap); a scripted completionMeta
      // overrides them to model a truncated turn (B15: stopped_eos=false, stopped_limit=1 at n_predict).
      const meta = pending.completionMeta ?? {};
      // An aborted completion carries the device wire shape: interrupted=true, no EOS, and only
      // what streamed before the stop (tool_calls are dropped — the turn never finished them).
      if (stopRequested) {
        return {
          text: '', content: '', tool_calls: undefined,
          interrupted: true,
          tokens_predicted: 0, tokens_evaluated: 4,
          stopped_eos: false, stopped_limit: 0, truncated: false,
          timings: { predicted_per_token_ms: 50, predicted_per_second: 20 },
        };
      }
      return {
        text: outText,
        content: outText,
        tool_calls: pending.toolCalls,
        tokens_predicted: meta.tokens_predicted ?? 8, tokens_evaluated: 4,
        stopped_eos: meta.stopped_eos ?? true,
        stopped_limit: meta.stopped_limit ?? 0,
        truncated: meta.truncated ?? false,
        timings: { predicted_per_token_ms: 50, predicted_per_second: 20 },
      };
    }),
    stopCompletion: jest.fn(async () => {
      stopRequested = true;
      const f = releaseFn; releaseFn = null; f?.(); // release a held mid-stream pause so the abort lands
    }),
    // Releasing the native context frees its memory — but the OS reclaims it SHORTLY AFTER release()
    // returns (device-faithful), not synchronously. Defer the free so the reclaim barrier captures the
    // still-high footprint as its baseline and then observes the drop on a later poll (as on device).
    release: jest.fn(async () => { setTimeout(() => onRelease?.(), 50); }),
    tokenize: jest.fn().mockResolvedValue({ tokens: [1, 2, 3] }),
    initMultimodal: jest.fn().mockResolvedValue(false),
    // The post-init multimodal probe. A scripted hold parks the caller here — the real device's
    // window between context init and capability detection — until releaseMultimodalHold().
    getMultimodalSupport: jest.fn(async () => {
      if (mmHoldPending) {
        mmHoldPending = false;
        mmHoldEngaged = true;
        await new Promise<void>((res) => { mmHoldRelease = res; });
        mmHoldEngaged = false;
      }
      return { vision: false, audio: false };
    }),
    // Embedding boundary (embedding-model contexts, initLlama({embedding:true})): return a device-shaped
    // 384-dim vector derived from the text so RAG cosine ranking is real. Matches all-MiniLM-L6-v2 (384).
    embedding: jest.fn(async (text: string) => ({
      embedding: Array.from({ length: 384 }, (_v, i) => Math.sin(i + String(text).length * 0.1)),
    })),
  };
  // The service reads context.model.chatTemplates.jinja to decide tool-calling support.
  (context as Record<string, unknown>).model = {
    nParams: 1_000_000,
    chatTemplates: { jinja: { defaultCaps: { toolCalls: true }, toolUse: true, toolUseCaps: { toolCalls: true } } },
    // Device-faithful: a real llama.rn context exposes the GGUF chat_template in model.metadata.
    // supportsNativeThinking derives the Thinking capability from the reasoning delimiters in THIS
    // template — NOT from Jinja support. Default carries a <think> marker (reasoning-capable, matching
    // the prior harness default); a test passes a plain template (e.g. Mistral's tool-use template,
    // no markers) to assert the Thinking toggle stays hidden.
    metadata: { 'tokenizer.chat_template': chatTemplate ?? '{{bos}}<think>\n{{reasoning}}\n</think>{{content}}' },
  };

  const module: Record<string, jest.Mock> = {
    // Faithful to llama.rn/llama.cpp: the native loader reports gpu=true (+ the offload device
    // list) when it actually offloaded layers (n_gpu_layers > 0), and gpu=false for a pure-CPU
    // init. Echo that from the requested load params so the REAL captureGpuInfo → GenerationMeta
    // path surfaces the true backend — EMERGENT from the settings→load flow, never programmed.
    initLlama: jest.fn(async (params?: Record<string, unknown>) => {
      const n = Number((params?.n_gpu_layers as number) ?? 0);
      if (initHoldPending) {
        initHoldPending = false;
        await new Promise<void>((res) => { initHoldRelease = res; });
      }
      // A model that fails to load on EVERY backend (corrupt file / unsupported arch) — all 3 attempts reject.
      if (initFails) throw new Error('Failed to load model: unsupported architecture');
      if (initFailsLeft > 0) { initFailsLeft -= 1; throw new Error('Failed to load model'); }
      // Device-faithful GPU/HTP init failure: a hung/timed-out accelerator init rejects, so the real
      // initContextWithFallback falls back to the CPU attempt (which requests n_gpu_layers:0 and succeeds).
      if (gpuInitFails && n > 0) throw new Error('GPU context init timed out after 8000ms');
      const devices = Array.isArray(params?.devices) ? (params!.devices as string[]) : [];
      (context as Record<string, unknown>).gpu = n > 0;
      (context as Record<string, unknown>).devices = n > 0 ? devices : [];
      (context as Record<string, unknown>).reasonNoGPU = n > 0 ? '' : 'gpu layers not requested';
      return context;
    }),
    releaseContext: jest.fn().mockResolvedValue(undefined),
    completion: jest.fn().mockResolvedValue({ text: '' }),
    stopCompletion: jest.fn().mockResolvedValue(undefined),
    tokenize: jest.fn().mockResolvedValue({ tokens: [1, 2, 3] }),
    detokenize: jest.fn().mockResolvedValue({ text: '' }),
  };

  return {
    module, calls,
    scriptCompletion: (r) => { pending = { text: r.text ?? '', toolCalls: r.toolCalls, throwMessage: r.throwMessage, throwAfter: r.throwAfter, pauseAfter: r.pauseAfter, holdBeforeStream: r.holdBeforeStream, thinkingText: r.thinkingText, reasoning: r.reasoning, completionMeta: r.completionMeta }; },
    releaseStream: () => { const f = releaseFn; releaseFn = null; f?.(); },
    scriptGpuInitFailure: (fail = true) => { gpuInitFails = fail; },
    scriptInitFailure: (fail = true) => { initFails = fail; },
    failNextInits: (count) => { initFailsLeft = count; },
    holdNextInit: () => { initHoldPending = true; },
    releaseInit: () => { const f = initHoldRelease; initHoldRelease = null; f?.(); },
    initHoldActive: () => initHoldRelease !== null,
    scriptEmbedding: (vectorFor) => { context.embedding.mockImplementation(async (text: string) => ({ embedding: await vectorFor(String(text)) })); },
    scriptMultimodalHold: () => { mmHoldPending = true; },
    releaseMultimodalHold: () => { const f = mmHoldRelease; mmHoldRelease = null; f?.(); },
    multimodalHoldActive: () => mmHoldEngaged,
  };
}

// ---------------------------------------------------------------------------
// Fake: diffusion native (NativeModules.LocalDreamModule / CoreMLDiffusionModule). Destructured at
// import in src/services/localDreamGenerator.ts (DiffusionModule = Platform.select). generateImage
// ECHOES the width/height/seed it was called with (native renders at the requested size), so the REAL
// imageGenerationService's size/guidance flooring surfaces in the rendered generation-meta.
// ---------------------------------------------------------------------------

/** Where the native module keeps rendered images (filesDir/generated_images). */
const IMAGE_DIR = '/generated_images';

export interface DiffusionFake {
  module: Record<string, jest.Mock>;
  /** Every generateImage nativeParams, for arg-level cross-checks if needed. */
  calls: { generateImage: Array<Record<string, unknown>> };
  /** Put a rendered image on the phone's disk where the native module keeps it (needs { fs: true }). */
  seedImage(id: string): string;
  /** Whether the image's file is still on the disk. */
  hasImage(id: string): Promise<boolean>;
}

function makeDiffusionFake(seedFile?: (path: string, sizeBytes: number) => void, fs?: { exists: (p: string) => Promise<boolean>; unlink: (p: string) => Promise<void> }): DiffusionFake {
  const calls: DiffusionFake['calls'] = { generateImage: [] };
  let seedCounter = 0;
  const module: Record<string, jest.Mock> = {
    isModelLoaded: jest.fn().mockResolvedValue(true),
    getLoadedModelPath: jest.fn().mockResolvedValue(null),
    loadModel: jest.fn().mockResolvedValue(true),
    unloadModel: jest.fn().mockResolvedValue(true),
    cancelGeneration: jest.fn().mockResolvedValue(true),
    getGeneratedImages: jest.fn().mockResolvedValue([]),
    deleteGeneratedImage: jest.fn().mockResolvedValue(true),
    hasOpenCLCache: jest.fn().mockResolvedValue(true),
    clearOpenCLCache: jest.fn().mockResolvedValue(0),
    getConstants: jest.fn().mockReturnValue({
      DEFAULT_STEPS: 8, DEFAULT_GUIDANCE_SCALE: 7.5, DEFAULT_WIDTH: 512, DEFAULT_HEIGHT: 512,
      SUPPORTED_WIDTHS: [256, 512], SUPPORTED_HEIGHTS: [256, 512],
    }),
    generateImage: jest.fn((nativeParams: Record<string, unknown>) => {
      calls.generateImage.push(nativeParams);
      seedCounter += 1;
      const imagePath = `/generated/img-${seedCounter}.png`;
      // The real native module writes the rendered PNG to disk — mirror that so the app's
      // downstream file reads (save-to-gallery, thumbnails) find a real file.
      seedFile?.(imagePath, 1024);
      // Native renders at exactly the requested size — echo it back so the meta reflects reality.
      return Promise.resolve({
        id: `img-${seedCounter}`,
        imagePath,
        width: nativeParams.width,
        height: nativeParams.height,
        seed: nativeParams.seed ?? seedCounter,
      });
    }),
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  };
  // With a disk, delete works as on the phone: the file goes, and an id with no file is rejected NOT_FOUND.
  const imagePath = (id: string) => `${IMAGE_DIR}/${id}.png`;
  if (fs && seedFile) {
    module.deleteGeneratedImage.mockImplementation(async (id: string) => {
      if (!(await fs.exists(imagePath(id)))) throw Object.assign(new Error(`Image not found: ${id}`), { code: 'NOT_FOUND' });
      await fs.unlink(imagePath(id));
      return true;
    });
  }
  const seedImage = (id: string) => { seedFile?.(imagePath(id), 1024); return imagePath(id); };
  const hasImage = async (id: string) => fs ? fs.exists(imagePath(id)) : false;
  return { module, calls, seedImage, hasImage };
}

// ---------------------------------------------------------------------------
// Fake: background-download native (NativeModules.DownloadManagerModule). Destructured at import in
// backgroundDownloadService. A stateful active-download set + a driveable event emitter
// (DownloadProgress/Complete/Error). simulateRelaunch() drops the in-memory rows to model an app-kill
// (Android WorkManager survives some; iOS URLSession loses them) so hydrate/reconcile runs against reality.
// ---------------------------------------------------------------------------

export interface DownloadRow {
  downloadId: string; fileName?: string; modelId?: string; modelType?: string;
  status?: string; bytesDownloaded?: number; totalBytes?: number;
}

export interface DownloadFake {
  module: Record<string, jest.Mock>;
  events: FakeEmitterHandle;
  /** Put a row into the native active set (as if a download were in flight). */
  seedActive(row: DownloadRow): void;
  /** Currently-active native rows. */
  active(): DownloadRow[];
  /** Model an app-kill: iOS URLSession loses its rows; pass {survive} for Android WorkManager rows. */
  simulateRelaunch(opts?: { survive?: string[] }): void;
}

function makeDownloadFake(handle: FakeEmitterHandle): DownloadFake {
  const rows = new Map<string, DownloadRow>();
  const module: Record<string, jest.Mock> = {
    startDownload: jest.fn(async (params: DownloadRow) => {
      const row: DownloadRow = { status: 'running', bytesDownloaded: 0, totalBytes: 0, ...params, downloadId: params.downloadId ?? `dl-${rows.size + 1}` };
      rows.set(row.downloadId, row);
      return row;
    }),
    cancelDownload: jest.fn(async (id: string) => { rows.delete(id); }),
    retryDownload: jest.fn(async () => {}),
    getActiveDownloads: jest.fn(async () => [...rows.values()]),
    moveCompletedDownload: jest.fn(async (_id: string, target: string) => target),
    startProgressPolling: jest.fn(),
    stopProgressPolling: jest.fn(),
    requestNotificationPermission: jest.fn(),
    isBatteryOptimizationIgnored: jest.fn(async () => true),
    requestBatteryOptimizationIgnore: jest.fn(),
    excludePathFromBackup: jest.fn(async () => true),
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  };
  return {
    module,
    events: handle,
    seedActive: (row) => rows.set(row.downloadId, { status: 'running', ...row }),
    active: () => [...rows.values()],
    simulateRelaunch: (opts) => {
      const survive = new Set(opts?.survive ?? []);
      [...rows.keys()].forEach(k => { if (!survive.has(k)) rows.delete(k); });
    },
  };
}

// ---------------------------------------------------------------------------
// Fake: whisper.rn (STT). initWhisper returns a driveable CONTEXT (whisperService calls
// this.context.transcribeRealtime / transcribeFile). Realtime is the chat-mode hold-to-talk path; the
// fake lets the test emit device-shaped RealtimeTranscribeEvents ({ isCapturing, data:{result}, ... }) so
// the REAL whisperService → useWhisperTranscription → onTranscript → input wiring runs on top. transcribeFile
// is the voice-mode path. Opt-in ({ whisper: true }); overrides the dumb global jest.setup whisper.rn mock.
// ---------------------------------------------------------------------------

export interface WhisperFake {
  module: Record<string, jest.Mock>;
  /** Emit a device-shaped realtime event to the LIVE subscriber (isCapturing:true = partial; false = final).
   *  Pass { noData: true } to model the B26 device symptom (spoke, but the mic captured no audio). */
  emitRealtime(opts: { text?: string; isCapturing: boolean; recordingTime?: number; noData?: boolean }): void;
  /** Set what the NEXT transcribeFile resolves with (voice-mode path). */
  setFileTranscript(text: string): void;
  /** True once whisperService has started a realtime session (subscribe wired). */
  hasRealtimeSubscriber(): boolean;
  /** True while the native mic realtime session is CAPTURING — set on transcribeRealtime(), cleared on
   *  its stop() or on release(). Models the device mic: capture continues until explicitly stopped, so a
   *  leaked session (never stopped on navigate-away) reads true. The device-boundary residue for B11. */
  realtimeActive(): boolean;
  /** HOLD the next model load (initWhisper) open until releaseLoad() — the device-shaped load window a
   *  real ggml init has (seconds on device), so an in-flight tap-triggered load is observable. One-shot. */
  holdNextLoad(): void;
  /** Release a load held via holdNextLoad(). No-op if not held. */
  releaseLoad(): void;
}

function makeWhisperFake(): WhisperFake {
  let realtimeCb: ((evt: unknown) => void) | null = null;
  let fileTranscript = 'Transcribed text';
  let rtActive = false; // the native mic session is capturing until stop()/release()
  // Load hold: opens the in-flight model-load window a real (seconds-long) ggml init has.
  let loadHoldPending = false;
  let loadHoldRelease: (() => void) | null = null;
  const context: Record<string, jest.Mock> = {
    // Faithful to whisper.rn: transcribe(path, opts) returns { stop, promise }, the promise resolving to
    // { result, segments } — this is the method whisperService.transcribeFile (the voice-mode file path) drives.
    transcribe: jest.fn((_path: string) => ({
      stop: jest.fn(async () => {}),
      promise: Promise.resolve({ result: fileTranscript, segments: [{ text: fileTranscript, t0: 0, t1: 100 }] }),
    })),
    transcribeFile: jest.fn(async () => ({ result: fileTranscript, segments: [{ text: fileTranscript, t0: 0, t1: 100 }] })),
    transcribeRealtime: jest.fn(async () => {
      rtActive = true; // native mic session starts capturing
      return {
        stop: jest.fn(async () => { rtActive = false; /* native stop; test drives the final event explicitly */ }),
        subscribe: (cb: (evt: unknown) => void) => { realtimeCb = cb; },
      };
    }),
    release: jest.fn(async () => { realtimeCb = null; rtActive = false; }),
    bench: jest.fn(async () => ''),
  };
  const module: Record<string, jest.Mock> = {
    initWhisper: jest.fn(async () => {
      // A scripted hold parks the caller INSIDE the native load — the real device's
      // in-flight window between the load intent and readiness — until releaseLoad().
      if (loadHoldPending) {
        loadHoldPending = false;
        await new Promise<void>((res) => { loadHoldRelease = res; });
      }
      return context;
    }),
    releaseAllWhisper: jest.fn(async () => {}),
    // Some call sites read module-level too; mirror the context.
    transcribeFile: context.transcribeFile,
  };
  return {
    module,
    emitRealtime: ({ text, isCapturing, recordingTime, noData }) => {
      if (!realtimeCb) return;
      realtimeCb({
        isCapturing,
        data: noData ? undefined : { result: text ?? '', segments: text ? [{ text, t0: 0, t1: 100 }] : [] },
        processTime: 10,
        recordingTime: recordingTime ?? 500,
      });
    },
    setFileTranscript: (t) => { fileTranscript = t; },
    hasRealtimeSubscriber: () => realtimeCb != null,
    realtimeActive: () => rtActive,
    holdNextLoad: () => { loadHoldPending = true; },
    releaseLoad: () => { const f = loadHoldRelease; loadHoldRelease = null; f?.(); },
  };
}

// ---------------------------------------------------------------------------
// Fake: FieldkitSpeech (NativeModules.FieldkitSpeech — Android system TextToSpeech). A recorder of the
// calls the speech service makes plus a driveable event emitter (FieldkitSpeech_start/done/stopped/error).
// It enforces the same boundary rules the native module does and nothing more: getVoices/setVoice/speak
// reject NOT_BOUND until init() resolved with bound:true; setVoice accepts only an offline, installed
// voice; speak rejects NOT_OFFLINE while the current voice is not one. Utterance events are NOT emitted on
// speak — the test emits done/stopped/error itself, so it owns when speech "finishes". Opt-in
// (installNativeBoundary({ speech })); absent otherwise, which is how a device without the module looks.
// ---------------------------------------------------------------------------

export interface SpeechFakeOptions {
  /** The voices on the device. Read live, so a test can model a voice install by mutating this array. */
  voices?: SpeechVoice[];
  maxInputLength?: number;
  /** false = no engine could be bound (init resolves bound:false). Default true. */
  bound?: boolean;
  enginePackage?: string;
}

export interface SpeechFake {
  module: Record<string, jest.Mock>;
  /** Every speak() / setVoice() attempt, accepted or not, with the arguments the service passed. */
  calls: { speak: { text: string; utteranceId: string }[]; setVoice: string[] };
  /** Drive a native event, e.g. emit('FieldkitSpeech_done', { utteranceId }). */
  emit(event: string, payload: object): void;
  /** HOLD the next init() open until releaseInit() — the window a real engine bind takes. One-shot. */
  holdNextInit(): void;
  /** Release an init held via holdNextInit(). No-op if not held. */
  releaseInit(): void;
  /** Replace the voices on the device, e.g. to model the user installing one: the next getVoices() returns them. */
  setVoices(voices: SpeechVoice[]): void;
}

const DEFAULT_SPEECH_VOICES: SpeechVoice[] = [
  { id: 'en-us-offline', name: 'English US', language: 'en-US', networkRequired: false, notInstalled: false, quality: 400 },
  { id: 'en-us-network', name: 'English US (network)', language: 'en-US', networkRequired: true, notInstalled: false, quality: 500 },
];

/** An RN promise rejection: an Error carrying the native `code`. */
const nativeError = (code: string, message: string) => Object.assign(new Error(message), { code });

function makeSpeechFake(handle: FakeEmitterHandle, opts: SpeechFakeOptions): SpeechFake {
  let voices = opts.voices ?? DEFAULT_SPEECH_VOICES;
  const bound = opts.bound ?? true;
  const calls: SpeechFake['calls'] = { speak: [], setVoice: [] };
  const isOffline = (v: SpeechVoice) => !v.networkRequired && !v.notInstalled;
  let engineBound = false; // true once init() resolved with bound:true; init() releases the engine first
  // An engine's untouched default voice is the worst case: a voice that is not usable offline if one exists.
  let currentVoice: SpeechVoice | undefined = voices.find(v => !isOffline(v)) ?? voices[0];
  let initHoldPending = false;
  let initHoldRelease: (() => void) | null = null;
  const requireBound = () => { if (!engineBound) throw nativeError('NOT_BOUND', 'Speech engine is not bound'); };

  const module: Record<string, jest.Mock> = {
    init: jest.fn(async () => {
      engineBound = false;
      if (initHoldPending) {
        initHoldPending = false;
        await new Promise<void>((res) => { initHoldRelease = res; });
      }
      engineBound = bound;
      return { bound, enginePackage: bound ? (opts.enginePackage ?? 'com.google.android.tts') : null, maxInputLength: opts.maxInputLength ?? 4000 };
    }),
    getVoices: jest.fn(async () => { requireBound(); return voices.map(v => ({ ...v })); }),
    setVoice: jest.fn(async (id: string) => {
      requireBound();
      calls.setVoice.push(id);
      const voice = voices.find(v => v.id === id);
      if (!voice || !isOffline(voice)) return false;
      currentVoice = voice;
      return true;
    }),
    speak: jest.fn(async (text: string, utteranceId: string) => {
      calls.speak.push({ text, utteranceId });
      requireBound();
      if (!currentVoice || !isOffline(currentVoice)) throw nativeError('NOT_OFFLINE', 'The current voice needs a network connection or is not installed');
    }),
    stop: jest.fn(async () => {}),
    openVoiceInstaller: jest.fn(async () => {}),
    // RN's NativeEventEmitter calls these on the module.
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  };

  return {
    module,
    calls,
    emit: (event, payload) => handle.emit(event, payload),
    holdNextInit: () => { initHoldPending = true; },
    releaseInit: () => { const f = initHoldRelease; initHoldRelease = null; f?.(); },
    setVoices: (next) => { voices = next; },
  };
}

// ---------------------------------------------------------------------------
// Fake: FieldkitCalendar (NativeModules.FieldkitCalendar — Android calendar provider + insert form) and the
// READ_CALENDAR prompt behind PermissionsAndroid. A data source and recorder that enforces the module's own
// rules and nothing more: queryInstances rejects PERMISSION until access is granted and INVALID_RANGE for a
// bad range, returns the seeded events that overlap the range (begin order, limit clamped to 1..50) with
// exactly the native keys; openInsertForm rejects INVALID_EVENT like the module and NO_CALENDAR_APP when no
// calendar app is installed. Opt-in (installNativeBoundary({ calendar })); absent, it models a device
// without the module (iOS).
// ---------------------------------------------------------------------------

export interface CalendarFakeEvent {
  id?: string;
  title?: string | null;
  begin: number;
  end: number;
  allDay?: boolean;
  location?: string | null;
  calendarName?: string | null;
}

export interface CalendarFakeOptions {
  /** The events on the device calendar (times in epoch ms). */
  events?: CalendarFakeEvent[];
  /** No calendar app is installed: openInsertForm rejects NO_CALENDAR_APP. */
  noApp?: boolean;
  /** How the user answers the READ_CALENDAR prompt; a list answers successive prompts, its last answer
   *  repeating. Default 'granted'. */
  permission?: 'granted' | 'denied' | Array<'granted' | 'denied'>;
}

export interface CalendarFake {
  module: Record<string, jest.Mock>;
  /** Every queryInstances / openInsertForm call, with the arguments the service passed. */
  calls: { queryInstances: unknown[][]; openInsertForm: unknown[][] };
  /** The PermissionsAndroid.request / check stubs (READ_CALENDAR answered here, other permissions passed on). */
  permissions: { request: jest.Mock; check: jest.Mock };
  /** Change READ_CALENDAR from outside the app, as Android settings do (e.g. revoke it while the tool is on). */
  setPermission(state: 'granted' | 'denied'): void;
}

const READ_CALENDAR_PERMISSION = 'android.permission.READ_CALENDAR';

function makeCalendarFake(opts: CalendarFakeOptions, others: { request?: (...a: unknown[]) => unknown; check?: (...a: unknown[]) => unknown }): CalendarFake {
  const answers = ([] as Array<'granted' | 'denied'>).concat(opts.permission ?? 'granted');
  let granted = false; // not asked yet
  const calls: CalendarFake['calls'] = { queryInstances: [], openInsertForm: [] };
  const blankToNull = (s: string | null | undefined) => (s && s.trim() ? s : null);
  const finite = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
  const module: Record<string, jest.Mock> = {
    queryInstances: jest.fn(async (beginMs: number, endMs: number, limit: number) => {
      calls.queryInstances.push([beginMs, endMs, limit]);
      if (!finite(beginMs) || !finite(endMs) || endMs < beginMs) throw nativeError('INVALID_RANGE', 'The time range is not valid');
      if (!granted) throw nativeError('PERMISSION', 'Calendar access has not been granted');
      return (opts.events ?? [])
        .filter(e => e.begin <= endMs && e.end >= beginMs)
        .sort((a, b) => a.begin - b.begin)
        .slice(0, Math.min(50, Math.max(1, Math.trunc(limit))))
        .map((e, i) => ({
          id: e.id ?? `${i + 1}-${e.begin}`, title: e.title ?? '', begin: e.begin, end: e.end, allDay: !!e.allDay,
          location: blankToNull(e.location), calendarName: blankToNull(e.calendarName),
        }));
    }),
    openInsertForm: jest.fn(async (event: Record<string, unknown>) => {
      calls.openInsertForm.push([event]);
      const title = typeof event.title === 'string' ? event.title.trim() : '';
      if (!title || !finite(event.beginMs) || !finite(event.endMs) || (event.endMs as number) < (event.beginMs as number)) {
        throw nativeError('INVALID_EVENT', 'The event needs a title, a start and an end');
      }
      if (opts.noApp) throw nativeError('NO_CALENDAR_APP', 'No calendar app is available on this device');
      return true;
    }),
  };
  const permissions = {
    request: jest.fn(async (permission: string, ...rest: unknown[]) => {
      if (permission !== READ_CALENDAR_PERMISSION) return others.request?.(permission, ...rest) ?? 'denied';
      const answer = answers.length > 1 ? answers.shift()! : answers[0];
      granted = answer === 'granted';
      return answer;
    }),
    check: jest.fn(async (permission: string, ...rest: unknown[]) => {
      if (permission !== READ_CALENDAR_PERMISSION) return others.check?.(permission, ...rest) ?? false;
      return granted;
    }),
  };
  return { module, calls, permissions, setPermission: (state) => { granted = state === 'granted'; } };
}

// ---------------------------------------------------------------------------
// Fake: RAM sensor. DeviceMemoryModule.getMemoryInfo() (dynamic access in hardware.ts) +
// react-native-device-info.getTotalMemory. Seed exact device numbers; the REAL memoryBudget runs.
// ---------------------------------------------------------------------------

export interface RamProfile {
  platform: 'ios' | 'android';
  /** Total physical RAM in bytes. */
  totalBytes: number;
  /** Truly-free RAM right now, in bytes (os_proc_available). */
  availBytes: number;
}

export const GB = 1024 * 1024 * 1024;
export const MB = 1024 * 1024;

// ---------------------------------------------------------------------------
// Fake: react-native-fs — a stateful in-memory filesystem (the REAL device leaf we can't run in node).
// Replaces the dumb global jest.setup stub (exists→false / readDir→[]) so the real listing/scan/
// integrity/finalize logic runs against a true disk the test seeds. Opt-in (installNativeBoundary({fs}))
// so it never perturbs tests that don't touch the filesystem.
// ---------------------------------------------------------------------------

/** A string or { status: 2xx, body } is written to toFile and resolves; any other status resolves with that status
 *  and writes no file, as react-native-fs does on Android; { failAfter } writes that partial text, then rejects.
 *  `contentLength` is the length the server declares (default: the body's real length; -1 for none). */
type DownloadResponse =
  | string | { status: number; body?: string; contentLength?: number } | { failAfter: string }
  /** A server that honours Range: 206 with the rest of `ranged` and a Content-Range header, else the whole body. */
  | { ranged: string };
type DownloadProgress = { jobId: number; bytesWritten: number; contentLength: number };
type DownloadBegin = { jobId: number; statusCode: number; contentLength: number; headers: Record<string, string> };
interface DownloadOptions {
  fromUrl: string; toFile: string; headers?: Record<string, string>;
  begin?: (r: DownloadBegin) => void; progress?: (r: DownloadProgress) => void;
}

/** What getFSInfo reports: free and total bytes, or 'fail' to reject like a phone that cannot say. */
export type FsInfoOption = { freeSpace: number; totalSpace: number } | 'fail';

export interface FsFake {
  module: Record<string, unknown>;
  /** Seed a file on the virtual disk with an exact byte size (for truncated/partial-file cases). */
  seedFile(path: string, sizeBytes: number): void;
  /** Seed a directory so exists()/readDir() see it even when empty. */
  seedDir(path: string): void;
  /** Seed a file shipped inside the APK (android/app/src/main/assets/<assetPath>), read by copyFileAssets. */
  seedAsset(assetPath: string, contents: string): void;
  /** What a URL serves to downloadFile. A string is a 200 body; an unseeded URL fails like no connection.
   *  Seeding the same URL again replaces what it serves. */
  seedDownload(url: string, response: DownloadResponse): void;
  /** The free space getFSInfo reports, in bytes (default: plenty, 64 GB). */
  setFreeSpace(bytes: number): void;
  DocumentDirectoryPath: string;
}

function makeFsFake(fsInfo?: FsInfoOption): FsFake {
  const DocumentDirectoryPath = '/docs';
  // Backed by memfs — a REAL in-memory filesystem engine does the storage/tree work; this only maps the
  // react-native-fs API onto it. (Off-the-shelf fake engine, per the plan, not a hand-rolled tree.)
   
  const { Volume } = require('memfs');
  const vol = Volume.fromJSON({});
  vol.mkdirSync(DocumentDirectoryPath, { recursive: true });

  const norm = (p: string) => p.replace(/^file:\/\//, '').replace(/\/+$/, '') || '/';
  const base = (p: string) => norm(p).slice(norm(p).lastIndexOf('/') + 1);
  const mkStat = (p: string, st: { size: number; isFile(): boolean; isDirectory(): boolean; mtime: Date }) => ({
    path: norm(p), name: base(p), size: Number(st.size),
    isFile: () => st.isFile(), isDirectory: () => st.isDirectory(), mtime: st.mtime,
  });

  const seedFile = (path: string, sizeBytes: number) => {
    const p = norm(path);
    vol.mkdirSync(p.slice(0, p.lastIndexOf('/')) || '/', { recursive: true });
    vol.writeFileSync(p, Buffer.alloc(sizeBytes));
  };
  const seedDir = (path: string) => vol.mkdirSync(norm(path), { recursive: true });
  // APK assets live outside the app's writable dirs; copyFileAssets is the only way to read them.
  const ASSETS = '/android_asset';
  const seedAsset = (assetPath: string, contents: string) => {
    const p = `${ASSETS}/${assetPath}`;
    vol.mkdirSync(p.slice(0, p.lastIndexOf('/')), { recursive: true });
    vol.writeFileSync(p, contents);
  };
  // What each URL serves to downloadFile. Unseeded URLs fail like a device with no connection.
  const downloads = new Map<string, DownloadResponse>();
  const seedDownload = (url: string, response: DownloadResponse) => { downloads.set(url, response); };
  // Like react-native-fs: downloadFile returns { jobId, promise } at once and the native side calls begin and
  // progress later; stopDownload(jobId) rejects that job's promise and stops any further writes.
  let lastJobId = 0;
  let freeSpace = fsInfo && fsInfo !== 'fail' ? fsInfo.freeSpace : 64 * GB;
  const totalSpace = fsInfo && fsInfo !== 'fail' ? fsInfo.totalSpace : 256 * GB;
  const stopped = new Set<number>();
  const later = () => new Promise<void>(resolve => setImmediate(resolve));
  const abortIfStopped = (jobId: number) => { if (stopped.has(jobId)) throw new Error('Download has been aborted'); };
  const runDownload = async (jobId: number, opts: DownloadOptions) => {
    await later();
    abortIfStopped(jobId);
    const served = downloads.get(opts.fromUrl);
    if (served === undefined) throw new Error('Network request failed');
    const to = norm(opts.toFile);
    vol.mkdirSync(to.slice(0, to.lastIndexOf('/')) || '/', { recursive: true });
    if (typeof served === 'object' && 'failAfter' in served) {
      vol.writeFileSync(to, served.failAfter);
      throw new Error('Network request failed');
    }
    if (typeof served === 'object' && 'ranged' in served) {
      const from = Number(/^bytes=(\d+)-$/.exec(opts.headers?.Range ?? '')?.[1] ?? 0);
      const whole = Buffer.from(served.ranged);
      const rest = whole.subarray(from);
      opts.begin?.({
        jobId, statusCode: from > 0 ? 206 : 200, contentLength: rest.length,
        headers: from > 0 ? { 'Content-Range': `bytes ${from}-${whole.length - 1}/${whole.length}` } : {},
      });
      await later();
      abortIfStopped(jobId);
      vol.writeFileSync(to, rest);
      opts.progress?.({ jobId, bytesWritten: rest.length, contentLength: rest.length });
      await later();
      abortIfStopped(jobId);
      return { jobId, statusCode: from > 0 ? 206 : 200, bytesWritten: rest.length };
    }
    const statusCode = typeof served === 'string' ? 200 : served.status;
    const body = typeof served === 'string' ? served : (served.body ?? '');
    const bytesWritten = Buffer.byteLength(body);
    const contentLength = typeof served === 'string' ? bytesWritten : (served.contentLength ?? bytesWritten);
    opts.begin?.({ jobId, statusCode, contentLength, headers: {} });
    await later();
    abortIfStopped(jobId);
    if (statusCode < 200 || statusCode > 299) return { jobId, statusCode, bytesWritten: 0 };
    vol.writeFileSync(to, body);
    opts.progress?.({ jobId, bytesWritten, contentLength });
    await later();
    abortIfStopped(jobId);
    return { jobId, statusCode, bytesWritten };
  };

  const module: Record<string, unknown> = {
    DocumentDirectoryPath,
    CachesDirectoryPath: '/caches',
    exists: jest.fn(async (p: string) => vol.existsSync(norm(p))),
    mkdir: jest.fn(async (p: string) => { vol.mkdirSync(norm(p), { recursive: true }); }),
    readDir: jest.fn(async (p: string) => {
      const dir = norm(p);
      return (vol.readdirSync(dir) as string[]).map((name) => {
        const full = `${dir}/${name}`;
        return mkStat(full, vol.statSync(full) as never);
      });
    }),
    stat: jest.fn(async (p: string) => mkStat(p, vol.statSync(norm(p)) as never)),
    writeFile: jest.fn(async (p: string, contents: string) => {
      const np = norm(p);
      vol.mkdirSync(np.slice(0, np.lastIndexOf('/')) || '/', { recursive: true });
      vol.writeFileSync(np, String(contents ?? ''));
    }),
    readFile: jest.fn(async (p: string) => vol.readFileSync(norm(p), 'utf8')),
    // A base64 read returns the file's real bytes (a resumed download joins its tail that way); any other read is a model header.
    read: jest.fn(async (p: string, length: number, position: number, encoding?: string) =>
      (encoding === 'base64' ? Buffer.from(vol.readFileSync(norm(p)) as Buffer).subarray(position, position + length).toString('base64') : 'GGUF')),
    appendFile: jest.fn(async (p: string, contents: string, encoding?: string) => {
      vol.appendFileSync(norm(p), encoding === 'base64' ? Buffer.from(contents, 'base64') : contents);
    }),
    unlink: jest.fn(async (p: string) => { vol.rmSync(norm(p), { recursive: true, force: true }); }),
    moveFile: jest.fn(async (from: string, to: string) => { vol.renameSync(norm(from), norm(to)); }),
    copyFile: jest.fn(async (from: string, to: string) => { vol.copyFileSync(norm(from), norm(to)); }),
    copyFileAssets: jest.fn(async (from: string, to: string) => { vol.copyFileSync(`${ASSETS}/${from}`, norm(to)); }),
    hash: jest.fn(async (p: string, algorithm: string) =>
      require('crypto').createHash(algorithm).update(vol.readFileSync(norm(p))).digest('hex')),
    downloadFile: jest.fn((opts: DownloadOptions) => {
      lastJobId += 1;
      return { jobId: lastJobId, promise: runDownload(lastJobId, opts) };
    }),
    stopDownload: jest.fn((jobId: number) => { stopped.add(jobId); }),
    getFSInfo: jest.fn(async () => {
      if (fsInfo === 'fail') throw new Error('Storage info is not available');
      return { freeSpace, totalSpace };
    }),
  };
  return { module, seedFile, seedDir, seedAsset, seedDownload, setFreeSpace: (bytes: number) => { freeSpace = bytes; }, DocumentDirectoryPath };
}

// ---------------------------------------------------------------------------
// installNativeBoundary — seed the set, then freshly require services/stores on top.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Fake: documents the user grants through the Storage Access Framework (content:// uris) and the
// FieldkitDocumentTree folder listing. Seeded bytes are served by the fs fake's read(path, length, position,
// encoding) as Android's content resolver would; an unknown uri rejects ENOENT (revoked or deleted).
// listFiles(treeUri) lists the seeded documents under the tree. Opt-in (installNativeBoundary({ documents })).
// ---------------------------------------------------------------------------

export interface DocumentsFake {
  module: Record<string, jest.Mock>;
  seed(uri: string, bytes: Uint8Array): void;
  remove(uri: string): void;
  read(uri: string, length: number, position: number, encoding?: string): Promise<string>;
}

function makeDocumentsFake(): DocumentsFake {
  const docs = new Map<string, Uint8Array>();
  return {
    seed: (uri, bytes) => { docs.set(uri, bytes); },
    remove: (uri) => { docs.delete(uri); },
    read: async (uri, length, position, encoding = 'utf8') => {
      const bytes = docs.get(uri);
      if (!bytes) throw Object.assign(new Error(`ENOENT: no such file or directory, open '${uri}'`), { code: 'ENOENT' });
      const slice = Buffer.from(bytes.subarray(position, position + length));
      return slice.toString(encoding === 'base64' ? 'base64' : encoding === 'ascii' ? 'ascii' : 'utf8');
    },
    module: {
      listFiles: jest.fn(async (treeUri: string) => [...docs.entries()]
        .filter(([uri]) => uri.startsWith(`${treeUri}/`))
        .map(([uri, bytes]) => ({ uri, name: decodeURIComponent(uri.slice(uri.lastIndexOf('/') + 1)), size: bytes.length }))),
    },
  };
}

export interface InstallOpts {
  /** RAM profile seeded at the DeviceMemoryModule + device-info leaf. */
  ram?: RamProfile;
  /** Replace the dumb global react-native-fs stub with a stateful in-memory filesystem. */
  fs?: boolean;
  /** What getFSInfo reports (free and total bytes), or 'fail' to reject. Needs { fs: true }. */
  fsInfo?: FsInfoOption;
  /** Install the native PDF text extractor (PDFExtractorModule); a seeded file's contents are its text layer.
   *  Needs { fs: true }. Omit it to model a device without the module. */
  pdf?: boolean;
  /** Replace the global llama.rn stub with a scriptable context (boundary.llama.scriptCompletion). */
  llama?: boolean;
  /** GGUF chat_template exposed on the llama context's model.metadata — drives the REAL
   *  supportsNativeThinking (reasoning-delimiter detection). Omit for the reasoning-capable default;
   *  pass a marker-free template (e.g. Mistral's) to model a non-thinking model. */
  llamaChatTemplate?: string;
  /** Seed a stateful background-download native module (boundary.download). */
  download?: boolean;
  /** Replace the global whisper.rn stub with a driveable STT context (boundary.whisper). */
  whisper?: boolean;
  /** Replace the react-native-audio-api recorder with one that writes its WAV into the fs fake, in the folder
   *  the real recorder uses (<DocumentDirectoryPath>/<subDirectory>). Needs { fs: true }. */
  recorder?: boolean;
  /** Install the FieldkitSpeech native module (boundary.speech). Omit it to model a device without one. */
  speech?: SpeechFakeOptions;
  /** Install the FieldkitCalendar native module and the READ_CALENDAR prompt (boundary.calendar). Omit it to
   *  model a device without the module. */
  calendar?: CalendarFakeOptions;
  /** Serve seeded content:// documents and install the FieldkitDocumentTree folder module (boundary.documents).
   *  Needs { fs: true }. */
  documents?: boolean;
}

export interface NativeBoundary {
  litert: LiteRTFake;
  /** Drive LiteRT native events (litert_token, litert_tool_call, litert_complete, …). */
  litertEvents: FakeEmitterHandle;
  /** Image diffusion native (LocalDream / CoreMLDiffusion). generateImage echoes the requested size. */
  diffusion: DiffusionFake;
  /** Stateful in-memory filesystem — present only when installed with { fs: true }. */
  fs?: FsFake;
  /** Scriptable llama.rn text engine — present only when installed with { llama: true }. */
  llama?: LlamaFake;
  /** Stateful background-download native — present only when installed with { download: true }. */
  download?: DownloadFake;
  /** Driveable whisper STT context — present only when installed with { whisper: true }. */
  whisper?: WhisperFake;
  /** FieldkitSpeech native fake — present only when installed with { speech }. */
  speech?: SpeechFake;
  /** FieldkitCalendar native fake — present only when installed with { calendar }. */
  calendar?: CalendarFake;
  /** Granted content:// documents and the folder module — present only when installed with { documents: true }. */
  documents?: DocumentsFake;
  /** FieldkitScreen native fake (always installed): setKeepScreenOn records what the app asked of the screen. */
  screen: { setKeepScreenOn: jest.Mock };
  /** How many clicks the app has played through react-native-audio-api (one oscillator started each). */
  audioClicks(): number;
  /** Whether any audio context is running, which on the device means an output stream is open and drawing power. */
  audioStreamRunning(): boolean;
  /** RN Linking (its jest mock): openURL records the URL handed to the OS (e.g. a mailto: draft). */
  linking: { openURL: jest.Mock; canOpenURL: jest.Mock };
  /** RN Clipboard (its jest mock): setString records what was copied. */
  clipboard: { setString: jest.Mock; getString: jest.Mock };
  /** The ShareModule native behind RN Share: share records the content and dialog title. */
  share: { share: jest.Mock };
  /** Re-read RAM at the leaf mid-test (e.g. simulate OS pressure between a pre-check and the load). */
  setRam(profile: RamProfile): void;
  /** Fire the OS 'memoryWarning' AppState event the app's residency manager listens to (auto-eviction). */
  emitMemoryWarning(): void;
  /** Fire an AppState 'change' event (e.g. 'active' when the user returns from another app). */
  emitAppStateChange(state: string): void;
}

/**
 * Seed NativeModules + npm-package handles for the given profile, BEFORE requiring services.
 * Call at the very top of a test body (after jest.resetModules is safe — this calls it), then
 * `require()` the screen/services you need so they capture the fakes.
 */
export function installNativeBoundary(opts: InstallOpts = {}): NativeBoundary {
  const ram: RamProfile = opts.ram ?? { platform: 'android', totalBytes: 12 * GB, availBytes: 8 * GB };

  jest.resetModules();

  // A single emitter registry shared by every NativeEventEmitter built over our fake modules.
  const { add, handle } = makeEmitterRegistry();

  // LIVE process-memory state the RAM sensor reports from. Faithful to the device: releasing a model
  // context FREES memory (footprint drops, available rises), so the post-unload reclaim barrier
  // (memoryBudget.awaitMemoryReclaim) observes the drop and resolves — instead of timing out on a
  // frozen snapshot. A released llama context frees roughly a heavy model's worth (~3GB).
  const memState = { availBytes: ram.availBytes, footprintBytes: ram.totalBytes - ram.availBytes };
  const freeModelMemory = () => {
    const freed = Math.min(memState.footprintBytes, 3 * GB);
    memState.footprintBytes -= freed;
    memState.availBytes += freed;
  };

  const litert = makeLiteRTFake(handle);
  const downloadFake = opts.download ? makeDownloadFake(handle) : undefined;

  // Stateful FS: override the dumb global react-native-fs stub BEFORE any service requires it.
  const fsFake = opts.fs ? makeFsFake(opts.fsInfo) : undefined;
  if (fsFake) jest.doMock('react-native-fs', () => fsFake.module);
  const documentsFake = opts.documents && fsFake ? makeDocumentsFake() : undefined;
  if (documentsFake && fsFake) {
    const readFile = fsFake.module.read as (...args: unknown[]) => Promise<string>;
    fsFake.module.read = jest.fn((path: string, length: number, position: number, encoding?: string) =>
      (path.startsWith('content://') ? documentsFake.read(path, length, position, encoding) : readFile(path, length, position, encoding)));
  }

  // Diffusion writes its rendered PNG to the (memfs) disk when fs is present, like the native module.
  const diffusion = makeDiffusionFake(fsFake?.seedFile, fsFake?.module as Parameters<typeof makeDiffusionFake>[1]);

  // Scriptable llama.rn: override the global stub so completion output is under test control.
  const llamaFake = opts.llama ? makeLlamaFake(freeModelMemory, opts.llamaChatTemplate) : undefined;
  if (llamaFake) jest.doMock('llama.rn', () => llamaFake.module);

  // Driveable whisper.rn: override the global stub so realtime/file transcription is under test control.
  const whisperFake = opts.whisper ? makeWhisperFake() : undefined;
  if (whisperFake) jest.doMock('whisper.rn', () => whisperFake.module);

  if (opts.recorder && fsFake) {
    // The global stub's recorder is a jest.fn: give it a recorder that writes a file, as the native one does.
    jest.requireMock('react-native-audio-api').AudioRecorder.mockImplementation(() => {
      let file: { subDirectory: string; fileNamePrefix: string } = { subDirectory: '', fileNamePrefix: '' };
      let path = '';
      return {
        enableFileOutput: (o: typeof file) => { file = o; return { status: 'success', path: '' }; },
        // The native recorder creates its file as soon as it starts.
        start: () => { path = `${fsFake.DocumentDirectoryPath}/${file.subDirectory}/${file.fileNamePrefix}.wav`; fsFake.seedFile(path, 3200); return { status: 'success', path }; },
        stop: () => ({ status: 'success', path, size: 3200, duration: 1 }),
      };
    });
  }

  const speechFake = opts.speech ? makeSpeechFake(handle, opts.speech) : undefined;

   
  const RN = require('react-native');
  const shareModule = { share: jest.fn(async () => ({ action: 'sharedAction' })) };
  RN.NativeModules.ShareModule = shareModule;
  RN.NativeModules.LiteRTModule = litert.module;
  // Both platform names point at the same fake; localDreamGenerator's Platform.select picks one.
  RN.NativeModules.LocalDreamModule = diffusion.module;
  RN.NativeModules.CoreMLDiffusionModule = diffusion.module;
  if (downloadFake) RN.NativeModules.DownloadManagerModule = downloadFake.module;
  if (speechFake) RN.NativeModules.FieldkitSpeech = speechFake.module;
  if (opts.pdf && fsFake) {
    const readFile = fsFake.module.readFile as (p: string) => Promise<string>;
    RN.NativeModules.PDFExtractorModule = {
      extractText: jest.fn(async (p: string, maxChars: number) => (await readFile(p)).slice(0, maxChars)),
      // A drawn page: the PNG's name says which page of which file it is. The file must be there.
      renderPage: jest.fn(async (p: string, page: number, width: number) => {
        await readFile(p);
        return { uri: `file:///cache/pdf-pages/${p.split('/').pop()}-page-${page}.png`, width, height: Math.round(width * 1.3) };
      }),
    };
  }
  // Mic permission is a device boundary: whisper STT refuses to start recording without RECORD_AUDIO
  // granted (whisperService.requestPermissions → PermissionsAndroid.request). Grant it when whisper is
  // installed so the real STT flow runs; the default jest PermissionsAndroid returns undefined (= denied).
  if (whisperFake && RN.PermissionsAndroid) {
    RN.PermissionsAndroid.request = jest.fn().mockResolvedValue(RN.PermissionsAndroid.RESULTS?.GRANTED ?? 'granted');
    RN.PermissionsAndroid.check = jest.fn().mockResolvedValue(true);
  }
  // Calendar access is a device boundary too: the fake answers the READ_CALENDAR prompt and passes any other
  // permission on to the stubs above (or to a denial, like the default jest PermissionsAndroid).
  const calendarFake = opts.calendar && RN.PermissionsAndroid
    ? makeCalendarFake(opts.calendar, { request: whisperFake ? RN.PermissionsAndroid.request : undefined, check: whisperFake ? RN.PermissionsAndroid.check : undefined })
    : undefined;
  if (calendarFake) {
    RN.NativeModules.FieldkitCalendar = calendarFake.module;
    RN.PermissionsAndroid.request = calendarFake.permissions.request;
    RN.PermissionsAndroid.check = calendarFake.permissions.check;
  }
  if (documentsFake) RN.NativeModules.FieldkitDocumentTree = documentsFake.module;
  const screenFake = { setKeepScreenOn: jest.fn() };
  RN.NativeModules.FieldkitScreen = screenFake;
  RN.NativeModules.DeviceMemoryModule = {
    // Live read from memState so a context release (freeModelMemory) is reflected — the reclaim barrier
    // must be able to SEE the footprint drop, exactly as it does on device.
    getMemoryInfo: jest.fn(async () => ({
      processAvailableBytes: memState.availBytes,
      footprintBytes: memState.footprintBytes,
    })),
  };
  Object.defineProperty(RN.Platform, 'OS', { value: ram.platform, configurable: true });
  // OS version leaf: a supported device (Android API 34 / iOS 17). Engines gate feature support on
  // Platform.Version (e.g. Kokoro TTS requires Android >= 26 / iOS >= 17); default undefined reads as
  // unsupported, so seed a real supported version.
  Object.defineProperty(RN.Platform, 'Version', { value: ram.platform === 'android' ? 34 : '17.0', configurable: true });

  // NativeEventEmitter is constructed over the fake module; route its listeners through our registry
  // so the test can drive native events. Use defineProperty (a plain assignment can silently no-op —
  // the react-native namespace export is read-only), the same override trick used for Platform.OS.
  Object.defineProperty(RN, 'NativeEventEmitter', {
    configurable: true,
    value: function FakeNativeEventEmitter() {
      return {
        addListener: (event: string, cb: Listener) => add(event, cb),
        removeAllListeners: () => {},
      };
    },
  });

  // AppState capture: modelResidencyManager's constructor registers a REAL
  // AppState.addEventListener('memoryWarning', …) to reclaim idle sidecars on OS memory pressure. The RN jest
  // mock swallows the callback, so replace AppState with a capturing emitter and expose emitMemoryWarning()
  // to fire the OS memory-warning faithfully (OS event → the app's real listener → real handleMemoryWarning).
  const appState = makeEmitterRegistry();
  Object.defineProperty(RN, 'AppState', {
    configurable: true,
    value: {
      addEventListener: (event: string, cb: Listener) => appState.add(event, cb),
      removeEventListener: () => {},
      currentState: 'active',
    },
  });

  // react-native-device-info total-memory leaf (npm package, already jest.mock-ed in jest.setup).
   
  const DeviceInfo = require('react-native-device-info');
  (DeviceInfo.getTotalMemory as jest.Mock).mockResolvedValue(ram.totalBytes);
  (DeviceInfo.getUsedMemory as jest.Mock).mockResolvedValue(ram.totalBytes - ram.availBytes);

  const setRam = (profile: RamProfile) => {
    memState.availBytes = profile.availBytes;
    memState.footprintBytes = profile.totalBytes - profile.availBytes;
    (DeviceInfo.getTotalMemory as jest.Mock).mockResolvedValue(profile.totalBytes);
    Object.defineProperty(RN.Platform, 'OS', { value: profile.platform, configurable: true });
    Object.defineProperty(RN.Platform, 'Version', { value: profile.platform === 'android' ? 34 : '17.0', configurable: true });
  };

  const audioClicks = () => {
    type Made = { results: { value: { createOscillator: { mock: { results: { value: { start: jest.Mock } }[] } } } }[] };
    const { AudioContext } = jest.requireMock('react-native-audio-api') as { AudioContext: { mock: Made } };
    let clicks = 0;
    for (const context of AudioContext.mock.results) {
      for (const oscillator of context.value.createOscillator.mock.results) clicks += oscillator.value.start.mock.calls.length;
    }
    return clicks;
  };

  const audioStreamRunning = () => {
    const { AudioContext } = jest.requireMock('react-native-audio-api') as { AudioContext: { mock: { results: { value: { state: string } }[] } } };
    return AudioContext.mock.results.some(r => r.value.state === 'running');
  };

  return { litert, litertEvents: handle, diffusion, fs: fsFake, llama: llamaFake, download: downloadFake, whisper: whisperFake, speech: speechFake, calendar: calendarFake, documents: documentsFake, screen: screenFake, audioClicks, audioStreamRunning, linking: RN.Linking, clipboard: RN.Clipboard, share: shareModule, setRam, emitMemoryWarning: () => appState.handle.emit('memoryWarning'), emitAppStateChange: (state) => appState.handle.emit('change', state) };
}
