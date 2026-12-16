# Developer Notes

This repository contains the source code for Cantabile Show Notes 2.

## Overview

* Markdown processing is based on a custom fork of commonmarkjs ([see here](https://github.com/toptensoftware/commonmark.js/)) that provides support for parsing directives (eg: !section, !document etc...)
* The [`./markdown`](./markdown) project uses commonmarkjs to parse the markdown and  render final html and script and handles all custom directives
* The [`./editor`](./editor) project contains the editor package that is bundled up as `shownotes2.webfolder` package as served by
  Cantabile's web server
* [CodeOnlyJS](https://codeonlyjs.org/) is used for the front-end web framework
* [cantabile-js](https://github.com/toptensoftware/cantabile-js) is used for network access to Cantabile
* [CodeMirror](https://codemirror.net/) is used for the text editor
* [Rollup](https://rollupjs.org/) is used for bundling


## Development Environment

To setup a development environment:

1. Install git - [see here](https://git-scm.com/install/windows)
2. Install NodeJS - [see here](https://nodejs.org/en/download)
3. Create a [fork of the repository](https://github.com/toptensoftware/cantabile-shownotes/fork)
4. At a command prompt, clone the repository - `git clone git@github.com:YOURGITHUBUSERNAME/cantabile-shownotes`
5. Change to the project directory - `cd cantabile-shownotes`
6. Install NPM packages - `npm install`
7. Run the development server - `npm run dev`
8. Make your changes and test at http://localhost:3000
9. Committing and pushing back to github will build the webfolder release package - `git push`
10. Create a [GitHub Pull Request](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request) to contribute your changes back to the official repository


## Building and Testing

* `npm run build` in `./editor` - builds the editor (should complete with no errors)
* `npm test` in the root directory - runs the unit tests of all workspaces with
  Node's built-in test runner (`node --test`):
    * `markdown/test/*.test.js` - markdown processing (eg: migration of old show notes)
    * `editor/test/*.test.js` - the editor's pure logic modules

The editor's UI (CodeOnlyJS components, dialogs, CodeMirror) and its interaction with
a live Cantabile can't be unit tested and need to be checked manually (`npm run dev`).
To keep as much as possible testable, put decision logic in pure modules:

* `editor/documentLogic.js` - location hash encoding, resolving the active document,
  sorting and validating document names, the Classic → document save decision
* `editor/DocumentSync.js` - debounced saving and echo/conflict handling for a watched document

These modules **must not import** browser, CodeOnlyJS or cantabile-js code, so that
`node --test` can load them.


## Notes Documents

* Notes are stored by Cantabile per song as named documents, accessed through cantabile-js
  `cantabile.documents` (the `/api/documents` network endpoint, Cantabile 4354+).
* Old (v1) show notes are read with `cantabile.showNotes.getV1Raw()` and converted with the
  markdown package's `migrate()`.  Cantabile itself converts old single-document v2 markdown
  notes to a document called "Main".
* The editor depends on a specific commit of cantabile-js `main` (see `editor/package.json`).
  Pin by commit rather than release tag: the cantabile-js release workflow deletes previous
  releases and their tags each time it publishes, so tag pins don't last.








