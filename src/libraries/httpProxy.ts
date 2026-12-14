import http from "http";
import path from "path";
import type { IncomingMessage, ServerResponse } from "http";
import express from "express";
import httpProxy from "http-proxy";
import { Logger } from "./logger";
import { close, listen } from "./serverLifecycle";
import { createUpstreamLookup } from "./upstreamLookup";

type ProxyServer = httpProxy<IncomingMessage, ServerResponse>;

export type HttpProxyOptions = {
    dns: string[]; // upstream resolvers used to reach the real servers
    port?: number; // proxy listen port, default 80
    host?: string; // bind address, default 127.0.0.1
    caPort?: number; // static server exposing the CA cert, default 3000
    caDir?: string; // directory holding the CA cert, default "storage/ca"
    caName?: string; // base name of the CA files, default "data-proxy"
    intercept?: boolean; // buffer responses instead of streaming, default false
    logPrefix?: string; // logger prefix, default "http"
};

// Plain HTTP proxy on port 80. Also serves the CA certificate (never the key)
// over HTTP so client devices can download and install it.
export class HttpProxy {
    private readonly proxy: ProxyServer;
    private readonly agent: http.Agent;
    private readonly logger: Logger;
    private readonly port: number;
    private readonly host: string;
    private readonly caPort: number;
    private readonly caDir: string;
    private readonly caName: string;
    private readonly intercept: boolean;
    private server?: http.Server;
    private caServer?: http.Server;

    constructor(options: HttpProxyOptions) {
        this.port = options.port ?? 80;
        this.host = options.host ?? "127.0.0.1";
        this.caPort = options.caPort ?? 3000;
        this.caDir = options.caDir ?? "storage/ca";
        this.caName = options.caName ?? "data-proxy";
        this.intercept = options.intercept ?? false;
        this.logger = Logger.getInstance(options.logPrefix ?? "http");
        this.agent = new http.Agent({
            maxSockets: Infinity,
            lookup: createUpstreamLookup(options.dns, this.logger)
        });
        this.proxy = httpProxy.createProxyServer({ agent: this.agent });
    }

    public async start(): Promise<void> {
        await this.serveCaCertificate();
        this.proxy.on("error", (error) => this.logger.log(`proxy error => ${error}`, "error"));
        this.server = http.createServer((request, response) => this.handleRequest(request, response));
        await listen(this.server, this.port, this.host);
        this.logger.log(`http proxy listening on ${this.host}:${this.port}`);
    }

    public async stop(): Promise<void> {
        await Promise.all([close(this.server), close(this.caServer)]);
        this.proxy.close();
        this.agent.destroy();
    }

    private handleRequest(request: IncomingMessage, response: ServerResponse): void {
        // HTTP/1.0 clients may omit Host, which would make the target
        // "http://undefined".
        if (!request.headers.host) {
            response.writeHead(400).end("missing Host header");
            return;
        }
        const target = `http://${request.headers.host}`;
        this.logger.log(`http => ${request.method} ${target}${request.url}`);
        this.proxy.web(request, response, {
            target,
            selfHandleResponse: this.intercept
        });
    }

    private async serveCaCertificate(): Promise<void> {
        const app = express();
        const fileName = `${this.caName}.crt`;
        const filePath = path.resolve(this.caDir, fileName);
        app.get(`/${fileName}`, (_request, response) => {
            response.sendFile(filePath);
        });
        this.caServer = http.createServer(app);
        await listen(this.caServer, this.caPort, this.host);
        this.logger.log(`ca download server listening on ${this.host}:${this.caPort}`);
    }
}
