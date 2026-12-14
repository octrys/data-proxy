import type { InterceptHandler } from "../../libraries";

// Observe-only handler for oldverso.com. It declares no hooks yet, so the proxy
// logs every request and response. Skip patterns go in ignoreRequest; response
// rewriting can be added by implementing onResponse and switching the proxy to
// intercept mode in index.ts.
export class OldversoHandler implements InterceptHandler {}
