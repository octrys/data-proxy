import fs from "fs";
import path from "path";
import { readJsonFile } from "../../config";

export type OldversoConfig = {
    removeResponseHeaders: string[]; // lowercase header names dropped from responses
    removeMetaTags: string[]; // lowercase <meta> name/property values dropped from HTML
};

const CONFIG_PATH = path.join("config", "oldverso.json");

// Loads config/oldverso.json (relative to the working directory). A missing
// file or key means nothing is removed. A value of the wrong type throws, so
// a typo never silently disables the setting. Names are trimmed and
// lowercased: Node stores header names in lowercase, and meta names are
// matched case-insensitively.
export const loadOldversoConfig = (configPath = CONFIG_PATH): OldversoConfig => {
    if (!fs.existsSync(configPath)) {
        return { removeResponseHeaders: [], removeMetaTags: [] };
    }
    const parsed = readJsonFile(configPath);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error(`${configPath} must contain a JSON object`);
    }
    const values = parsed as Record<string, unknown>;
    return {
        removeResponseHeaders: readNameList(values, "removeResponseHeaders", configPath),
        removeMetaTags: readNameList(values, "removeMetaTags", configPath)
    };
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
