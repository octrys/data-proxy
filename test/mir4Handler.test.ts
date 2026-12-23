import { test } from "node:test";
import assert from "node:assert/strict";
import { rewriteServerInfo, rewriteVersionCheck } from "../src/services/mir4/mir4Handler";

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
