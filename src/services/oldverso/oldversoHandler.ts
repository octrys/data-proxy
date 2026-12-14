import type { IncomingMessage, ServerResponse } from "http";
import { addToTitle, Logger, removeMetaTags, stripHtmlComments, type InterceptHandler, type TitleAffixes } from "../../libraries";

const logger = Logger.getInstance("oldverso");

export type OldversoHandlerOptions = {
    removeResponseHeaders: readonly string[]; // lowercase header names, see config/oldverso.json
    removeMetaTags: readonly string[]; // lowercase meta name/property values, see config/oldverso.json
    title: TitleAffixes; // text added around each page's <title>, see config/oldverso.json
};

// Rewrites oldverso.com responses before they reach the client: drops the
// configured headers; on pages, strips HTML comments and the configured
// <meta> tags and adds the configured text to the <title>. Needs the proxy
// in intercept mode (see index.ts).
export class OldversoHandler implements InterceptHandler {
    public readonly removeResponseHeaders: readonly string[];
    private readonly removeMetaNames: readonly string[];
    private readonly titleAffixes: TitleAffixes;

    constructor(options: OldversoHandlerOptions) {
        this.removeResponseHeaders = options.removeResponseHeaders;
        this.removeMetaNames = options.removeMetaTags;
        this.titleAffixes = options.title;
    }

    public onResponse(request: IncomingMessage, response: ServerResponse, _body: string, raw: Buffer): boolean {
        if (!isRewritableHtml(response, raw)) {
            return false;
        }
        const rewritten = this.rewriteHtml(raw);
        if (rewritten.equals(raw)) {
            return false;
        }
        // The upstream head was already copied; the body length changed, so
        // replace content-length and drop chunked framing that would conflict.
        response.removeHeader("transfer-encoding");
        response.setHeader("content-length", rewritten.length);
        response.end(rewritten);
        logger.log(`rewrote html ${request.headers.host}${request.url} => ${raw.length} -> ${rewritten.length} bytes`);
        return true;
    }

    private rewriteHtml(html: Buffer): Buffer {
        const withoutComments = stripHtmlComments(html);
        const withoutMeta = removeMetaTags(withoutComments, this.removeMetaNames);
        return addToTitle(withoutMeta, this.titleAffixes);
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
