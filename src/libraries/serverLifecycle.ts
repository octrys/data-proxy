import type http from "http";
import type https from "https";
import type { Server } from "net";

// Starts listening and rejects on a bind failure (port in use, no permission
// for ports below 1024) instead of letting the unhandled "error" event crash
// the process.
export const listen = (server: Server, port: number, host: string): Promise<void> =>
    new Promise((resolve, reject) => {
        const onError = (error: Error): void => {
            reject(new Error(`cannot listen on ${host}:${port} => ${error.message}`));
        };
        server.once("error", onError);
        server.listen(port, host, () => {
            server.off("error", onError);
            resolve();
        });
    });

// Stops accepting connections and resolves once the server is closed. Open
// keep-alive connections are dropped so shutdown never hangs.
export const close = (server: http.Server | https.Server | undefined): Promise<void> => {
    if (!server?.listening) {
        return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
    });
};
