# 0.7.0 field batch: design

Date: 2026-11-27. Branch `feat/field-batch`, cut from main 7df932b86 (0.6.1).

## Why

The owner asked for more features, using the upstream app (MIT, `upstream` remote) as a reference for what to add and improve. A survey of upstream's code since v0.0.125 and of its public feature list produced a ranked list. The owner picked the batch recommended for 0.7.0: three fixes from upstream, two upstream features, and three field features upstream does not have. They chose them because none of them waits on an open decision (the Play blockers do).

The app's pitch is an assistant that works with no signal. Success for this batch means:
- a person can trust where an answer came from;
- they can time CPR and a tourniquet with no model loaded;
- the battery lasts longer when they need it to;
- daily chores (finding and clearing chats, dictating) take less effort.

## Goals

1. **Remote context window.** With a remote server, chat compaction is sized from the server model's real context, not the phone's setting.
2. **Safe tool arguments.** A model that writes broken tool arguments, or repeats the same call, gets one chance to fix it. The reply then finishes instead of erroring.
3. **Scan off Wi-Fi.** A server scan that finds nothing while the phone is not on Wi-Fi says so.
4. **Chat search and bulk delete** on the Chats list and in a project's chats. Deleting a chat also deletes its voice notes and the copies of files it holds.
5. **Live words while dictating.** Up to three lines, with settled words in full colour and the newest guess lighter.
6. **Ask the guides with sources.** A reply that used guide or document excerpts names them, with page numbers where known. A question nothing matched says so, and the model is told so.
7. **First aid timing aids.** A CPR beat with a 30:2 counter, and tourniquet clocks. No model needed; the screen stays on.
8. **Field mode.** One switch that lowers power use, and a suggestion when the battery is low.

## Non-goals

- Report button, image safety filter, privacy policy. These are Play blockers waiting on the owner's answers.
- GPS and compass, SOS kit, glove and sunlight mode. Later batches.
- A keyword (FTS5) search leg. op-sqlite is built without FTS5; enabling it is a native build change. Add it if retrieval measurably misses exact terms.
- Sources for retrieval the model triggers itself through the `search_knowledge_base` tool. That needs tool results plumbed into message metadata. This batch covers the automatic project-chat retrieval, which is how guide category projects are asked.
- Opening a guide at a page. Guides open in the system PDF viewer, which takes no page.
- Re-teaching guides already taught so they gain page numbers. They show the guide name without a page until taught again.
- Upgrading whisper.rn (0.5.5) or llama.rn.

## Anti-goals (a failure even if it works)

- Any medical instruction, dose or number on screen that the cited source does not print. The quick-reference rule stands: "a number goes on a card only as its source prints it".
- A first-aid screen that looks like a substitute for training or for calling for help.
- A "nothing matched" notice so eager that answers lose guide context they used to get.
- Field mode silently changing the person's own saved settings.
- Any new network contact, any name of the project this app grew from in the UI, any GPL, AGPL or LGPL dependency.

## Constraints

- Everything in `CLAUDE.md`. In particular:
  - theme tokens only, font weights 400 or lower, Feather icons, no emoji;
  - screens and hooks hold no business logic; services own state;
  - native modules expose the same methods on Android and iOS;
  - one rendered integration test per fix, faking only at `__tests__/harness/`;
  - commit each green step separately.
- Upstream code is MIT and may be ported. Files importing upstream's private packages (scoped imports that resolve to `../shared`) are private and must not be read for porting; rewrite those parts. No new code, comment, commit message or doc names the upstream project.
- Version 0.7.0 (minor: features), `versionCode` 700.

## Approaches considered

**Item 6 (sources and pages):**
- (a) **Page markers from the native extractor.** Both extractors put a form feed between pages. The JS wrapper splits on it, chunks per page and stores a page per chunk. Chosen: one character per platform, and exact pages.
- (b) Estimate the page from the character offset. Rejected: pages vary too much in length.
- (c) Render the PDF in-app with a page jump. Rejected: a new dependency and a viewer to maintain, for a small gain.

**Item 6 ("nothing matched"):**
- (a) **A minimum similarity score.** Chosen: the scores already exist.
- (b) Ask the model whether the excerpts answer the question. Rejected: an extra generation per turn on a phone.

**Item 5 (settled vs guess):**
- (a) **Word-level common prefix with the previous realtime text.** Chosen: it needs only the `text` whisper.rn 0.5.5 already delivers.
- (b) Upgrade whisper.rn for slice indexes. Rejected: a native upgrade for a visual detail.

