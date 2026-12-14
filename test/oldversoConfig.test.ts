import fs from "fs";
import os from "os";
import path from "path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadOldversoConfig } from "../src/services/oldverso/oldversoConfig";
import { makeTempDir } from "./helpers";

const writeConfig = (content: string): string => {
    const configPath = path.join(makeTempDir("oldverso-config"), "oldverso.json");
    fs.writeFileSync(configPath, content);
    return configPath;
};

test("removes nothing when the file or key is missing", () => {
    const empty = { removeResponseHeaders: [], removeMetaTags: [] };
    assert.deepEqual(loadOldversoConfig(path.join(os.tmpdir(), "does-not-exist.json")), empty);
    assert.deepEqual(loadOldversoConfig(writeConfig("{}")), empty);
});

test("normalizes header names to trimmed lowercase", () => {
    const configPath = writeConfig(JSON.stringify({ removeResponseHeaders: [" Report-To ", "CF-Ray", ""] }));
    assert.deepEqual(loadOldversoConfig(configPath).removeResponseHeaders, ["report-to", "cf-ray"]);
});

test("normalizes meta names to trimmed lowercase", () => {
    const configPath = writeConfig(JSON.stringify({ removeMetaTags: [" OG:Title ", ""] }));
    assert.deepEqual(loadOldversoConfig(configPath).removeMetaTags, ["og:title"]);
});

test("throws on a value of the wrong type", () => {
    assert.throws(() => loadOldversoConfig(writeConfig('{"removeResponseHeaders": "nel"}')), /must be an array of strings/);
    assert.throws(() => loadOldversoConfig(writeConfig('{"removeResponseHeaders": ["nel", 1]}')), /must be an array of strings/);
    assert.throws(() => loadOldversoConfig(writeConfig('{"removeMetaTags": [true]}')), /removeMetaTags .* must be an array/);
    assert.throws(() => loadOldversoConfig(writeConfig("[]")), /must contain a JSON object/);
});

test("the shipped config file is valid", () => {
    const config = loadOldversoConfig(path.join("config", "oldverso.json"));
    assert.ok(config.removeResponseHeaders.includes("report-to"));
    assert.ok(config.removeMetaTags.includes("og:title"));
    assert.ok(!config.removeMetaTags.includes("viewport"));
});
