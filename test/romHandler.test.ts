import { test } from "node:test";
import assert from "node:assert/strict";
import { RomHandler } from "../src/services/rom/romHandler";

const ignoreRequest = new RomHandler().ignoreRequest;

test("ignores anti-cheat and media URLs", () => {
    for (const url of ["/UnCheater/check", "/x/gameguard/y", "/a.dat", "/a.mp4", "/a.mp4?v=1", "/a.dat?x=1&y=2"]) {
        assert.ok(ignoreRequest.test(url), url);
    }
});

test("keeps everything else", () => {
    for (const url of ["/api/data", "/a.mp4x", "/a.data", "/dat/file.json"]) {
        assert.ok(!ignoreRequest.test(url), url);
    }
});
