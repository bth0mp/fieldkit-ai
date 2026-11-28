# 0.7.0 Field Batch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship three fixes from upstream, chat search and bulk delete, live dictation words, guide sources with page numbers, first-aid timing aids and Field mode as 0.7.0.

**Architecture:** Each item lands as its own task with a rendered integration test.
- Services own state and decisions; screens and hooks render and forward.
- There are two native changes: a page marker in both PDF extractors, and a new keep-screen-on module. Each exists on Android and iOS.

**Tech Stack:** React Native 0.83 (Hermes), TypeScript, zustand, op-sqlite, react-native-fs, react-native-audio-api, react-native-device-info 15.0.1, whisper.rn 0.5.5, Jest + RNTL with the device-boundary harness in `__tests__/harness/`.

**Spec:** `docs/superpowers/specs/2026-11-27-field-batch-design.md`. Read it with this plan; where they differ, the spec wins.

## Global Constraints

- UI uses theme tokens only: `TYPOGRAPHY`, `COLORS` (via `useTheme`), `SPACING`.
- Font weights 400 or lower. Feather icons from `react-native-vector-icons`. No emoji in UI text.
- Screens and hooks hold no business logic or authoritative state. Services own state machines, resources and side effects; stores are read-only projections for the UI.
- Native modules expose the same methods on Android and iOS. Callers never branch on `Platform.OS` to choose a mechanism.
- One rendered integration test per fix: mount the real screen, reach the state through real gestures, assert what the user sees.
  - Fake only at the device boundary (`__tests__/harness/`), never our own modules.
  - While iterating, run only that test file.
- Before each commit, run:
  - `npx tsc --noEmit`
  - `npx eslint <changed files>`
  - `npm run depcruise`
  - `npm run knip`
  - `npx jest __tests__/unit/ownName.test.ts`
- Commit each green step separately with a per-concern message ending in `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- No name of the project this app grew from in any code, comment, test, doc or commit message; the ownName test enforces this. Refer to it as "upstream".
- Never read or port upstream files that import its private scoped packages (those resolving to `../shared`). Port hunks or rewrite instead. Read upstream with `git show upstream/main:<path>` or `git show <sha>` only.
- No new npm dependency. No GPL, AGPL or LGPL code. No new network contact.
- Do not upgrade llama.rn or whisper.rn.
- Windows worktree at `D:\Claude Code\Off Grid AI\.claude\worktrees\upstream-fixes`, branch `feat/field-batch`. Use Git Bash. Never run bare `git stash`, never switch branches, never push.
- A heavy rendered suite that times out: rerun it alone with `npx jest --runInBand <file>` before treating the failure as real.

## Review Focus

1. **Files outside the app folder, or shared between chats.** A voice note or attachment outside `RNFS.DocumentDirectoryPath`, or referenced by another chat, must survive deletion. Pinned in Task 4.
2. **Whisper rewriting earlier words.** The realtime text may change words it already showed ("find" becomes "fine"). The settled part must shrink, not keep stale words. Pinned in Task 7.
3. **PDFs with empty pages.** Scanned or blank pages still count, so later page numbers stay right. Pinned in Task 8.
4. **Tourniquet clocks across a restart and past midnight.** "On at" keeps the real time, and elapsed time over an hour reads correctly. Pinned in Task 10.
5. **Battery level unknown.** device-info returns -1 or nothing (emulators do). Show no banner and do not crash. Pinned in Task 11.

---

### Task 1: Remote model context window

**Files:**
- Create: `src/services/contextWindow.ts`, ported from `git show upstream/main:src/services/contextWindow.ts`.
- Modify:
  - `src/services/engines.ts`: add `activeContextTokens()` per upstream c132f298b.
  - `src/services/contextCompaction.ts:96`, `:189`.
  - `src/stores/remoteModelCapabilities.ts:185-188`.
  - Any other hunk of c132f298b that applies: `useChatGenerationActions.ts`, `generationToolLoop.ts`.
- Test:
  - `__tests__/integration/remote/remoteContextNotCompacted.rendered.test.tsx`
  - `__tests__/unit/services/contextWindow.test.ts`
  - `__tests__/unit/stores/remoteModelCapabilities.test.ts`

  Port each from c132f298b and b1e8d900f and adapt it to the fork's harness.

**Interfaces:**
- Produces:
  - `configuredContextTokens(): number`
  - `activeContextTokens(): number`, which adds a loaded LiteRT model's context the way upstream does.

  Task 11 relies on the local branch reading `llmService.getPerformanceSettings().contextLength`.

- [ ] **Step 1: Port the three tests.** Assertions:
  - A remote model reporting 32768 compacts at the 32768 budget, not the phone's 4096.
  - An LM Studio model with `max_context_length: 32768` and `loaded_instances[0].config.context_length: 8192` reports 8192.
  - With no active server, `configuredContextTokens()` returns the local `contextLength`.
- [ ] **Step 2: Run them.** `npx jest <the three files>`. Expected: FAIL, because `contextWindow` is missing.
- [ ] **Step 3: Implement.** Port `contextWindow.ts` and `activeContextTokens()`. Make compaction read `activeContextTokens()` at both sites. Make LM Studio parsing prefer the loaded instance's context.
- [ ] **Step 4: Run them again.** Expected: PASS. Also run `npx jest __tests__/unit/services/contextCompaction*`, which must still pass.
- [ ] **Step 5: Commit.** `fix(remote): size compaction from the remote model's real context window`

