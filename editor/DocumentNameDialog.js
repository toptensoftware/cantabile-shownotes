import { Component, css, notify } from "@codeonlyjs/core";
import { Dialog } from "./Dialog.js";

export class DocumentNameDialog extends Dialog
{
    constructor(docName)
    {
        super();

        this.docName = docName;
    }

    get title()
    {
        if (!this.docName)
            return "New Document";
        else
            return "Save Document As";
    }

    onOK(ev)
    {
        if (!this.docName)
        {
            alert("Please enter a name");
            ev.preventDefault();
            return;
        }

        if (!this.onSave(this.docName))
        {
            ev.preventDefault();
        }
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

