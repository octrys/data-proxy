import { HttpProxy, HttpsProxy, Logger } from "../../libraries";
import { loadConfig } from "../../config";
import { loadMir4Config } from "./mir4Config";
import { Mir4Handler } from "./mir4Handler";

const DOMAIN = "mir4global.com";

const logger = Logger.getInstance("mir4");

const main = async (): Promise<void> => {
    const config = loadConfig();
    const mir4Config = loadMir4Config();
    const handler = new Mir4Handler(mir4Config);
    logger.log(`front map => ${mir4Config.frontMapFile}, auth => ${mir4Config.authBase || "(passthrough)"}`);
    const httpProxy = new HttpProxy({ dns: config.dns, host: config.host });
    const httpsProxy = new HttpsProxy(handler, {
        dns: config.dns,
        host: config.host,
        intercept: true,
        verbose: true,
        defaultDomain: DOMAIN,
        logPrefix: "mir4"
    });
    await httpProxy.start();
    await httpsProxy.start();
    logger.log(`mir4 proxy running for ${DOMAIN} (redirect login to our servers)`);
};

main().catch((error) => {
    logger.log(`fatal => ${error}`, "error");
    process.exit(1);
});
