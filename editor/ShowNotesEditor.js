import { Component, css, notify } from "@codeonlyjs/core";
import { CodeMirrorEditor } from "./CodeMirrorEditor.js";
import { parseAndRenderShowNotes, migrate } from "@toptensoftware/cantabile-shownotes-markdown";
import { cantabile, clearAllWatchers, getActiveDocument, setActiveDocument } from "./AppState.js";
import { config } from "./config.js";
import { DocumentSync } from "./DocumentSync.js";
import { DocumentNameDialog } from "./DocumentNameDialog.js";
import { classicSaveAction } from "./documentLogic.js";

export class ShowNotesEditor extends Component
{
    constructor()
    {
        super();

        // Toggle edit mode
        this.listen(notify, "editMode", (event, mode) => {
            this.editMode = mode;
        })

        // Load other document on document change
        this.listen(notify, "documentChanged", () => {
            this.loadShowNotes();
        });

        // Save the current text as another document (from the document picker)
        this.listen(notify, "saveDocumentAs", (event, name) => {
            this.saveAs(name);
        });

        // Monitor for state changes and update show notes
        // based on state
        this.listen(cantabile.songStates, 'currentStateChanged', () => {
            window.setState?.(cantabile.songStates.currentState?.name)
        });

        // When showing migrated notes monitor for changes and
        // re-migrate when changed
        this.listen(cantabile.showNotes, 'changed', () => {
            if (this.#cleanMigrate)
                this.loadClassic();
        });

        // Song changed (not just renamed or state changed)?
        this.listen(cantabile.song, 'changed', () => {
            let songData = cantabile.song.data;
            if (songData === this.#songData)
                return;
            this.#songData = songData;
            this.#onSongChanged();
        });
    }

    #cleanMigrate = false;
    #songData = null;       // cantabile.song.data, replaced (not mutated) when the song changes

    onMount()
    {
        this.#songData = cantabile.song.data;
        this.loadShowNotes();
    }

    onUnmount()
    {
        this.#closeDocument(false);
    }

    // The watched document (null in Classic mode or when no document is resolved)
    #docWatch = null;
    #docListener = null;
    #sync = null;           // Also set in Classic mode, where saving upgrades the notes to a document
    #classicState = null;   // Classic mode only: { target, prompted } (see classicSaveAction)

    loadShowNotes()
    {
        // Get the current resolved document ({classic}, {name} or null = not known yet)
        let doc = getActiveDocument();

        // Save any pending edit to the old document, then stop watching it
        this.#closeDocument(true);

        if (!doc)
        {
            // Not resolved yet, show nothing
            this.#cleanMigrate = false;
            this.#loadText("");
        }
        else if (doc.classic)
        {
            this.loadClassic();
        }
        else
        {
            this.#cleanMigrate = false;
            this.#openDocument(doc.name);
        }
    }

    #openDocument(name)
    {
        let w = cantabile.documents.watch(name);
        let sync = new DocumentSync({
            save: content => w.setContent(content).catch(err => console.error(`Failed to save "${name}"`, err)),
        });

        // The watcher's content is "" until the server replies, so the current text is
        // left showing until then (edits are ignored by sync until it's loaded).  The
        // first event is the initial content, later ones are remote edits, echoes of
        // our own saves or the server re-pointing the watcher at a new song.
        let listener = (content) => {
            if (w !== this.#docWatch)
                return;
            let wasMissing = sync.missing;
            if (!sync.loaded)
            {
                sync.load(content);
                this.#loadText(sync.current);
                return;
            }
            if (sync.incoming(content))
                this.source = sync.current;
            else if (sync.missing !== wasMissing)
                this.render();
        };

        this.#docWatch = w;
        this.#docListener = listener;
        this.#sync = sync;
        w.on("changed", listener);
    }

    // Stops watching the current document.  When flush is true any pending
    // edit is saved first, otherwise it's dropped.
    #closeDocument(flush)
    {
        let w = this.#docWatch;
        let listener = this.#docListener;
        let sync = this.#sync;
        this.#docWatch = this.#docListener = this.#sync = this.#classicState = null;

        if (sync)
        {
            if (flush)
                sync.flush();
            sync.dispose();
        }

        if (w)
        {
            // Remove the listener first: unwatch() fires "changed" with ""
            w.removeListener("changed", listener);
            w.unwatch();
        }
    }

    #onSongChanged()
    {
        // The server re-points the watcher at the new song's document.  Drop any
        // pending edit (it belongs to the old song) and show what we know the
        // document holds.  The watcher's event with the new song's content may
        // arrive before or after this.  Always reset so undo can't bring back the
        // old song's text.
        if (this.#classicState)
        {
            // Classic: drop any pending edit and show the new song's notes
            this.#sync.cancel();
            this.loadClassic();
        }
        else if (this.#sync?.loaded)
        {
            this.#sync.cancel();
            this.#loadText(this.#sync.current, true);
        }
    }

    // Save the current text as a document (creating or replacing it) and select it
    async saveAs(name)
    {
        // A pending document edit goes to the old document first.  A pending
        // Classic edit is just dropped: this save includes it.
        if (this.#classicState)
            this.#sync?.cancel();
        else
            this.#sync?.flush();
        await this.#saveDocument(name, this.#source, true);
    }

    // Write content to a document (creating or replacing it), optionally selecting it
    async #saveDocument(name, content, select)
    {
        try
        {
            await cantabile.documents.setDocumentContent(name, content);
        }
        catch (err)
        {
            console.error(`Failed to save "${name}"`, err);
            alert(`Failed to save "${name}".`);
            return;
        }
        if (select)
            setActiveDocument(name);
    }

    async loadClassic()
    {
        // Show the v1 notes, migrated to markdown
        this.#cleanMigrate = true;
        var v1raw = await cantabile.showNotes.getV1Raw();
        if (!this.#cleanMigrate)
            return;

        let text = v1raw ? migrate(v1raw) : "";

        // Editing the Classic view upgrades it to a document (see #saveFromClassic)
        this.#closeDocument(false);
        let state = { target: null, prompted: false };
        let sync = new DocumentSync({
            save: content => this.#saveFromClassic(state, sync, content),
        });
        sync.load(text);
        this.#sync = sync;
        this.#classicState = state;

        this.#loadText(text);
    }

    // Debounced save of a Classic edit: saves to "Main" (and selects it) if the song
    // doesn't have it, otherwise asks once for a name.  When flushed while leaving
    // Classic (sync is no longer current) it saves without selecting and doesn't prompt.
    #saveFromClassic(state, sync, content)
    {
        let leaving = sync !== this.#sync;
        let documentList = cantabile.documents.documentList;
        let r = classicSaveAction({ documentList, ...state });
        switch (r.action)
        {
            case "save":
                state.target = r.name;
                this.#saveDocument(r.name, content, !leaving);
                break;

            case "prompt":
                state.prompted = true;
                if (!leaving)
                    DocumentNameDialog.showSaveAs(r.name, documentList, name => this.saveAs(name));
                break;
        }
    }

    // Load text as a new document.  Resets the editor (undo history, selection)
    // unless the text is unchanged (or force is set) and re-renders.
    #loadText(text, force)
    {
        text ??= "";
        if (force || text !== this.#source)
        {
            this.codeMirror?.reset(text);
            this.#source = text;
            this.invalidate();
        }
        this.render();
    }

    #editMode = false;
    get editMode()
    {
        return this.#editMode;
    }
    set editMode(value)
    {
        this.#editMode = value;
        this.invalidate();
    }

    #source = "";
    get source()
    {
        return this.#source;
    }
    set source(value)
    {
        if (!value)
            value = "";
        if (this.#source == value)
            return;
        this.#source = value;
        this.invalidate();
        this.render();
    }

    updateSource(value)
    {
        // Redundant?
        if (this.#source == value)
            return;

        this.#cleanMigrate = false;

        // Store new code
        this.#source = value;

        // Render
        this.render();

        // Save back to Cantabile (debounced).  In Classic mode this upgrades
        // the notes to a document (see #saveFromClassic).
        this.#sync?.edit(value);
    }

    render()
    {
        if (!this.elOutput)
            return;

        // Clear previous watches
        clearAllWatchers();

        // Document not in this song?
        if (this.#sync?.missing && !this.#source)
        {
            window.setState = null;
            let el = document.createElement("div");
            el.className = "missing-document";
            el.textContent = `No "${this.#docWatch.name}" document in this song. Click Edit and start typing to create it.`;
            this.elOutput.replaceChildren(el);
            return;
        }

        var r = parseAndRenderShowNotes(this.#source, {
            localAssetPrefix: (config.cantabileHost ?? "") + "/assets/",
        });
        this.elOutput.innerHTML = r.html;

        const elScript = document.createElement('script')
        elScript.textContent = `(function () { 
${r.script}; 
window.setState = setState; 
})()`;
        this.elOutput.appendChild(elScript)

        window.setState?.(cantabile.songStates.currentState?.name)
    }

    static template = {
        type: "main",
        class: "shownotes-editor",
        $: [
            {
                type: "div .splitter",
                $: [
                    { 
                        type: "div .output",
                        bind: "elOutput",
                    },
                    { 
                        type: "div .input",
                        bind: "elInput",
                        display: c => c.editMode,
                        $: {
                            type: CodeMirrorEditor,
                            bind: "codeMirror",
                            value: c => c.source,
                            onchange: c => (text) => { c.updateSource(text); },
                        }
                    },
                ]
            },
        ]
    }
}

css`
.shownotes-editor
{
    display: flex;
    flex-direction: column;
    height: calc(100vh - var(--header-height));
    padding: 0;
    box-sizing: border-box;
    gap: 10px;


    .splitter
    {
        flex: 1;
        overflow: hidden;
        border: 1px solid var(--gridline-color);
        border-radius: 4px;

        display: flex;
        height: 100%;
        gap: 0; /* no gap, or add spacing */
    }

    .output {
        flex: 1; /* takes 50% of space */
        overflow: auto;
        background-color: var(--back-color);
    }

    .input {
        flex: 1; /* takes 50% of space */
        overflow: auto;
    }

    .missing-document {
        padding: 20px;
        opacity: 0.6;
        font-style: italic;
    }
}
`
