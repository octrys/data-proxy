import fs from "fs";
import http from "http";
import net from "net";
import path from "path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { HttpProxy } from "../src/libraries/httpProxy";
import { makeTempDir, startFakeDnsServer } from "./helpers";

const PROXY_PORT = 18080;
const CA_PORT = 13000;
const DNS_PORT = 15354;
const UPSTREAM_PORT = 18081;
const DNS = [`127.0.0.1:${DNS_PORT}`];

// Writes a raw HTTP request and returns the full raw response. Needed for
// HTTP/1.0 without Host, which fetch cannot send.
const sendRawRequest = (port: number, raw: string): Promise<string> =>
    new Promise((resolve, reject) => {
        const socket = net.connect(port, "127.0.0.1", () => socket.write(raw));
        const chunks: Buffer[] = [];
        socket.on("data", (chunk: Buffer) => chunks.push(chunk));
        socket.on("end", () => resolve(Buffer.concat(chunks).toString()));
        socket.on("error", reject);
    });

test("HttpProxy", async (context) => {
    const caDir = makeTempDir("ca");
    fs.writeFileSync(path.join(caDir, "data-proxy.crt"), "CERT");
    fs.writeFileSync(path.join(caDir, "data-proxy.key"), "KEY");
    const dnsServer = await startFakeDnsServer(DNS_PORT, { "upstream.test": "127.0.0.1" });
    const upstream = http.createServer((request, response) => response.end(`upstream saw ${request.url}`));
    await new Promise<void>((resolve) => upstream.listen(UPSTREAM_PORT, "127.0.0.1", resolve));
    const proxy = new HttpProxy({ dns: DNS, port: PROXY_PORT, caPort: CA_PORT, caDir });
    await proxy.start();
    context.after(async () => {
        await proxy.stop();
        upstream.close();
        dnsServer.close();
    });

    await context.test("resolves the upstream through the configured DNS, not the OS", async () => {
        const response = await sendRawRequest(
            PROXY_PORT,
            `GET /path HTTP/1.1\r\nHost: upstream.test:${UPSTREAM_PORT}\r\nConnection: close\r\n\r\n`
        );
        assert.match(response, /^HTTP\/1\.1 200/);
        assert.match(response, /upstream saw \/path$/);
    });

    await context.test("serves the CA cert but never the key", async () => {
        const certResponse = await fetch(`http://127.0.0.1:${CA_PORT}/data-proxy.crt`);
        assert.equal(certResponse.status, 200);
        assert.equal(await certResponse.text(), "CERT");
        const keyResponse = await fetch(`http://127.0.0.1:${CA_PORT}/data-proxy.key`);
        assert.equal(keyResponse.status, 404);
    });

    await context.test("answers 400 when the Host header is missing", async () => {
        const response = await sendRawRequest(PROXY_PORT, "GET / HTTP/1.0\r\n\r\n");
        assert.match(response, /^HTTP\/1\.1 400/);
    });

    await context.test("start rejects when the port is taken", async () => {
        const second = new HttpProxy({ dns: DNS, port: PROXY_PORT, caPort: CA_PORT + 1, caDir });
        await assert.rejects(second.start(), /cannot listen on 127\.0\.0\.1:18080/);
        await second.stop();
    });
});
