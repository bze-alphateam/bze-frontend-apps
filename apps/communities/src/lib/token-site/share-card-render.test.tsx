// @vitest-environment node
import {afterAll, beforeAll, describe, expect, it, vi} from "vitest";

import type {TokenHeadData} from "./metadata";
import {createTokenCardHandler, type TokenArtSources, tokenCard, tokenCardPath} from "./share-card";
import {ogCardRenderer} from "./share-card-render";

// The real next/og renderer, not a mock: for a character its bundled font lacks, next/og fetches
// a font from Google Fonts or an emoji from jsdelivr, with no timeout. The card must never ask.
const fetchSpy = vi.fn(async () => {
    throw new Error("the renderer tried to reach the network");
});

beforeAll(() => {
    vi.stubGlobal("fetch", fetchSpy);
});

afterAll(() => {
    vi.unstubAllGlobals();
});

const DENOM = "factory/bze13gzq40che93tgfm9kzmkpjamah5nj0j73pyhqk/uvdl";
const ART: TokenArtSources = {logo: {get: async () => undefined}, branding: {get: async () => undefined}};

async function drawCard(head: TokenHeadData): Promise<Response> {
    const handler = createTokenCardHandler({
        head: {get: async () => head},
        art: ART,
        logos: {load: async () => undefined},
        renderer: ogCardRenderer,
        fallbackUrl: "/images/og-image.png?v=0000000f",
    });
    const path = tokenCardPath(DENOM, await tokenCard(DENOM, head, ART));
    return handler(new Request(`http://localhost${path}`));
}

/** Width and height from a PNG's IHDR. */
async function pngSize(resp: Response): Promise<{width: number; height: number}> {
    const view = new DataView(await resp.arrayBuffer());
    expect(view.getUint32(0)).toBe(0x89504e47);
    return {width: view.getUint32(16), height: view.getUint32(20)};
}

describe("the share card drawn by next/og", () => {
    it.each<[string, TokenHeadData]>([
        ["Latin", {name: "Vidulum", ticker: "VDL", description: ""}],
        ["emoji", {name: "Rocket 🚀🔥 Coin", ticker: "RKT🚀", description: ""}],
        ["Cyrillic", {name: "Видулум", ticker: "ВДЛ", description: ""}],
        ["CJK", {name: "维杜伦代币", ticker: "维", description: ""}],
        ["mixed", {name: "Ťoken Ωmega 한국 ©®", ticker: "ŤΩK", description: ""}],
    ])("draws a 1200×630 PNG for a %s name without reaching the network", async (_script, head) => {
        const resp = await drawCard(head);

        expect(resp.status).toBe(200);
        expect(resp.headers.get("Content-Type")).toBe("image/png");
        expect(await pngSize(resp)).toEqual({width: 1200, height: 630});
        expect(fetchSpy).not.toHaveBeenCalled();
    });
});
