// Preloaded into the e2e `next start` (playwright.config.ts, NODE_OPTIONS=--import): answers the
// app server's own requests from e2e/fixtures/server/. Playwright's network mock only sees the
// browser's requests, but the page head and the /token/og share card are read on the server.
//
// Each fixture names its `host` next to method, path and query. A server request to a *.e2e.test
// host without a fixture fails like the unresolvable name it is; any other host goes out as before.

import {readdirSync, readFileSync} from "node:fs";

const FIXTURES = new URL("../fixtures/server/", import.meta.url);

/** Method, host, path and the query sorted by key, so parameter order never matters. */
const fixtureKey = (method, host, path, query) => {
    const sorted = [...query].sort(([a], [b]) => a.localeCompare(b));
    const search = new URLSearchParams(sorted).toString();
    return `${method.toUpperCase()} ${host}${path}${search ? `?${search}` : ""}`;
};

const fixtures = new Map();
for (const file of readdirSync(FIXTURES).filter((name) => name.endsWith(".json"))) {
    const fixture = JSON.parse(readFileSync(new URL(file, FIXTURES), "utf8"));
    const key = fixtureKey(fixture.method ?? "GET", fixture.host, fixture.path, Object.entries(fixture.query ?? {}));
    if (fixtures.has(key)) {
        throw new Error(`e2e/fixtures/server/${file}: another fixture already answers ${key}`);
    }
    fixtures.set(key, fixture);
}

const originalFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const fixture = fixtures.get(fixtureKey(request.method, url.hostname, url.pathname, url.searchParams.entries()));
    if (fixture) {
        return new Response(JSON.stringify(fixture.body), {status: fixture.status, headers: {"content-type": "application/json"}});
    }
    if (url.hostname.endsWith(".e2e.test")) {
        throw new TypeError(`e2e: no server fixture for ${request.method} ${url.href}`);
    }
    return originalFetch(input, init);
};
