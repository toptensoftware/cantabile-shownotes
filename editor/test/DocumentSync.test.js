import { test, describe, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { DocumentSync } from "../DocumentSync.js";

describe("DocumentSync", () => {
    let saves;
    let sync;

    beforeEach(() => {
        mock.timers.enable({ apis: ["setTimeout"] });
        saves = [];
        sync = new DocumentSync({ save: (content) => saves.push(content) });
    });

    afterEach(() => {
        mock.timers.reset();
    });

    test("load sets current and lastSaved", () => {
        sync.load("abc");
        assert.equal(sync.current, "abc");
        assert.equal(sync.lastSaved, "abc");
        assert.equal(sync.missing, false);
        assert.equal(sync.pending, false);
    });

    test("debounce coalesces edits into one save after the delay", () => {
        sync.load("");
        sync.edit("a");
        mock.timers.tick(500);
        sync.edit("ab");
        mock.timers.tick(999);
        assert.deepEqual(saves, []);
        assert.equal(sync.pending, true);
        mock.timers.tick(1);
        assert.deepEqual(saves, ["ab"]);
        assert.equal(sync.pending, false);
        assert.equal(sync.lastSaved, "ab");
    });

    test("custom delay", () => {
        sync = new DocumentSync({ save: (c) => saves.push(c), delay: 100 });
        sync.load("");
        sync.edit("x");
        mock.timers.tick(100);
        assert.deepEqual(saves, ["x"]);
    });

    test("unchanged content is not saved", () => {
        sync.load("abc");
        sync.edit("abcd");
        sync.edit("abc");
        mock.timers.tick(1000);
        assert.deepEqual(saves, []);
    });

    test("flush saves now", () => {
        sync.load("");
        sync.edit("x");
        sync.flush();
        assert.deepEqual(saves, ["x"]);
        assert.equal(sync.pending, false);
        mock.timers.tick(2000);
        assert.deepEqual(saves, ["x"]);
    });

    test("flush with nothing pending does nothing", () => {
        sync.load("abc");
        sync.flush();
        assert.deepEqual(saves, []);
    });

    test("cancel drops the pending edit and reverts current", () => {
        sync.load("abc");
        sync.edit("abcd");
        sync.cancel();
        assert.equal(sync.pending, false);
        assert.equal(sync.current, "abc");
        mock.timers.tick(2000);
        assert.deepEqual(saves, []);
    });

    test("load cancels a pending edit", () => {
        sync.load("a");
        sync.edit("ab");
        sync.load("other");
        mock.timers.tick(2000);
        assert.deepEqual(saves, []);
        assert.equal(sync.current, "other");
    });

    test("incoming equal to current is ignored", () => {
        sync.load("abc");
        assert.equal(sync.incoming("abc"), false);
    });

    test("echo of our own save is ignored", () => {
        sync.load("");
        sync.edit("a");
        mock.timers.tick(1000);
        assert.equal(sync.incoming("a"), false);
        assert.equal(sync.current, "a");
    });

    test("echo of an older save keeps the newer pending edit", () => {
        sync.load("");
        sync.edit("a");
        mock.timers.tick(1000);
        sync.edit("ab");
        assert.equal(sync.incoming("a"), false);
        assert.equal(sync.current, "ab");
        assert.equal(sync.pending, true);
        mock.timers.tick(1000);
        assert.deepEqual(saves, ["a", "ab"]);
    });

    test("foreign content cancels the pending edit and must be shown", () => {
        sync.load("a");
        sync.edit("ab");
        assert.equal(sync.incoming("remote"), true);
        assert.equal(sync.current, "remote");
        assert.equal(sync.lastSaved, "remote");
        assert.equal(sync.pending, false);
        mock.timers.tick(2000);
        assert.deepEqual(saves, []);
    });

    test("null content sets missing", () => {
        sync.load(null);
        assert.equal(sync.missing, true);
        assert.equal(sync.current, "");
        assert.equal(sync.lastSaved, "");

        sync.load("x");
        assert.equal(sync.incoming(null), true);
        assert.equal(sync.missing, true);
        assert.equal(sync.current, "");
    });

    test("an edit then save clears missing", () => {
        sync.load(null);
        sync.edit("new");
        assert.equal(sync.missing, true);
        mock.timers.tick(1000);
        assert.deepEqual(saves, ["new"]);
        assert.equal(sync.missing, false);
    });

    test("incoming content clears missing", () => {
        sync.load(null);
        assert.equal(sync.incoming("created elsewhere"), true);
        assert.equal(sync.missing, false);
    });

    test("loaded is false until load", () => {
        assert.equal(sync.loaded, false);
        sync.load(null);
        assert.equal(sync.loaded, true);
    });

    test("incoming foreign content marks loaded", () => {
        assert.equal(sync.incoming("x"), true);
        assert.equal(sync.loaded, true);
    });

    test("edits before load are ignored", () => {
        sync.edit("typed over the previous document");
        assert.equal(sync.pending, false);
        assert.equal(sync.current, "");
        mock.timers.tick(2000);
        sync.flush();
        assert.deepEqual(saves, []);
        sync.load("doc");
        assert.equal(sync.current, "doc");
    });

    test("no save after dispose", () => {
        sync.load("");
        sync.edit("a");
        sync.dispose();
        mock.timers.tick(2000);
        sync.edit("ab");
        sync.flush();
        mock.timers.tick(2000);
        assert.deepEqual(saves, []);
    });
});
