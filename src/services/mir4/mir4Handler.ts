import crypto from "crypto";
import fs from "fs";
import http from "http";
import https from "https";
import type { IncomingMessage, ServerResponse } from "http";
import { Logger, type InterceptHandler } from "../../libraries";
import type { Mir4Config } from "./mir4Config";

const logger = Logger.getInstance("mir4");

// Rewrites the MIR4 client's login HTTP so it leaves Wemade and comes to us:
// version/check and serverinfo point every region at our front proxy (from
// mir4-server's front-map.json); /auth/* is answered by mir4-api. Can also tell
// the launcher that another client build is current. Needs the proxy in intercept
// mode (see index.ts).
export class Mir4Handler implements InterceptHandler {
    // gameguard / anti-cheat / static noise / client zips and patch paks: forward untouched.
    public readonly ignoreRequest = /(gameguard|UnCheater|humanverify|\.(png|jpg|jpeg|gif|css|js|dat|mp4|zip|pak)(\?|$))/i;

    // Client request bodies, kept until onResponse forwards them to mir4-api.
    private readonly requestBodies = new WeakMap<IncomingMessage, string>();

    constructor(private readonly config: Mir4Config) {}

    public onRequest(request: IncomingMessage, body: string): void {
        this.requestBodies.set(request, body);
    }

    public async onResponse(
        request: IncomingMessage,
        response: ServerResponse,
        body: string
    ): Promise<boolean> {
        const path = (request.url ?? "").split("?")[0];

        if (path.startsWith("/auth/")) {
            if (this.config.authBase === "") {
                return false; // passthrough: the client authenticates with the real server
            }
            return this.serveAuth(path, request, response);
        }

        if (path.endsWith("/launcher/getGameVersion")) {
            const { releaseGameVersion } = this.config;
            if (releaseGameVersion === null) {
                return false;
            }
            const rewritten = rewriteGameVersion(body, releaseGameVersion);
            return this.rewrite(response, rewritten, path, `client build ${releaseGameVersion}`);
        }

        const isVersionCheck = path.endsWith("/version/check");
        const isServerInfo = /\/(serverinfo|env)\.json$/.test(path); // builds since 193 ask for env.json
        const { versionCheckFile, serverInfoFile } = this.config;
        if (isVersionCheck && versionCheckFile !== null) {
            return this.rewrite(response, readCustomAnswer(versionCheckFile), path, versionCheckFile);
        }
        if (isServerInfo && serverInfoFile !== null) {
            return this.rewrite(response, readCustomAnswer(serverInfoFile), path, serverInfoFile);
        }

        const frontMap = this.loadFrontMap();
        if (Object.keys(frontMap).length === 0) {
            logger.log(`${path} => front map empty/missing, left unchanged`, "warn");
            return false;
        }
        if (isVersionCheck) {
            return this.rewrite(response, rewriteVersionCheck(body, frontMap), path, "our front map");
        }
        if (path.endsWith("serverinfo.json")) {
            return this.rewrite(response, rewriteServerInfo(body, primaryFront(frontMap)), path, "our front map");
        }
        return false;
    }

    private loadFrontMap(): Record<string, string> {
        try {
            const parsed = JSON.parse(fs.readFileSync(this.config.frontMapFile, "utf8"));
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                return parsed as Record<string, string>;
            }
        } catch (error) {
            logger.log(`front map ${this.config.frontMapFile} => ${error}`, "warn");
        }
        return {};
    }

    // Answer /auth with mir4-api's response, ignoring the (failed) upstream call.
    // The client's body goes along: its DeviceID is what identifies the account.
    private async serveAuth(path: string, request: IncomingMessage, response: ServerResponse): Promise<boolean> {
        try {
            const body = this.requestBodies.get(request);
            if (body === undefined) {
                throw new Error("client request body was not captured");
            }
            const answer = await postJson(`${this.config.authBase}${path}`, body);
            writeJson(response, answer);
            logger.log(`auth ${path} => served from mir4-api (${answer.length} bytes)`);
            return true;
        } catch (error) {
            logger.log(`auth ${path} => mir4-api error: ${error}`, "error");
            return false; // let the real (error) response through so the failure is visible
        }
    }

    private rewrite(response: ServerResponse, rewritten: string | null, path: string, target: string): boolean {
        if (rewritten === null) {
            logger.log(`${path} => unexpected shape, left unchanged`, "warn");
            return false;
        }
        writeJson(response, rewritten);
        logger.log(`${path} => rewritten to ${target}`);
        return true;
    }
}

