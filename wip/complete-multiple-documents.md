# Multiple show notes documents per song

Status: Complete

## Description
Finish the `documents` branch: let a song hold several named show notes
documents (stored by Cantabile through the new `/api/documents` network
endpoint), with the editor able to list, select, create, save-as, and delete
documents, and edit and save the selected one. It must also handle the
"Show Notes (Classic)" view of a song's old v1 notes, and the path from those
(and from any earlier single-document v2 markdown) into a document. The
Cantabile side is already done in current 43xx/44xx builds. The cantabile-js
side is on the `documents` branch of cantabile-js.

## Notes

### Starting state (coordinator's survey, before Investigate)

Branch commits on top of `main`: `e16379d` "Multiple document wip",
`1b8aaeb` "Working on document name picker/dialog".

**cantabile-js `documents` branch** (`bb81dcf`, github toptensoftware/cantabile-js):
- `cantabile.documents` (`src/Documents.js`, endpoint `/api/documents`):
  - `documentList`: string[] from `data.documents`. Fires `changed` when the list changes.
  - `getDocumentContent(name)`, and `setDocumentContent(name, content)`, where `null` content deletes.
  - `watch(name, cb?)` returns a `DocumentWatcher` with `.name`, `.content`, `setContent()`,
    `unwatch()` and a `changed(content, watcher)` event. Watchers restart on reconnect.
    On disconnect they clear the content and fire `changed`.
- The same branch **removes** `showNotes.markdown`, `storeMarkdown()` and the
  `markdownChanged` event (the old single-document v2 storage).
  `showNotes.getV1Raw()` remains.
- `EndPoint` now moves query-string params into the request data.

**Editor dependency problem (blocker):** `editor/package.json` pins
`@toptensoftware/cantabile-js#v0.3`, which has no `documents`. The lockfile is
at v0.3 `d714170` (0.3.4), but the installed `node_modules` copy is 0.3.2. So
`cantabile.documents` is undefined and `ShowNotesEditor` throws on
`cantabile.documents.watch()`. It needs `#documents` (or a new tag), then `npm install`.

**Editor files involved:**
- `editor/AppState.js`: the active document is in `location.hash`
  (`getActiveDocument`/`setActiveDocument`), and `hashchange` fires
  `notify("documentChanged")`. The hash is not decoded or encoded.
- `editor/DocumentPicker.js`: a dropdown in the header. It is a popover
  positioned with CSS anchor positioning and has these entries:
  - "Show Notes (Classic)" (`#`)
  - one link per document (`#name`, not URI-encoded)
  - New…, Save As… and Delete… These are stubs:
    - New checks for a duplicate name but doesn't create or select the document.
      It also crashes if `documentList` is undefined.
    - Save As shows a placeholder alert, and the dialog never closes.
    - Delete does nothing.
  - Choosing Classic doesn't close the popover.
- `editor/Dialog.js`: a base modal (`<dialog>` and `<form method=dialog>`)
  that re-templates `title`/`content`/`footer`. It has a leftover `#my-dialog` CSS block.
- `editor/DocumentNameDialog.js`: a name input with OK/Cancel. OK requires a
  name and calls `onSave(name)`. The dialog stays open unless `onSave` returns truthy.
- `editor/ShowNotesEditor.js`:
  - With no document, it migrates the v1 notes (`migrate(getV1Raw())`) and
    re-migrates on `showNotes` `changed` while the notes are clean.
  - With a document, it watches it and saves through `docWatch.setContent`
    1 s after the last edit.
  - Edits in Classic mode are never saved.
  - A pending save isn't flushed or cancelled on document switch, so up to 1 s of edits is lost.
  - A watcher `changed` echo sets `source`, which may overwrite in-progress typing.
  - The class method `migrate()` shadows the imported `migrate()` in name only.
- `editor/positionPopover.js`: now unused. It was replaced by CSS anchor positioning.
- `editor/Header.js`: hosts `DocumentPicker`.

**Other:**
- CSS anchor positioning is fine in Chrome/Edge. Firefox and Safari support is recent.
- `readme.md` still lists "multiple notes documents" as a TODO and describes the
  single-document model.

### Investigate findings

#### 1. Cantabile server (`C:\Users\Brad\Projects\Cantabile4`, branch main @ b4.0.4424; Cantabile4300 @ 4365 has the same code)
- **Storage**: per song. `Song._documents` is a `Dictionary<string,string>` serialized as
  `"documents"` (`Cantabile.Application/Racks/Song/Song.cs:286-330`). Not in the set list
  or anywhere else. It is always the *active* song (`CantabileApp.Instance.Song`).
- **Endpoint**: `NetworkServer/EndPointHandlers/DocumentsEndPointHandler.cs`. Routes:
  `GET /` (list), `GET /document?name=` (content), `POST /document {name, content}`,
  `POST /watch {docName}` (socket only), `POST /unwatch {watchId}` (socket only). **No rename.**
- **Song change** (`:79-84`, `:18-35`, `:187-191`): watchers are kept by *name* and re-pointed
  at the new song. Each one fires `documentChanged {watchId, content}` with the new song's
  content (`null` if the new song has no such document). Then the list `changed` event fires.
  The order is the watcher events first, then the list.
- **Missing documents**: `GetDocument` returns `null` (`Song.cs:292-297`). Watching a missing
  name works. The content is `null`, and the watcher fires when the document is later created.
- **setDocumentContent**: `SetDocument` (`Song.cs:299-322`).
  - A new name adds the document and fires `DocumentListChanged`, which the endpoint sends as `changed`.
  - `null` deletes the document. `""` is stored as a real empty document.
  - It **always** fires `DocumentChanged`, even when the content hasn't changed, and always
    marks the song modified (`SetModified(false, ModifySource.ShowNotesDocuments)`).
  - Implication: the client should not send unchanged content.
- **Echo**: yes. Every watcher on that name gets `documentChanged`, including the client
  that made the change. There is no suppression like the old `_ignoreMarkdownChange`.
  - The endpoint also fires a second `documentChanged {name, content}` with no `watchId`
    (`:45-52`). cantabile-js ignores it because `watchIds[undefined]` is undefined.
- **Name rules**: none on the server.
  - Ordinal, case-sensitive keys. Any string is allowed, including `""`.
  - A `null` name would throw.
  - List order is Dictionary order. That is insertion order until something is removed,
    and not guaranteed after that. **The client should sort.**
- **v2 migration**: yes, server side.
  - The deprecated JSON property `markdownNotes` is loaded into `_documents.Add("Main", value)` (`Song.cs:289-290`).
  - Builds 4345-4353 had `/api/shownotes/markdown`, added in Cantabile commit `318ceee22`.
    4354+ have documents, added in `d07c7e1d5`, which removed the `/markdown` routes.
  - So no old v2 markdown is lost: it shows up as a document called **"Main"**.
  - "Main" is the de facto default/primary name. The cantabile-js sample uses it too. There is
    no other server notion of a default document.
  - Edge case: `Add` would throw if a song somehow had both `documents.Main` and `markdownNotes`.
- **/api/shownotes** now returns only `{items}` (`ShowNotesEndPointHandler.cs:298-311`, the
  null case still returns `markdown: null`). It has the item events and `GET /v1raw`.
  - `/v1raw` (`:365-379`) returns `{showNotes, states}` for the active song, or `null` if
    there's no song.
  - It calls `ShowNotes.OnWillMigrate()` first, which rewrites `imageFileRelative` to
    network-accessible paths.
- **Compatibility**: the released `main` editor calls `showNotes.storeMarkdown` →
  `/api/shownotes/markdown`, which is gone in 4354+. So released show notes can't save on
  current Cantabile builds. readme.md says "4352 or later" (`readme.md:56`); it needs to say 4354+.

