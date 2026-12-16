import { Component, css } from "@codeonlyjs/core";

// Base class for modal dialogs.  Sub-classes provide a template with `title`,
// `content` and `footer` which is wrapped in a <dialog><form method=dialog> frame.
//
// NOTE: never instantiate Dialog directly.  The compiled template is looked up
// statically and would be inherited by sub-classes.
export class Dialog extends Component
{
    showModal()
    {
        // Mount (adds the dialog to the document) and show it
        this.mount("body");
        let dialog = this.rootNode;
        dialog.showModal();

        // Unmount, remove from document and destroy when closed
        dialog.addEventListener("close", () => {
            this.unmount();
            this.destroy();
        }, { once: true });

        this.onShown();
    }

    // Override to do something once the dialog is showing (eg: focus an element)
    onShown()
    {
    }

    // Override to wrap template in dialog frame
    static onProvideTemplate()
    {
        return {
            type: "dialog",
            class: "dialog",
            id: this.template.id,
            $: {
                type: "form",
                method: "dialog",
                $: [
                    {
                        type: "header",
                        $: this.template.title,
                    },
                    {
                        type: "main",
                        $: this.template.content,
                    },
                    {
                        type: "footer",
                        $: this.template.footer,
                    },
                ]
            }
        };
    }
}

// Styling common to all dialogs
css`
dialog.dialog
{
    header
    {
        padding: 10px;
    }
}
`;
