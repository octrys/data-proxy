// Matches, in one left-to-right pass, either a raw-text element (kept as is)
// or an HTML comment (removed). Raw-text elements come first because legacy
// pages hide script and style code inside "<!-- ... -->", and text inside
// <textarea>/<title> is content, not markup. Comments whose body starts with
// "[", "<" or ">" are kept: IE conditional comments ("<!--[if IE]>",
// "<!--<![endif]-->") and the empty "<!-->" form, which would otherwise make
// the lazy match swallow real content up to the next "-->".
const COMMENT_OR_RAW_TEXT_PATTERN =
    /(<(script|style|textarea|title)\b[\s\S]*?<\/\2\s*>)|<!--(?![[<>])[\s\S]*?-->/gi;

// Removes HTML comments from a document. Works on bytes decoded as latin1,
// which maps every byte to one char and back, so the output keeps the
// original encoding (UTF-8, ISO-8859-1, ...) byte for byte outside the
// removed comments. The markers searched for are ASCII, which reads the same
// in all of those encodings.
export const stripHtmlComments = (html: Buffer): Buffer => {
    const text = html.toString("latin1");
    const stripped = text.replace(COMMENT_OR_RAW_TEXT_PATTERN, (match, rawText?: string) => rawText ?? "");
    return Buffer.from(stripped, "latin1");
};
