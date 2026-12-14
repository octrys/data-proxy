import { test } from "node:test";
import assert from "node:assert/strict";
import { removeMetaTags } from "../src/libraries/htmlMeta";

const remove = (html: string, names: string[]): string => removeMetaTags(Buffer.from(html), names).toString();

test("removes listed meta tags by name or property, any case or quoting", () => {
    const html = [
        '<meta charset="utf-8">',
        '<META NAME="Description" content="x">',
        "<meta property='og:title' content='t'/>",
        "<meta name=twitter:card content=summary>",
        '<meta name="viewport" content="width=device-width">'
    ].join("");
    assert.equal(
        remove(html, ["description", "og:title", "twitter:card"]),
        '<meta charset="utf-8"><meta name="viewport" content="width=device-width">'
    );
});

test("handles > inside a quoted attribute value", () => {
    assert.equal(remove('<meta name="description" content="a > b"><p>x</p>', ["description"]), "<p>x</p>");
});

test("does not match on the content attribute", () => {
    const html = '<meta name="keywords" content="name=description">';
    assert.equal(remove(html, ["description"]), html);
});

test("keeps meta-like text inside raw-text elements", () => {
    const html = "<script>var s = '<meta name=\"description\">';</script>";
    assert.equal(remove(html, ["description"]), html);
});

test("returns the input untouched with an empty list", () => {
    const html = Buffer.from('<meta name="description" content="x">');
    assert.equal(removeMetaTags(html, []), html);
});

test("preserves non-ASCII bytes", () => {
    const html = Buffer.from('<meta name="description" content="ação"><p>às</p>', "utf8");
    assert.deepEqual(removeMetaTags(html, ["description"]), Buffer.from("<p>às</p>", "utf8"));
});
