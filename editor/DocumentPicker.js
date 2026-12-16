import { Component, css, notify } from "@codeonlyjs/core";
import { cantabile, getActiveDocument, setActiveDocument } from "./AppState.js";
import { DocumentNameDialog } from "./DocumentNameDialog.js";
import { DEFAULT_DOCUMENT, encodeHash, sortDocumentNames } from "./documentLogic.js";

export class DocumentPicker extends Component
{
    constructor()
    {
        super();

        // Update drop down list when document list, song or connection changes
        this.listen(cantabile.documents, "changed");
        this.listen(cantabile.song, "changed");
        this.listen(cantabile, "stateChanged");
        this.listen(notify, "documentChanged");
    }

    get docDisplayName()
    {
        let doc = getActiveDocument();
        if (!doc)
            return "";
        if (doc.classic)
            return "Show Notes (Classic)";
        return doc.name;
    }

    // The current song's document list (undefined = not connected/loaded, null = no song)
    get documentList()
    {
        return cantabile.documents?.documentList;
    }

    get sortedDocuments()
    {
        return sortDocumentNames(this.documentList);
    }

    isActiveDocument(name)
    {
        return getActiveDocument()?.name === name;
    }

    get isClassicActive()
    {
        return !!getActiveDocument()?.classic;
    }

    // New and Save As need a connection and a song
    get canCreate()
    {
        return this.documentList != null;
    }

    // Delete needs a selected document that exists in the song
    get canDelete()
    {
        let name = getActiveDocument()?.name;
        return name !== undefined && !!this.documentList?.includes(name);
    }

    // Common handling for menu commands. Returns false if the command is disabled.
    #beginCommand(ev, enabled)
    {
        ev.preventDefault();
        if (!enabled)
            return false;
        this.elMenuPopover.hidePopover();
        return true;
    }

    onNew(ev)
    {
        if (!this.#beginCommand(ev, this.canCreate))
            return;

        let documentList = this.documentList;
        new DocumentNameDialog({
            title: "New Document",
            name: documentList.includes(DEFAULT_DOCUMENT) ? "" : DEFAULT_DOCUMENT,
            documentList,
            onSave: async name => {
                try
                {
                    await cantabile.documents.setDocumentContent(name, "");
                }
                catch (err)
                {
                    console.error(`Failed to create "${name}"`, err);
                    alert(`Failed to create "${name}".`);
                    return;
                }
                setActiveDocument(name);
            },
        }).showModal();
    }

    onSaveAs(ev)
    {
        if (!this.#beginCommand(ev, this.canCreate))
            return;

        DocumentNameDialog.showSaveAs(
            getActiveDocument()?.name ?? DEFAULT_DOCUMENT,
            this.documentList,
            name => notify("saveDocumentAs", name));
    }

    async onDelete(ev)
    {
        if (!this.#beginCommand(ev, this.canDelete))
            return;

        let name = getActiveDocument().name;
        if (!confirm(`Delete "${name}"?`))
            return;

        try
        {
            await cantabile.documents.setDocumentContent(name, null);
        }
        catch (err)
        {
            console.error(`Failed to delete "${name}"`, err);
            alert(`Failed to delete "${name}".`);
            return;
        }

        // Back to the default (Main if it still exists, otherwise Classic)
        setActiveDocument(null);
    }

    onDocumentSelected(ev)
    {
        this.elMenuPopover.hidePopover();
    }


    static template = {
        type: "button .dropdown .document-picker",
        popovertarget: "select-popover",
        style_anchorName: "--my-anchor",
        $: [
            c => c.docDisplayName,
            {
                type: "div #select-popover popover=''",
                style_positionAnchor: "--my-anchor",
                bind: "elMenuPopover",
                $: [
                    {
                        type: "a",
                        text: "Show Notes (Classic)",
                        href: "#" + encodeHash({ kind: "classic" }),
                        class_active: c => c.isClassicActive,
                        on_click: "onDocumentSelected",
                    },
                    {
                        type: "a",
                        foreach: c => c.sortedDocuments,
                        text: i => i,
                        href: i => "#" + encodeHash(i),
                        class_active: (i, ctx) => ctx.outer.model.isActiveDocument(i),
                        on_click: (i, ev, ctx) => ctx.outer.model.onDocumentSelected(ev)
                    },
                    { type: "hr" },
                    {
                        type: "a",
                        text: "New Document...",
                        href: "#",
                        class_disabled: c => !c.canCreate,
                        "aria-disabled": c => c.canCreate ? undefined : "true",
                        on_click: "onNew",
                    },
                    {
                        type: "a",
                        text: "Save Document As...",
                        href: "#",
                        class_disabled: c => !c.canCreate,
                        "aria-disabled": c => c.canCreate ? undefined : "true",
                        on_click: "onSaveAs",
                    },
                    {
                        type: "a",
                        text: "Delete Document...",
                        href: "#",
                        class_disabled: c => !c.canDelete,
                        "aria-disabled": c => c.canDelete ? undefined : "true",
                        on_click: "onDelete",
                    }
                ]
            }
        ]
    };

}

css`
.document-picker
{
    min-width: 200px;
    text-align: left;
    position: relative;

    &::after
    {
        margin-top: 6px;
        display: block;
        float: right;
    }


    #select-popover
    {
        padding: 5px 0;
        min-width: 200px;
    }

    a
    {
        display: block;
        padding: 8px 20px;
        color: var(--subtle-fore-color);
        text-align: left;

        &:hover
        {
            color: var(--body-fore-color);
            background-color: var(--accent-color);
        }

        &.active
        {
            color: var(--body-fore-color);
            font-weight: bold;
        }

        &.disabled
        {
            opacity: 0.4;
            cursor: default;

            &:hover
            {
                color: var(--subtle-fore-color);
                background-color: transparent;
            }
        }
    }

}
`;
