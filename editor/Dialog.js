import { Component, css, notify } from "@codeonlyjs/core";

export class Dialog extends Component
{
    showModal()
    {
        // Add dialog to the document and show it
        document.body.appendChild(this.domTree.rootNode);
        this.domTree.rootNode.showModal();

        // Remove from document when closed
        this.domTree.rootNode.addEventListener("close", () => {
            this.domTree.rootNode.remove();
        });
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




// Styling specific to this dialog class
css`
#my-dialog
{
}
`;


