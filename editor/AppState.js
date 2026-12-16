import { Cantabile } from "@toptensoftware/cantabile-js";
import { config } from "./config.js"
import { notify } from "@codeonlyjs/core";
import { decodeHash, encodeHash, resolveActiveDocument, sameDocument } from "./documentLogic.js";

export let cantabile = new Cantabile(config.cantabileHost);



cantabile.on('stateChanged', async () => {
    if (cantabile.state == 'connected')
    {
        // Wait until application object connected
        await cantabile.application.waitForConnected();

        // Apply colors
        let colors = cantabile.application.colors;
        let docStyles = document.documentElement.style;
        for (let i=0; i<colors.length; i++)
        {
            docStyles.setProperty(`--bg-color${i}`, colors[i].back);
            docStyles.setProperty(`--fg-color${i}`, colors[i].fore);
        }
    }
})


let watchers = [];
window.watchExpression = function(expr, callback)
{
    watchers.push(cantabile.variables.watch(`$(${expr})`, callback));
}

export function clearAllWatchers()
{
    watchers.forEach(x => x.unwatch());
    watchers = [];
}

// ---- Active document ----
//
// The location hash selects the document (see documentLogic.js decodeHash):
//   ""         = default (Main if the song has it, otherwise Classic)
//   ":classic" = Show Notes (Classic)
//   otherwise  = the URI encoded document name

/** Gets the decoded location hash
 * @returns {{kind:"default"}|{kind:"classic"}|{kind:"document", name:string}}
 */
export function getHashState()
{
    return decodeHash(window.location.hash);
}

function resolveCurrentDocument()
{
    return resolveActiveDocument(getHashState(), cantabile.documents.documentList);
}

let activeDocument = resolveCurrentDocument();

/** Gets the resolved active document
 * @returns {{classic:true}|{name:string}|null} null = not known yet (still waiting
 *   for the song's document list)
 */
export function getActiveDocument()
{
    return activeDocument;
}

/** Selects a document by updating the location hash
 * @param {string|null|{kind:string}|{classic:true}|{name:string}} target
 *   A plain string is a document name; null or {kind:"default"} = default;
 *   {kind:"classic"} = Classic. See documentLogic.js encodeHash.
 */
export function setActiveDocument(target)
{
    window.location.hash = encodeHash(target);
}

// Re-resolve and fire "documentChanged" only when the resolved document changes
function checkActiveDocument()
{
    let doc = resolveCurrentDocument();
    if (sameDocument(doc, activeDocument))
        return;
    activeDocument = doc;
    notify("documentChanged");
}

window.addEventListener("hashchange", checkActiveDocument);
cantabile.documents.on("changed", checkActiveDocument);