// readCustomAnswer is read on every request, so the file can be edited while the
// proxy runs. Throws if it is missing or not JSON.
const readCustomAnswer = (file: string): string => {
    const content = fs.readFileSync(file, "utf8");
    try {
        JSON.parse(content);
    } catch (error) {
        throw new Error(`${file} is not valid JSON: ${error}`, { cause: error });
    }
    return content;
};

// rewriteGameVersion replaces the client build the launcher installs. Returns null
// if the body carries no ReleaseGameVersion.
export const rewriteGameVersion = (body: string, build: number): string | null => {
    const parsed = parse(body) as { ReleaseGameVersion?: unknown } | null;
    if (typeof parsed?.ReleaseGameVersion !== "number") {
        return null;
    }
    parsed.ReleaseGameVersion = build;
    return JSON.stringify(parsed);
};

// rewriteVersionCheck replaces the front server list with our region map and
// allows guest login with no pending patch. Returns null if the body is not the
// expected { Data: {...} } shape.
export const rewriteVersionCheck = (body: string, frontMap: Record<string, string>): string | null => {
    const parsed = parse(body);
    const data = (parsed as { Data?: Record<string, unknown> })?.Data;
    if (!data || typeof data !== "object") {
        return null;
    }
    data.FrontServerURL = primaryFront(frontMap);
    data.FrontServerList = JSON.stringify(frontMap);
    data.isGuestLoginAllowed = true;
    data.UpdateStatus = 0;
    return JSON.stringify(parsed);
};

// rewriteServerInfo points each per-version FrontServerUrl at our front. Returns
// null if there is no BaseSetting array to rewrite.
export const rewriteServerInfo = (body: string, front: string): string | null => {
    const parsed = parse(body);
    const settings = (parsed as { BaseSetting?: unknown })?.BaseSetting;
    if (!Array.isArray(settings)) {
        return null;
    }
    for (const setting of settings) {
        if (setting && typeof setting === "object" && "FrontServerUrl" in setting) {
            (setting as Record<string, unknown>).FrontServerUrl = front;
        }
    }
    return JSON.stringify(parsed);
};

// primaryFront is the single-address fallback (FrontServerURL / serverinfo):
// SA1 if present, else any region.
const primaryFront = (frontMap: Record<string, string>): string => {
    return frontMap.SA1 ?? Object.values(frontMap)[0] ?? "";
};

const parse = (body: string): unknown => {
    try {
        return JSON.parse(body);
    } catch {
        return null;
    }
};

// writeJson replaces the already-copied upstream head: the body changed, so
// content-length and content-md5 (env.json carries one) must be reset and chunked
// framing dropped.
const writeJson = (response: ServerResponse, body: string): void => {
    const buffer = Buffer.from(body);
    response.statusCode = 200;
    response.removeHeader("transfer-encoding");
    response.removeHeader("content-encoding");
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.setHeader("content-length", buffer.length);
    if (response.hasHeader("content-md5")) {
        response.setHeader("content-md5", crypto.createHash("md5").update(buffer).digest("base64"));
    }
    response.end(buffer);
};

// postJson POSTs a JSON body and returns the response body as a string.
const postJson = (url: string, body: string): Promise<string> =>
    new Promise((resolve, reject) => {
        const headers = { "content-type": "application/json", "content-length": Buffer.byteLength(body) };
        const client = url.startsWith("https:") ? https : http;
        const request = client.request(url, { method: "POST", headers }, (response) => {
            const chunks: Buffer[] = [];
            response.on("data", (chunk: Buffer) => chunks.push(chunk));
            response.on("end", () => resolve(Buffer.concat(chunks).toString()));
        });
        request.on("error", reject);
        request.end(body);
    });