#### 2. cantabile-js `documents` branch (bb81dcf, package version 0.3.6)
- The API matches the starting-state survey. Two corrections:
  - `DocumentWatcher.content` starts as `""`, but becomes **`null`** for a missing document.
  - `getDocumentContent` sends `?name=`, and `EndPoint.request` moves it into the data.
- **BUG (pre-existing, affects all watchers)**: `DocumentWatcher._stop()` checks
  `this.#owner._epid` (`src/Documents.js:74`). `EndPoint` made `epid` private (`#epid`) in
  commit `312244e`, so `_epid` is always undefined. As a result:
  - `unwatch()` never sends `/unwatch` (a server-side leak).
  - `unwatch()` never calls `_revokeWatchId`, so an unwatched watcher **still receives
    `documentChanged`** and still emits `changed` to any listeners left on it.
  - On disconnect, `_stop()` does nothing, so the content isn't cleared.
  - The same bug is in `Variables.js:71`, `Bindings.js:70,158` and `OnscreenKeyboard.js:90`,
    also on v0.3. So `clearAllWatchers()` in the editor leaks variable watchers on every render.
  - **Effect here**: after switching from document A to B, the old A watcher's
    `on("changed")` handler in `ShowNotesEditor` keeps firing. Edits to A, including the
    re-fire on every song change, overwrite the B view. The next keystroke then saves that
    content into B. Fix it in cantabile-js (use `this.#owner.isConnected`), and also guard
    in the editor (remove the listener / check `w === this.#docWatch`).
- Other cantabile-js nits:
  - `_start()` doesn't handle `unwatch()` being called before the `/watch` reply arrives.
    The reply then registers a watchId for a revoked watcher.
  - `Documents.documentList` is `undefined` before connect, and `null` when there's no song.
- **Pinning**:
  - No tag contains bb81dcf. Tags `v0.3.5` = origin/main (`cc2ef42`); the `b4.0.43xx` tags are
    on the old v0.2 line.
  - The release workflow only runs on cantabile-js `main`, and creates `v<version>` GitHub
    releases.
  - `#documents` works for development now but is a moving target. For release: merge
    `documents` → `main` (giving a `v0.3.6` tag), then pin `#v0.3.6` (or `#v0.3` after merging
    into that branch). An interim alternative is a commit pin `#bb81dcf`, or the fix commit.

#### 3. CodeOnlyJS (`node_modules/@codeonlyjs/core` 0.1.114)
- `listen(target, event)` with no handler uses `this.invalidate` (`core/Component.js:434-452`).
  - It is attached on mount and removed on unmount (`:502-541`).
  - `target` null/undefined is silently ignored (`:436`). That's why the old cantabile-js
    (no `documents`) doesn't crash `DocumentPicker`.
  - `notify` is a function with `addEventListener`/`removeEventListener` (`core/Notify.js:69-70`),
    so `listen(notify, "x", h)` works. Handlers get `(sourceObject, ...args)`.
- Event handlers are called as `handler(ctx.model, ev, ctx)` (`core/TemplateHelpers.js:282-293`).
  - A string handler `"onNew"` becomes `c.onNew(ev, ctx)` (`core/TemplateCompiler.js:640-648`).
  - Inside `foreach`, `model` is the item and `ctx.outer.model` is the component. So
    `(i, ev, ctx) => ctx.outer.model.onDocumentSelected(ev)` is correct.
- `foreach` treats a null/undefined items list as `[]` (`core/ForEachBlock.js:151-157`).
  cantabile-js replaces `data` on every list `changed`, so diffing is fine.
- `input: "docName"` (`core/input.js`) sets `model.docName` on the `input` event and writes
  the field from `model.docName` on `update()`. It does **not** invalidate the component.
- `Dialog.onProvideTemplate()` (static, so `this` is the subclass) wraps `template.title` /
  `content` / `footer` in `<dialog><form method=dialog>`. It is compiled once per subclass
  (`Component.js:62-73`), so it works as used.
  - Caveat: `_domTreeConstructor` is a static inherited lookup. If `Dialog` itself were ever
    compiled, subclasses would inherit its tree. Never instantiate `Dialog` directly.
  - `Dialog.showModal()` appends the root node to `body` **without mounting** the component.
    So no `onMount`, no `listen` handlers, and no invalidate/update cycle while it's open.
    The dynamic `title` is only evaluated once.
  - Cancel is a submit button inside `method=dialog`, so it closes the dialog. That's fine.
  - Pressing Enter in the input clicks OK, which runs `onOK`.
  - `DocumentNameDialog.title` picks "New" vs "Save As" from `docName` being empty. That is
    fragile: it should be an explicit mode or title passed in.
  - On close the node is removed, but the domTree is never `destroy()`ed.

#### 4. CodeMirrorEditor.js (`editor/CodeMirrorEditor.js:278-290, 339-345`)
- Setting `value` to different text dispatches a **full-document replace**. This:
  - **fires `onchange`**. `ShowNotesEditor.updateSource` then returns early because
    `#source` already equals the value, so there's no save.
  - **loses the cursor/scroll position**, because the selection is mapped through a full replace.
  - is **added to undo history**. After a document switch, Ctrl+Z restores the previous
    document's text, and the autosave then writes it into the new document.
- Same text → no-op. So an echo of exactly what was saved is harmless.
- An echo of *older* content (the user typed during the round trip) replaces newer text and
  jumps the cursor. Pending edits after the echo are lost.
- Implications for the plan:
  - Track `lastSaved` content and ignore watcher content equal to it, or ignore watcher
    events while a save is pending.
  - Load a new document with `addToHistory: false` (`Transaction.addToHistory`), or
    recreate the state so undo history resets on a document switch.

#### 5. Migration / Classic mode
- `migrate(v1raw)` (`markdown/migrate.js:276`) is pure. It only needs the `{showNotes, states}`
  object from `getV1Raw()`, not the song. It returns `""` for no notes.
  - It is testable with `node --test` using `markdown/migrate-test-data.json`.
  - `getV1Raw()` returns `null` when there's no song, so `migrate(null)` would throw. The
    editor already guards this with `if (v1raw && ...)`.
- Old v1 notes stay in the song unchanged. Migration never deletes them.
- Old v2 markdown is not lost; it appears as document "Main" (see 1).
- Classic-mode edits are rendered but never saved. On `main`, an edit implicitly converted
  the notes, because it saved via `storeMarkdown`.
- UX options seen (decisions for Plan / user):
  - **Classic → document**:
    - "Save As…" in Classic does `setDocumentContent(name, currentSource)` and then selects the
      new document. currentSource is the migrated text plus any edits.
    - Or: the first edit in Classic prompts for a name, defaulting to "Main".
    - Or: the Classic editor is read-only.
  - **Default selection**: hash empty → Classic (the current behaviour). Alternatively,
    default to "Main" when the song has it. The hash is per-tab and persists across song
    changes. That fits "one device shows Lyrics, another shows Keys".
  - **Hash names a document the new song lacks**: the watcher gives `null`. Options:
    - show an empty page with a "No '<name>' document in this song" placeholder. In edit
      mode typing creates the document, because watch + setContent works on missing names.
    - fall back to showing Classic content without changing the hash.
  - **Delete**: `setDocumentContent(name, null)`, then go to Classic (`#`) or the first
    remaining document.
  - **Rename**: none on the server. Save As + Delete would emulate it (not atomic).

#### 6. Other things needed to finish
- **Hash encoding**: `location.hash` returns percent-encoded text ("My Doc" → `My%20Doc`).
  - `getActiveDocument` must `decodeURIComponent`, inside a try/catch.
  - `setActiveDocument` and the picker `href`s must `encodeURIComponent`.
  - Because of the `#` prefix, the name `""` is indistinguishable from Classic. Reject empty
    names; also trim them.
