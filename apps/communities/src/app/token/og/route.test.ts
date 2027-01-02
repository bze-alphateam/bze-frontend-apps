import {beforeEach, describe, expect, it, vi} from "vitest";
import {forbidNetwork} from "@bze/vitest-preset/no-network";

import {SITE_OG_IMAGE} from "@/lib/site-head";

// The renderer loads next/og's wasm; the handler's own tests cover drawing with a mock renderer.
const render = vi.fn();
vi.mock("@/lib/token-site/share-card-render", () => ({ogCardRenderer: {render: (...args: unknown[]) => render(...args)}}));

let enabled = true;
vi.mock("@/lib/app-gate", () => ({isCommunitiesEnabled: () => enabled}));

import {GET} from "./route";

forbidNetwork();

const request = (denom: string) => new Request(`http://localhost/token/og?denom=${encodeURIComponent(denom)}`);

beforeEach(() => {
    enabled = true;
    render.mockReset();
});

describe("GET /token/og", () => {
    it("is not there on a hidden build", async () => {
        enabled = false;

        const resp = await GET(request("factory/bze1owner/uctr"));

        expect(resp.status).toBe(404);
        expect(render).not.toHaveBeenCalled();
    });

    it("sends the site's versioned share image for a denom that gets no card", async () => {
        const resp = await GET(request("ubze"));

        expect(resp.status).toBe(302);
        expect(resp.headers.get("Location")).toBe(SITE_OG_IMAGE.url);
        expect(resp.headers.get("Location")).toMatch(/\?v=[0-9a-f]+$/);
        expect(render).not.toHaveBeenCalled();
    });
});