### Task 2: Tool arguments are checked, repaired once, and not repeated

**Files:**
- Create: `src/services/tools/toolArguments.ts`
- Modify: `src/services/generationToolLoop.ts`, around `:406` and the loop around it.
- Test:
  - `__tests__/unit/services/tools/toolArguments.test.ts`
  - `__tests__/integration/chat/toolArgumentsRepair.rendered.test.tsx`. Model it on `__tests__/integration/chat/convertUnitsTool.rendered.test.tsx`.

**Interfaces:**
- Produces, all three in `toolArguments.ts`:
  - `parseToolArguments(raw: unknown): { ok: true; args: Record<string, unknown> } | { ok: false; problem: string }`
  - `missingRequired(toolName: string, args: Record<string, unknown>): string | null`. It reads required params from `src/services/tools/registry.ts`.
  - `toolCallKey(toolName: string, args: Record<string, unknown>): string`. This is the name plus JSON with keys sorted at every level.

- [ ] **Step 1: Unit tests.**
  - `parseToolArguments('{"query":"water"}')` gives `{ ok: true, args: { query: 'water' } }`.
  - `parseToolArguments('{bad')` gives `ok: false`, with `problem` equal to `not valid JSON`.
  - An object input passes through.
  - `missingRequired('convert_units', {})` names the first missing required param.
  - `toolCallKey('a', { b: 1, a: { d: 1, c: 2 } }) === toolCallKey('a', { a: { c: 2, d: 1 }, b: 1 })`
- [ ] **Step 2: Rendered test.** It uses the LlamaFake at the harness and has two cases.
  - **Repair.** Turn one emits a `convert_units` call with arguments `'{bad'`. After the repair note, turn two emits valid arguments, and turn three writes the answer. The person sees the answer text, and no error bubble.
  - **Repeat.** The model emits the same valid call twice. The tool handler runs once, and the reply finishes.
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement it in the loop.**
  - **Bad arguments.** The tool result for a bad call is the repair note:
    - `Arguments for ${name} were not valid JSON. Call ${name} again with valid JSON arguments.`
    - `Arguments for ${name} are missing required parameter: ${param}. Call ${name} again with it.`

    Each tool gets at most one repair per turn. A second bad call to the same tool ends the loop: the next model call is made with no tools.
  - **Repeat.** A call whose `toolCallKey` was already run this turn is not run. Its tool result is `You already called ${name} with these arguments. Answer now with what you have.`, and the next model call is made with no tools.
  - Keep `MAX_TOOL_ITERATIONS = 3`.
- [ ] **Step 5: Run them again.** Expected: PASS. The existing tool tests under `__tests__/integration/chat/*Tool.rendered.test.tsx` still pass.
- [ ] **Step 6: Commit.** `fix(tools): repair bad tool arguments once and skip repeated calls`

### Task 3: A scan off Wi-Fi says why it found nothing

