import fs from "fs";
import os from "os";
import path from "path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMir4Config } from "../src/services/mir4/mir4Config";
import { makeTempDir } from "./helpers";

const writeConfig = (content: string): string => {
    const configPath = path.join(makeTempDir("mir4-config"), "mir4.json");
    fs.writeFileSync(configPath, content);
    return configPath;
};

test("uses defaults when the file is missing", () => {
    const config = loadMir4Config(path.join(os.tmpdir(), "does-not-exist.json"));
    assert.equal(config.front, "127.0.0.1:31000");
    assert.equal(config.authBase, "http://127.0.0.1:8081");
});

test("reads front and authBase and strips a trailing slash", () => {
    const configPath = writeConfig(JSON.stringify({ front: "10.0.0.5:31000", authBase: "http://10.0.0.5:8081/" }));
    const config = loadMir4Config(configPath);
    assert.equal(config.front, "10.0.0.5:31000");
    assert.equal(config.authBase, "http://10.0.0.5:8081");
});

test("keeps defaults for keys left out", () => {
    const config = loadMir4Config(writeConfig(JSON.stringify({ front: "10.0.0.5:31000" })));
    assert.equal(config.front, "10.0.0.5:31000");
    assert.equal(config.authBase, "http://127.0.0.1:8081");
});

test("an empty authBase is allowed and disables auth interception", () => {
    assert.equal(loadMir4Config(writeConfig('{"authBase": ""}')).authBase, "");
});

test("throws on a value of the wrong type", () => {
    assert.throws(() => loadMir4Config(writeConfig('{"front": 123}')), /front .* must be a non-empty string/);
    assert.throws(() => loadMir4Config(writeConfig('{"authBase": 123}')), /authBase .* must be a string/);
    assert.throws(() => loadMir4Config(writeConfig("[]")), /must contain a JSON object/);
});
