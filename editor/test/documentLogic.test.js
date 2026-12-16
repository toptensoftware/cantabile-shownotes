import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
    CLASSIC_HASH, DEFAULT_DOCUMENT,
    decodeHash, encodeHash,
    resolveActiveDocument, sortDocumentNames, validateDocumentName,
    sameDocument, classicSaveAction,
} from "../documentLogic.js";

describe("classicSaveAction", () => {
    test("no song or not connected does nothing", () => {
        assert.deepEqual(classicSaveAction({ documentList: null }), { action: "none" });
        assert.deepEqual(classicSaveAction({ documentList: undefined }), { action: "none" });
    });

    test("saves to Main when the song doesn't have it", () => {
        assert.deepEqual(classicSaveAction({ documentList: [] }), { action: "save", name: DEFAULT_DOCUMENT });
        assert.deepEqual(classicSaveAction({ documentList: ["Lyrics", "main"] }), { action: "save", name: DEFAULT_DOCUMENT });
    });

    test("prompts once when Main already exists", () => {
        assert.deepEqual(classicSaveAction({ documentList: ["Main"] }), { action: "prompt", name: DEFAULT_DOCUMENT });
        assert.deepEqual(classicSaveAction({ documentList: ["Main"], prompted: true }), { action: "none" });
    });

    test("keeps saving to an already chosen target", () => {
        // Main now exists because the first save created it
        assert.deepEqual(classicSaveAction({ documentList: ["Main"], target: "Main" }), { action: "save", name: "Main" });
        assert.deepEqual(classicSaveAction({ documentList: [], target: "Main", prompted: true }), { action: "save", name: "Main" });
    });

    test("a chosen target still needs a song", () => {
        assert.deepEqual(classicSaveAction({ documentList: null, target: "Main" }), { action: "none" });
    });
});

describe("sameDocument", () => {
    test("both null/undefined are the same", () => {
        assert.equal(sameDocument(null, null), true);
        assert.equal(sameDocument(undefined, null), true);
    });

    test("null vs resolved differ", () => {
        assert.equal(sameDocument(null, { classic: true }), false);
        assert.equal(sameDocument({ name: "Main" }, null), false);
    });

    test("classic equals classic", () => {
        assert.equal(sameDocument({ classic: true }, { classic: true }), true);
    });

    test("classic differs from a document", () => {
        assert.equal(sameDocument({ classic: true }, { name: "Main" }), false);
        assert.equal(sameDocument({ name: "Main" }, { classic: true }), false);
    });

    test("documents compare by exact name", () => {
        assert.equal(sameDocument({ name: "Main" }, { name: "Main" }), true);
        assert.equal(sameDocument({ name: "Main" }, { name: "main" }), false);
        assert.equal(sameDocument({ name: "A" }, { name: "B" }), false);
    });

    test("a document named \"classic\" isn't classic", () => {
        assert.equal(sameDocument({ name: "classic" }, { classic: true }), false);
    });
});

describe("resolveActiveDocument", () => {
    const def = { kind: "default" };
    const classic = { kind: "classic" };

    test("default waits while the list isn't loaded", () => {
        assert.equal(resolveActiveDocument(def, undefined), null);
    });

    test("default with no song (null list) is classic", () => {
        assert.deepEqual(resolveActiveDocument(def, null), { classic: true });
    });

    test("default picks Main when present", () => {
        assert.deepEqual(resolveActiveDocument(def, ["Lyrics", "Main"]), { name: "Main" });
    });

    test("default without Main is classic", () => {
        assert.deepEqual(resolveActiveDocument(def, ["Lyrics", "main"]), { classic: true });
        assert.deepEqual(resolveActiveDocument(def, []), { classic: true });
    });

    test("explicit classic wins even when Main exists", () => {
        assert.deepEqual(resolveActiveDocument(classic, ["Main"]), { classic: true });
        assert.deepEqual(resolveActiveDocument(classic, undefined), { classic: true });
    });

    test("explicit document is used even if missing from the list", () => {
        let hs = { kind: "document", name: "Keys" };
        assert.deepEqual(resolveActiveDocument(hs, ["Main"]), { name: "Keys" });
        assert.deepEqual(resolveActiveDocument(hs, undefined), { name: "Keys" });
        assert.deepEqual(resolveActiveDocument(hs, null), { name: "Keys" });
    });
});

describe("sortDocumentNames", () => {
    test("case-insensitive", () => {
        assert.deepEqual(sortDocumentNames(["banana", "Apple", "cherry"]), ["Apple", "banana", "cherry"]);
    });

    test("numeric", () => {
        assert.deepEqual(sortDocumentNames(["Song 10", "Song 2", "Song 1"]), ["Song 1", "Song 2", "Song 10"]);
    });

    test("case-only ties have a stable exact order", () => {
        assert.deepEqual(sortDocumentNames(["a", "A"]), sortDocumentNames(["A", "a"]));
    });

    test("null-safe", () => {
        assert.deepEqual(sortDocumentNames(null), []);
        assert.deepEqual(sortDocumentNames(undefined), []);
    });

    test("doesn't mutate the input", () => {
        let list = ["b", "a"];
        let sorted = sortDocumentNames(list);
        assert.deepEqual(list, ["b", "a"]);
        assert.deepEqual(sorted, ["a", "b"]);
    });
});

