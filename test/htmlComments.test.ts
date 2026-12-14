import { test } from "node:test";
import assert from "node:assert/strict";
import { stripHtmlComments } from "../src/libraries/htmlComments";

const strip = (html: string): string => stripHtmlComments(Buffer.from(html)).toString();

test("removes comments, including multi-line ones", () => {
    assert.equal(strip("<p>a<!-- one --></p><!--\n two\n --><p>b</p>"), "<p>a</p><p>b</p>");
});

test("keeps comment-like text inside raw-text elements", () => {
    const html = [
        "<script><!--\nvar a = 1;\n//--></script>",
        "<STYLE><!-- p { color: red } --></STYLE>",
        "<textarea><!-- typed by user --></textarea>",
        "<title>a <!-- b --></title>"
    ].join("");
    assert.equal(strip(html), html);
});

test("keeps IE conditional comments and the empty <!--> form", () => {
    const html = "<!--[if IE]><p>ie</p><![endif]--><!--[if !IE]><!--><p>not ie</p><!--<![endif]-->";
    assert.equal(strip(html), html);
    assert.equal(strip("<!--><p>kept</p><!-- gone -->"), "<!--><p>kept</p>");
});

test("leaves an unterminated comment alone", () => {
    assert.equal(strip("<p>a</p><!-- never closed"), "<p>a</p><!-- never closed");
});

test("preserves non-ASCII bytes in any encoding", () => {
    const utf8 = Buffer.from("<p>ação</p><!-- x -->", "utf8");
    assert.deepEqual(stripHtmlComments(utf8), Buffer.from("<p>ação</p>", "utf8"));
    const latin1 = Buffer.from("<p>ação</p><!-- x -->", "latin1");
    assert.deepEqual(stripHtmlComments(latin1), Buffer.from("<p>ação</p>", "latin1"));
});