**Item 7 (keeping the screen on):**
- (a) **A `setKeepScreenOn(on)` method on an existing small native module**, on both platforms. Chosen.
- (b) A keep-awake library. Rejected: a new dependency for about five lines of native code.

**Item 8 (how Field mode changes settings):**
- (a) **Caps applied where settings are read**, so the saved values are untouched. Chosen: turning it off restores everything with no bookkeeping.
- (b) Write lower values into settings and remember the old ones. Rejected: two sources of truth.

## Design

### 1. Remote context window
- Port upstream's public `src/services/contextWindow.ts` and its `activeContextTokens()` helper in `engines.ts` (commits c132f298b, b1e8d900f; read them with `git show upstream/main:<path>` and `git show <sha>`).
  - `contextWindow.ts` exports `configuredContextTokens()`, 22 lines. Checked on 2026-11-27: it imports only `../constants`, `../stores/appStore`, `../stores/remoteServerStore` and `./llm`, all of which exist in the fork.
  - Port the hunks, not whole upstream files, wherever a file in those commits imports upstream's private packages (the scoped imports that resolve to `../shared`).
- `contextCompaction.ts:96` and `:189` take the context from that helper. Today they read `llmService.getPerformanceSettings().contextLength || 2048` whatever engine is active.
- `remoteModelCapabilities.ts:185` prefers LM Studio's loaded context, `loaded_instances[].config.context_length`, over `max_context_length`.
- **Test:** a remote model with a 32K context compacts at the 32K budget, not the phone's 4096. An LM Studio model loaded at 8K and capable of 32K budgets at 8K.

### 2. Tool arguments
At `generationToolLoop.ts:406` there is a bare `JSON.parse`; nothing catches its throw. Replace it with a parse that returns either the arguments or an error naming the problem. Then check the arguments against the tool's required parameters in `src/services/tools/registry.ts`.