**Files:**
- Modify: `src/screens/RemoteServersScreen.tsx:70-81`.
- Test: `__tests__/integration/remote/scanOffWifi.rendered.test.tsx`. Fake the IP at the device-info mock so that `isOnLocalNetwork()` returns false.

- [ ] **Step 1: Test.** Off Wi-Fi, scanning shows exactly `This phone isn't on Wi-Fi, so there was no network to scan. Join a Wi-Fi network and scan again.` On Wi-Fi with no servers, the old message stays.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.** When the scan finds nothing, check `isOnLocalNetwork()` from `src/utils/network.ts` and pick the message.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit.** `fix(remote): a scan off Wi-Fi says the phone isn't on Wi-Fi`

### Task 4: Deleting a chat deletes its voice notes and attached copies

**Files:**
- Modify: `src/services/chatDeletion.ts`.
- Test: `__tests__/integration/chats/deleteChatDeletesFiles.rendered.test.tsx`. Model it on `deleteChatDeletesImages.rendered.test.tsx`.

**Interfaces:**
- Produces: `deleteChat` keeps its signature. Task 6 calls it once per chat.

- [ ] **Step 1: Test.** Seed the FsFake with these files:
  - A, a voice note at `${DocumentDirectoryPath}/…/a.wav`, the `audioPath` of chat 1;
  - B, a document at `${DocumentDirectoryPath}/attachments/x_b.pdf`, attached to chat 1 only;
  - C, an image at `/storage/emulated/0/Pictures/c.jpg`, attached to chat 1;
  - D, `${DocumentDirectoryPath}/attachments/y_d.pdf`, attached to chat 1 and chat 2.

  Swipe-delete chat 1 and confirm. Expected: A and B are gone; C and D still exist; chat 2 still shows.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.** Collect each message's `audioPath` and each attachment `uri`, with the `file://` prefix stripped. Delete a path only if:
  - it starts with `RNFS.DocumentDirectoryPath`, and
  - no message in any other conversation references it.

  A failed unlink is logged and does not stop the chat's deletion.
- [ ] **Step 4: Run it again.** Expected: PASS. `deleteChatDeletesImages.rendered.test.tsx` still passes.
- [ ] **Step 5: Commit.** `fix(chats): deleting a chat also deletes its voice notes and attached copies`

### Task 5: Search the Chats list and a project's chats

**Files:**
- Modify:
  - `src/features/home/homeSearch.ts`: add an option.
  - `src/screens/ChatsListScreen.tsx`
  - `src/screens/ProjectChatsScreen.tsx`
- Create: `src/components/SearchField.tsx`, a TextInput with a Feather `search` icon and a clear `x`.
- Test:
  - `__tests__/integration/chats/chatsSearch.rendered.test.tsx`
  - A case added to the existing homeSearch unit test.

**Interfaces:**
- Produces:
  - A matcher option `{ includeMessages: true }`, with the same word rules as today.
  - `SearchField` props: `{ value: string; onChangeText(t: string): void; placeholder: string; testID?: string }`.

- [ ] **Step 1: Tests.** Seed three chats; only one has the word "tourniquet", and only in a message.
  - On the Chats list, type `tourniquet`: only that chat shows.
  - Type `zzz`: `No chats match` shows.
  - The same works on a project's chats.
  - Unit: Home's search without the option still ignores message text.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Add the `includeMessages` option to the matcher in `homeSearch.ts`. Both screens filter through it with placeholder `Search chats`, and the list keeps its order.
