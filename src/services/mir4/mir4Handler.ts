import http from "http";
import type { IncomingMessage, ServerResponse } from "http";
import { Logger, type InterceptHandler } from "../../libraries";
import type { Mir4Config } from "./mir4Config";

const logger = Logger.getInstance("mir4");

// Rewrites the MIR4 client's login HTTP so it leaves Wemade and comes to us:
// version/check and serverinfo point at our front server; /auth/* is answered
// by mir4-api. Needs the proxy in intercept mode (see index.ts).
export class Mir4Handler implements InterceptHandler {
    // gameguard / anti-cheat / static noise: forward untouched.
    public readonly ignoreRequest = /(gameguard|UnCheater|humanverify|\.(png|jpg|jpeg|gif|css|js|dat|mp4)(\?|$))/i;

    constructor(private readonly config: Mir4Config) {}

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
            return this.serveAuth(path, response);
        }
        if (path.endsWith("/version/check")) {
            return this.rewrite(response, rewriteVersionCheck(body, this.config.front), path);
        }
        if (path.endsWith("serverinfo.json")) {
            return this.rewrite(response, rewriteServerInfo(body, this.config.front), path);
        }
        return false;
    }

    // Answer /auth with mir4-api's response, ignoring the (failed) upstream call.
    private async serveAuth(path: string, response: ServerResponse): Promise<boolean> {
        try {
            const answer = await postEmpty(`${this.config.authBase}${path}`);
            writeJson(response, answer);
            logger.log(`auth ${path} => served from mir4-api (${answer.length} bytes)`);
            return true;
        } catch (error) {
            logger.log(`auth ${path} => mir4-api error: ${error}`, "error");
            return false; // let the real (error) response through so the failure is visible
        }
    }

    private rewrite(response: ServerResponse, rewritten: string | null, path: string): boolean {
        if (rewritten === null) {
            logger.log(`${path} => unexpected shape, left unchanged`, "warn");
            return false;
        }
        writeJson(response, rewritten);
        logger.log(`${path} => rewritten to point at ${this.config.front}`);
        return true;
    }
}

// rewriteVersionCheck points every front server entry at our front and allows
// guest login with no pending patch. Returns null if the body is not the
// expected { Data: {...} } shape.
export const rewriteVersionCheck = (body: string, front: string): string | null => {
    const parsed = parse(body);
    const data = (parsed as { Data?: Record<string, unknown> })?.Data;
    if (!data || typeof data !== "object") {
        return null;
    }
    data.FrontServerURL = front;
    data.FrontServerList = JSON.stringify(frontList(data.FrontServerList, front));
    data.isGuestLoginAllowed = true;
    data.UpdateStatus = 0;
    return JSON.stringify(parsed);
};

// rewriteServerInfo points each per-version FrontServerUrl at our front.
// Returns null if there is no BaseSetting array to rewrite.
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

// frontList keeps the real region codes but points them all at our front, so
// whichever region the client picks reaches us. With no usable list, one
// "SA1" region is returned.
const frontList = (existing: unknown, front: string): Record<string, string> => {
    const regions = typeof existing === "string" ? parse(existing) : null;
    if (regions && typeof regions === "object" && !Array.isArray(regions)) {
        return Object.fromEntries(Object.keys(regions).map((code) => [code, front]));
    }
    return { SA1: front };
};

const parse = (body: string): unknown => {
    try {
        return JSON.parse(body);
    } catch {
        return null;
    }
};

// writeJson replaces the already-copied upstream head: the body changed, so
// content-length must be reset and chunked framing dropped.
const writeJson = (response: ServerResponse, body: string): void => {
    const buffer = Buffer.from(body);
    response.statusCode = 200;
    response.removeHeader("transfer-encoding");
    response.removeHeader("content-encoding");
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.setHeader("content-length", buffer.length);
    response.end(buffer);
};

// postEmpty sends an empty POST and returns the response body as a string.
const postEmpty = (url: string): Promise<string> =>
    new Promise((resolve, reject) => {
        const request = http.request(url, { method: "POST", headers: { "content-length": 0 } }, (response) => {
            const chunks: Buffer[] = [];
            response.on("data", (chunk: Buffer) => chunks.push(chunk));
            response.on("end", () => resolve(Buffer.concat(chunks).toString()));
        });
        request.on("error", reject);
        request.end();
    });
