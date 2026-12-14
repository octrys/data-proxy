import fs from "fs";
import os from "os";
import path from "path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config";

const DEFAULTS = { dns: ["8.8.8.8"], host: "127.0.0.1" };

const writeConfig = (content: string): string => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "data-proxy-config-"));
    const configPath = path.join(directory, "default.json");
    fs.writeFileSync(configPath, content);
    return configPath;
};

test("returns defaults when the file is missing", () => {
    assert.deepEqual(loadConfig(path.join(os.tmpdir(), "does-not-exist.json")), DEFAULTS);
});

test("overlays values from the file", () => {
    const configPath = writeConfig(JSON.stringify({ dns: ["1.1.1.1"], host: "0.0.0.0" }));
    assert.deepEqual(loadConfig(configPath), { dns: ["1.1.1.1"], host: "0.0.0.0" });
});

test("falls back per key on missing or mistyped values", () => {
    const configPath = writeConfig(JSON.stringify({ dns: [42], host: 7 }));
    assert.deepEqual(loadConfig(configPath), DEFAULTS);
});

test("throws a descriptive error on invalid JSON", () => {
    const configPath = writeConfig("{ not json");
    assert.throws(() => loadConfig(configPath), /invalid JSON in .*default\.json/);
});