- **Pending save on switch / song change**: `ShowNotesEditor` keeps a 1 s debounce
  (`ShowNotesEditor.js:128-137`).
  - On a document switch it must flush, i.e. save to the *old* watcher immediately, or cancel.
  - On a song change the server re-points the watcher, so a pending timer would write the old
    song's text into the new song's document. The watcher `changed` with foreign content
    arrives first. Simplest rule: when the watcher reports content that is neither `#source`
    nor `lastSaved`, cancel the pending save; the remote/song change wins.
  - Even safer: watch `cantabile.song` changes, or capture the target name+song at edit time.
- **Unmount**:
  - `Main` swaps `ShowNotesEditor` for `ConnectingPage` on disconnect and creates a new one on
    reconnect.
  - `ShowNotesEditor` has no `onUnmount`, so its `#docWatch` is never unwatched.
  - cantabile-js restarts all registered watchers on reconnect, so stale editors' watchers
    keep firing into components whose `elOutput` is null.
  - Add `onUnmount` that cancels the save timer and unwatches, with the listener removed.
- **Picker fixes**:
  - Sort the list.
  - Close the popover on Classic.
  - Guard `documentList` being null in New.
  - Mark the active entry.
  - Disable Save As/Delete when there's no connection. Disable Delete in Classic.
  - `positionPopover.js` and the `#my-dialog` CSS are dead code.
- **Header**: uses `cantabile.song` and `songStates` only. Nothing extra is needed on song
  change, and the picker re-renders on list `changed`. The Edit checkbox isn't bound to
  `editMode`, but that's harmless.