- [ ] **Step 4: Run them again.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(chats): search chats by title and message text`

### Task 6: Select several chats and delete them

**Files:**
- Create:
  - `src/hooks/useChatSelection.ts`: selection state only.
  - In `src/services/chatDeletion.ts`: `deleteChats`.
- Modify: `src/screens/ChatsListScreen.tsx`, `src/screens/ProjectChatsScreen.tsx`.
- Test: `__tests__/integration/chats/chatsBulkDelete.rendered.test.tsx`.

**Interfaces:**
- Consumes: Task 4's `deleteChat`.
- Produces:
  - `deleteChats(ids: string[]): Promise<{ failed: number }>`. It tries each chat on its own.
  - `useChatSelection()` returns `{ selecting, selected: Set<string>, start(id), toggle(id), all(ids), clear() }`.

- [ ] **Step 1: Test.** Copy the Gallery's pattern (`useGalleryActions.ts:28-152`).
  - Long-press chat A, then tap chat B: the header shows `2 selected` with All, Delete (Feather `trash-2`) and a close `x`.
  - Tap Delete. The alert reads `Delete 2 chats?` with the message `Their messages, images and voice notes are removed. This can't be undone.` Tap Delete in it: both chats are gone, and their seeded image and voice-note files are removed.
  - A single selected chat reads `Delete 1 chat?`.
  - Back leaves selection mode without deleting.
  - When one delete throws, an alert reads `Couldn't delete 1 chat. Try again.`
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** on both screens, sharing the hook. Swipe-to-delete keeps working outside selection mode.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(chats): select several chats and delete them together`

### Task 7: Live words while dictating

**Files:**
- Create: `src/services/speech/liveWords.ts`.
- Modify:
  - The service or state that receives whisper realtime events (`src/services/whisperService.ts`, around `:300-330`), and what it exposes to the UI.
  - `src/components/VoiceRecordButton/`: the bubble around `:336-340`.
- Port: the shape of `LivePreview.tsx`, from `git show upstream/main:` at its real path; ea2cde494 names it. Port the UI only.
- Test:
  - `__tests__/unit/services/speech/liveWords.test.ts`
  - `__tests__/integration/voice/dictationLiveWords.rendered.test.tsx`

**Interfaces:**
- Produces: `splitLiveWords(previous: string, current: string): { settled: string; guess: string }`.
  - The settled part is the leading words of `current` that equal `previous` word by word.
  - The guess is the rest.
  - Whitespace is normalised.

- [ ] **Step 1: Unit tests.**
  - `('find the', 'find the water')` gives `{ settled: 'find the', guess: 'water' }`.
  - `('', 'find')` gives `{ settled: '', guess: 'find' }`.
  - A rewrite, `('find the water', 'fine the water filter')`, gives `{ settled: '', guess: 'fine the water filter' }`.
  - `('a b', 'a b')` gives `{ settled: 'a b', guess: '' }`.
- [ ] **Step 2: Rendered test.** WhisperFake realtime events deliver `find the`, then `find the water`, then `find the water filter`.
  - The bubble shows `find the water` (testID `live-settled`) in the primary text colour, and `filter` (testID `live-guess`) in the secondary text colour.
  - The bubble allows three lines, and cuts at the head.
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.** The service keeps the previous realtime text and exposes `{ settled, guess }`. The bubble renders the two parts as nested Text, with `numberOfLines={3}` and `ellipsizeMode="head"`.
- [ ] **Step 5: Run them again.** Expected: PASS. The existing voice tests under `__tests__/integration/voice/` still pass.
- [ ] **Step 6: Commit.** `feat(voice): show settled words and the newest guess while dictating`

### Task 8: Page numbers for PDF chunks

**Files:**
- Modify:
  - `android/app/src/main/java/com/bth0mp/fieldkit/pdf/PDFExtractorModule.kt`, in `extractPageText`: append `"\u000C"` after each page instead of `"\n\n"`, including after pages with no text.
  - `ios/PDFExtractorModule.swift`: the same change.
  - `src/services/pdfExtractor.ts`
  - `src/services/rag/chunking.ts`
  - `src/services/rag/database.ts`
  - `src/services/rag/index.ts`
  - `src/services/rag/retrieval.ts`
- Test:
  - `__tests__/unit/services/rag/chunking.test.ts`, extended.
  - `__tests__/integration/rag/pdfPages.test.ts`

  The harness PDF fake already returns the seeded file's contents. Seed the contents with `\f` between pages.

**Interfaces:**
- Produces:
  - `pdfExtractor.extractText(path, maxChars)` returns the text with each `\f` replaced by `\n\n`, so existing callers see no change.
  - `pdfExtractor.extractPages(path, maxChars): Promise<string[]>` splits on `\f` and drops one trailing empty page.
  - `chunkPages(pages: string[], options?: ChunkOptions): Chunk[]`. `Chunk` gains `page?: number`, which is 1-based, and positions run on across pages.
  - `RagSearchResult` gains `page: number | null`.
  - `rag_chunks.page INTEGER NULL`, added by `ALTER TABLE` when `PRAGMA table_info(rag_chunks)` lacks it.

- [ ] **Step 1: Unit tests.**
  - `chunkPages(['alpha text here…', '', 'gamma text here…'])` gives chunks with pages 1 and 3. No chunk mixes two pages' text.
  - Positions are consecutive.
- [ ] **Step 2: Integration test.**
  - Index a seeded PDF `page one words\fpage two words\f`. The stored chunks have pages 1 and 2, and search results carry them.
  - A database created with the old schema gains the column. Its old rows read `page: null`.
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.**
  - Indexing PDFs uses `extractPages` and `chunkPages`. Other files keep `chunkDocument`, with no page.
  - `formatForPrompt` writes `(page N)` when the page is known, else `(part N)` as today.
- [ ] **Step 5: Run them again.** Expected: PASS. All of `__tests__/**/rag/**` and `knowledge-base/**` still pass.
- [ ] **Step 6: Commit.** `feat(rag): PDF chunks remember their page`

  The Kotlin and Swift edits go in the same commit, since they are one behaviour.

### Task 9: Replies name their sources; nothing matched says so

**Files:**
- Modify:
  - `src/types/index.ts` (`Message`)
  - `src/services/rag/retrieval.ts` (`MIN_RELEVANCE`)
  - `src/services/rag/index.ts`: a new `contextForTurn`.
  - `src/screens/ChatScreen/useChatGenerationActions.ts:331-348`: call `contextForTurn` and put its result on the assistant message.
  - The ChatMessage component tree.
- Create: `src/components/ChatMessage/components/MessageSources.tsx`.
- Test: `__tests__/integration/rag/askGuidesSources.rendered.test.tsx`.

**Interfaces:**
- Consumes: Task 8's `page` on search results.
- Produces:
  - `Message.sources?: Array<{ docId: number; name: string; pages: number[] }>`
  - `Message.noSourceMatch?: 'guides' | 'documents'`
  - `ragService.contextForTurn(projectId: string, query: string): Promise<{ promptText: string; sources: Array<{ docId: number; name: string; pages: number[] }>; noMatch: 'guides' | 'documents' | null }>`
  - `MIN_RELEVANCE`, exported from `retrieval.ts`.

- [ ] **Step 1: Test.** Use a library project holding a fake two-page guide, `water boiling kills germs\fsplint a broken arm`, and a fake embedding at the harness so the scores are controlled.
  - Ask about splints. Under the reply: `From: <guide name>, p. 2`. The prompt sent to the fake model contains `(page 2)`.
  - Ask `what is the capital of France`, with all scores under `MIN_RELEVANCE`. Under the reply: `Nothing in your guides matched this question.` The prompt holds no excerpt, and does hold `No passage in the knowledge base matched this question. If the answer depends on it, say you could not find it in the guides.`
  - In a plain project, the same miss reads `documents`, both in the UI line and as the prompt line's last word.
  - With documents that have no embeddings yet, nothing is marked.
  - Tapping the guide's name calls `guideLibraryService.open` for that guide; the system viewer is faked at the harness.
  - After restarting the chat screen, the line still shows.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `MIN_RELEVANCE = 0.3` is provisional; mark it with a ponytail comment. Task 12 calibrates it.
  - Sources are grouped by document in first-seen order, with pages sorted and duplicates dropped. A document without pages shows its name only.
  - The line reads `From: ` and then the entries joined by ` · `. Pages read `p. 95, 99`. It uses caption type and the secondary colour.
  - A guide is matched by its file path. A person's own document opens `DocumentPreviewScreen`.
- [ ] **Step 4: Run it again.** Expected: PASS. The rag and knowledge-base tests still pass.
- [ ] **Step 5: Commit.** `feat(rag): replies name the guides and pages they used; a miss says so`

### Task 10: First aid timing aids

**Files:**
- Create the native side:
  - `android/app/src/main/java/com/bth0mp/fieldkit/screen/FieldkitScreenModule.kt` and `FieldkitScreenPackage.kt`, registered in `MainApplication.kt`. `setKeepScreenOn(on)` adds or clears `FLAG_KEEP_SCREEN_ON` on the current activity's window, on the UI thread.
  - `ios/FieldkitScreenModule.swift` and `.m`, which set `UIApplication.shared.isIdleTimerDisabled`. Add both to the Xcode project the way `DeviceMemoryModule.swift` is.
- Create the JS side:
  - `src/services/screenAwake.ts`, a wrapper that does nothing when the module is missing.
  - `src/features/firstAid/cprBeat.ts`, the service.
  - `src/features/firstAid/tourniquetClocks.ts`, a persisted zustand store owned by the service, with `@fieldkit/` keys.
  - `src/screens/FirstAidScreen.tsx`
- Modify:
  - `src/screens/KitScreen.tsx`: add an item `{ icon: 'activity', title: 'First aid', desc: 'CPR beat and tourniquet clocks', screen: 'FirstAid', testID: 'kit-first-aid', short: 'First aid' }`.
  - `src/navigation/AppNavigator.tsx`: add the `FirstAid` route, and its type in the route list.
  - `__tests__/harness/nativeBoundary.ts`: fake `FieldkitScreen`.
- Test:
  - `__tests__/integration/kit/firstAidTimers.rendered.test.tsx`
  - `__tests__/unit/features/firstAid/tourniquetClocks.test.ts`

**Interfaces:**
- Produces:
  - `setKeepScreenOn(on: boolean): void`
  - `cprBeat`: `{ start(): void; stop(): void; subscribe(fn: (s: { running: boolean; count: number; phase: 'push' | 'breaths' }) => void): () => void; setVibrate(on: boolean): void }`
  - The clocks store: `{ clocks: Array<{ id: string; label: number; appliedAt: number }>; add(): void; remove(id: string): void }`

- [ ] **Step 0: Check the source.**
  - Run `pdftotext -layout android/app/src/main/assets/guides/atp-4-02-11-first-aid.pdf <scratch file>`.
  - Confirm para 6-45 prints "100 to 120 compressions per minute" and "30 chest compressions to two rescue breaths".
  - Confirm para 7-14 prints "mark all TQ sites with the time of TQ application".
  - If either differs, stop and report. Do not change the source to fit the copy.
- [ ] **Step 1: Unit tests.**
  - Clocks persist across a store rehydrate.
  - A clock applied at 23:50 shows `On at 23:50`, and 75 minutes later `1 h 15 min ago`.
  - Under a minute reads `Under 1 min ago`; 12 minutes reads `12 min ago`.
- [ ] **Step 2: Rendered test**, with fake timers and a fixed Date.
  - Kit, then `kit-first-aid`, opens the screen, and the `FieldkitScreen` fake got `setKeepScreenOn(true)`.
  - Tap `Tourniquet on`: `Tourniquet 1` and `On at 14:05` show.
  - Tap `Start`, then advance 30 beats of `60000 / 110` ms: `2 breaths` shows. After 4000 ms, the count shows 1 again.
  - Tap `Stop`. Leaving the screen calls `setKeepScreenOn(false)`.
  - The screen shows these lines exactly:
    - `Push at 100 to 120 a minute. Alone: 30 pushes, then 2 breaths.`
    - `Source: ATP 4-02.11 (March 2026), para 6-45`
    - `Mark each tourniquet site with the time it went on.`
    - `Source: ATP 4-02.11, para 7-14`
    - `A timing aid. It does not replace first aid training.`
  - Removing a clock asks `Remove tourniquet 1?` with the message `This only removes the clock.` and the buttons Cancel and Remove.
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.**
  - The beat ticks every `60000 / 110` ms: a short click from a react-native-audio-api oscillator, plus `Vibration.vibrate(30)` when Vibrate is on. Vibrate defaults to on.
  - The count runs 1 to 30, then the phase is `breaths` for 4000 ms, then the count starts again.
  - The screen only renders service state.
  - Times use 24-hour `HH:MM`.
- [ ] **Step 5: Run them again.** Expected: PASS.
- [ ] **Step 6: Commit.** Commit the native module and the `screenAwake` wrapper first: `feat(native): a keep-screen-on module on Android and iOS`. Then commit the rest: `feat(kit): first aid screen with a CPR beat and tourniquet clocks`.

### Task 11: Field mode

**Files:**
- Modify:
  - `src/stores/appStore.ts`: a `fieldMode: boolean` setting, default `false`, in the persisted settings.
  - `src/services/llm.ts:459` (`getPerformanceSettings`)
  - `src/services/imageGenerationService.ts`: the `generateImage` entry.
  - `src/screens/SettingsScreen.tsx`
  - `src/screens/ModelSettingsScreen/textGenAdvancedSections.tsx`: export `SegmentedRow`.
  - The Home screen: the chip and the banner.
- Create: `src/services/fieldMode.ts`.
- Test:
  - `__tests__/integration/settings/fieldMode.rendered.test.tsx`
  - `__tests__/unit/services/fieldMode.test.ts`

**Interfaces:**
- Consumes: Task 1's `configuredContextTokens()` (the remote path stays uncapped).
- Produces:
  - `FIELD_MODE_MAX_CONTEXT = 2048`
  - `shouldSuggestFieldMode(p: { batteryLevel: number | null | undefined; charging: boolean; lowPowerMode: boolean; fieldMode: boolean; dismissed: boolean }): boolean`
  - `batteryPercent(level): number | null`
  - The dismissal state in `fieldMode.ts`, persisted, and cleared when charging is seen.

- [ ] **Step 1: Unit tests.**
  - `shouldSuggestFieldMode` is true for a level of 0.18, not charging, field mode off and not dismissed.
  - It is false when charging, when field mode is on, or when dismissed.
  - It is true with `lowPowerMode` at a level of 0.5.
  - It is false for a level of -1, `null` or `undefined`.
  - `batteryPercent(0.18) === 18`, and `batteryPercent(-1) === null`.
- [ ] **Step 2: Rendered test.**
  - Settings shows a `Field mode` row, described as `Saves battery. Shorter memory, no image generation. Applies the next time a model loads.` Turning it on and loading a model passes context 2048 to the LlamaFake, with a saved setting of 4096. The saved `contextLength` still reads 4096.
  - Asking for an image in Field mode shows `Image generation is off in Field mode.` with a `Turn off Field mode` button, which turns it off.
  - Home shows a `Field mode` chip while it is on; tapping it opens Settings.
  - With device-info's power state faked at `{ batteryLevel: 0.15, batteryState: 'unplugged', lowPowerMode: false }`:
    - Home shows `Battery at 15%. Turn on Field mode?`, and `Turn on` turns it on.
    - `Not now` hides the banner until `batteryState: 'charging'` has been seen.
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.**
  - `getPerformanceSettings` returns `contextLength: Math.min(saved, FIELD_MODE_MAX_CONTEXT)` when Field mode is on, for local loads only.
  - The image entry refuses before any model work.
  - Home reads the power state through device-info (the device boundary) and asks `fieldMode.ts` whether to show the banner.
- [ ] **Step 5: Run them again.** Expected: PASS.
- [ ] **Step 6: Commit.** `feat(settings): Field mode saves battery and is suggested when the battery is low`

### Task 12: Device checks and calibration (controller, on emulator-5580 only)

- [ ] **Step 1: Build and run.** Build a debug APK of the branch, with `--minify false` for any standalone bundle. Install it on emulator-5580 only.
- [ ] **Step 2: Calibrate.**
  - Teach the first-aid guide, and add a temporary score log.
  - Ask about ten real first-aid questions and about ten unrelated ones.
  - Set `MIN_RELEVANCE` between the two groups. Record the scores in the commit message.
  - Remove the log. Commit: `fix(rag): calibrate the relevance floor on real guide questions`.
- [ ] **Step 3: CPR beat in another app.** Start the beat, open the phone app, and listen through the emulator.
  - If the beat stops, add the note `The beat stops while you're in another app.` under Start, with its test assertion, and commit it.
- [ ] **Step 4: Look at each new screen** in light and dark: Chats in selection mode, the dictation bubble, the sources line, First aid, and the Field mode banner.
