import { HttpProxy, HttpsProxy, Logger } from "../../libraries";
import { loadConfig } from "../../config";
import { loadOldversoConfig } from "./oldversoConfig";
import { OldversoHandler } from "./oldversoHandler";

const DOMAIN = "oldverso.com";

const logger = Logger.getInstance("oldverso");

const main = async (): Promise<void> => {
    const config = loadConfig();
    const oldversoConfig = loadOldversoConfig();
    const handler = new OldversoHandler(oldversoConfig);
    logger.log(`removing response headers => ${oldversoConfig.removeResponseHeaders.join(", ") || "none"}`);
    logger.log(`removing meta tags => ${oldversoConfig.removeMetaTags.join(", ") || "none"}`);
    logger.log(`title prefix => "${oldversoConfig.title.prefix}", suffix => "${oldversoConfig.title.suffix}"`);
    const httpProxy = new HttpProxy({ dns: config.dns, host: config.host });
    const httpsProxy = new HttpsProxy(handler, {
        dns: config.dns,
        host: config.host,
        intercept: true,
        verbose: true,
        // Clients that send no SNI get this cert instead of the generic one.
        defaultDomain: DOMAIN,
        logPrefix: "oldverso"
    });
    await httpProxy.start();
    await httpsProxy.start();
    logger.log(`oldverso proxy running for ${DOMAIN} (strip html comments and meta tags)`);
};

main().catch((error) => {
    logger.log(`fatal => ${error}`, "error");
    process.exit(1);
});
