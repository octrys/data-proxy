import { test } from "node:test";
import assert from "node:assert/strict";
import { Logger } from "../src/libraries/logger";
import { createUpstreamLookup } from "../src/libraries/upstreamLookup";
import { startFakeDnsServer } from "./helpers";

const DNS_PORT = 15353;

test("createUpstreamLookup", async (context) => {
    const dnsServer = await startFakeDnsServer(DNS_PORT, { "upstream.test": "10.1.2.3" });
    context.after(() => dnsServer.close());
    const lookup = createUpstreamLookup([`127.0.0.1:${DNS_PORT}`], Logger.getInstance("test"));

    await context.test("resolves through the configured servers", async () => {
        const address = await new Promise((resolve, reject) => {
            lookup("upstream.test", {}, (error, result) => (error ? reject(error) : resolve(result)));
        });
        assert.equal(address, "10.1.2.3");
    });

    await context.test("returns every address when all is set", async () => {
        const addresses = await new Promise((resolve, reject) => {
            lookup("upstream.test", { all: true }, (error, result) => (error ? reject(error) : resolve(result)));
        });
        assert.deepEqual(addresses, [{ address: "10.1.2.3", family: 4 }]);
    });

    await context.test("fails for names the servers do not know", async () => {
        await assert.rejects(
            new Promise((resolve, reject) => {
                lookup("unknown.test", {}, (error, result) => (error ? reject(error) : resolve(result)));
            }),
            { code: "ENOTFOUND" }
        );
    });
});
