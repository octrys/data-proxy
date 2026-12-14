// Matches, in one left-to-right pass, either a raw-text element that can
// hold a "<title" in code or typed text (kept as is) or a <title> element.
const TITLE_OR_RAW_TEXT_PATTERN =
    /(<(script|style|textarea)\b[\s\S]*?<\/\2\s*>)|(<title\b[^>]*>)([\s\S]*?)(<\/title\s*>)/gi;

export type TitleAffixes = {
    prefix: string; // inserted before the existing title text
    suffix: string; // inserted after it
};

// <title> holds text, not markup, but "&" still starts a character reference
// and "<" could end the element, so escape both.
const escapeTitleText = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// The affix as it appears in the latin1-decoded page: its UTF-8 bytes, one
// char per byte, so the output stays valid UTF-8. ASCII affixes work on any
// page; non-ASCII ones assume a UTF-8 page.
const toPageBytes = (text: string): string => Buffer.from(escapeTitleText(text), "utf8").toString("latin1");

// Adds a prefix and/or suffix to the document's first <title>. Pages without
// a title, or empty affixes, come back unchanged.
export const addToTitle = (html: Buffer, affixes: TitleAffixes): Buffer => {
    if (affixes.prefix.length === 0 && affixes.suffix.length === 0) {
        return html;
    }
    const prefix = toPageBytes(affixes.prefix);
    const suffix = toPageBytes(affixes.suffix);
    let isDone = false;
    const text = html.toString("latin1");
    const result = text.replace(
        TITLE_OR_RAW_TEXT_PATTERN,
        (match, rawText?: string, _name?: string, open?: string, content?: string, close?: string) => {
            if (rawText !== undefined || isDone) {
                return match;
            }
            isDone = true;
            return `${open}${prefix}${content}${suffix}${close}`;
        }
    );
    return Buffer.from(result, "latin1");
};
