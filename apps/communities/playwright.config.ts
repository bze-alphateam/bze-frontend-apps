import {join} from "node:path";
import {pathToFileURL} from "node:url";

import {defineConfig, devices} from "@playwright/test";

// Communities e2e suite (BFE-124): runs in CI only (.github/workflows/e2e-communities.yml),
// against a production build made from .env.e2e (`pnpm e2e:build`). Every chain/aggregator
// call is answered by e2e/support/mock-network.ts; the server's own calls (page heads, the share
// card) by e2e/support/server-fetch.mjs, preloaded into `next start`. See e2e/README.md.
const PORT = 3004;
const CI = !!process.env.CI;

export default defineConfig({
    testDir: "e2e",
    fullyParallel: true,
    forbidOnly: CI,
    retries: 0,
    workers: CI ? 2 : undefined,
    reporter: CI ? [["github"], ["list"], ["html", {open: "never"}]] : [["list"], ["html", {open: "never"}]],
    use: {
        baseURL: `http://localhost:${PORT}`,
        trace: "retain-on-failure",
        screenshot: "only-on-failure",
    },
    projects: [
        {name: "chromium", use: {...devices["Desktop Chrome"]}},
    ],
    webServer: {
        command: `next start -p ${PORT}`,
        env: {NODE_OPTIONS: `--import=${pathToFileURL(join(__dirname, "e2e", "support", "server-fetch.mjs")).href}`},
        url: `http://localhost:${PORT}`,
        reuseExistingServer: false,
        timeout: 120_000,
    },
});
