import { Dialog } from "./Dialog.js";
import { validateDocumentName } from "./documentLogic.js";

// Prompts for a document name (New Document / Save Document As)
export class DocumentNameDialog extends Dialog
{
    /**
     * @param {object} options
     * @param {string} options.title The dialog title
     * @param {string} [options.name] The initial name
     * @param {string[]|null} [options.documentList] The existing document names
     * @param {boolean} [options.allowOverwrite] Allow (with confirmation) an existing name
     * @param {(name:string) => void} options.onSave Called with the validated, trimmed name
     */
    constructor({ title, name = "", documentList, allowOverwrite = false, onSave })
    {
        super();
        this.title = title;
        this.docName = name;
        this.documentList = documentList;
        this.allowOverwrite = allowOverwrite;
        this.onSave = onSave;
    }

    /** Show the "Save Document As" dialog (used by the picker and the Classic → document save)
     * @param {string} name The initial name
     * @param {string[]|null} documentList The existing document names
     * @param {(name:string) => void} onSave Called with the validated, trimmed name
     */
    static showSaveAs(name, documentList, onSave)
    {
        new DocumentNameDialog({
            title: "Save Document As",
            name,
            documentList,
            allowOverwrite: true,
            onSave,
        }).showModal();
    }

    onShown()
    {
        this.elName.focus();
        this.elName.select();
    }

    onOK(ev)
    {
        let result = validateDocumentName(this.docName, this.documentList, { allowOverwrite: this.allowOverwrite });
        if (result.error)
        {
            alert(result.error);
            ev.preventDefault();
            return;
        }

        if (result.overwrite && !confirm(`A document named "${result.name}" already exists. Replace it?`))
        {
            ev.preventDefault();
            return;
        }

        // Dialog closes on submit
        this.onSave(result.name);
    }


    // This template will be "re-templated" by the base Dialog class
    // to wrap it in <dialog>, <form> etc...
    static template = {
        title: c => c.title,
        id: "document-name-dialog",
        content: {
            type: "div .grid",
            style: "width: 500px",
            $: [
                {
                    type: "label .cell-1of3 .cell-right" ,
                    text: "Document Name:",
                },
                {
                    type: "input .cell-2to3of3 type=text",
                    bind: "elName",
                    input: "docName"
                }

            ]
        },
        footer: [
            {
                type: "button type=submit .accent",
                $: "OK",
                on_click: "onOK",
            },
            {
                type: "button",
                $: "Cancel",
            },
        ],

    }
}
