// Debounced save + echo handling for a single watched document.
//
// IMPORTANT: this module must not import browser, CodeOnly or cantabile-js
// code so that it can be unit tested with `node --test`.  It uses the global
// setTimeout/clearTimeout (mockable with node:test mock.timers).
//
// Invariant: current !== lastSaved only while a save is pending.

export class DocumentSync
{
    /**
     * @param {{save:(content:string)=>any, delay?:number}} options
     *   save is called to send content to the document
     */
    constructor({ save, delay = 1000 })
    {
        this.#save = save;
        this.#delay = delay;
    }

    #save;
    #delay;
    #timer = null;
    #disposed = false;
    #loaded = false;

    /** True once the document content has been loaded (edits before that are ignored) */
    get loaded()
    {
        return this.#loaded;
    }

    /** The content the editor currently has */
    current = "";

    /** The content most recently saved to (or loaded from) the document */
    lastSaved = "";

    /** True if the document doesn't exist (yet) */
    missing = false;

    /** True if an edit is waiting to be saved */
    get pending()
    {
        return this.#timer !== null;
    }

    #clearTimer()
    {
        if (this.#timer !== null)
        {
            clearTimeout(this.#timer);
            this.#timer = null;
        }
    }

    /** Set the loaded document content (null = missing document).  Drops any pending edit. */
    load(content)
    {
        this.#clearTimer();
        this.current = this.lastSaved = content ?? "";
        this.missing = content === null;
        this.#loaded = true;
    }

    /** Record an edit and (re)start the debounce timer.  Ignored before load() and after dispose() */
    edit(content)
    {
        if (this.#disposed || !this.#loaded)
            return;
        this.current = content;
        this.#clearTimer();
        this.#timer = setTimeout(() => {
            this.#timer = null;
            this.#doSave();
        }, this.#delay);
    }

    #doSave()
    {
        if (this.current === this.lastSaved)
            return;
        this.lastSaved = this.current;
        this.missing = false;
        this.#save(this.current);
    }

    /** Save any pending edit now */
    flush()
    {
        if (!this.pending)
            return;
        this.#clearTimer();
        this.#doSave();
    }

    /** Drop any pending edit (current reverts to lastSaved) */
    cancel()
    {
        this.#clearTimer();
        this.current = this.lastSaved;
    }

    /** Handle content reported by the document watcher
     * @param {string|null} content
     * @returns {boolean} true if the editor must show `content`
     */
    incoming(content)
    {
        let text = content ?? "";

        // Editor already has it
        if (text === this.current)
        {
            this.lastSaved = text;
            this.missing = content === null;
            return false;
        }

        // Echo of our own (older) save, keep any newer pending edit
        if (text === this.lastSaved)
            return false;

        // Remote edit or song change wins
        this.load(content);
        return true;
    }

    /** Stop for good, dropping any pending edit */
    dispose()
    {
        this.cancel();
        this.#disposed = true;
    }
}
