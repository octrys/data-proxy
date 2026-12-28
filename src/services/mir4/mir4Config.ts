import fs from "fs";
import path from "path";
import { readJsonFile } from "../../config";

export type Mir4Config = {
    // Path to mir4-server's front-map.json: region -> our "host:port". The
    // version/check rewrite uses it as the client's FrontServerList, so each
    // region's login comes to the matching front-proxy listener.
    frontMapFile: string;
    // Base URL of mir4-api's auth service, where /auth/* calls are forwarded.
    // Empty means do not intercept auth: let it reach the real server, so the
    // client gets a real token (needed when relaying to the real front server).
    authBase: string;
    // Client build the launcher is told is current (getGameVersion's
    // ReleaseGameVersion), to install an older one. null keeps the real one.
    releaseGameVersion: number | null;
    // JSON files answered as they are to version/check and to serverinfo.json /
    // env.json, instead of rewriting the real answers. null keeps the rewrite.
    versionCheckFile: string | null;
    serverInfoFile: string | null;
};

const CONFIG_PATH = path.join("config", "mir4.json");

const DEFAULTS: Mir4Config = {
    frontMapFile: "../mir4/mir4-tools/resources/front-map.json",
    authBase: "http://127.0.0.1:8081",
    releaseGameVersion: null,
    versionCheckFile: null,
    serverInfoFile: null
};

// Loads config/mir4.json (relative to the working directory), overlaid on the
// defaults. A missing file uses the defaults; a value of the wrong type throws.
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
        frontMapFile: readString(values.frontMapFile, "frontMapFile", configPath) ?? DEFAULTS.frontMapFile,
        authBase: readAuthBase(values.authBase, configPath),
        releaseGameVersion: readReleaseGameVersion(values.releaseGameVersion, configPath),
        versionCheckFile: readOptionalString(values.versionCheckFile, "versionCheckFile", configPath),
        serverInfoFile: readOptionalString(values.serverInfoFile, "serverInfoFile", configPath)
    };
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

const readOptionalString = (value: unknown, key: string, configPath: string): string | null =>
    value === null ? null : readString(value, key, configPath) ?? null;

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

const readReleaseGameVersion = (value: unknown, configPath: string): number | null => {
    if (value === undefined || value === null) {
        return DEFAULTS.releaseGameVersion;
    }
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
        throw new Error(`releaseGameVersion in ${configPath} must be a positive integer or null`);
    }
    return value;
};

const stripTrailingSlash = (url: string): string => url.replace(/\/+$/, "");
