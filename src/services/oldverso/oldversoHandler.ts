import type { IncomingMessage, ServerResponse } from "http";
import { Logger, stripHtmlComments, type InterceptHandler } from "../../libraries";

const logger = Logger.getInstance("oldverso");

// Strips HTML comments from oldverso.com pages to shrink them before they
// reach the client. Everything else is forwarded unchanged. Needs the proxy in
// intercept mode (see index.ts).
export class OldversoHandler implements InterceptHandler {
    public onResponse(request: IncomingMessage, response: ServerResponse, _body: string, raw: Buffer): boolean {
        if (!isRewritableHtml(response, raw)) {
            return false;
        }
        const stripped = stripHtmlComments(raw);
        if (stripped.length === raw.length) {
            return false;
        }
        // The upstream head was already copied; the body length changed, so
        // replace content-length and drop chunked framing that would conflict.
        response.removeHeader("transfer-encoding");
        response.setHeader("content-length", stripped.length);
        response.end(stripped);
        logger.log(`stripped comments ${request.headers.host}${request.url} => ${raw.length} -> ${stripped.length} bytes`);
        return true;
    }
}

const isRewritableHtml = (response: ServerResponse, raw: Buffer): boolean => {
    if (raw.length === 0) {
        return false;
    }
    const contentType = String(response.getHeader("content-type") ?? "").toLowerCase();
    if (!contentType.startsWith("text/html")) {
        return false;
    }
    // The proxy drops accept-encoding, but an upstream can still compress;
    // compressed bytes cannot be edited as text.
    const contentEncoding = String(response.getHeader("content-encoding") ?? "identity").toLowerCase();
    return contentEncoding === "identity";
};
