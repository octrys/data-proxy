import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import http from "http";
import https from "https";
import path from "path";
import type { IncomingMessage, ServerResponse } from "http";
import { Socket, type AddressInfo } from "net";
import type { Mir4Config } from "../src/services/mir4/mir4Config";
import { Mir4Handler, rewriteGameVersion, rewriteEnv, rewriteVersionCheck } from "../src/services/mir4/mir4Handler";
import { CertManager } from "../src/libraries";
import { makeTempDir, writeTestCa } from "./helpers";

const CONFIG: Mir4Config = {
    frontMapFile: "",
    authBase: "",
    releaseGameVersion: null,
    versionCheckFile: null,
    serverInfoFile: null
};

const FRONT_MAP = { SA1: "192.168.0.10:31006", EU1: "192.168.0.10:31003" };
const PRIMARY = "192.168.0.10:31006"; // SA1

test("version/check uses our front map and allows guest login", () => {
    const body = JSON.stringify({
        Code: "200",
        Data: {
            UpdateStatus: 2,
            FrontServerURL: "52.1.2.3:31000",
            FrontServerList: JSON.stringify({ ASIA1: "52.1.1.1:31000" }),
            AuthServerURL: "https://api.mir4global.com/auth/",
            isGuestLoginAllowed: false
        }
    });

    const out = JSON.parse(rewriteVersionCheck(body, FRONT_MAP)!);
    assert.equal(out.Data.FrontServerURL, PRIMARY); // SA1 is the single fallback
    assert.equal(out.Data.UpdateStatus, 0);
    assert.equal(out.Data.isGuestLoginAllowed, true);
    assert.equal(out.Data.AuthServerURL, "https://api.mir4global.com/auth/"); // left intercepted
    assert.deepEqual(JSON.parse(out.Data.FrontServerList), FRONT_MAP); // our regions
});

test("version/check falls back to any region when SA1 is absent", () => {
    const out = JSON.parse(rewriteVersionCheck(JSON.stringify({ Data: {} }), { NA1: "x:1" })!);
    assert.equal(out.Data.FrontServerURL, "x:1");
});

test("version/check leaves a body it does not recognise", () => {
    assert.equal(rewriteVersionCheck("not json", FRONT_MAP), null);
    assert.equal(rewriteVersionCheck(JSON.stringify({ Code: "500" }), FRONT_MAP), null);
});

test("env sends every version to the version/check we intercept", () => {
    const body = JSON.stringify({
        BaseSetting: {
            "1.139.1": { WemadeServiceUrl: "https://version.mir4global.com/version/check", WemadeServiceVersion: "1.139.1" },
            "1.140.1": { WemadeServiceUrl: "https://beta.example.com/version/check", WemadeServiceVersion: "1.140.1" },
            "1.0": {}
        }
    });
    const { BaseSetting: settings } = JSON.parse(rewriteEnv(body)!);
    assert.equal(settings["1.139.1"].WemadeServiceUrl, "https://version.mir4global.com/version/check");
    assert.equal(settings["1.140.1"].WemadeServiceUrl, "https://version.mir4global.com/version/check");
    assert.equal(settings["1.140.1"].WemadeServiceVersion, "1.140.1"); // untouched
    assert.deepEqual(settings["1.0"], {}); // not added where absent
});

test("env leaves a body with no BaseSetting map", () => {
    assert.equal(rewriteEnv(JSON.stringify({ other: 1 })), null);
    assert.equal(rewriteEnv(JSON.stringify({ BaseSetting: [] })), null);
    assert.equal(rewriteEnv("<html>"), null);
});

test("serverinfo.json is left alone without a custom file", async () => {
    const request = { url: "/serverinfo/AOS/serverinfo.json" } as IncomingMessage;
    assert.equal(await new Mir4Handler(CONFIG).onResponse(request, {} as ServerResponse, '{"BaseSetting":{}}'), false);
});

test("getGameVersion reports the configured build and keeps the rest", () => {
    const body = JSON.stringify({ Code: "200", ReleaseGameVersion: 197, TestGameVersion: 0 });
    assert.deepEqual(JSON.parse(rewriteGameVersion(body, 196)!), { Code: "200", ReleaseGameVersion: 196, TestGameVersion: 0 });
    assert.equal(rewriteGameVersion('{"Code":"500"}', 196), null);
    assert.equal(rewriteGameVersion("not json", 196), null);
});

test("getGameVersion is rewritten only when a build is set, front map or not", async () => {
    const request = { url: "/launcher/getGameVersion" } as IncomingMessage;
    const body = '{"Code":"200","ReleaseGameVersion":197}';
    let sent = "";
    const response = {
        removeHeader: () => undefined,
        hasHeader: () => false,
        setHeader: () => undefined,
        end: (buffer: Buffer) => (sent = buffer.toString())
    } as unknown as ServerResponse;

    assert.equal(await new Mir4Handler(CONFIG).onResponse(request, response, body), false);
    assert.equal(sent, "");
    assert.equal(await new Mir4Handler({ ...CONFIG, releaseGameVersion: 196 }).onResponse(request, response, body), true);
    assert.equal(JSON.parse(sent).ReleaseGameVersion, 196);
});

