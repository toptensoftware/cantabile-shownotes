import { Component, css, notify } from "@codeonlyjs/core";
import { cantabile, getActiveDocument } from "./AppState.js";
import { DocumentNameDialog } from "./DocumentNameDialog.js";

export class DocumentPicker extends Component
{
    constructor()
    {
        super();

        // Update drop down list when document list changes
        this.listen(cantabile.documents, "changed");

        this.listen(notify, "documentChanged", () => {
            this.invalidate();
        });

    }

    get docDisplayName()
    {
        let doc = getActiveDocument();
        if (!doc)
            return "Show Notes (Classic)";
        else
            return doc;
    }

    onNew(ev)
    {
        this.elMenuPopover.hidePopover();
        ev.preventDefault();
        let dlg = new DocumentNameDialog("");
        dlg.onSave = (name) => {

            // Check if a document with this name already exists
            if (cantabile.documents.documentList.indexOf(name) >= 0)
            {
                alert("A document with this name already exists");
                return false;
            }

            // OK!
            return true;
        }
        dlg.showModal();
    }

    onDelete(ev)
    {
        this.elMenuPopover.hidePopover();
        ev.preventDefault();
    }

    onSaveAs(ev)
    {
        this.elMenuPopover.hidePopover();
        ev.preventDefault();
        let dlg = new DocumentNameDialog(getActiveDocument());
        dlg.onSave = (name) => alert(`saving as ${name}`);
        dlg.showModal();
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
                        href: "#",
                    },
                    {
                        type: "a",
                        foreach: () => cantabile.documents?.documentList,
                        text: i => i,
                        href: i => `#${i}`,
                        on_click: (i, ev, ctx) => ctx.outer.model.onDocumentSelected(ev)
                    },
                    { type: "hr" },
                    {
                        type: "a",
                        text: "New Document...",
                        href: "#",
                        on_click: "onNew",
                    },
                    {
                        type: "a",
                        text: "Save Document As...",
                        href: "#",
                        on_click: "onSaveAs",
                    },
                    {
                        type: "a",
                        text: "Delete Document...",
                        href: "#",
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
    }

}
`;