import { test } from "node:test";
import assert from "node:assert/strict";
import http from "http";
import type { IncomingMessage, ServerResponse } from "http";
import type { AddressInfo } from "net";
import { Mir4Handler, rewriteGameVersion, rewriteServerInfo, rewriteVersionCheck } from "../src/services/mir4/mir4Handler";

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

test("serverinfo repoints each per-version FrontServerUrl", () => {
    const body = JSON.stringify({
        BaseSetting: [
            { Version: "1.0", FrontServerUrl: "52.1.2.3:31000", WemadeServiceUrl: "https://version.mir4global.com/version/check" },
            { Version: "2.0" }
        ]
    });
    const out = JSON.parse(rewriteServerInfo(body, PRIMARY)!);
    assert.equal(out.BaseSetting[0].FrontServerUrl, PRIMARY);
    assert.equal(out.BaseSetting[0].WemadeServiceUrl, "https://version.mir4global.com/version/check"); // untouched
    assert.ok(!("FrontServerUrl" in out.BaseSetting[1])); // not added where absent
});

test("serverinfo leaves a body with no BaseSetting", () => {
    assert.equal(rewriteServerInfo(JSON.stringify({ other: 1 }), PRIMARY), null);
    assert.equal(rewriteServerInfo("<html>", PRIMARY), null);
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
        setHeader: () => undefined,
        end: (buffer: Buffer) => (sent = buffer.toString())
    } as unknown as ServerResponse;
    const config = { frontMapFile: "", authBase: "" };

    assert.equal(await new Mir4Handler({ ...config, releaseGameVersion: null }).onResponse(request, response, body), false);
    assert.equal(sent, "");
    assert.equal(await new Mir4Handler({ ...config, releaseGameVersion: 196 }).onResponse(request, response, body), true);
    assert.equal(JSON.parse(sent).ReleaseGameVersion, 196);
});

test("client zips and patch paks are ignored, the calls we read are not", () => {
    const { ignoreRequest } = new Mir4Handler({ frontMapFile: "", authBase: "", releaseGameVersion: null });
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
        const handler = new Mir4Handler({ frontMapFile: "", authBase: `http://127.0.0.1:${port}`, releaseGameVersion: null });
        const request = { url: "/auth/checkAuthVerify" } as IncomingMessage;
        let sent = "";
        const response = {
            removeHeader: () => undefined,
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
