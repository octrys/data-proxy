import { test } from "node:test";
import assert from "node:assert/strict";
import { rewriteServerInfo, rewriteVersionCheck } from "../src/services/mir4/mir4Handler";

const FRONT = "192.168.0.10:31000";

test("version/check points every region at our front and allows guest login", () => {
    const body = JSON.stringify({
        Code: "200",
        Data: {
            UpdateStatus: 2,
            FrontServerURL: "52.1.2.3:31000",
            FrontServerList: JSON.stringify({ ASIA1: "52.1.1.1:31000", EU1: "52.2.2.2:31000" }),
            AuthServerURL: "https://api.mir4global.com/auth/",
            isGuestLoginAllowed: false
        }
    });

    const out = JSON.parse(rewriteVersionCheck(body, FRONT)!);
    assert.equal(out.Data.FrontServerURL, FRONT);
    assert.equal(out.Data.UpdateStatus, 0);
    assert.equal(out.Data.isGuestLoginAllowed, true);
    assert.equal(out.Data.AuthServerURL, "https://api.mir4global.com/auth/"); // left intercepted

    const regions = JSON.parse(out.Data.FrontServerList);
    assert.deepEqual(regions, { ASIA1: FRONT, EU1: FRONT }); // keys kept, all our front
});

test("version/check defaults to one region when the list is missing", () => {
    const out = JSON.parse(rewriteVersionCheck(JSON.stringify({ Data: {} }), FRONT)!);
    assert.deepEqual(JSON.parse(out.Data.FrontServerList), { SA1: FRONT });
});

test("version/check leaves a body it does not recognise", () => {
    assert.equal(rewriteVersionCheck("not json", FRONT), null);
    assert.equal(rewriteVersionCheck(JSON.stringify({ Code: "500" }), FRONT), null);
});

test("serverinfo repoints each per-version FrontServerUrl", () => {
    const body = JSON.stringify({
        BaseSetting: [
            { Version: "1.0", FrontServerUrl: "52.1.2.3:31000", WemadeServiceUrl: "https://version.mir4global.com/version/check" },
            { Version: "2.0" }
        ]
    });
    const out = JSON.parse(rewriteServerInfo(body, FRONT)!);
    assert.equal(out.BaseSetting[0].FrontServerUrl, FRONT);
    assert.equal(out.BaseSetting[0].WemadeServiceUrl, "https://version.mir4global.com/version/check"); // untouched
    assert.ok(!("FrontServerUrl" in out.BaseSetting[1])); // not added where absent
});

test("serverinfo leaves a body with no BaseSetting", () => {
    assert.equal(rewriteServerInfo(JSON.stringify({ other: 1 }), FRONT), null);
    assert.equal(rewriteServerInfo("<html>", FRONT), null);
});
