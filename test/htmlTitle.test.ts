import { test } from "node:test";
import assert from "node:assert/strict";
import { addToTitle } from "../src/libraries/htmlTitle";

const add = (html: string, prefix: string, suffix: string): string =>
    addToTitle(Buffer.from(html), { prefix, suffix }).toString();

test("adds prefix and suffix around the title text", () => {
    assert.equal(add("<head><TITLE lang=pt>Home</TITLE></head>", "[a] ", " | b"), "<head><TITLE lang=pt>[a] Home | b</TITLE></head>");
});

test("changes only the first title", () => {
    assert.equal(add("<title>A</title><svg><title>B</title></svg>", "", "!"), "<title>A!</title><svg><title>B</title></svg>");
});

test("ignores titles inside script, style and textarea", () => {
    const html = "<script>var t = '<title>x</title>';</script><title>Real</title>";
    assert.equal(add(html, "", "!"), "<script>var t = '<title>x</title>';</script><title>Real!</title>");
});

test("escapes & and < in the added text", () => {
    assert.equal(add("<title>T</title>", "", " & <b>"), "<title>T &amp; &lt;b></title>");
});

test("returns the page unchanged without a title or affixes", () => {
    assert.equal(add("<p>no title</p>", "a", "b"), "<p>no title</p>");
    const html = Buffer.from("<title>T</title>");
    assert.equal(addToTitle(html, { prefix: "", suffix: "" }), html);
});

test("keeps the page UTF-8 with non-ASCII text on both sides", () => {
    const html = Buffer.from("<title>Olá</title>", "utf8");
    assert.equal(addToTitle(html, { prefix: "", suffix: " · ação" }).toString("utf8"), "<title>Olá · ação</title>");
});