test("custom files answer version/check and serverinfo as they are", async () => {
    const directory = makeTempDir("mir4-custom");
    const versionCheckFile = path.join(directory, "check.json");
    const serverInfoFile = path.join(directory, "info.json");
    fs.writeFileSync(versionCheckFile, '{"Data": {"UpdateStatus": 1}}');
    fs.writeFileSync(serverInfoFile, '{"BaseSetting": {}}');
    const handler = new Mir4Handler({ ...CONFIG, versionCheckFile, serverInfoFile });
    let sent = "";
    const response = {
        removeHeader: () => undefined,
        hasHeader: () => false,
        setHeader: () => undefined,
        end: (buffer: Buffer) => (sent = buffer.toString())
    } as unknown as ServerResponse;
    const ask = (url: string): Promise<boolean> => handler.onResponse({ url } as IncomingMessage, response, "{}");

    assert.equal(await ask("/version/check"), true);
    assert.equal(sent, '{"Data": {"UpdateStatus": 1}}');
    for (const url of ["/serverinfo/AOS/serverinfo.json", "/env/AOS/env.json?ts=1"]) {
        sent = "";
        assert.equal(await ask(url), true);
        assert.equal(sent, '{"BaseSetting": {}}');
    }

    fs.writeFileSync(versionCheckFile, "{oops");
    await assert.rejects(ask("/version/check"), /check\.json is not valid JSON/);
});

test("a rewritten answer gets its own content-md5, only if it had one", async () => {
    const serverInfoFile = path.join(makeTempDir("mir4-md5"), "info.json");
    fs.writeFileSync(serverInfoFile, "{}");
    const handler = new Mir4Handler({ ...CONFIG, serverInfoFile });
    const request = { url: "/env/AOS/env.json" } as IncomingMessage;

    const signed = new http.ServerResponse(new http.IncomingMessage(new Socket()));
    signed.setHeader("content-md5", "of the real answer");
    await handler.onResponse(request, signed, "");
    assert.equal(signed.getHeader("content-md5"), "mZFLkyvTelC5g8XnyQrpOw=="); // md5 of "{}"

    const unsigned = new http.ServerResponse(new http.IncomingMessage(new Socket()));
    await handler.onResponse(request, unsigned, "");
    assert.equal(unsigned.hasHeader("content-md5"), false);
});

test("client zips and patch paks are ignored, the calls we read are not", () => {
    const { ignoreRequest } = new Mir4Handler(CONFIG);
    assert.match("/global-game/197/MirMobile.zip", ignoreRequest);
    assert.match("/global-game/197/MirMobile.zip?v=1", ignoreRequest);
    assert.match("/resource/1/a/WindowsNoEditor/Dir.UI_00_1.pak", ignoreRequest);
    assert.doesNotMatch("/launcher/getGameVersion", ignoreRequest);
    assert.doesNotMatch("/version/check", ignoreRequest);
});

test("auth forwards the client's body to mir4-api", async () => {
    let received = "";
    const authServer = http.createServer((request, response) => {
        request.on("data", (chunk: Buffer) => (received += chunk));
        request.on("end", () => response.end('{"Code":"200"}'));
    });
    await new Promise<void>((resolve) => authServer.listen(0, "127.0.0.1", resolve));
    try {
        const { port } = authServer.address() as AddressInfo;
        const handler = new Mir4Handler({ ...CONFIG, authBase: `http://127.0.0.1:${port}` });
        const request = { url: "/auth/checkAuthVerify" } as IncomingMessage;
        let sent = "";
        const response = {
            removeHeader: () => undefined,
            hasHeader: () => false,
            setHeader: () => undefined,
            end: (body: Buffer) => (sent = body.toString())
        } as unknown as ServerResponse;
        const body = JSON.stringify({ Channel: "guest", DeviceID: "a-b-c-d-link" });

        handler.onRequest(request, body);
        assert.equal(await handler.onResponse(request, response, '{"Code":"20101"}'), true);
        assert.equal(received, body);
        assert.equal(sent, '{"Code":"200"}');
    } finally {
        authServer.close();
    }
});

test("auth is forwarded to an https authBase too", async () => {
    const caDir = makeTempDir("mir4-ca");
    writeTestCa(caDir);
    const { certPath, keyPath } = new CertManager({ caDir, certDir: makeTempDir("mir4-certs") }).generateCertificate("localhost");
    const authServer = https.createServer(
        { cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath) },
        (request, response) => response.end(request.url)
    );
    await new Promise<void>((resolve) => authServer.listen(0, "localhost", resolve));
    https.globalAgent.options.ca = fs.readFileSync(path.join(caDir, "data-proxy.crt"));
    try {
        const { port } = authServer.address() as AddressInfo;
        const handler = new Mir4Handler({ ...CONFIG, authBase: `https://localhost:${port}/base` });
        const request = { url: "/auth/login" } as IncomingMessage;
        let sent = "";
        const response = {
            removeHeader: () => undefined,
            hasHeader: () => false,
            setHeader: () => undefined,
            end: (body: Buffer) => (sent = body.toString())
        } as unknown as ServerResponse;

        handler.onRequest(request, "{}");
        assert.equal(await handler.onResponse(request, response, ""), true);
        assert.equal(sent, "/base/auth/login");
    } finally {
        delete https.globalAgent.options.ca;
        https.globalAgent.destroy();
        authServer.close();
    }
});
