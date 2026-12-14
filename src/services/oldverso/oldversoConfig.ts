import fs from "fs";
import path from "path";
import { readJsonFile } from "../../config";
import type { TitleAffixes } from "../../libraries";

export type OldversoConfig = {
    removeResponseHeaders: string[]; // lowercase header names dropped from responses
    removeMetaTags: string[]; // lowercase <meta> name/property values dropped from HTML
    title: TitleAffixes; // text added before/after each page's <title>
};

const CONFIG_PATH = path.join("config", "oldverso.json");

// Loads config/oldverso.json (relative to the working directory). A missing
// file or key means nothing is removed or added. A value of the wrong type throws, so
// a typo never silently disables the setting. Names are trimmed and
// lowercased: Node stores header names in lowercase, and meta names are
// matched case-insensitively.
export const loadOldversoConfig = (configPath = CONFIG_PATH): OldversoConfig => {
    if (!fs.existsSync(configPath)) {
        return { removeResponseHeaders: [], removeMetaTags: [], title: { prefix: "", suffix: "" } };
    }
    const parsed = readJsonFile(configPath);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error(`${configPath} must contain a JSON object`);
    }
    const values = parsed as Record<string, unknown>;
    return {
        removeResponseHeaders: readNameList(values, "removeResponseHeaders", configPath),
        removeMetaTags: readNameList(values, "removeMetaTags", configPath),
        title: readTitleAffixes(values.title, configPath)
    };
};

// "title": { "prefix": "...", "suffix": "..." }; both keys optional. The
// text is used as written (spaces included), so "suffix": " | proxy" keeps
// its leading space.
const readTitleAffixes = (title: unknown, configPath: string): TitleAffixes => {
    if (title === undefined) {
        return { prefix: "", suffix: "" };
    }
    if (typeof title !== "object" || title === null || Array.isArray(title)) {
        throw new Error(`title in ${configPath} must be an object with prefix and/or suffix`);
    }
    const values = title as Record<string, unknown>;
    return {
        prefix: readOptionalString(values.prefix, "title.prefix", configPath),
        suffix: readOptionalString(values.suffix, "title.suffix", configPath)
    };
};

const readOptionalString = (value: unknown, key: string, configPath: string): string => {
    if (value === undefined) {
        return "";
    }
    if (typeof value !== "string") {
        throw new Error(`${key} in ${configPath} must be a string`);
    }
    return value;
};

const readNameList = (values: Record<string, unknown>, key: string, configPath: string): string[] => {
    const names = values[key];
    if (names === undefined) {
        return [];
    }
    if (!Array.isArray(names) || !names.every((name) => typeof name === "string")) {
        throw new Error(`${key} in ${configPath} must be an array of strings`);
    }
    return names.map((name) => name.trim().toLowerCase()).filter((name) => name.length > 0);
};
