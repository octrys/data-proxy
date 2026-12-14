import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeWsTextFrame } from "../src/libraries/wsFrame";

const maskPayload = (payload: Buffer, maskKey: Buffer): Buffer =>
    Buffer.from(payload.map((byte, index) => byte ^ maskKey[index % 4]));

test("decodes an unmasked text frame", () => {
    assert.equal(decodeWsTextFrame(Buffer.from([0x81, 0x02, 0x68, 0x69])), "hi");
});

test("decodes a masked text frame", () => {
    const maskKey = Buffer.from([0x01, 0x02, 0x03, 0x04]);
    const payload = maskPayload(Buffer.from("hello"), maskKey);
    const frame = Buffer.concat([Buffer.from([0x81, 0x80 | payload.length]), maskKey, payload]);
    assert.equal(decodeWsTextFrame(frame), "hello");
});

test("decodes a text frame with a 16-bit length", () => {
    const text = "x".repeat(200);
    const header = Buffer.from([0x81, 126, 0x00, 200]);
    assert.equal(decodeWsTextFrame(Buffer.concat([header, Buffer.from(text)])), text);
});

test("returns null for binary and control frames", () => {
    assert.equal(decodeWsTextFrame(Buffer.from([0x82, 0x01, 0x00])), null);
    assert.equal(decodeWsTextFrame(Buffer.from([0x89, 0x00])), null);
});

test("returns null for truncated headers", () => {
    assert.equal(decodeWsTextFrame(Buffer.from([0x81])), null);
    assert.equal(decodeWsTextFrame(Buffer.from([0x81, 126, 0x00])), null);
    assert.equal(decodeWsTextFrame(Buffer.from([0x81, 0x85, 0x01])), null);
});
