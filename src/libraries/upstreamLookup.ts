import { Resolver } from "dns";
import type { LookupFunction } from "net";
import type { Logger } from "./logger";

// Lookup function for proxy agents that resolves upstream hosts through the
// given DNS servers only, bypassing the OS resolver (/etc/hosts,
// resolv.conf). The proxy host is usually pointed at itself for the
// intercepted domains, so the OS resolver would loop requests back into the
// proxy. Uses its own Resolver so the rest of the process is unaffected.
export const createUpstreamLookup = (servers: string[], logger: Logger): LookupFunction => {
    const resolver = new Resolver();
    resolver.setServers(servers);
    return (hostname, options, callback) => {
        resolver.resolve4(hostname, (error, addresses) => {
            if (error) {
                logger.log(`dns lookup failed for ${hostname} => ${error}`, "error");
                callback(error, "", 4);
                return;
            }
            if (addresses.length === 0) {
                callback(new Error(`no A record for ${hostname}`), "", 4);
                return;
            }
            if (options.all) {
                callback(null, addresses.map((address) => ({ address, family: 4 })));
                return;
            }
            callback(null, addresses[0], 4);
        });
    };
};