- **markdown/**: no change needed for multi-doc.
  - `!include` of another document (e.g. `!include doc:Common`) is possible later. But
    documents are per song, so it adds little. Out of scope.
- **readme.md updates**:
  - Install minimum build → 4354+ (`:56`).
  - Remove "multiple notes documents" from TODO (`:37`). Arguably remove "multiple views" (`:38`) too.
  - Rewrite the Usage editing paragraphs (`:79-90`): document picker, Classic, New / Save As /
    Delete, the URL `#name`, and v2 notes appearing as "Main".
  - The intro (`:6-11`) says migration isn't supported yet, which is stale.
  - readme-dev.md links cantabile-js `v0.3`.
- **Testing (TDD)**:
  - There are no tests anywhere. The `markdown/package.json` test script is a stub; Node is v24.
  - `node --test` can cover `markdown/` (e.g. `migrate()` with the test data).
  - It can also cover **new pure editor helpers**, if they are kept free of browser and
    cantabile imports. For example: hash encode/decode, document name validation, list
    sorting, and a small save/echo "sync state" class (pending / lastSaved / incoming-content
    decision) driven by fake timers.
  - UI (CodeOnly components, dialog, CodeMirror) and live Cantabile behaviour can't be
    automated here and need manual testing against Cantabile 4354+.
- **CI**: pushing `main` builds and replaces the `latest` release. Merging `documents` →
  `main` therefore ships to users.

#### Open question for the user (1-3-1): the cantabile-js `_epid` bug
- **Problem**: `unwatch()` in cantabile-js is a no-op (see 2). Document switching shows the
  wrong content and can save it into the wrong document. Every watcher type leaks server-side.
- **Options**:
  1. Fix it in cantabile-js `documents` (`_epid` → `isConnected` in all four files, plus the
     `_start`-after-unwatch race). Then pin the editor to that commit or tag.
  2. Leave cantabile-js alone and work around it in the editor: detach listeners, ignore
     stale watchers, and accept the server-side leak.
  3. Both: fix cantabile-js, *and* keep a defensive guard in the editor.
- **Recommendation**: 3. The fix is small and the guard costs a line. But it touches another
  repo, so it needs your OK.

### User decisions (after Investigate)
1. **`_epid` bug**: option (a). Fix it in cantabile-js. This is the user's other repo,
   `toptensoftware/cantabile-js`, `documents` branch. Then pin the editor to the fixed
   commit. No editor workaround is required. Normal good hygiene, such as removing the
   listener on the old watcher, is still fine.
2. **Default document**: with no hash, show "Main" if the song has it. Otherwise show Classic.
3. **Classic**: selecting Classic always upgrades the old v1 notes to markdown, using
   `migrate()`. Saving from Classic defaults to the document name "Main".
4. **Missing document**: when the selected document isn't in the current song, show an
   empty page with a hint. Typing in edit mode creates the document.

### Plan design (shared by the Implement steps)

**Pure helpers** (no browser, cantabile or CodeOnly imports, so `node --test` can load them):

- `editor/documentLogic.js`
  - `CLASSIC_HASH = ":classic"` and `DEFAULT_DOCUMENT = "Main"`.
  - `decodeHash(rawHash)`: takes `location.hash` with or without the `#`. Returns
    `{ kind: "default" }` for `""`, `{ kind: "classic" }` for `:classic`, and otherwise
    `{ kind: "document", name }`. The name is `decodeURIComponent`'d; if decoding throws,
    the raw text is used.
  - `encodeHash(target)`: does the reverse. `"classic"` gives `":classic"`, `"default"` gives
    `""`, and a document name gives `encodeURIComponent(name)`.
  - The marker can't collide with a real name: `encodeURIComponent` always encodes `:` as
    `%3A`, so a document named `:classic` is `#%3Aclassic`. No name restriction is needed.
  - `resolveActiveDocument(hashState, documentList)` returns `{ classic: true }`,
    `{ name }`, or `null` (still waiting).
    - Explicit document → that name, even if the list doesn't contain it.
    - Explicit classic → classic.
    - Default → `null` while the list is `undefined` (not loaded yet); `Main` if the list
      contains it; otherwise classic. A `null` list means no song.
  - `sortDocumentNames(list)`: a sorted copy using `localeCompare` with
    `{ sensitivity: "base", numeric: true }`, with exact-order ties. Returns `[]` for null.
  - `validateDocumentName(name, list, { allowOverwrite })` returns `{ name, error, overwrite }`.
    - It trims the name. Empty → error.
    - An exact existing name → error for New. With `allowOverwrite` (Save As) it sets
      `overwrite: true` so the caller confirms.
    - A different name that matches an existing one ignoring case → error.
- `editor/DocumentSync.js`: the class `DocumentSync({ save, delay = 1000 })`, where
  `save(content)` sends the content. It uses the global `setTimeout`/`clearTimeout`, so
  tests can use `mock.timers`.
  - `load(content)`: cancels any pending save and sets `current = lastSaved = content ?? ""`.
    Sets `missing = (content === null)`.
  - `edit(content)`: sets `current` and restarts the debounce timer. When the timer fires,
    it calls `save(current)` only if `current !== lastSaved`, then sets `lastSaved = current`
    and `missing = false`.
  - `flush()`: saves the pending edit now. `cancel()`: drops it. `pending` is a getter.
  - `incoming(content)` returns `true` if the editor must show `content`:
    - `false` if `(content ?? "") === current`, or `=== lastSaved`. The second case is an
      echo of our own save; any newer pending edit is kept.
    - Otherwise it cancels the pending edit (the remote edit or song change wins), sets
      `current = lastSaved = content ?? ""` and `missing = content === null`, and returns `true`.
  - `dispose()`: does the same as `cancel()`.

**AppState API** (step 7): `getActiveDocument()` returns the resolved
`{classic}|{name}|null`. `getHashState()` returns the decoded hash.
`setActiveDocument(target)` takes a name, `"classic"` or `"default"`. AppState fires
`notify("documentChanged")` only when the *resolved* document changes. It checks on
`hashchange` and on `cantabile.documents` `changed`.

**Editor/picker communication**: the picker owns the dialogs. It runs
`notify("saveDocumentAs", name)`, and `ShowNotesEditor` does the save, because it owns
the current text. The Classic → Main path calls the same `saveAs(name)` method (DRY).

### Implement notes (steps 1-4)
- Tests: `npm test` at the root runs `node --test` in each workspace (`markdown/test/*.test.js`,
  `editor/test/*.test.js`). Node's default discovery is used; `sandbox.js` etc. aren't picked up.
  52 tests after step 4 (2 markdown + 50 editor).
- `encodeHash(target)` deviates slightly from Plan design to avoid ambiguity: a **plain string is
  always a document name** (so documents literally named "classic"/"default" work). Classic /
  default are given as objects: `{kind:"classic"}` / `{classic:true}` → `:classic`;
  `{kind:"default"}`, `null` or `undefined` → `""`. `{name}` and `{kind:"document",name}` also work,
  so both decodeHash output and resolveActiveDocument output can be passed straight in.
  **Step 7**: `setActiveDocument(target)` should follow the same convention (string = name,
  `{kind:"classic"}`/`{kind:"default"}` or null for the others) rather than the strings
  `"classic"`/`"default"`; steps 11 (`setActiveDocument("default")`) should pass `null`/`{kind:"default"}`.
- `validateDocumentName` returns `{name, error: string|null, overwrite}`; error messages are
  user-facing strings ready for `alert()`. With a null/undefined list nothing clashes.
- `DocumentSync` details beyond Plan design:
  - Invariant: `current !== lastSaved` only while a save is pending.
  - `cancel()` also reverts `current` to `lastSaved`. **Step 9**: after `sync.cancel()` on song
    change, if the editor's displayed text differs from `sync.current`, the editor is showing
    dropped edits; the following `incoming()` normally replaces it, but if the new song's content
    equals `lastSaved`, `incoming()` returns false (equals current), so the editor should
    re-display `sync.current` itself in that case (or compare against the displayed text).
  - `missing` is cleared only when a save actually sends content (not for a no-op save).
  - `incoming(x)` where x equals `current` also updates `lastSaved` (and `missing`), since the
    server now holds that text; any pending save then becomes a no-op.
  - After `dispose()`, `edit()` is ignored, so nothing can be saved.
  - `save`'s return value (e.g. a promise) is ignored; errors aren't caught.

### Implement notes (step 5: cantabile-js fix) — **pushed** (user OK'd; `bb81dcf..b4edee5 documents -> documents`)
- Local commit **`b4edee5ea5f2e5a279fcfe9269a2dcdc2ffb5ce6`** (`b4edee5`) on local branch `documents`
  (tracking `origin/documents`, ahead 1) in the scratch clone
  `C:\Users\brad\AppData\Local\Temp\claude\s\054949709112\scratchpad\cjs`. Pushed to
  origin/documents after the user's OK.
  Push command: `git push origin documents` (from that clone).
- Changes (4 files, +77/-12):
  - `_stop()` in `DocumentWatcher`, `PatternWatcher` (Variables.js), `BindingWatcher`,
    `PreparedBindingPoint` (Bindings.js) and `ControllerWatcher` (OnscreenKeyboard.js): drops the
    `_epid` check. If it holds an id it always revokes it locally, zeroes it and clears/fires
    (as before); `/unwatch` (`/unprepare`) is only sent `if (this.#owner.isConnected)`.
  - Each of those classes has a private `#startGeneration` counter: `_start()` captures
    `++gen`, `_stop()` increments it. A reply whose generation is stale is discarded (no
    register, no fire) and, if still connected, its returned id is released with `/unwatch`
    (`/unprepare`). The PreparedBindingPoint connect promise isn't resolved for a stale reply.
  - Extra bug found and fixed: `OnscreenKeyboard` had two `_revokeWatcher` methods; the second
    (`(w)` filter) shadowed the first (`(id)` delete), so controller ids were never revoked.
    The id one is renamed `_revokeId`.
- No build needed: `package.json` `main`/`exports` point at `src/`, `dist/` is gitignored, and
  `types.d.ts` covers only the public API, which is unchanged. Checked with `node --check`.
- Rule 3 warning: cantabile-js has no tests; this is verified manually in steps 9 and 14.
- The repetition across the five watcher classes was kept as-is (minimal fix in the other repo);
  a shared watcher base class would be a possible later cleanup there.

### Implement notes (step 6: pin cantabile-js)
- `editor/package.json`: `"github:toptensoftware/cantabile-js#b4edee5ea5f2e5a279fcfe9269a2dcdc2ffb5ce6"`.
- A plain `npm install` at the root picked up the new commit; no cache workaround was needed.
  `package-lock.json` now resolves to `...cantabile-js.git#b4edee5...` with version 0.3.6 (and
  an integrity hash). `node_modules/@toptensoftware/cantabile-js` is 0.3.6, has `src/Documents.js`,
  no `_epid` anywhere in `src/`, and has the `#startGeneration` / `isConnected` fix. There is no
  nested copy under `editor/node_modules`.
- `readme-dev.md` link → `tree/documents`.
- Test count is unchanged (52); the build is clean.

### Implement notes (step 7: AppState)
- `documentLogic.sameDocument(a, b)` was added with 6 tests (58 editor tests now). Both
  null/undefined → same. Classic only equals classic. Otherwise exact (case-sensitive) name.
- `AppState.js`: `getHashState()`, `getActiveDocument()` (the cached resolved value),
  `setActiveDocument(target)` (= `location.hash = encodeHash(target)`, so it follows the
  string-is-a-name convention from step 2), and a private `checkActiveDocument()` on `hashchange`
  and `cantabile.documents` `changed`. The cache is initialized at module load (usually `null`
  until the list arrives, unless the hash is explicit).
- Accessing `cantabile.documents` at module load connects the endpoint (cantabile-js connects
  endpoints on first access). That is harmless, because the picker uses it anyway.
- On disconnect `documentList` becomes undefined, so a default hash resolves to `null` →
  `documentChanged` fires and the editor shows an empty source. Explicit hashes don't change.
- Callers, minimal changes:
  - `DocumentPicker.docDisplayName`: null → `""`, classic → "Show Notes (Classic)", else the name.
  - `onSaveAs` passes `getActiveDocument()?.name ?? ""` to the dialog.
  - `ShowNotesEditor.loadShowNotes`: null → empty source (and stops any clean re-migrate),
    classic → migrate, `{name}` → watch.
- **Behaviour gap until step 11**: the picker's "Show Notes (Classic)" entry still links to
  `#`, which now means *default* (Main if present). The document links are still
  un-encoded `#${name}`. The browser percent-encodes spaces, and `decodeHash` copes with
  that, but `#` / `%` in names break. Step 11 fixes both.
- `editor/positionPopover.js` was deleted (nothing imported it).
- **Manual checks (Rule 3, not automatable)**: `#My%20Doc` shows "My Doc" in the picker; an
  empty hash shows Main when the song has it, and Classic otherwise; `#:classic` shows
  Classic; switching songs with an empty hash re-resolves.

### Implement notes (step 8: CodeMirrorEditor)
- **UI-only (Rule 3 warning)**: nothing could be extracted into pure logic, so there are no new
  automated tests (still 2 + 58). Build is clean.
- API exposed by `CodeMirrorEditor` (`editor/CodeMirrorEditor.js`), as used by step 9:
  - `onchange(text)`: fires for **user edits only**. It never fires for the `value` setter or
    `reset()`.
  - `value` getter: the current text.
  - `value = text` setter (programmatic, e.g. a remote edit): `null` is treated as `""`. Same text
    → no-op. Different text → a full-document replace with
    `Transaction.addToHistory.of(false)`, so Ctrl+Z won't undo it. A private `#programmatic`
    flag suppresses `onchange`; the dispatch is synchronous. The cursor still maps through the
    full replace, so it may jump; that's why step 9 only sets the source when `incoming()` says
    to. Note: the history still holds the earlier user edits, and undoing those after a remote
    replace may fail or give odd results. This is inherent to CodeMirror history.
  - `reset(text)` (method, new): sets the value and calls `view.setState(#createState(text))`.
    This clears undo history, selection and scroll, and fires no `onchange`. If not mounted it
    just stores the text, which is used at mount.
  - `#createState(doc)` builds the full extension list. It is shared by mount and `reset`, and
    reads `stylish.darkMode` at call time. The theme `Compartment` instance is reused, so the
    existing `darkModeChanged` reconfigure still works after a reset.
- **Step 9 must add a `bind`** to the `CodeMirrorEditor` entry in the `ShowNotesEditor`
  template (e.g. `bind: "codeMirror"`) to call `reset()`. The template still also binds
  `value: c => c.source`. So after `c.codeMirror.reset(text)`, set `this.source = text`
  before the next `update()`. The setter then sees the same text and does nothing. The
  `.input` div uses `display:` (not `if:`), so the editor stays mounted when edit mode is off.
- Manual checks (step 14):
  - Typing fires `onchange` (autosave still works).
  - A remote update (second tab) then Ctrl+Z doesn't undo the remote text.
  - After `reset` (a document switch), Ctrl+Z does nothing.
  - Toggling dark mode after a `reset` still restyles the editor.

### Implement notes (step 9: ShowNotesEditor lifecycle)
- **DocumentSync gained `loaded`** (TDD, 3 new tests, 61 editor tests now): `false` until
  `load()` (or a foreign `incoming()`, which calls `load`). `edit()` is **ignored before load**,
  so text typed over the previous document while the new watcher's `/watch` reply is in flight
  can never be saved into the new document.
- `ShowNotesEditor` structure (`editor/ShowNotesEditor.js`):
  - `loadShowNotes()` → `#closeDocument(true)` (flush to the old watcher, dispose, remove the
    listener, then `unwatch()`; the listener must go first because the fixed cantabile-js
    `unwatch()` fires `changed` with `""`), then `null` → `#loadText("")`, classic →
    `loadClassic()` (renamed from `migrate()`), `{name}` → `#openDocument(name)`.
  - `#openDocument` creates the watcher + a per-document `DocumentSync` whose `save` is
    `w.setContent(c)` (errors logged). The watcher's content is `""` until the server replies,
    so the **current text is left showing until the first `changed` event**, which is treated
    as the initial load (`sync.load` + `#loadText`). Later events go through `sync.incoming()`;
    true → `this.source = sync.current` (the CodeMirror `value` setter, no undo entry); otherwise
    re-render only if `sync.missing` toggled. Events from a non-current watcher are ignored.
  - `#loadText(text, force)`: when the text differs (or `force`), `codeMirror.reset(text)` +
    `#source = text` + invalidate; always re-renders. Equal text keeps the cursor and undo
    history (needed for the step 12 Classic → Main switch, where Main's content equals the
    editor text).
  - Song change: `cantabile.song` `changed` also fires for song **state** changes and renames,
    so the editor compares `cantabile.song.data` identity (EndPoint replaces `data` on
    `songChanged`/connect/disconnect but mutates it for rename/state). On a real song change it
    `sync.cancel()`s and `#loadText(sync.current, true)`, which resets undo history and shows
    `lastSaved` even if equal; the watcher's new-song content may arrive before or after, and
    either order ends showing the new song's content.
  - `onUnmount` → `#closeDocument(false)` (dispose without flushing; on disconnect the save
    couldn't be sent anyway).
  - `updateSource` → `this.#sync?.edit(value)`. No sync in Classic/null mode, so Classic edits
    still aren't saved (step 12 can give Classic its own `DocumentSync` with
    `save: saveFromClassic`, call `load(migrated)` in `loadClassic`, and dispose it in
    `#closeDocument`).
  - `render()` returns early with no `elOutput`; when `sync.missing` and the source is empty it
    shows `.missing-document` ("No "X" document in this song. Click Edit and start typing to
    create it.", built with `textContent`) and clears `window.setState`.
  - Template: `bind: "codeMirror"` on the `CodeMirrorEditor` node.
- **Manual checks (Rule 3, UI, for step 14)**:
  - Switching A→B never leaves A's text in B (it may show for one round trip until B arrives).
  - Typing then switching within 1 s saves into A (check in a second tab).
  - A remote edit from a second browser appears; your own save doesn't jump the cursor.
  - Changing to a song without the document shows the hint; typing creates it (the list in a
    second tab gains it).
  - Changing song states while typing doesn't drop the pending save.
  - Changing songs while typing (within 1 s) doesn't write the old text into the new song.
  - Ctrl+Z after a document switch or song change doesn't bring back the old text.
  - Disconnect/reconnect: no console errors, the document reloads, no duplicate watchers.

### Implement notes (step 10: Dialog)
- **UI-only (Rule 3 warning)**: no new automated tests (still 2 + 61). Validation reuses the
  tested `validateDocumentName`.
- `Dialog.showModal()`: `this.mount("body")` (CodeOnly appends the root nodes and calls
  `setMounted(true)`, so `listen`/`onMount`/invalidate now work), `rootNode.showModal()`, then a
  `close` listener (`{once:true}`) that does `unmount()` (removes the node) and `destroy()`. A new
  `onShown()` hook runs after showing. A dialog instance is single-use; create a new one each time.
- `DocumentNameDialog({ title, name, documentList, allowOverwrite, onSave })`. `onShown` focuses
  and selects the name input (`bind: "elName"`). `onOK`: error → `alert` + `preventDefault`;
  overwrite → `confirm()` (cancel keeps the dialog open); otherwise `onSave(trimmedName)` and the
  `method=dialog` submit closes it. `onSave`'s return value is ignored (it may be async).
- Cancel is a plain (submit) button in the `method=dialog` form, so it closes without `onOK`.
- The `#my-dialog` CSS is gone.
- Manual checks: Enter = OK; Esc and Cancel close; the `<dialog>` node is gone from the DOM after
  closing; re-opening works; the input is focused with its text selected; an invalid name keeps
  the dialog open.

### Implement notes (step 11: DocumentPicker + saveAs)
- **UI-only (Rule 3 warning)**: no new automated tests; it only uses tested helpers
  (`encodeHash`, `sortDocumentNames`, `validateDocumentName`, `DEFAULT_DOCUMENT`).
- `DocumentPicker`:
  - Classic → `href = "#" + encodeHash({kind:"classic"})` (`#:classic`), closes the popover via
    `onDocumentSelected` (no `preventDefault`, so the link navigates).
  - Documents → `foreach: c => c.sortedDocuments`, `href = "#" + encodeHash(name)`.
  - `.active` on the Classic entry / the active document (bold). Existing foreach items are
    re-updated on invalidate (`ForEachBlock.#patch_existing`), so `.active` follows the hash.
  - Listens to `cantabile.documents`/`cantabile.song` `changed`, `cantabile` `stateChanged` and
    `notify` `documentChanged` (all just invalidate).
  - `canCreate` = `documentList != null` (covers both disconnected/undefined and no song/null).
    `canDelete` = the active `{name}` is in the list (so not Classic, not unresolved, not missing).
    Disabled entries get `.disabled` + `aria-disabled="true"`; the shared `#beginCommand(ev,
    enabled)` always `preventDefault`s and ignores the click (popover stays open) when disabled.
  - New: prefilled `Main` if the song lacks it, else `""`; `setDocumentContent(name, "")` then
    `setActiveDocument(name)`. Save As: prefilled with the active name or `Main` (Classic),
    `allowOverwrite`, → `notify("saveDocumentAs", name)`. Delete: `confirm`, then
    `setDocumentContent(name, null)` and `setActiveDocument(null)` (default). Server errors →
    `console.error` + `alert`.
- `ShowNotesEditor.saveAs(name)` (listens to `notify` `saveDocumentAs`; handler args are
  `(eventName, name)`): `#sync?.flush()`, `await setDocumentContent(name, #source)`, then
  `setActiveDocument(name)`. Works from Classic too (saves the migrated + edited text), which is
  what step 12's `saveFromClassic` should call. Save As onto the current document itself just
  writes the same text twice (harmless).
- Manual checks: each menu item works; names with spaces, `#`, `%` and `:` (e.g. `:classic`,
  `100%`, `a#b`) round-trip through the URL and the picker; Classic really selects Classic even
  when Main exists; the list is sorted and the active entry is marked; with no song, New/Save As/
  Delete are disabled and clicks do nothing; Delete falls back to Main, else Classic; a second
  browser sees list changes; Save As from a document with a pending edit (within 1 s) saves the
  edit into the old document too.

### Implement notes (step 12: Classic upgrade + save to Main)
- **TDD**: the decision is the pure `documentLogic.classicSaveAction({documentList, target,
  prompted})` → `{action:"none"}` | `{action:"save", name}` | `{action:"prompt", name:"Main"}`
  (5 new tests, 66 editor tests now). No song/not connected → none; a chosen target → save there
  (so typing while the first save round-trips, when Main now exists, keeps saving to Main instead
  of prompting); Main absent → save Main; Main present → prompt once, then none.
- `DocumentNameDialog.showSaveAs(name, documentList, onSave)` (static) is the one Save As dialog,
  used by the picker's Save As… and the Classic prompt (DRY).
- `ShowNotesEditor`:
  - `loadClassic()` now (after the migrate) creates a Classic `DocumentSync` loaded with the
    migrated text, whose `save` is `#saveFromClassic(state, sync, content)`, plus a per-load
    `#classicState = {target, prompted}`. `#closeDocument` clears it. Re-migration on
    `showNotes` `changed` still only happens while clean.
  - `#saveFromClassic`: "save" → `#saveDocument(name, content, select)`; "prompt" →
    `showSaveAs("Main", ...)` → `saveAs(name)`. If called from the flush while *leaving* Classic
    (`sync !== this.#sync`, because `#closeDocument` nulls the fields before flushing) it saves
    to Main without selecting, and never prompts (the edit is dropped if Main exists).
  - `saveAs(name)` in Classic `cancel()`s the Classic sync instead of flushing (flushing would
    have saved to Main too); the save itself carries the edits. The write + select part is the
    shared `#saveDocument(name, content, select)`.
  - Song change in Classic: cancel the pending edit and `loadClassic()` again (it used to keep
    showing the old song's text when edited).
  - When the first save creates Main and selects it, the Main watcher's first content equals the
    editor text, so `#loadText` doesn't reset (no cursor jump, undo kept).
- **Manual checks (Rule 3, UI, for step 14)**:
  - A song with v1 notes and no Main: Classic shows the migrated text; the first edit creates
    Main (a second tab's picker gains it), the URL becomes `#Main`, and the cursor doesn't jump.
  - Keep typing during that first save: the text ends up in Main with no prompt.
  - Main present plus `#:classic`: an edit prompts once (prefilled "Main", overwrite confirm);
    Cancel → no re-prompt while typing; choosing a name saves the edited text there and selects it.
  - Type in Classic then pick another document within 1 s: Main gets created (if absent) but the
    selection goes to the picked document.
  - Save As… from Classic with a pending edit saves once, to the chosen name (no extra Main).
  - Change song while in Classic (edited or not): the new song's notes show.
  - A song with no notes at all, and no song loaded: no errors (with no song, edits aren't saved).

### Implement notes (step 13: Docs)
- `readme.md`: the intro now describes named documents and Classic conversion; "Multiple named
  notes documents per song" added to Features; the "multiple notes documents" TODO removed
  ("multiple views" kept); minimum build 4354; new "Notes Documents" usage subsection (picker,
  Classic → Main, New / Save As / Delete, default Main-else-Classic, v2 notes appear as Main,
  `#Lyrics` / `#:classic` URLs, the missing-document hint); a line saying edits autosave.
- `readme-dev.md`: new "Building and Testing" section (build, `npm test`, test locations, the
  pure-module rule for `documentLogic.js` / `DocumentSync.js`, UI needs manual checks) and a
  "Notes Documents" section (storage, migration, the cantabile-js commit pin to replace before
  merging).
- CLAUDE.md refers to a *Building and testing* section that doesn't exist; the proposal below
  adds it.

### Proposed CLAUDE.md changes (awaiting user OK)
Add after the Rules list (before the IPI section), so the IPI's reference to
*Building and testing* resolves:

```markdown
## Building and testing

- Build: `npm run build` in `editor/` — must finish with 0 errors.
- Test: `npm test` at the repo root — runs `node --test` in each workspace
  (`markdown/test/*.test.js`, `editor/test/*.test.js`). All must pass.
- Testable editor logic goes in pure modules (`editor/documentLogic.js`,
  `editor/DocumentSync.js`). These must not import browser, CodeOnlyJS or
  cantabile-js code, so `node --test` can load them. UI components, dialogs,
  CodeMirror and live Cantabile behaviour can't be automated: warn (Rule 3)
  and list manual checks instead.
- The editor's `@toptensoftware/cantabile-js` dependency is pinned to a commit on
  the cantabile-js `documents` branch. Switch it to a release tag before merging
  `documents` → `main` (pushing `main` publishes the `latest` release).
```

### Before merging `documents` → `main` (not part of this job's steps)
- Replace the editor's cantabile-js commit pin with a release tag. Merge cantabile-js
  `documents` → `main`, which tags `v0.3.6` or later. CI publishes `latest` on every push
  to `main`.

## Flagged assumptions
- (Step 2) `encodeHash` takes a plain string as a document name and objects for
  classic/default, instead of the strings `"classic"`/`"default"` in Plan design, so that
  documents named "classic" or "default" can't be misinterpreted. See Implement notes.
- (Step 4) `DocumentSync.cancel()` reverts `current` to `lastSaved` (Plan design only said
  "drops it"), to keep the invariant that a difference means a pending save.
- Decision 3: "saving defaults to Main" means the **first debounced save** of a Classic edit
  does this:
  - If "Main" doesn't exist, it creates "Main" from the migrated + edited text and switches
    to `#Main`. The editor text is not reset, because the incoming content equals the
    current text.
  - If "Main" exists (only possible when Classic was chosen explicitly), it opens the Save As
    dialog once, prefilled with "Main". Overwriting needs a confirm. If the user cancels, the
    edits stay unsaved in Classic and there's no re-prompt until Classic is reloaded. Save
    As… in the menu still works.
- (Step 12) A Classic edit still pending when leaving Classic (within 1 s) is saved to Main
  without selecting it if Main is absent, and dropped if Main exists (no dialog while
  navigating away). Once a Classic view has a target (Main created), later saves from it keep
  going there without a prompt.
- Decision 2: Classic's explicit hash is the reserved `#:classic` (see Plan design).
  - An empty hash means "default", which is re-resolved on every list change, including song
    changes.
  - On a song change, an empty-hash view that resolved to Main briefly shows the
    missing-document hint until the list `changed` event arrives (the server sends
    watcher events first). This is accepted.
  - The picker's "Show Notes (Classic)" entry links to `#:classic`.
- After Delete, the hash is set to default (empty). That shows Main if it still exists,
  otherwise Classic.
- New Document creates the document with `""` content (a real, empty document) and selects it.
- Name validation trims the name and rejects empty names. New rejects exact duplicates. Save As
  onto an exact existing name asks to confirm the overwrite. Both reject names that differ
  from an existing one only by case.
- (Step 9) The song-change cancel only runs when `cantabile.song.data` is a new object (a
  real song change), not on every `cantabile.song` `changed`, which also fires for state
  changes and would drop typing whenever the state changed.
- (Step 9) Known edge case, accepted: with an empty hash resolved to Main, an old Main that was
  `""`, typing within 1 s, then switching to a song without Main: the watcher's `null` looks
  like an echo of `""`, and if the list `changed` (→ Classic → flush) arrives before the song
  `changed` event, the pending text is flushed into a new Main in the new song.
- (Step 9) While a newly selected document's content is in flight, the previous text stays on
  screen (edits are ignored), rather than blanking the view.
- The pending save is also cancelled on `cantabile.song` `changed`. This guards the case
  where the new song's document has the same text as our last save, which `incoming()` would
  treat as an echo. Up to 1 s of typing during a song switch can be lost.
- cantabile-js has no test infrastructure. Its fix is verified manually (Rule 3 warning)
  rather than by adding a test setup to that repo.
- The default/primary document name is "Main", because the server migrates v2 `markdownNotes`
  to "Main". New Document / Save As from Classic should suggest "Main" when it doesn't exist.
- Names are case-sensitive and otherwise unrestricted on the server. The editor should only
  trim them and reject empty names (and possibly names differing only by case from an
  existing one, to avoid confusion).
- The hash is kept across song changes. When the song lacks the document, the editor shows
  an empty page with a hint, and typing in edit mode creates the document. (This replaces
  "no hash shows Classic", per Decision 2.)
- On conflict (a remote edit or a song change while a local save is pending) the incoming
  content wins and the pending local save is dropped.
- During development the editor's cantabile-js dependency is pinned to the commit with the
  fix, not `#documents`. It's switched to a release tag before merging to `main`.

## Plan
Build = `npm run build` in `editor/` (0 errors). Test = `npm test` at the repo root (all pass).
For each testable piece: write the tests, run them and see them fail, then implement.

- [x] 1. **Test infrastructure + migrate tests.**
  - Root `package.json`: add `"test": "npm test --workspaces --if-present"`.
  - `markdown/package.json`: `"test": "node --test"`.
  - Add `markdown/test/migrate.test.js`, importing `../migrate.js` directly (not index.js):
    - `migrate(migrate-test-data.json)` returns non-empty markdown containing the note text.
    - `migrate({showNotes: [], states: []})` returns `""`. Check the real shape in
      `migrate.js` first.
  - These are characterization tests, so they should pass straight away.
  - Run `npm test` from the root, and build.
- [x] 2. **documentLogic: hash encode/decode.**
  - Add `"test": "node --test"` to `editor/package.json`.
  - First write `editor/test/documentLogic.test.js` (it should fail), then create
    `editor/documentLogic.js` with `CLASSIC_HASH`, `DEFAULT_DOCUMENT`, `decodeHash` and
    `encodeHash`, per Plan design.
  - Test cases:
    - `""` and `"#"` → default; `":classic"` and `"#:classic"` → classic.
    - Round-trips of `"My Doc"`, `"a/b#c"`, `"100%"`, `":classic"` (encodes to `%3Aclassic`),
      and unicode.
    - A malformed `%E0%A4%A` falls back to the raw text.
- [x] 3. **documentLogic: resolve, sort, validate.**
  - Write the tests first, then add `resolveActiveDocument`, `sortDocumentNames` and
    `validateDocumentName` to `editor/documentLogic.js`, per Plan design.
  - Test cases:
    - Resolve: default with `undefined`/`null`/with-Main/without-Main lists; explicit
      classic when Main exists; an explicit name that's missing from the list.
    - Sort: case-insensitive, numeric (`Song 2` before `Song 10`), null-safe, doesn't mutate
      the input.
    - Validate: trim; empty/whitespace; exact duplicate for New vs Save As (`overwrite`);
      case-only clash; a null list.
- [x] 4. **DocumentSync class.**
  - Write `editor/test/DocumentSync.test.js` first, using `mock.timers` from `node:test`.
    Then create `editor/DocumentSync.js`, per Plan design.
  - Test cases:
    - Debounce coalesces edits into one save after 1 s.
    - Unchanged content is not saved.
    - `flush` saves now; `cancel` drops the edit.
    - An echo equal to `lastSaved` is ignored, and a newer pending edit is kept.
    - Foreign content cancels the pending edit and returns true.
    - `null` sets `missing`; an edit then save clears it.
    - No save after `dispose`.
- [x] 5. **cantabile-js fix (other repo). Ends at a user checkpoint.** (Committed as
  `b4edee5` and pushed to origin/documents after user OK. See Implement notes, step 5.)
  - Work in the scratch clone `C:\Users\brad\AppData\Local\Temp\claude\s\054949709112\scratchpad\cjs`.
    Don't use `C:\Users\Brad\Projects\cantabile-js`.
  - `git checkout -b documents origin/documents` (bb81dcf).
  - In `src/Documents.js`, `src/Variables.js`, `src/Bindings.js` (both `_stop`s) and
    `src/OnscreenKeyboard.js`, change `_stop()` so that if it holds an id, it:
    - sends `/unwatch` (etc.) only `if (this.#owner.isConnected)`,
    - always revokes the id locally and zeroes it,
    - and in `DocumentWatcher`, clears the content and fires `changed`.
  - Note: on a session disconnect `EndPoint` nulls `#epid` *before* `_onDisconnected()`, so
    an `isConnected` check alone would still skip the local cleanup.
  - Fix the `_start`-after-unwatch race in all four watcher types. Add a `#stopped` flag (or
    a start generation counter). If the `/watch` reply arrives after `unwatch()`, or after a
    newer `_start`, don't register the id or fire. If still connected, send the matching
    `/unwatch` for the returned id.
  - No test infra exists there; warn per Rule 3. Review the diff and commit locally, with a
    message like "Fix watcher unwatch (_epid → isConnected) and start/unwatch race".
  - **STOP: ask the user to confirm before `git push origin documents`.** Record the commit
    SHA in Notes. The build of this repo is unaffected by this step.
- [x] 6. **Pin the editor to the fixed cantabile-js.** Only after the user has confirmed and
  the push is done.
  - In `editor/package.json`, set `"@toptensoftware/cantabile-js":
    "github:toptensoftware/cantabile-js#<fix-sha>"`, then run `npm install` at the root.
  - Verify that `node_modules/@toptensoftware/cantabile-js/package.json` is 0.3.6, that
    `src/Documents.js` exists and contains the fix, and that `package-lock.json` resolves to
    the SHA.
  - Update the readme-dev.md cantabile-js link (`tree/v0.3` → `tree/documents`).
  - Build. `npm test` should still pass.
- [x] 7. **AppState document resolution.**
  - In `editor/AppState.js`, replace `getActiveDocument`/`setActiveDocument` with the API in
    Plan design, built on `documentLogic.js` (no logic duplicated).
  - Track the last resolved document. Re-resolve on `hashchange` and on
    `cantabile.documents` `changed`, and `notify("documentChanged")` only when the result
    differs. Compare with a small `sameDocument(a, b)` helper; add it to documentLogic with a
    test first.
  - Update the existing callers (`DocumentPicker.docDisplayName`,
    `ShowNotesEditor.loadShowNotes`) minimally, so they compile and behave as before: a
    `null` result is treated as "show nothing yet".
  - Delete the dead `editor/positionPopover.js`.
  - Build and test. UI part is manual: the hash `#My%20Doc` shows "My Doc"; an empty hash
    shows Main when it exists; `#:classic` shows Classic.
- [x] 8. **CodeMirrorEditor: programmatic values.** UI-only; no automated test (Rule 3).
  - In `editor/CodeMirrorEditor.js`, move the extension list into a `#createState(doc)`
    helper, used by both mount and reset (DRY).
  - The `value` setter keeps its full-replace dispatch, but annotates it with
    `Transaction.addToHistory.of(false)` and doesn't call `onchange` for programmatic changes
    (use a guard flag).
  - Add `reset(text)`: sets `#value` and, if a view exists, calls
    `view.setState(#createState(text))`. This clears undo history and the selection, and
    keeps the theme compartment.
  - Build. Manual checks:
    - Typing still fires `onchange`.
    - Ctrl+Z after a remote update doesn't undo the remote text.
    - After `reset`, Ctrl+Z does nothing.
    - Toggling dark mode still works after `reset`.
- [x] 9. **ShowNotesEditor: document lifecycle with DocumentSync.** Mostly UI; the logic is
  covered by the step 4 tests.
  - In `editor/ShowNotesEditor.js`, rename the `migrate()` method to `loadClassic()`.
  - `loadShowNotes()`, for each new resolved document:
    1. `sync.flush()` to the *old* watcher. `save` is bound to that watcher's `setContent`.
    2. `sync.dispose()`, remove the old `changed` listener, and `unwatch()`.
    3. For `{name}`, `cantabile.documents.watch(name)`, then a listener that ignores
       events unless `w === this.#docWatch` and calls `sync.incoming(content)`; when it
       returns true, set the source.
    4. Load the initial `watcher.content` through `sync.load`, and call the CodeMirror
       `reset()` unless the text equals the current source.
    5. Classic → `loadClassic()`; `null` → empty source.
  - `updateSource` → `sync.edit(text)`.
  - Listen to `cantabile.song` `changed` → `sync.cancel()`.
  - Add `onUnmount`: `sync.dispose()`, then unwatch and remove the listener.
  - Missing document: when `sync.missing` and the source is empty, render a hint in
    `.output`, e.g. *No "X" document in this song. Click Edit and start typing to create
    it.* Add CSS for the hint. `render()` must guard a null `elOutput`.
  - Classic edits are not saved yet (step 12).
  - Build and test. Manual checks:
    - Switching A→B never shows A's text in B.
    - Typing then switching within 1 s saves into A.
    - A remote edit (a second browser) appears.
    - Your own save doesn't jump the cursor.
    - Changing to a song without the document shows the hint, and typing creates it.
    - Disconnect/reconnect works.
    - Ctrl+Z after a switch doesn't bring back the old document.
- [x] 10. **Dialog mount/destroy + DocumentNameDialog explicit mode.** UI-only.
  - In `editor/Dialog.js`, `showModal()` does `this.mount("body")` (CodeOnly mounts and
    appends), then `showModal()` on the root node. On `close`, `this.unmount()` and
    `this.destroy()`.
  - Delete the `#my-dialog` CSS. Keep the comment that `Dialog` must never be instantiated
    directly.
  - `editor/DocumentNameDialog.js`: the constructor takes
    `{ title, name, documentList, allowOverwrite, onSave }`.
    - The title is explicit (no inference from the name).
    - OK runs `validateDocumentName`. An error → `alert` and `preventDefault`. An
      overwrite → `confirm()`.
    - Otherwise `onSave(trimmedName)` runs and the dialog closes.
    - Focus the input on open.
  - Build. Manual checks: Enter = OK, Esc/Cancel close, the dialog node is removed from the
    DOM after closing, and re-opening works.
- [x] 11. **DocumentPicker menu + editor saveAs.** UI-only; the helpers are tested.
  - `editor/DocumentPicker.js`:
    - Classic links to `#` + `CLASSIC_HASH` and closes the popover (reuse
      `onDocumentSelected`).
    - Document entries use `sortDocumentNames` and `href` = `#` + `encodeHash(name)`.
    - The active entry gets an `.active` class and style.
    - Also listen to `cantabile.song` `changed`.
  - **New…**: `DocumentNameDialog({title: "New Document", name: Main-if-absent-else-""})`.
    On save: `cantabile.documents.setDocumentContent(name, "")`, then
    `setActiveDocument(name)`.
  - **Save As…**: prefilled with the current name (or `Main` from Classic),
    `allowOverwrite: true`. On save: `notify("saveDocumentAs", name)`.
  - **Delete…**: `confirm(\`Delete "X"?\`)`, then `setDocumentContent(name, null)` and
    `setActiveDocument("default")`.
  - Disabled (`aria-disabled` plus a class, with clicks ignored):
    - New and Save As when not connected or `documentList` is null (no song).
    - Delete in Classic, when nothing is resolved, or when the document is missing.
  - `ShowNotesEditor` gets a `saveAs(name)` method, triggered by `notify("saveDocumentAs")`:
    `sync.flush()`, `await setDocumentContent(name, source)`, then `setActiveDocument(name)`.
  - Build. Manual checks:
    - Each menu item works.
    - Names with spaces, `#`, `%` and `:` work.
    - The list is sorted and the active entry is marked.
    - Disabled states are right with no song.
    - Delete → Main/Classic fallback.
    - A second browser sees list changes.
- [x] 12. **Classic upgrade + save to Main.** UI-only; record the manual checks.
  - In `editor/ShowNotesEditor.js`, Classic mode makes the `DocumentSync` `save` callback a
    `saveFromClassic(content)`:
    - If `Main` isn't in `documentList`, `saveAs("Main")`.
    - Otherwise, once per Classic load, open `DocumentNameDialog`
      `{title: "Save Document As", name: "Main", allowOverwrite: true}` → `saveAs(name)`.
    - See Flagged assumptions.
  - `loadClassic()` keeps re-migrating on `showNotes` `changed` while clean. It doesn't
    re-migrate once edited.
  - Build. Manual checks:
    - A song with v1 notes and no Main: Classic shows the migrated text, the first edit
      creates Main, the URL becomes `#Main` and the cursor doesn't jump.
    - With Main present plus `#:classic`: an edit prompts once.
    - A song with no notes at all, and no song loaded: no errors.
- [x] 13. **Docs.** (CLAUDE.md changes proposed in Notes, not applied.)
  - `readme.md`:
    - Minimum build 4352 → 4354 (`:56`).
    - Remove the "multiple notes documents" TODO (`:37`); leave "multiple views" unless
      it's clearly done.
    - Fix the stale intro text about migration.
    - Rewrite the Usage editing section: the document picker, Classic (v1 notes shown
      migrated; editing saves as "Main"), New / Save As / Delete, the `#name` URL for
      per-device documents and `#:classic`, v2 notes appearing as "Main", and the missing
      document hint.
  - `readme-dev.md`: `npm test`, and the `editor/documentLogic.js` / `DocumentSync.js`
    pure-module rule.
  - Then **propose** (don't apply without the user's OK, Rule 4) CLAUDE.md "Building and
    testing" updates: the tests now exist (`npm test` at the root, `markdown/test`,
    `editor/test`, and that pure editor modules must not import browser or cantabile
    code), and the cantabile-js pin. Build.
- [x] 14. **Manual test pass against Cantabile 4354+** (`npm run dev`, a second browser tab
  for remote checks). Re-run the manual checks from steps 7–12 end to end, plus:
  - Songs with v1 notes only, with v2 notes (appear as Main), with several documents, and
    with no notes.
  - Song switching while editing.
  - Two tabs on different documents.
  - Disconnect/reconnect (stop and start Cantabile's network server).
  - Unsaved-song prompts in Cantabile after edits.
  - The production build via `npm run prod`.
  - Record the results and any bugs in Notes. Bugs become new unchecked steps, not silent
    fixes.
