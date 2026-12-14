import fs from "fs";
import path from "path";
import { readJsonFile } from "../../config";

export type OldversoConfig = {
    removeResponseHeaders: string[]; // lowercase header names dropped from responses
};

const CONFIG_PATH = path.join("config", "oldverso.json");

const DEFAULTS: OldversoConfig = {
    removeResponseHeaders: []
};

// Loads config/oldverso.json (relative to the working directory). A missing
// file or key means no headers are removed. A value of the wrong type throws,
// so a typo never silently disables the setting. Names are trimmed and
// lowercased because Node stores incoming header names in lowercase.
export const loadOldversoConfig = (configPath = CONFIG_PATH): OldversoConfig => {
    if (!fs.existsSync(configPath)) {
        return DEFAULTS;
    }
    const parsed = readJsonFile(configPath);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error(`${configPath} must contain a JSON object`);
    }
    const headers = (parsed as Record<string, unknown>).removeResponseHeaders;
    if (headers === undefined) {
        return DEFAULTS;
    }
    if (!Array.isArray(headers) || !headers.every((name) => typeof name === "string")) {
        throw new Error(`removeResponseHeaders in ${configPath} must be an array of strings`);
    }
    return {
        removeResponseHeaders: headers.map((name) => name.trim().toLowerCase()).filter((name) => name.length > 0)
    };
};