describe("validateDocumentName", () => {
    const list = ["Main", "Lyrics"];

    test("trims", () => {
        assert.deepEqual(validateDocumentName("  Keys ", list), { name: "Keys", error: null, overwrite: false });
    });

    test("empty or whitespace is an error", () => {
        assert.ok(validateDocumentName("", list).error);
        assert.ok(validateDocumentName("   ", list).error);
        assert.ok(validateDocumentName(null, list).error);
    });

    test("exact duplicate is an error for New", () => {
        let r = validateDocumentName(" Main", list);
        assert.equal(r.name, "Main");
        assert.ok(r.error);
        assert.equal(r.overwrite, false);
    });

    test("exact duplicate is an overwrite for Save As", () => {
        assert.deepEqual(validateDocumentName("Main", list, { allowOverwrite: true }),
            { name: "Main", error: null, overwrite: true });
    });

    test("case-only clash is an error even with allowOverwrite", () => {
        assert.ok(validateDocumentName("main", list).error);
        let r = validateDocumentName("LYRICS", list, { allowOverwrite: true });
        assert.ok(r.error);
        assert.equal(r.overwrite, false);
    });

    test("null list", () => {
        assert.deepEqual(validateDocumentName("Main", null), { name: "Main", error: null, overwrite: false });
        assert.deepEqual(validateDocumentName("Main", undefined, { allowOverwrite: true }), { name: "Main", error: null, overwrite: false });
    });
});

describe("constants", () => {
    test("values", () => {
        assert.equal(CLASSIC_HASH, ":classic");
        assert.equal(DEFAULT_DOCUMENT, "Main");
    });
});

describe("decodeHash", () => {
    test("empty hash is default", () => {
        assert.deepEqual(decodeHash(""), { kind: "default" });
        assert.deepEqual(decodeHash("#"), { kind: "default" });
    });

    test("undefined/null hash is default", () => {
        assert.deepEqual(decodeHash(undefined), { kind: "default" });
        assert.deepEqual(decodeHash(null), { kind: "default" });
    });

    test("classic marker", () => {
        assert.deepEqual(decodeHash(":classic"), { kind: "classic" });
        assert.deepEqual(decodeHash("#:classic"), { kind: "classic" });
    });

    test("document name is decoded", () => {
        assert.deepEqual(decodeHash("#My%20Doc"), { kind: "document", name: "My Doc" });
        assert.deepEqual(decodeHash("Lyrics"), { kind: "document", name: "Lyrics" });
    });

    test("encoded classic marker is a document name", () => {
        assert.deepEqual(decodeHash("#%3Aclassic"), { kind: "document", name: ":classic" });
    });

    test("malformed encoding falls back to raw text", () => {
        assert.deepEqual(decodeHash("#%E0%A4%A"), { kind: "document", name: "%E0%A4%A" });
    });
});

describe("encodeHash", () => {
    test("classic and default (hash state form)", () => {
        assert.equal(encodeHash({ kind: "classic" }), ":classic");
        assert.equal(encodeHash({ kind: "default" }), "");
    });

    test("classic and default (resolved form)", () => {
        assert.equal(encodeHash({ classic: true }), ":classic");
        assert.equal(encodeHash(null), "");
        assert.equal(encodeHash(undefined), "");
    });

    test("plain strings are always document names", () => {
        assert.equal(encodeHash("My Doc"), "My%20Doc");
        assert.equal(encodeHash("classic"), "classic");
        assert.equal(encodeHash("default"), "default");
        assert.equal(encodeHash(":classic"), "%3Aclassic");
    });

    test("document objects are encoded", () => {
        assert.equal(encodeHash({ name: "My Doc" }), "My%20Doc");
        assert.equal(encodeHash({ kind: "document", name: ":classic" }), "%3Aclassic");
    });

    for (let name of ["My Doc", "a/b#c", "100%", ":classic", "classic", "default", "Ünïcødé 🎵 歌词"])
    {
        test(`round-trips ${JSON.stringify(name)}`, () => {
            assert.deepEqual(decodeHash("#" + encodeHash(name)), { kind: "document", name });
            assert.deepEqual(decodeHash(encodeHash(decodeHash(encodeHash(name)))), { kind: "document", name });
        });
    }

    test("round-trips classic and default", () => {
        assert.deepEqual(decodeHash(encodeHash({ kind: "classic" })), { kind: "classic" });
        assert.deepEqual(decodeHash(encodeHash({ kind: "default" })), { kind: "default" });
    });
});
