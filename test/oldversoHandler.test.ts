import fs from "fs";
import https from "https";
import path from "path";
import zlib from "zlib";
import { test } from "node:test";
import assert from "node:assert/strict";
import { CertManager } from "../src/libraries/certManager";
import { HttpsProxy } from "../src/libraries/httpsProxy";
import { OldversoHandler } from "../src/services/oldverso/oldversoHandler";
import { makeTempDir, startFakeDnsServer, writeTestCa } from "./helpers";

const PROXY_PORT = 18443;
const UPSTREAM_PORT = 18444;
const DNS_PORT = 15355;
const HOST = "upstream.test";

type Page = { contentType: string; body: Buffer; encoding?: string };

const PAGES: Record<string, Page> = {
    "/page": { contentType: "text/html; charset=utf-8", body: Buffer.from("<p>olá</p><!-- remove me --><p>b</p>") },
    "/clean": { contentType: "text/html", body: Buffer.from("<p>no comments</p>") },
    "/meta": {
        contentType: "text/html",
        body: Buffer.from('<meta charset="utf-8"><meta property="og:title" content="t"><p>m</p>')
    },
    "/title": { contentType: "text/html", body: Buffer.from("<title>Home</title>") },
    "/data.json": { contentType: "application/json", body: Buffer.from('{"a":"<!-- keep -->"}') },
    "/gzip": { contentType: "text/html", body: zlib.gzipSync("<p>x</p><!-- c -->"), encoding: "gzip" }
};

type ProxiedResponse = { status: number; headers: Record<string, string | string[] | undefined>; body: Buffer };

test("oldverso strips HTML comments through the HTTPS proxy", async (context) => {
    const caDir = makeTempDir("ca");
    writeTestCa(caDir);
    const certManager = new CertManager({ caDir, certDir: makeTempDir("certs") });
    const upstreamCert = certManager.generateCertificate(HOST);
    const upstream = https.createServer(
        { cert: fs.readFileSync(upstreamCert.certPath), key: fs.readFileSync(upstreamCert.keyPath) },
        (request, response) => {
            const page = PAGES[request.url ?? ""];
            const headers: Record<string, string> = {
                "content-type": page.contentType,
                "x-frame-options": "DENY",
                "report-to": '{"group":"cf-nel"}',
                nel: '{"report_to":"cf-nel"}',
                "cf-ray": "abc-GRU",
                "alt-svc": 'h3=":443"'
            };
            if (page.encoding) {
                headers["content-encoding"] = page.encoding;
            }
            // Chunked on purpose: the handler must replace it with content-length.
            response.writeHead(200, headers);
            response.end(page.body);
        }
    );
    await new Promise<void>((resolve) => upstream.listen(UPSTREAM_PORT, "127.0.0.1", resolve));
    const dnsServer = await startFakeDnsServer(DNS_PORT, { [HOST]: "127.0.0.1" });
    const proxy = new HttpsProxy(new OldversoHandler({
        removeResponseHeaders: ["report-to", "nel", "cf-ray", "alt-svc"],
        removeMetaTags: ["og:title"],
        title: { prefix: "", suffix: " | proxy" }
    }), {
        dns: [`127.0.0.1:${DNS_PORT}`],
        port: PROXY_PORT,
        intercept: true,
        certManager
    });
    await proxy.start();
    context.after(async () => {
        await proxy.stop();
        upstream.close();
        dnsServer.close();
    });
    const ca = fs.readFileSync(path.join(caDir, "data-proxy.crt"));

    const fetchThroughProxy = (url: string): Promise<ProxiedResponse> =>
        new Promise((resolve, reject) => {
            const request = https.request(
                {
                    host: "127.0.0.1",
                    port: PROXY_PORT,
                    path: url,
                    servername: HOST,
                    ca,
                    agent: false,
                    headers: { host: `${HOST}:${UPSTREAM_PORT}` }
                },
                (response) => {
                    const chunks: Buffer[] = [];
                    response.on("data", (chunk: Buffer) => chunks.push(chunk));
                    response.on("end", () =>
                        resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) })
                    );
                }
            );
            request.on("error", reject);
            request.end();
        });

    await context.test("removes comments and fixes content-length", async () => {
        const response = await fetchThroughProxy("/page");
        assert.equal(response.status, 200);
        assert.equal(response.body.toString(), "<p>olá</p><p>b</p>");
        assert.equal(response.headers["content-length"], String(response.body.length));
        assert.equal(response.headers["transfer-encoding"], undefined);
    });

    await context.test("drops the listed headers and keeps the rest", async () => {
        for (const url of ["/page", "/data.json"]) {
            const response = await fetchThroughProxy(url);
            for (const name of ["report-to", "nel", "cf-ray", "alt-svc"]) {
                assert.equal(response.headers[name], undefined, `${url} ${name}`);
            }
            assert.equal(response.headers["x-frame-options"], "DENY", url);
        }
    });

    await context.test("removes the listed meta tags and keeps the rest", async () => {
        const response = await fetchThroughProxy("/meta");
        assert.equal(response.body.toString(), '<meta charset="utf-8"><p>m</p>');
        assert.equal(response.headers["content-length"], String(response.body.length));
    });

    await context.test("adds the configured text to the title", async () => {
        const response = await fetchThroughProxy("/title");
        assert.equal(response.body.toString(), "<title>Home | proxy</title>");
        assert.equal(response.headers["content-length"], String(response.body.length));
    });

    await context.test("forwards HTML without comments unchanged", async () => {
        const response = await fetchThroughProxy("/clean");
        assert.deepEqual(response.body, PAGES["/clean"].body);
    });

    await context.test("leaves non-HTML responses alone", async () => {
        const response = await fetchThroughProxy("/data.json");
        assert.deepEqual(response.body, PAGES["/data.json"].body);
    });

    await context.test("leaves compressed HTML alone", async () => {
        const response = await fetchThroughProxy("/gzip");
        assert.equal(response.headers["content-encoding"], "gzip");
        assert.deepEqual(response.body, PAGES["/gzip"].body);
    });
});
