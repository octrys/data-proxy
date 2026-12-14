// Matches, in one left-to-right pass, either a raw-text element (kept as is)
// or a <meta> tag. Raw-text elements come first so a "<meta" written inside a
// script string or a textarea is never touched. Inside the tag, quoted
// values are consumed whole, so a ">" in a content="..." does not end it.
const META_OR_RAW_TEXT_PATTERN =
    /(<(script|style|textarea|title)\b[\s\S]*?<\/\2\s*>)|<meta\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi;

const NAME_ATTRIBUTE_PATTERN = /\s(?:name|property)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;

// The value of the tag's name or property attribute, lowercased; undefined
// for tags that have neither (charset, http-equiv).
const readMetaName = (tag: string): string | undefined => {
    const match = NAME_ATTRIBUTE_PATTERN.exec(tag);
    if (!match) {
        return undefined;
    }
    return (match[1] ?? match[2] ?? match[3]).trim().toLowerCase();
};

// Removes the <meta> tags whose name or property is in names (lowercase,
// e.g. "description", "og:title"). Works on bytes decoded as latin1, like
// stripHtmlComments, so the original encoding is kept byte for byte.
export const removeMetaTags = (html: Buffer, names: readonly string[]): Buffer => {
    if (names.length === 0) {
        return html;
    }
    const nameSet = new Set(names);
    const text = html.toString("latin1");
    const stripped = text.replace(META_OR_RAW_TEXT_PATTERN, (match, rawText?: string) => {
        if (rawText !== undefined) {
            return rawText;
        }
        const name = readMetaName(match);
        return name !== undefined && nameSet.has(name) ? "" : match;
    });
    return Buffer.from(stripped, "latin1");
};
