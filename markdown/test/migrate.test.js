import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { migrate } from "../migrate.js";

function loadTestData()
{
    return JSON.parse(fs.readFileSync(import.meta.dirname + "/../migrate-test-data.json", "utf8"));
}

test("migrate converts v1 notes to markdown containing the note text", () => {
    let markdown = migrate(loadTestData());
    assert.equal(typeof markdown, "string");
    assert.ok(markdown.length > 0);
    assert.ok(markdown.includes("nldjkasdf"));
});

test("migrate returns empty string when there are no notes", () => {
    assert.equal(migrate({ showNotes: [], states: [] }), "");
});
