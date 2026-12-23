import fs from "fs";
import path from "path";
import { readJsonFile } from "../../config";

export type Mir4Config = {
    // Front server the client should connect to over TCP, "host:port". This is
    // the address reachable *from the client* (the proxy host's LAN IP, which a
    // port forward sends on to mir4-server-poc), not 127.0.0.1.
    front: string;
    // Base URL of mir4-api's auth service, where /auth/* calls are forwarded.
    // Empty means do not intercept auth: let it reach the real server, so the
    // client gets a real token (needed when relaying to the real front server).
    authBase: string;
};

const CONFIG_PATH = path.join("config", "mir4.json");

const DEFAULTS: Mir4Config = {
    front: "127.0.0.1:31000",
    authBase: "http://127.0.0.1:8081"
};

// Loads config/mir4.json (relative to the working directory), overlaid on the
// defaults. A missing file uses the defaults; a value of the wrong type throws,
// so a typo never silently falls back.
export const loadMir4Config = (configPath = CONFIG_PATH): Mir4Config => {
    if (!fs.existsSync(configPath)) {
        return DEFAULTS;
    }
    const parsed = readJsonFile(configPath);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error(`${configPath} must contain a JSON object`);
    }
    const values = parsed as Record<string, unknown>;
    return {
        front: readString(values.front, "front", configPath) ?? DEFAULTS.front,
        authBase: readAuthBase(values.authBase, configPath)
    };
};

// authBase may be an empty string, which disables auth interception, so it is
// read apart from the non-empty strings.
const readAuthBase = (value: unknown, configPath: string): string => {
    if (value === undefined) {
        return DEFAULTS.authBase;
    }
    if (typeof value !== "string") {
        throw new Error(`authBase in ${configPath} must be a string`);
    }
    return stripTrailingSlash(value);
};

const readString = (value: unknown, key: string, configPath: string): string | undefined => {
    if (value === undefined) {
        return undefined;
    }
    if (typeof value !== "string" || value.length === 0) {
        throw new Error(`${key} in ${configPath} must be a non-empty string`);
    }
    return value;
};

const stripTrailingSlash = (url: string): string => url.replace(/\/+$/, "");
