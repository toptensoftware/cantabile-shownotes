// Pure document helpers.
//
// IMPORTANT: this module must not import browser, CodeOnly or cantabile-js
// code so that it can be unit tested with `node --test`.

/** The location hash used to explicitly select the "Show Notes (Classic)" view.
 *  Can't collide with a document name since encodeURIComponent always encodes ":" */
export const CLASSIC_HASH = ":classic";

/** The default/primary document name (Cantabile migrates old v2 markdown notes to this name) */
export const DEFAULT_DOCUMENT = "Main";

/** Decode a location hash (with or without the leading "#")
 * @param {string} rawHash
 * @returns {{kind:"default"}|{kind:"classic"}|{kind:"document", name:string}}
 */
export function decodeHash(rawHash)
{
    let hash = rawHash ?? "";
    if (hash.startsWith("#"))
        hash = hash.substring(1);

    if (hash == "")
        return { kind: "default" };
    if (hash == CLASSIC_HASH)
        return { kind: "classic" };

    let name;
    try
    {
        name = decodeURIComponent(hash);
    }
    catch
    {
        name = hash;
    }
    return { kind: "document", name };
}

/** Encode a target as a location hash (without the leading "#")
 * @param {string|null|undefined|{kind?:string, classic?:boolean, name?:string}} target
 *   A plain string is always a document name.  Otherwise either a decoded hash
 *   state ({kind}) or a resolved document ({classic:true} | {name}).
 *   null/undefined means the default document.
 * @returns {string}
 */
export function encodeHash(target)
{
    if (typeof target === "string")
        return encodeURIComponent(target);
    if (target == null || target.kind == "default")
        return "";
    if (target.kind == "classic" || target.classic)
        return CLASSIC_HASH;
    return encodeURIComponent(target.name);
}

/** Resolve a decoded hash state against the current song's document list
 * @param {{kind:string, name?:string}} hashState As returned by decodeHash
 * @param {string[]|null|undefined} documentList undefined = not loaded yet, null = no song
 * @returns {{classic:true}|{name:string}|null} null = still waiting for the list
 */
export function resolveActiveDocument(hashState, documentList)
{
    switch (hashState.kind)
    {
        case "document":
            return { name: hashState.name };

        case "classic":
            return { classic: true };
    }

    // Default
    if (documentList === undefined)
        return null;
    if (documentList?.includes(DEFAULT_DOCUMENT))
        return { name: DEFAULT_DOCUMENT };
    return { classic: true };
}

/** Check if two resolved documents (as returned by resolveActiveDocument) are the same
 * @param {{classic:true}|{name:string}|null|undefined} a
 * @param {{classic:true}|{name:string}|null|undefined} b
 * @returns {boolean}
 */
export function sameDocument(a, b)
{
    if (a == null || b == null)
        return a == null && b == null;
    if (a.classic || b.classic)
        return !!a.classic && !!b.classic;
    return a.name === b.name;
}

/** Decide what to do when an edit made in the Classic view needs saving.
 *  The first save goes to "Main" if the song doesn't have it, otherwise the
 *  user is prompted (once) for a name.  Once a target is chosen, later saves
 *  from the same Classic view go there too.
 * @param {object} state
 * @param {string[]|null|undefined} state.documentList The song's documents (null/undefined = no song/not connected)
 * @param {string|null} [state.target] The document already chosen for this Classic view
 * @param {boolean} [state.prompted] True if the user has already been prompted for this Classic view
 * @returns {{action:"none"}|{action:"save", name:string}|{action:"prompt", name:string}}
 *   prompt = ask for a name (prefilled with `name`), allowing an overwrite
 */
export function classicSaveAction({ documentList, target = null, prompted = false })
{
    if (documentList == null)
        return { action: "none" };
    if (target != null)
        return { action: "save", name: target };
    if (!documentList.includes(DEFAULT_DOCUMENT))
        return { action: "save", name: DEFAULT_DOCUMENT };
    if (!prompted)
        return { action: "prompt", name: DEFAULT_DOCUMENT };
    return { action: "none" };
}

/** Compare document names: case-insensitive, numeric aware, with exact order for ties */
function compareDocumentNames(a, b)
{
    let r = a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
    if (r != 0)
        return r;
    return a < b ? -1 : a > b ? 1 : 0;
}

/** Get a sorted copy of a document list
 * @param {string[]|null|undefined} list
 * @returns {string[]}
 */
export function sortDocumentNames(list)
{
    return [...(list ?? [])].sort(compareDocumentNames);
}

/** Validate a user-entered document name
 * @param {string} name The entered name (will be trimmed)
 * @param {string[]|null|undefined} list The existing document names
 * @param {{allowOverwrite?:boolean}} [options] allowOverwrite = Save As (an exact
 *   existing name is allowed but flagged as an overwrite for the caller to confirm)
 * @returns {{name:string, error:string|null, overwrite:boolean}}
 */
export function validateDocumentName(name, list, { allowOverwrite = false } = {})
{
    name = (name ?? "").trim();
    let result = { name, error: null, overwrite: false };

    if (name == "")
    {
        result.error = "Please enter a document name.";
        return result;
    }

    list = list ?? [];
    if (list.includes(name))
    {
        if (allowOverwrite)
            result.overwrite = true;
        else
            result.error = `A document named "${name}" already exists.`;
        return result;
    }

    let clash = list.find(x => x.toLowerCase() == name.toLowerCase());
    if (clash !== undefined)
        result.error = `A document named "${clash}" already exists (names differing only by case aren't allowed).`;

    return result;
}