Behaviour, written from scratch (upstream's helpers are private):
- **Bad arguments.** The tool result sent back is one repair note naming the field, for example "Arguments for search_knowledge_base were not valid JSON" or "missing required parameter: query". It goes back once per tool per turn; the next bad call ends the loop with a final answer.
- **A repeat call.** A call identical to an earlier one in the same turn (same name, same arguments with keys sorted) is not run again. The loop asks for the final answer.
- `MAX_TOOL_ITERATIONS = 3` stays.

**Test:** a fake model at the device boundary emits broken JSON, then valid arguments. The person sees the tool's real answer, not an error. A model repeating one call sees it run once.

### 3. Scan off Wi-Fi
- `RemoteServersScreen.tsx:70-81`: when a scan finds nothing and `isOnLocalNetwork()` (`src/utils/network.ts:25`) says no, the message is "This phone isn't on Wi-Fi, so there was no network to scan. Join a Wi-Fi network and scan again."
- **Test:** the scan alert with Wi-Fi off shows that text.

### 4. Chat search and bulk delete
**Search**
- A search field at the top of `ChatsListScreen` and `ProjectChatsScreen`.
- Matching extends `src/features/home/homeSearch.ts`: every word, in any order, case-insensitive. A new option also matches message text. Home keeps titles only.
- Results keep the list's order.
- When nothing matches: "No chats match".

**Selection**
- A long-press on a row enters selection mode, the way the Gallery does it (`useGalleryActions.ts:28-152`). The header shows the count, All and Delete; Back or the X leaves selection mode.
- One shared hook serves both screens.
- Delete confirms: "Delete 3 chats? Their messages, images and voice notes are removed. This can't be undone."
- Each delete is tried on its own. If any fail, the alert says how many could not be deleted.

**Deletion**
`chatDeletion.deleteChat` already removes generated images. It now also removes:
- each message's `audioPath`;
- each attachment's `uri`.

Two rules guard every deletion:
- **Inside the app only.** Only paths under `RNFS.DocumentDirectoryPath` are deleted. Document attachments are copied to `${RNFS.DocumentDirectoryPath}/attachments/<id>_<name>` (`documentService.ts:23`, `:138`); an image attachment's `uri` may point elsewhere, and is then left alone.
- **Still in use.** A path that any message in another conversation still references (`audioPath` or an attachment `uri`) is kept.

**Test:** search by a word that appears only in a message finds the chat. A long-press, a second tap and Delete remove both chats, their voice-note files and their images.

### 5. Live words while dictating
- The floating bubble beside the mic (`VoiceRecordButton` around lines 336-340) is one line, and its tail is cut so the newest words are hidden. It becomes up to three lines, with the start cut instead, so the newest words always show.
- A pure function splits the realtime `text`:
  - **Settled:** the leading words that match the previous realtime text, compared word by word.
  - **Guess:** the rest. Drawn in the secondary text colour.
- Ported from upstream: the UI shape of `LivePreview.tsx` (46 lines, public). The split is written fresh.
- **Test:** with realtime events "find the", then "find the water", then "find the water filter", the bubble ends with "find the water" settled and "filter" as the guess.

### 6. Ask the guides with sources
**Pages**
- `PDFExtractorModule.kt` and `PDFExtractorModule.swift` end each page with `\f` (form feed) where they now append `\n\n`.
- `pdfExtractor.ts`:
  - `extractText` returns the text with each `\f` turned into `\n\n`, so existing callers see no change;
  - a new `extractPages` returns the pages as an array.
- RAG indexing of PDFs chunks each page separately. A chunk never crosses a page, and the chunk's `page` is the 1-based page number.
- `rag_chunks` gains a nullable `page INTEGER`, added by an `ALTER TABLE` guarded by `PRAGMA table_info`.
- Non-PDF documents and chunks taught before this version have no page.

**Sources on the reply**
- `Message` gains an optional `sources?: Array<{ docId: number; name: string; pages: number[] }>`.
- It is set on the assistant message from the chunks the automatic project-chat retrieval injected (`useChatGenerationActions.ts:331-348`). Chunks are grouped by document; pages are sorted and duplicates dropped.
- Under the reply, a line in caption type reads "From: ATP 4-02.11 First Aid, p. 95, 99 · Water Treatment".
- Tapping a guide's name opens it through `guideLibraryService.open`; a guide is matched by its file path. Tapping a person's own document opens `DocumentPreviewScreen`.
- `formatForPrompt` labels an excerpt "(page N)" when the page is known, instead of "(part N)".

**Nothing matched**
- `retrievalService.search` drops chunks below `MIN_RELEVANCE`, a named constant with a ponytail comment. The builder calibrates it on all-MiniLM-L6-v2 with about ten real guide questions and about ten unrelated ones, then records the chosen value and the scores seen in the commit message.
- When a project has enabled documents and nothing passes:
  - no excerpts are injected;
  - the prompt gets one line, "No passage in the knowledge base matched this question. If the answer depends on it, say you could not find it in the guides.";
  - the reply carries `noSourceMatch?: 'guides' | 'documents'` on `Message`. It is set when the reply is created and stored with the chat, so it still shows after a restart. The UI shows "Nothing in your guides matched this question.", with "documents" in a project that is not a guide library project.
- **Silent while indexing.** If no enabled document in the project has any embeddings yet, nothing is marked and the prompt gets no extra line.

**Test:** a project with a fake two-page guide:
- A question about page 2 shows "From: <guide>, p. 2".
- An unrelated question shows the nothing-matched line, and the prompt sent to the fake model has no excerpts.

### 7. First aid timing aids
**Placement**
- A new First aid screen, reached from the Kit tab (`KitScreen.tsx`) and registered in `screenRegistry`.
- It is not a quick-reference card, and `cards.ts` keeps its rule.
- The screen stays on while it is open (`setKeepScreenOn` on mount, off on unmount).

**CPR beat**
- Start and Stop. The beat runs at 110 a minute, inside the source's printed range, and makes a short click through react-native-audio-api. A vibration toggle defaults to on.
- A counter counts compressions to 30, then shows "2 breaths" for 4 seconds, then starts the next cycle.
- The screen prints: "Push at 100 to 120 a minute. Alone: 30 pushes, then 2 breaths." Source: "ATP 4-02.11 (March 2026), para 6-45".
- The beat keeps going while the person switches to another app, for example to call for help. Check this on the emulator. If JS timers stall in the background, schedule the clicks on the audio clock. Stopping is explicit.

**Tourniquet clocks**
- "Tourniquet on" adds a clock showing the time it went on, as 24-hour time, and the time elapsed since. Several clocks can run, labelled 1, 2, 3.
- Each clock can be removed, with a confirmation.
- Clocks persist across app restarts (stored by a service; the screen only reads them).
- The screen prints: "Mark each tourniquet site with the time it went on." Source: "ATP 4-02.11, para 7-14".

**Footer:** "A timing aid. It does not replace first aid training."

There are no recheck intervals: the source prints none. The tourniquet clocks only display time; they sound no alert.

**Source check.** Checked on 2026-11-27 against the bundled `android/app/src/main/assets/guides/atp-4-02-11-first-aid.pdf` (ATP 4-02.11, March 2026, which supersedes TC 4-02.1):
- Para 6-45, PDF page 95, prints "Perform compressions at a rate of 100 to 120 compressions per minute" and "do cycles of 30 chest compressions to two rescue breaths".
- Para 7-14, PDF page 99, prints "Expose and clearly mark all TQ sites with the time of TQ application".

The builder and the final review re-read both against the PDF (`pdftotext -layout`). Any mismatch stops the task: the on-screen wording is changed to what the PDF prints, never the other way round.

**No foreground service.** It would be a manifest change and a Play declaration. If the beat cannot keep going in another app without one, the screen says "The beat stops while you're in another app." and the beat resumes on return.

**Test:** tapping Tourniquet on shows a clock with the time from the faked clock at the harness. Start CPR beats; after 30 beats the "2 breaths" cue shows, with a fake timer at the harness.

### 8. Field mode
**The switch**
- A row in Settings, using the existing segmented-row pattern (`textGenAdvancedSections.tsx:39`; export it rather than copy it).
- Text: "Field mode: saves battery. Shorter memory, no image generation. Applies the next time a model loads."
- It is stored as its own `fieldMode` setting.

**While on**
- **Context length:** the model loads with the smaller of the person's setting and 2048. Max tokens follow the existing 40%-of-context ceiling.
- **Image generation is off.** An image request shows "Image generation is off in Field mode." with a "Turn off Field mode" button.
- **Home shows a "Field mode" chip** that leads to the setting.

The caps are applied where the settings are read, in `llmService.getPerformanceSettings` and the image-generation entry. The saved values never change.

The context cap applies to local models only. A remote model keeps the context its server reports, and item 1's `configuredContextTokens()` already reads the remote figure from the server, not from `getPerformanceSettings`.

**Suggestion**
- The battery is watched with react-native-device-info's `usePowerState` (installed, 15.0.1) in a small service.
- Home shows a banner, "Battery at 18%. Turn on Field mode?", with Turn on and Not now, when all of these hold:
  - the battery is at or below 20%, or the system battery saver is on;
  - the phone is not charging;
  - Field mode is off.
- Not now hides the banner until the phone has charged again.

**Test:** with Field mode on:
- a model loads with context 2048;
- an image request shows the Field mode message;
- a faked 15% battery shows the banner on Home, and Turn on switches Field mode on.

## Decided by the owner

- The batch contents, as listed in Goals (2026-11-27, "Start the batch").

## My calls (each can be reversed)

1. FTS5 keyword search is left out. Cost if wrong: exact-term questions keep missing until it is added.
2. Sources cover the automatic project-chat retrieval only, not the tool path. Cost: replies built from a tool search show no sources.
3. Guides taught earlier show no page until taught again. Cost: page numbers are missing for existing users until they re-teach.
4. `MIN_RELEVANCE` is calibrated on the emulator. Cost: set too high, answers lose context; set too low, the nothing-matched line rarely shows.
5. The CPR beat runs at 110 a minute, inside the printed 100–120. Cost: none known.
6. No recheck intervals. Cost: the feature is a little thinner than first described.
7. Field mode applies at the next model load; there is no automatic reload. It changes only context and images: the lowest-power backend needs device measurement first. Cost: less saving than it could have.
8. Chat deletion also removes voice notes and app-owned attachment copies. Cost: a file wrongly treated as app-owned is lost. The app-directory check guards against that.
9. Home search stays title-only; the chat lists also search message text. Cost: the two searches differ.
10. No foreground service for the CPR beat. Cost: the beat may stop while the person is in the phone app calling for help.
11. Tourniquet clocks display time only, with no alerts. Cost: none known.
12. The nothing-matched mark is stored with the reply, and stays silent while documents are still indexing. Cost: none known.
13. Field mode's context cap is local-only. Cost: a remote server's work is not reduced (it doesn't run on the phone).

## Left to the builder

- Exact component splits, file names of new services and hooks, test file names.
- Which existing native module gains `setKeepScreenOn`.
- The beat sound itself: a short oscillator click.
- How the library-project check for "guides" versus "documents" is read (`src/features/library/libraryProjects.ts`).
