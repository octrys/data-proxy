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
    assert.equal(config.frontMapFile, "../mir4/mir4-tools/resources/front-map.json");
    assert.equal(config.authBase, "http://127.0.0.1:8081");
});

test("reads frontMapFile and authBase and strips a trailing slash", () => {
    const configPath = writeConfig(JSON.stringify({ frontMapFile: "/data/front-map.json", authBase: "http://10.0.0.5:8081/" }));
    const config = loadMir4Config(configPath);
    assert.equal(config.frontMapFile, "/data/front-map.json");
    assert.equal(config.authBase, "http://10.0.0.5:8081");
});

test("keeps defaults for keys left out", () => {
    const config = loadMir4Config(writeConfig(JSON.stringify({ frontMapFile: "/data/front-map.json" })));
    assert.equal(config.frontMapFile, "/data/front-map.json");
    assert.equal(config.authBase, "http://127.0.0.1:8081");
});

test("an empty authBase is allowed and disables auth interception", () => {
    assert.equal(loadMir4Config(writeConfig('{"authBase": ""}')).authBase, "");
});

test("releaseGameVersion is off unless set to a build", () => {
    assert.equal(loadMir4Config(writeConfig("{}")).releaseGameVersion, null);
    assert.equal(loadMir4Config(writeConfig('{"releaseGameVersion": null}')).releaseGameVersion, null);
    assert.equal(loadMir4Config(writeConfig('{"releaseGameVersion": 196}')).releaseGameVersion, 196);
    for (const value of ['"196"', "0", "1.5"]) {
        assert.throws(() => loadMir4Config(writeConfig(`{"releaseGameVersion": ${value}}`)), /must be a positive integer/);
    }
});

test("custom answer files are off unless set", () => {
    const off = loadMir4Config(writeConfig('{"versionCheckFile": null}'));
    assert.deepEqual([off.versionCheckFile, off.serverInfoFile], [null, null]);
    const on = loadMir4Config(writeConfig('{"versionCheckFile": "a.json", "serverInfoFile": "b.json"}'));
    assert.deepEqual([on.versionCheckFile, on.serverInfoFile], ["a.json", "b.json"]);
    assert.throws(() => loadMir4Config(writeConfig('{"serverInfoFile": ""}')), /serverInfoFile .* must be a non-empty string/);
});

test("throws on a value of the wrong type", () => {
    assert.throws(() => loadMir4Config(writeConfig('{"frontMapFile": 123}')), /frontMapFile .* must be a non-empty string/);
    assert.throws(() => loadMir4Config(writeConfig('{"authBase": 123}')), /authBase .* must be a string/);
    assert.throws(() => loadMir4Config(writeConfig("[]")), /must contain a JSON object/);
});
